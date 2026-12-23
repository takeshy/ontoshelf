import { CAPACITY_MAX, isId, isLanguage, isMoment, ITEM_MAX, plainLine, TITLE_MAX } from "../../../shared/facts.ts";
import { judgeApplication, refusal, type Judgement } from "../../../shared/judge.ts";
import { FORMATS, LEVELS, type Format, type Level } from "../../../shared/types.ts";
import { HttpError } from "../../../shared/server/http.ts";
import type { EventRecord, Group, Minutes, User } from "../../../shared/server/records.ts";
import { newId } from "../../../shared/server/ids.ts";
import { placeTopics } from "./openai.ts";
import type { Service } from "./service.ts";

/** A session can have started up to this long ago and still be running. */
export const LONGEST_EVENT_MS = 24 * 3600_000;

export function prose(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]|\p{Cf}/gu, "").trim().slice(0, max);
}
export function subjectIds(service: Service, value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((id) => {
    const current = typeof id === "string" ? service.subjects.current(id) : undefined;
    if (!current) throw new HttpError(400, `Unknown subject: ${String(id).slice(0, 64)}`, `知らない分野です：${String(id).slice(0, 64)}`);
    return current;
  }))].slice(0, 10);
}
export function languageCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  if (!value.every(isLanguage)) throw new HttpError(400, "Languages must be codes such as en or ja.", "言語は、en や ja などのコードで入力してください。");
  return [...new Set(value)].slice(0, 5);
}

type EventInput = Omit<EventRecord, "id" | "group" | "registered" | "recordings" | "starts_ms" | "ends_ms" | "covered_topics">;
function readEvent(service: Service, input: Record<string, unknown>): EventInput {
  const title = plainLine(input.title, TITLE_MAX);
  if (!title) throw new HttpError(400, "Give the session a title.", "回の題名を入力してください。");
  if (!isMoment(input.starts_at) || !isMoment(input.ends_at)) throw new HttpError(400, "Give the start and end with a time zone.", "開始と終了の日時を入力してください。");
  const length = Date.parse(input.ends_at) - Date.parse(input.starts_at);
  if (length <= 0) throw new HttpError(400, "The session must end after it starts.", "終了は、開始より後にしてください。");
  if (length > LONGEST_EVENT_MS) throw new HttpError(400, "A session can last 24 hours at most.", "1回の長さは24時間までです。");
  const given = (value: unknown) => value !== undefined && value !== null && value !== "";
  if (given(input.capacity) && (!Number.isSafeInteger(input.capacity) || (input.capacity as number) < 1 || (input.capacity as number) > CAPACITY_MAX)) throw new HttpError(400, "Capacity must be a whole number from 1.", "定員は、1以上の整数で入力してください。");
  if (given(input.deadline) && !isMoment(input.deadline)) throw new HttpError(400, "The deadline needs a date, a time and a time zone.", "締め切りは、日付と時刻を入力してください。");
  const level = Array.isArray(input.level) ? LEVELS.filter((l) => (input.level as unknown[]).includes(l)) as Level[] : [];
  const requires = Array.isArray(input.requires) ? [...new Set(input.requires.map((r) => plainLine(r, ITEM_MAX)).filter((r) => r !== undefined))].slice(0, 20) : undefined;
  const share = (input.share && typeof input.share === "object" ? input.share : {}) as Record<string, unknown>;
  return {
    title, description: prose(input.description, 4000), starts_at: input.starts_at, ends_at: input.ends_at,
    ...(given(input.capacity) ? { capacity: input.capacity as number } : {}),
    ...(given(input.deadline) ? { deadline: input.deadline as string } : {}),
    ...(level.length ? { level } : {}),
    // Not answered stays absent. An empty list says nothing is needed.
    ...(requires ? { requires } : {}),
    subjects: subjectIds(service, input.subjects), languages: languageCodes(input.languages),
    ...(FORMATS.includes(input.format as Format) ? { format: input.format as Format } : {}),
    share: { seats: share.seats !== false, topics: share.topics !== false },
  };
}

export class Events {
  private readonly service: Service;
  constructor(service: Service) { this.service = service; }

  private timed(event: EventRecord): EventRecord { return { ...event, starts_ms: Date.parse(event.starts_at), ends_ms: Date.parse(event.ends_at) }; }

  async create(group: Group, input: Record<string, unknown>, id = newId("s")): Promise<EventRecord> {
    const event = this.timed({ ...readEvent(this.service, input), id, group: group.id, registered: 0, recordings: [], starts_ms: 0, ends_ms: 0 });
    if (!this.service.subjectsOf(group, event).length || !this.service.languagesOf(group, event).length) throw new HttpError(400, "Give the group or the session at least one subject and one language.", "勉強会か回に、分野と言語を1つ以上入れてください。");
    await this.service.store.put("event", id, event);
    this.service.changed(group);
    return event;
  }

  /** Changes a session while applications may be coming in, so it never writes back an old count. */
  async change(group: Group, id: string, edit: (event: EventRecord) => EventRecord): Promise<EventRecord> {
    const event = await this.service.store.transaction(async (tx) => {
      const current = await tx.get("event", id);
      if (!current || current.group !== group.id) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
      const next = this.timed(edit(current));
      tx.put("event", id, next);
      return next;
    });
    this.service.changed(group);
    return event;
  }

  update(group: Group, id: string, input: Record<string, unknown>) {
    const read = readEvent(this.service, input);
    return this.change(group, id, (current) => {
      if (read.capacity !== undefined && read.capacity < current.registered) throw new HttpError(409, `${current.registered} people have already applied, so the capacity cannot be lower.`, `すでに${current.registered}人が申し込んでいるので、定員をそれより少なくできません。`);
      const { id: _, group: owner, registered, recordings, covered_topics, minutesError } = current;
      return { ...read, id, group: owner, registered, recordings, ...(covered_topics ? { covered_topics } : {}), ...(minutesError ? { minutesError } : {}), starts_ms: 0, ends_ms: 0 };
    });
  }

  async get(group: Group, id: string): Promise<EventRecord> {
    const event = isId(id) ? await this.service.store.get("event", id) : undefined;
    if (!event || event.group !== group.id) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
    return event;
  }
  async of(group: Group): Promise<EventRecord[]> {
    return (await this.service.store.list("event", "group", group.id)).sort((a, b) => a.starts_ms - b.starts_ms);
  }

  /**
   * Applies for one person. The count, the capacity and the earlier application are read and
   * written in one transaction, so two people cannot take the last seat. The rule is the one
   * the page shows: only a session that is certainly open accepts an application.
   */
  async apply(group: Group, id: string, user: User, lang: "en" | "ja" = "en"): Promise<{ ok: true; application: string } | { ok: false; reason: string; judgement: Judgement }> {
    await this.get(group, id);
    const key = this.service.applicationId(id, user.id);
    const result = await this.service.store.transaction(async (tx) => {
      const event = await tx.get("event", id), earlier = await tx.get("application", key);
      if (!event) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
      const now = this.service.now();
      const judgement = judgeApplication(this.service.facts(group, event, false), !!earlier, { now, lang });
      if (judgement.status !== "entailed") return { ok: false as const, reason: refusal(judgement, lang), judgement };
      tx.put("application", key, { id: key, event: id, group: group.id, user: user.id, name: user.name, at: new Date(now).toISOString() });
      // Demo visitors take no seat, or a few test runs would fill the demo sessions for everyone after them.
      if (!user.demo) tx.put("event", id, { ...event, registered: event.registered + 1 });
      return { ok: true as const, application: key };
    });
    if (result.ok) this.service.changed(group);
    return result;
  }

  /** Deletes a session with its applications and minutes. The session goes first, so nobody can apply meanwhile. */
  async remove(group: Group, id: string): Promise<EventRecord> {
    const event = await this.get(group, id), { store } = this.service;
    if (group.demo) await this.service.saveGroup({ ...group, removedSessions: [...new Set([...(group.removedSessions || []), id])] });
    await store.delete("event", id);
    for (const a of await store.list("application", "event", id)) await store.delete("application", a.id);
    for (const n of await store.list("notice", "event", id)) await store.delete("notice", n.id);
    await store.delete("minutes", id);
    this.service.changed(group);
    return event;
  }

  /**
   * Keeps what the organizer wrote: the full text, the summary, the topics and who may read the summary.
   * A draft is the organizer's alone. Only once it is confirmed can others read it, and its topics are facts.
   */
  async saveMinutes(group: Group, id: string, input: Record<string, unknown>, status: Minutes["status"]): Promise<Minutes> {
    await this.get(group, id);
    const { store, subjects } = this.service, before = await store.get("minutes", id);
    if (before?.origin === "recording" && input.origin === "typed") throw new HttpError(409, "A draft from the recording has arrived meanwhile. Copy what you typed, and reload the page.", "その間に、録音からの下書きができました。入力した内容を控えてから、ページを読み込み直してください。");
    const transcript = typeof input.text === "string" ? textLines(prose(input.text, TEXT_MAX)) : before?.transcript || [];
    const summary = typeof input.summary === "string" ? prose(input.summary, 8000) : before?.summary || "", open = input.open === undefined ? !!before?.open : input.open === true;
    if (!summary && !transcript.length) throw new HttpError(400, "Write the minutes or the summary.", "議事録か要約を書いてください。");
    if (status === "confirmed" && open && !summary) throw new HttpError(400, "Write the summary that everyone can read.", "一般公開する要約を書いてください。");
    const found = [...(Array.isArray(input.found) ? placeTopics(subjects, input.found.filter((t) => t && typeof t === "object")) : []), ...(before?.topics || [])].filter((t, i, all) => all.findIndex((o) => (t.subject ? o.subject === t.subject : o.words === t.words)) === i).slice(0, 40);
    const topics = input.topics === undefined && before?.chosen ? before.chosen : subjectIds(this.service, input.topics);
    const minutes: Minutes = {
      event: id, group: group.id, status, origin: before?.origin || "typed", summary, transcript, ...(open ? { open } : {}),
      ...(status === "draft" ? { topics: found, chosen: topics } : { topics: topics.map((subject) => found.find((t) => t.subject === subject) || { words: subjects.label(subject), subject }) }),
    };
    await store.put("minutes", id, minutes);
    if (status === "confirmed" || before?.status === "confirmed") await this.change(group, id, (event) => {
      const { covered_topics: _, minutesError: __, ...rest } = event;
      return { ...rest, ...(status === "confirmed" && topics.length ? { covered_topics: topics } : {}) };
    });
    return minutes;
  }
}

const TEXT_MAX = 150_000;
/** The full text as lines. A time at the start of a line, such as 12:40, is kept as its time. */
export function textLines(text: string): Minutes["transcript"] {
  return text.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 4000).map((line) => {
    const [, at, rest] = /^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/.exec(line) || [];
    return at ? { at, text: rest } : { text: line };
  });
}
