import { isLanguage } from "../shared/facts.ts";
import { FORMATS, LEVELS, type EventFacts, type Format, type Level } from "../shared/types.ts";
import type { SubjectView } from "../shared/vocab.ts";
import type { EventRecord, Group } from "./records.ts";
import type { Service } from "./service.ts";

/** Stands for "any" in a search key, so a question that names only one axis has a key too. */
export const ANY = "*";
const PAST = "past:";
export const MAX_RESULTS = 3;
/** Read for one search at most. Level and format are checked on these. */
const READ = 200;

const pairs = (languages: string[], subjects: string[]) =>
  [...languages, ANY].flatMap((lang) => [...subjects, ANY].map((subject) => `${lang}|${subject}`));

/**
 * The search keys of a session: each language with each subject and every broader subject.
 * Topics a past session covered get keys of their own, so "a group that covered type guards"
 * can be found after the session ended.
 */
export function searchKeys(service: Service, group: Group, event: EventRecord): string[] {
  const languages = service.languagesOf(group, event).map((l) => l.toLowerCase());
  const keys = pairs(languages, service.subjects.withAncestors(service.subjectsOf(group, event)));
  const covered = event.share.topics ? service.subjects.withAncestors(event.covered_topics || []) : [];
  const past = covered.length ? pairs(languages, covered).filter((k) => !k.endsWith(`|${ANY}`)).map((k) => PAST + k) : [];
  return [...keys, ...past];
}

export interface SearchQuery {
  /** A subject id, or the visitor's words for it. */
  subject?: string;
  language?: string;
  level?: Level;
  format?: Format;
  from?: number;
  to?: number;
  /** Look for groups that already covered the subject, not for sessions to join. */
  covered?: boolean;
  lang?: string;
}
export interface Found {
  group: string;
  name: string;
  site: string;
  event: EventFacts;
}
export interface SearchResult {
  status: "found" | "widened" | "none" | "choose_subject";
  subject?: { id: string; name: string };
  /** What was asked for, when nothing matched it and the search used a broader subject. */
  widenedFrom?: { id: string; name: string };
  groups: Found[];
  /** How many groups matched, up to what one search reads. */
  total: number;
  /** Subjects to choose from: close names, or narrower ones when there are many groups. */
  choices?: SubjectView[];
}

export function readQuery(params: URLSearchParams): SearchQuery | string {
  const get = (name: string) => params.get(name)?.trim() || undefined;
  const query: SearchQuery = {};
  const subject = get("subject"), language = get("language"), level = get("level"), format = get("format");
  if (subject) query.subject = subject.slice(0, 80);
  if (language) { if (!isLanguage(language)) return "language must be a BCP 47 code such as en or ja."; query.language = language.toLowerCase(); }
  if (level) { if (!LEVELS.includes(level as Level)) return `level must be one of ${LEVELS.join(", ")}.`; query.level = level as Level; }
  if (format) { if (!FORMATS.includes(format as Format)) return `format must be one of ${FORMATS.join(", ")}.`; query.format = format as Format; }
  for (const name of ["from", "to"] as const) {
    const value = get(name);
    if (value === undefined) continue;
    const at = Date.parse(value);
    if (!Number.isFinite(at)) return `${name} must be a date and time.`;
    query[name] = at;
  }
  if (query.from !== undefined && query.to !== undefined && query.from > query.to) return "from must not be after to.";
  if (get("covered") === "true") query.covered = true;
  const lang = get("lang");
  if (lang && isLanguage(lang)) query.lang = lang;
  return query;
}

export async function search(service: Service, query: SearchQuery): Promise<SearchResult> {
  const { subjects, store } = service, now = service.now(), lang = query.lang || "en";
  const named = (id: string) => ({ id, name: subjects.label(id, lang) });
  let subject: string | undefined;
  if (query.subject) {
    const found = subjects.current(query.subject) ? { id: subjects.current(query.subject), candidates: [] } : subjects.lookup(query.subject, lang);
    // The model picks from these. It cannot make up a subject of its own.
    if (!found.id) return { status: "choose_subject", groups: [], total: 0, choices: found.candidates };
    subject = found.id;
  }
  if (query.covered && !subject) return { status: "choose_subject", groups: [], total: 0, choices: subjects.lookup("", lang).candidates };

  const run = async (id: string | undefined) => {
    const key = `${query.covered ? PAST : ""}${query.language || ANY}|${id || ANY}`;
    const events = await store.findEvents(query.covered
      ? { keys: [key], from: query.from ?? 0, to: Math.min(query.to ?? now, now), limit: READ }
      : { keys: [key], from: Math.max(query.from ?? now, now), ...(query.to === undefined ? {} : { to: query.to }), limit: READ });
    const byGroup = new Map<string, EventRecord[]>();
    for (const event of events) {
      // The store also returns sessions running now. Nobody can plan to join those.
      if (!query.covered && event.starts_ms <= now) continue;
      // A session with no level registered may still fit, so it stays and is judged undecided.
      if (query.level && event.level?.length && !event.level.includes(query.level)) continue;
      if (query.format && event.format !== query.format) continue;
      byGroup.set(event.group, [...(byGroup.get(event.group) || []), event]);
    }
    const sure = (e: EventRecord) => (query.level && !e.level?.length ? 1 : 0);
    const full = (e: EventRecord) => (e.capacity !== undefined && e.registered >= e.capacity ? 1 : 0);
    const closed = (e: EventRecord) => (e.deadline && Date.parse(e.deadline) < now ? 1 : 0);
    // Sessions the visitor can still join come first, then the soonest. For covered topics, the latest.
    const order = (a: EventRecord, b: EventRecord) => (query.covered ? b.starts_ms - a.starts_ms
      : closed(a) - closed(b) || full(a) - full(b) || sure(a) - sure(b) || a.starts_ms - b.starts_ms);
    return [...byGroup.values()].map((list) => list.sort(order)[0]).sort(order);
  };
  const pack = async (events: EventRecord[]): Promise<Found[]> => {
    const out: Found[] = [];
    for (const event of events) {
      const group = await service.group(event.group);
      if (group && out.length < MAX_RESULTS) out.push({ group: group.id, name: group.name, site: `${service.originOf(group)}/`, event: service.facts(group, event) });
    }
    return out;
  };

  const direct = await run(subject);
  if (direct.length) {
    const narrower = subject && direct.length > MAX_RESULTS ? subjects.narrower(subject).map((id) => subjects.view(id, lang)) : [];
    return { status: "found", ...(subject ? { subject: named(subject) } : {}), groups: await pack(direct), total: direct.length, ...(narrower.length ? { choices: narrower.slice(0, 12) } : {}) };
  }
  // Nothing there: go up one level at a time, and say so.
  let level = subject ? subjects.broader(subject) : [];
  const seen = new Set<string>();
  while (subject && level.length) {
    for (const wider of level) {
      if (seen.has(wider)) continue;
      seen.add(wider);
      const events = await run(wider);
      if (events.length) return { status: "widened", subject: named(wider), widenedFrom: named(subject), groups: await pack(events), total: events.length };
    }
    level = level.flatMap((id) => subjects.broader(id));
  }
  return { status: "none", ...(subject ? { subject: named(subject) } : {}), groups: [], total: 0 };
}
