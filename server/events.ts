import { CAPACITY_MAX, isId, isLanguage, isMoment, ITEM_MAX, plainLine, TITLE_MAX } from "../shared/facts.ts";
import { judgeApplication, type Judgement } from "../shared/judge.ts";
import { FORMATS, LEVELS, type Format, type Level } from "../shared/types.ts";
import type { Catalog } from "./catalog.ts";
import { HttpError } from "./http.ts";
import type { EventRecord, Group, Minutes, User } from "./records.ts";
import { searchKeys } from "./search.ts";
import { newId, type Service } from "./service.ts";
import { LONGEST_EVENT_MS } from "./store.ts";

export function prose(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]|\p{Cf}/gu, "").trim().slice(0, max);
}
export function subjectIds(service: Service, value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((id) => {
    const current = typeof id === "string" ? service.subjects.current(id) : undefined;
    if (!current) throw new HttpError(400, `Unknown subject: ${String(id).slice(0, 64)}`);
    return current;
  }))].slice(0, 10);
}
export function languageCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  if (!value.every(isLanguage)) throw new HttpError(400, "Languages must be codes such as en or ja.");
  return [...new Set(value)].slice(0, 5);
}

type EventInput = Omit<EventRecord, "id" | "group" | "registered" | "recordings" | "starts_ms" | "ends_ms" | "search_keys" | "covered_topics">;
function readEvent(service: Service, input: Record<string, unknown>): EventInput {
  const title = plainLine(input.title, TITLE_MAX);
  if (!title) throw new HttpError(400, "Give the session a title.");
  if (!isMoment(input.starts_at) || !isMoment(input.ends_at)) throw new HttpError(400, "Give the start and end with a time zone.");
  const length = Date.parse(input.ends_at) - Date.parse(input.starts_at);
  if (length <= 0) throw new HttpError(400, "The session must end after it starts.");
  if (length > LONGEST_EVENT_MS) throw new HttpError(400, "A session can last 24 hours at most.");
  const given = (value: unknown) => value !== undefined && value !== null && value !== "";
  if (given(input.capacity) && (!Number.isSafeInteger(input.capacity) || (input.capacity as number) < 1 || (input.capacity as number) > CAPACITY_MAX)) throw new HttpError(400, "Capacity must be a whole number from 1.");
  if (given(input.deadline) && !isMoment(input.deadline)) throw new HttpError(400, "The deadline needs a date, a time and a time zone.");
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
  private readonly catalog: Catalog;
  constructor(service: Service, catalog: Catalog) { this.service = service; this.catalog = catalog; }

  private indexed(group: Group, event: EventRecord): EventRecord {
    const next = { ...event, starts_ms: Date.parse(event.starts_at), ends_ms: Date.parse(event.ends_at) };
    return { ...next, search_keys: searchKeys(this.service, group, next) };
  }

  async create(group: Group, input: Record<string, unknown>, id = newId("s")): Promise<EventRecord> {
    const event = this.indexed(group, { ...readEvent(this.service, input), id, group: group.id, registered: 0, recordings: [], starts_ms: 0, ends_ms: 0, search_keys: [] });
    if (!event.search_keys.some((k) => !k.includes("*"))) throw new HttpError(400, "Give the group or the session at least one subject and one language.");
    await this.service.store.put("event", id, event);
    await this.catalog.set(event);
    return event;
  }

  /** Changes a session while applications may be coming in, so it never writes back an old count. */
  async change(group: Group, id: string, edit: (event: EventRecord) => EventRecord): Promise<EventRecord> {
    const event = await this.service.store.transaction(async (tx) => {
      const current = await tx.get("event", id);
      if (!current || current.group !== group.id) throw new HttpError(404, "There is no such session.");
      const next = this.indexed(group, edit(current));
      tx.put("event", id, next);
      return next;
    });
    await this.catalog.set(event);
    return event;
  }

  update(group: Group, id: string, input: Record<string, unknown>) {
    const read = readEvent(this.service, input);
    return this.change(group, id, (current) => {
      if (read.capacity !== undefined && read.capacity < current.registered) throw new HttpError(409, `${current.registered} people have already applied, so the capacity cannot be lower.`);
      const { id: _, group: owner, registered, recordings, covered_topics, minutesError } = current;
      return { ...read, id, group: owner, registered, recordings, ...(covered_topics ? { covered_topics } : {}), ...(minutesError ? { minutesError } : {}), starts_ms: 0, ends_ms: 0, search_keys: [] };
    });
  }

  /** Writes search keys again, after the vocabulary or the group's own subjects changed. */
  async reindex(group?: Group) {
    const events = group ? await this.service.store.list("event", "group", group.id) : await this.service.store.list("event");
    for (const event of events) {
      const owner = group || (await this.service.group(event.group));
      if (owner) await this.change(owner, event.id, (e) => e);
    }
  }

  async get(group: Group, id: string): Promise<EventRecord> {
    const event = isId(id) ? await this.service.store.get("event", id) : undefined;
    if (!event || event.group !== group.id) throw new HttpError(404, "There is no such session.");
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
    let saved: EventRecord | undefined;
    const result = await this.service.store.transaction(async (tx) => {
      saved = undefined;
      const event = await tx.get("event", id), earlier = await tx.get("application", key);
      if (!event) throw new HttpError(404, "There is no such session.");
      const now = this.service.now();
      const judgement = judgeApplication(this.service.facts(group, event, false), !!earlier, { now, lang });
      if (judgement.status !== "entailed") return { ok: false as const, reason: refusal(judgement, lang), judgement };
      saved = { ...event, registered: event.registered + 1 };
      tx.put("application", key, { id: key, event: id, group: group.id, user: user.id, name: user.name, at: new Date(now).toISOString() });
      tx.put("event", id, saved);
      return { ok: true as const, application: key };
    });
    if (saved) await this.catalog.set(saved);
    return result;
  }

  /** What the organizer checked. Only now do the topics become facts. */
  async confirmMinutes(group: Group, id: string, input: Record<string, unknown>): Promise<Minutes> {
    const draft = await this.service.store.get("minutes", id);
    if (!draft || draft.group !== group.id) throw new HttpError(404, "There is no draft for this session.");
    const topics = subjectIds(this.service, input.topics);
    const summary = prose(input.summary, 8000) || draft.summary;
    const minutes: Minutes = {
      ...draft, status: "confirmed", summary,
      topics: topics.map((subject) => draft.topics.find((t) => t.subject === subject) || { words: this.service.subjects.label(subject), subject }),
    };
    await this.service.store.put("minutes", id, minutes);
    await this.change(group, id, (event) => {
      const { covered_topics: _, minutesError: __, ...rest } = event;
      return { ...rest, ...(topics.length ? { covered_topics: topics } : {}) };
    });
    return minutes;
  }
}

export function refusal(judgement: Judgement, lang: "en" | "ja"): string {
  const say = (en: string, ja: string) => (lang === "ja" ? ja : en);
  const reasons = judgement.conditions.filter((c) => c.status === "refuted").map((c) =>
    c.key === "seats" ? say("No seats are left.", "満席です。")
    : c.key === "deadline" ? say("The deadline has passed.", "締め切りを過ぎています。")
    : say("You have already applied to this session.", "この回には申し込み済みです。"));
  if (reasons.length) return reasons.join(" ");
  const missing = judgement.conditions.filter((c) => c.status === "unknown").map((c) => (c.key === "seats" ? say("the capacity", "定員") : say("the deadline", "締め切り")));
  return say(`The organizer has not registered ${missing.join(" or ")} yet, so applications are not open.`, `主催が${missing.join("と")}をまだ登録していないので、申し込めません。`);
}
