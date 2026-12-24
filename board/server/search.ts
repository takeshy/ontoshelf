import { isFull, isLanguage } from "../../shared/facts.ts";
import { FORMATS, LEVELS, type EventFacts, type Format, type Level } from "../../shared/types.ts";
import type { Subjects, SubjectView } from "../../shared/vocab.ts";
import type { Board, Entry } from "./board.ts";

/** Stands for "any" in a search key, so a question that names only one axis has a key too. */
export const ANY = "*";
export const MAX_RESULTS = 12;
/** With more than this, the narrower subjects are offered too. */
const MANY = 3;

/** The search keys of a session or a gathering: each language with each subject and every broader subject. */
export function searchKeys(subjects: Subjects, facts: Pick<EventFacts, "languages" | "subjects">): Set<string> {
  const languages = (facts.languages || []).map((l) => l.toLowerCase()), all = subjects.withAncestors(facts.subjects || []);
  return new Set([...languages, ANY].flatMap((lang) => [...all, ANY].map((subject) => `${lang}|${subject}`)));
}

export interface SearchQuery {
  /** A subject id, or the visitor's words for it. */
  subject?: string;
  language?: string;
  level?: Level;
  format?: Format;
  from?: number;
  to?: number;
  lang?: string;
}
export interface Found {
  group: string;
  name: string;
  site: string;
  /** Nothing when the gathering fits but has no session planned. */
  event?: EventFacts;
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
  const lang = get("lang");
  if (lang && isLanguage(lang)) query.lang = lang;
  return query;
}

export function search(board: Board, query: SearchQuery, most = MAX_RESULTS): SearchResult {
  const { subjects } = board, now = board.now(), lang = query.lang || "en";
  const named = (id: string) => ({ id, name: subjects.label(id, lang) });
  let subject: string | undefined;
  if (query.subject) {
    const found = subjects.current(query.subject) ? { id: subjects.current(query.subject), candidates: [] } : subjects.lookup(query.subject, lang);
    // The model picks from these. It cannot make up a subject of its own.
    if (!found.id) return { status: "choose_subject", groups: [], total: 0, choices: found.candidates };
    subject = found.id;
  }

  const run = (id: string | undefined): Found[] => {
    const key = `${query.language || ANY}|${id || ANY}`;
    const bySite = new Map<string, Entry[]>();
    for (const entry of board.all()) {
      const { facts, starts } = entry;
      if (!entry.keys.has(key)) continue;
      // Only those that have not started: nobody can plan to join one that has.
      if (starts <= Math.max(now, (query.from ?? now) - 1)) continue;
      if (query.to !== undefined && starts > query.to) continue;
      // A session with no level registered may still fit, so it stays and is judged undecided.
      if (query.level && facts.level && !facts.level.includes(query.level)) continue;
      if (query.format && facts.format !== query.format) continue;
      bySite.set(entry.site.id, [...(bySite.get(entry.site.id) || []), entry]);
    }
    const sure = ({ facts }: Entry) => (query.level && !facts.level ? 1 : 0);
    const full = ({ facts }: Entry) => (isFull(facts) ? 1 : 0);
    const closed = ({ facts }: Entry) => (facts.deadline && Date.parse(facts.deadline) < now ? 1 : 0);
    // Sessions the visitor can still join come first, then the soonest.
    const order = (a: Entry, b: Entry) => closed(a) - closed(b) || full(a) - full(b) || sure(a) - sure(b) || a.starts - b.starts || a.id.localeCompare(b.id);
    const as = (site: Entry["site"], event?: EventFacts): Found => ({ group: site.id, name: site.name, site: `${site.origin}/`, ...(event ? { event } : {}) });
    // A gathering with nothing planned comes last, and only when no condition is about a session.
    const resting = query.from ?? query.to ?? query.level ?? query.format ? [] : [...board.resting()].filter((r) => r.keys.has(key)).map((r) => as(r.site)).sort((a, b) => a.name.localeCompare(b.name));
    return [...[...bySite.values()].map((list) => list.sort(order)[0]).sort(order).map((e) => as(e.site, e.facts)), ...resting];
  };

  const direct = run(subject);
  if (direct.length) {
    const narrower = subject && direct.length > MANY ? subjects.narrower(subject).map((id) => subjects.view(id, lang)) : [];
    return { status: "found", ...(subject ? { subject: named(subject) } : {}), groups: direct.slice(0, most), total: direct.length, ...(narrower.length ? { choices: narrower.slice(0, 12) } : {}) };
  }
  // Nothing there: go up one level at a time, and say so.
  let level = subject ? subjects.broader(subject) : [];
  const seen = new Set<string>();
  while (subject && level.length) {
    for (const wider of level) {
      if (seen.has(wider)) continue;
      seen.add(wider);
      const events = run(wider);
      if (events.length) return { status: "widened", subject: named(wider), widenedFrom: named(subject), groups: events.slice(0, most), total: events.length };
    }
    level = level.flatMap((id) => subjects.broader(id));
  }
  return { status: "none", ...(subject ? { subject: named(subject) } : {}), groups: [], total: 0 };
}

/** The list a person sees on the start page: by subject, or by a word in the name of a group or a session. */
export function browse(board: Board, words: string, language: string | undefined, lang: string, most = MAX_RESULTS): SearchResult {
  const base = { lang, ...(language ? { language } : {}) }, result = search(board, { ...base, ...(words ? { subject: words } : {}) }, most);
  // Without words it is the list of what can be joined, so a gathering with nothing planned is left out.
  if (!words) { const groups = result.groups.filter((g) => g.event); return { ...result, groups, total: groups.length }; }
  if (result.status === "found") return result;
  const part = words.toLowerCase(), all = search(board, base, Infinity).groups;
  const named = new Set(all.filter((g) => g.name.toLowerCase().includes(part)).map((g) => g.group)), now = board.now();
  const titled = [...board.all()].filter((e) => e.starts > now && (!language || e.keys.has(`${language}|${ANY}`)) && !named.has(e.site.id) && e.facts.title?.toLowerCase().includes(part)).sort((a, b) => a.starts - b.starts);
  const groups = new Map(titled.reverse().map((e): [string, Found] => [e.site.id, { group: e.site.id, name: e.site.name, site: `${e.site.origin}/`, event: e.facts }]));
  const found = [...all.filter((g) => named.has(g.group)), ...groups.values()];
  return found.length ? { status: "found", groups: found.slice(0, most), total: found.length } : result;
}
/** The languages of the sessions to come, for the start page's menu. */
export const languagesHeld = (board: Board) => [...new Set([...board.all()].filter((e) => e.starts > board.now()).flatMap((e) => (e.facts.languages || []).map((l) => l.toLowerCase())))].sort();
