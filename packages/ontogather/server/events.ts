import { CAPACITY_MAX, isId, isLanguage, isMoment, ITEM_MAX, plainLine, TITLE_MAX } from "../../../shared/facts.ts";
import { judgeApplication, refusal, type Judgement } from "../../../shared/judge.ts";
import { FORMATS, LEVELS, type Format, type Level } from "../../../shared/types.ts";
import { HttpError } from "../../../shared/server/http.ts";
import type { Application, EventRecord, Group, Mail, Minutes, User } from "../../../shared/server/records.ts";
import { userId } from "../../../shared/server/auth.ts";
import { newId } from "../../../shared/server/ids.ts";
import { readCover } from "./files.ts";
import { letter, type Occasion } from "./mail.ts";
import { placeTopics } from "./openai.ts";
import type { Service } from "./service.ts";
import type { Tx } from "../../../shared/server/store.ts";

const PRESENTERS_MAX = 20;
/** Places for presenters that nobody holds, neither by name nor by an application. */
export const openPlaces = (event: EventRecord) => Math.max(0, (event.presenters || 0) - holders(event).size);
const holders = (event: EventRecord) => new Set([...(event.speakers || []), ...(event.invited || []).map((email) => `${event.id}_${userId(email)}`)]);
export const isInvited = (event: EventRecord, user: User) => !!event.invited?.some((email) => userId(email) === user.id);

export interface Joining { lang?: "en" | "ja"; wait?: boolean; comment?: unknown; presenter?: boolean; talk?: unknown; shown?: boolean }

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

type EventInput = Omit<EventRecord, "id" | "group" | "registered" | "waiting" | "speakers" | "removed" | "recordings" | "starts_ms" | "ends_ms" | "covered_topics">;
async function readEvent(service: Service, group: Group, input: Record<string, unknown>): Promise<EventInput> {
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
  const presenters = given(input.presenters) ? input.presenters as number : 0;
  if (!Number.isSafeInteger(presenters) || presenters < 0 || presenters > PRESENTERS_MAX) throw new HttpError(400, `The number of presenters must be between 0 and ${PRESENTERS_MAX}.`, `発表者の人数は、0〜${PRESENTERS_MAX}で入力してください。`);
  const invited = Array.isArray(input.invited) ? [...new Set(input.invited.map((e) => String(e).trim().toLowerCase()).filter(Boolean))] : [];
  const wrong = invited.find((e) => e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (wrong) throw new HttpError(400, `This is not an email address: ${wrong.slice(0, 80)}`, `メールアドレスではありません：${wrong.slice(0, 80)}`);
  if (invited.length > presenters) throw new HttpError(400, "There are more presenters than places for them.", "発表者のメールアドレスが、発表者の人数より多くなっています。");
  const share = (input.share && typeof input.share === "object" ? input.share : {}) as Record<string, unknown>;
  return {
    ...(input.cover !== undefined ? { cover: await readCover(service, group, input.cover) } : {}),
    title, description: prose(input.description, 10_000), starts_at: input.starts_at, ends_at: input.ends_at,
    ...(given(input.capacity) ? { capacity: input.capacity as number } : {}),
    ...(given(input.deadline) ? { deadline: input.deadline as string } : {}),
    ...(level.length ? { level } : {}),
    // Not answered stays absent. An empty list says nothing is needed.
    ...(requires ? { requires } : {}),
    subjects: subjectIds(service, input.subjects), languages: languageCodes(input.languages),
    ...(FORMATS.includes(input.format as Format) ? { format: input.format as Format } : {}),
    ...(input.waitingList === false ? { noWaiting: true } : {}), ...(input.openMembers === true ? { openMembers: true } : {}), ...(presenters ? { presenters } : {}), ...(invited.length ? { invited } : {}),
    share: { seats: share.seats !== false, topics: share.topics !== false },
  };
}

export class Events {
  private readonly service: Service;
  constructor(service: Service) { this.service = service; }

  /** The letter for one person, or none: this server sends no mail, or the person left no address. */
  private letters(occasion: Occasion, group: Group, event: EventRecord, to: { email?: string; lang?: "en" | "ja" }[]): Mail[] {
    return this.service.config.mail ? to.flatMap(({ email, lang }) => (email ? [letter(this.service, occasion, group, event, { email, ...(lang ? { lang } : {}) })] : [])) : [];
  }
  private async post(letters: Mail[]) { for (const mail of letters) await this.service.store.put("mail", mail.id, mail); }
  /** Writes to presenters the organizer has just named. A demo visitor's group writes to nobody: its organizer is unknown. */
  private invite(group: Group, event: EventRecord, before: string[], lang: "en" | "ja") {
    return this.post(group.byVisitor || event.starts_ms <= this.service.now() ? [] : this.letters("invited", group, event, (event.invited || []).filter((email) => !before.includes(email)).map((email) => ({ email, lang }))));
  }
  /** Writes to everyone who applied to a session that is not over yet. */
  async tellAll(group: Group, event: EventRecord, occasion: Occasion) {
    if (this.service.config.mail && event.ends_ms > this.service.now()) await this.post(this.letters(occasion, group, event, await this.service.store.list("application", "event", event.id)));
  }

  private timed(event: EventRecord): EventRecord { return { ...event, starts_ms: Date.parse(event.starts_at), ends_ms: Date.parse(event.ends_at) }; }

  async create(group: Group, input: Record<string, unknown>, id = newId("s"), lang: "en" | "ja" = "en"): Promise<EventRecord> {
    const event = this.timed({ ...await readEvent(this.service, group, input), id, group: group.id, registered: 0, recordings: [], starts_ms: 0, ends_ms: 0 });
    if (!this.service.subjectsOf(group, event).length || !this.service.languagesOf(group, event).length) throw new HttpError(400, "Give the gathering or the session at least one subject and one language.", "コミュニティか回に、分野と言語を1つ以上入れてください。");
    await this.service.store.put("event", id, event);
    await this.invite(group, event, [], lang);
    this.service.changed(group);
    return event;
  }

  /** Stores a session, after giving its free seats to those who wait, in their order. Everything else must be read before. */
  private async seat(tx: Tx, group: Group, event: EventRecord, writes: () => void = () => {}): Promise<EventRecord> {
    const { waiting: line = [], ...rest } = event, seated: Application[] = [];
    let { registered } = event;
    if (this.service.now() < event.ends_ms) while (line.length && event.capacity !== undefined && registered < event.capacity) {
      const first = await tx.get("application", line[0]);
      line.shift();
      if (!first) continue;
      seated.push(first);
      if (!first.demo) registered += 1;
    }
    const next: EventRecord = { ...rest, registered, ...(line.length ? { waiting: line } : {}) };
    writes();
    tx.put("event", event.id, next);
    for (const { waiting: _, ...application } of seated) tx.put("application", application.id, application);
    for (const mail of this.letters("moved_up", group, next, seated)) tx.put("mail", mail.id, mail);
    return next;
  }

  /** Changes a session while applications may be coming in, so it never writes back an old count. */
  async change(group: Group, id: string, edit: (event: EventRecord) => EventRecord): Promise<EventRecord> {
    const event = await this.service.store.transaction(async (tx) => {
      const current = await tx.get("event", id);
      if (!current || current.group !== group.id) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
      return this.seat(tx, group, this.timed(edit(current)));
    });
    this.service.changed(group);
    return event;
  }

  async update(group: Group, id: string, input: Record<string, unknown>, lang: "en" | "ja" = "en"): Promise<EventRecord> {
    const read = await readEvent(this.service, group, input);
    let before: EventRecord | undefined;
    const event = await this.change(group, id, (current) => {
      before = current;
      if (read.capacity !== undefined && read.capacity < current.registered) throw new HttpError(409, `${current.registered} people have already applied, so the capacity cannot be lower.`, `すでに${current.registered}人が申し込んでいるので、定員をそれより少なくできません。`);
      const { id: _, group: owner, registered, waiting, speakers, removed, recordings, covered_topics, minutesError } = current;
      const places = holders({ ...current, invited: read.invited }).size;
      if (places > (read.presenters || 0)) throw new HttpError(409, `${places} presenters are already named or have applied, so there cannot be fewer places.`, `発表者がすでに${places}人いるので、発表者の人数をそれより少なくできません。`);
      return { ...(current.cover !== undefined ? { cover: current.cover } : {}), ...read, ...(speakers ? { speakers } : {}), ...(removed ? { removed } : {}), id, group: owner, registered, ...(waiting ? { waiting } : {}), recordings, ...(covered_topics ? { covered_topics } : {}), ...(minutesError ? { minutesError } : {}), starts_ms: 0, ends_ms: 0 };
    });
    if (before!.starts_ms !== event.starts_ms || before!.ends_ms !== event.ends_ms) await this.tellAll(group, event, "changed");
    await this.invite(group, event, before!.invited || [], lang);
    return event;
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
   * the page shows: only a session that is certainly open accepts an application. When it is full
   * and nothing else stands in the way, `wait` puts the visitor at the end of the waiting list.
   */
  async apply(group: Group, id: string, user: User, { lang = "en", wait = false, comment, presenter = false, talk, shown = false }: Joining = {}): Promise<{ ok: true; application: string; place?: number } | { ok: false; reason: string; full: boolean; judgement: Judgement }> {
    await this.get(group, id);
    const key = this.service.applicationId(id, user.id), words = prose(comment, 140).replace(/\s+/g, " "), about = presenter ? prose(talk, 1000) : "";
    if (presenter && !about) throw new HttpError(400, "Write what you will talk about.", "発表の内容を書いてください。");
    // Demo visitors take no place of the demo groups, or a few test runs would fill them for everyone after.
    const guest = !!user.demo && !group.byVisitor;
    const result = await this.service.store.transaction(async (tx) => {
      const found = await tx.get("event", id), earlier = await tx.get("application", key);
      if (!found) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
      const { removed, ...rest } = found, left = removed?.filter((a) => a !== key), event: EventRecord = { ...rest, ...(left?.length ? { removed: left } : {}) };
      const now = this.service.now();
      const places = { available: openPlaces(event) > 0, invited: isInvited(event, user), presenting: !!earlier?.talk };
      const judgement = judgeApplication(this.service.facts(group, event, false), !!earlier, { now, lang, presenter: places });
      const full = judgement.waiting === "entailed", application: Application = { id: key, event: id, group: group.id, user: user.id, name: user.name, at: new Date(now).toISOString(), ...(guest ? { demo: true } : {}), ...(words ? { comment: words } : {}), ...(event.openMembers && shown ? { shown: true } : {}), ...(this.service.config.mail && !user.demo ? { email: user.email, lang } : {}) };
      if (presenter) {
        if (judgement.presenter !== "entailed") {
          if (places.presenting) throw new HttpError(409, "You are a presenter of this session already.", "すでに発表者として申し込み済みです。");
          if (now >= event.starts_ms) throw new HttpError(409, "This session has started.", "この回は始まっています。", "started");
          if (!places.invited && !places.available) throw new HttpError(409, "No place for a presenter is left.", "発表者の枠は埋まっています。", "no_place");
          throw new HttpError(409, "Applications are closed.", "申し込みは締め切られています。");
        }
        return this.present(tx, group, event, { ...application, talk: about }, earlier);
      }
      if (full && wait) {
        const waiting = [...(event.waiting || []), key];
        tx.put("application", key, { ...application, waiting: true });
        tx.put("event", id, { ...event, waiting });
        return { ok: true as const, application: key, place: waiting.length };
      }
      if (judgement.status !== "entailed") return { ok: false as const, full, reason: refusal(judgement, lang) + (full ? (lang === "ja" ? "キャンセル待ちに申し込めます。" : " You can join the waiting list.") : ""), judgement };
      tx.put("application", key, application);
      for (const mail of this.letters("applied", group, event, [application])) tx.put("mail", mail.id, mail);
      tx.put("event", id, { ...event, registered: event.registered + (guest ? 0 : 1) });
      return { ok: true as const, application: key };
    });
    return result;
  }

  /** Gives a presenter's place. Someone who applied before changes over, and their seat becomes free. */
  private async present(tx: Tx, group: Group, event: EventRecord, application: Application, earlier: Application | undefined) {
    const waiting = event.waiting?.filter((a) => a !== application.id), registered = Math.max(0, event.registered - (earlier && !earlier.waiting && !earlier.demo ? 1 : 0));
    await this.seat(tx, group, { ...event, registered, ...(waiting ? { waiting } : {}), ...(application.demo ? {} : { speakers: [...(event.speakers || []), application.id] }) }, () => {
      tx.put("application", application.id, application);
      for (const mail of this.letters("presenting", group, event, [application])) tx.put("mail", mail.id, mail);
    });
    return { ok: true as const, application: application.id };
  }

  /** Takes one person's application back. The seat goes to the first in line, or becomes free. It is open until the start, also after the deadline. */
  async cancel(group: Group, id: string, user: User): Promise<void> {
    await this.leave(group, id, this.service.applicationId(id, user.id));
  }

  /** The organizer cancels someone's application, or takes back the place of a presenter who has not answered yet. */
  async dismiss(group: Group, id: string, application: unknown): Promise<void> {
    if (typeof application !== "string" || !/^[\w-]{1,120}$/.test(application)) throw new HttpError(400, "Say whose application it is.", "だれの申し込みかを指定してください。");
    await this.leave(group, id, application, true);
  }

  private async leave(group: Group, id: string, key: string, byOrganizer = false): Promise<void> {
    await this.get(group, id);
    await this.service.store.transaction(async (tx) => {
      const event = await tx.get("event", id), application = await tx.get("application", key);
      if (!event) throw new HttpError(404, "There is no such session.", "この回は見つかりません。");
      if (byOrganizer ? application?.event !== id : !application) throw byOrganizer ? new HttpError(404, "There is no such application.", "この申し込みは見つかりません。") : new HttpError(409, "You have not applied to this session.", "この回には申し込んでいません。", "not_applied");
      if (this.service.now() >= (byOrganizer ? event.ends_ms : event.starts_ms)) throw new HttpError(409, byOrganizer ? "This session is over." : "This session has started, so the application cannot be cancelled.", byOrganizer ? "この回は終わりました。" : "この回は始まっているので、申し込みを取り消せません。", "started");
      const { invited, speakers, removed, waiting, ...rest } = event, others = <T>(list: T[] | undefined, keep: (item: T) => boolean) => { const kept = list?.filter(keep); return kept?.length ? kept : undefined; };
      const now = JSON.parse(JSON.stringify({
        // A presenter's place becomes open to anyone, also when the organizer had named the person.
        invited: application?.talk ? others(invited, (email) => `${id}_${userId(email)}` !== key) : invited, speakers: others(speakers, (a) => a !== key),
        waiting: others(waiting, (a) => a !== key), removed: byOrganizer ? [...(removed || []).filter((a) => a !== key), key].slice(-200) : removed,
      })) as Partial<EventRecord>;
      // Only people with a seat of the capacity free one.
      const registered = Math.max(0, event.registered - (application!.demo || application!.waiting || application!.talk ? 0 : 1));
      await this.seat(tx, group, { ...rest, ...now, registered }, () => {
        tx.delete("application", key);
        if (byOrganizer) for (const mail of this.letters("cancelled", group, event, [application!])) tx.put("mail", mail.id, mail);
      });
    });
  }

  /** What a session's page shows about people. Names and comments are there only if the organizer opened the list and the person knew. */
  async people(group: Group, id: string, user: User | undefined) {
    const event = await this.get(group, id), all = (await this.service.store.list("application", "event", id)).filter((a) => !a.waiting).sort((a, b) => a.at.localeCompare(b.at));
    const mine = user && (await this.service.application(id, user)), seen = all.filter((a) => !a.demo || a.id === mine?.id), named = (a: Application) => !!event.openMembers && !!a.shown;
    return {
      open_members: !!event.openMembers, presenters: event.presenters || 0, open_places: openPlaces(event),
      talks: seen.filter((a) => a.talk).map((a) => ({ talk: a.talk, ...(named(a) ? { name: a.name, ...(a.comment ? { comment: a.comment } : {}) } : {}) })),
      members: seen.filter((a) => !a.talk && named(a)).map((a) => ({ name: a.name, ...(a.comment ? { comment: a.comment } : {}) })),
      ...(user ? { mine: { ...(mine?.talk ? { talk: mine.talk } : {}), ...(mine?.comment ? { comment: mine.comment } : {}), invited: isInvited(event, user), removed: !mine && !!event.removed?.includes(this.service.applicationId(id, user.id)) } } : {}),
    };
  }

  /** Deletes a session with its applications and minutes. The session goes first, so nobody can apply meanwhile. */
  async remove(group: Group, id: string): Promise<EventRecord> {
    const event = await this.get(group, id), { store } = this.service;
    if (group.demo) await this.service.saveGroup({ ...group, removedSessions: [...new Set([...(group.removedSessions || []), id])] });
    await store.delete("event", id);
    await this.tellAll(group, event, "deleted");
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
