import type { Board, Entry } from "./board.ts";
import { ANY, PAST } from "./search.ts";

export const PAGE = 50;
/** The lists a session is in: by language and subject, not the keys only the search uses. */
const listsOf = (entry: Entry) => [...entry.keys].filter((key) => !key.includes(ANY) && !key.startsWith(PAST));

/**
 * The files any agent can read without a key or a sign-in: /llms.txt, one file per subject and
 * one list of coming sessions per language and subject. They are written when a site was read or
 * a session ended, and only the lists its sessions are in are written again.
 */
export class Catalog {
  private readonly board: Board;
  /** The coming sessions of each site. */
  private readonly sites = new Map<string, Entry[]>();
  /** The pages of each list, by "en|programming". */
  private readonly pages = new Map<string, string[]>();
  private readonly counts = new Map<string, number>();
  constructor(board: Board) { this.board = board; }

  private get base() { return this.board.config.origin; }
  private vocabUrl(id: string) { return `${this.base}/vocab/${id}.json`; }
  private listUrl(key: string, page = 1) {
    const [lang, subject] = key.split("|");
    return `${this.base}/catalog/${lang}/${subject}${page > 1 ? `/${page}` : ""}.json`;
  }

  /** Replaces the sessions of one site. */
  set(site: string, entries: Entry[]) {
    const now = this.board.now(), next = entries.filter((e) => e.ends > now), changed = new Set([...(this.sites.get(site) || []), ...next].flatMap(listsOf));
    if (next.length) this.sites.set(site, next); else this.sites.delete(site);
    this.write(changed);
  }
  /** Takes out sessions that ended. */
  sweep() {
    const now = this.board.now();
    for (const [site, entries] of this.sites) if (entries.some((e) => e.ends <= now)) this.set(site, entries);
  }

  private write(keys: Set<string>) {
    const written_at = new Date(this.board.now()).toISOString();
    for (const key of keys) {
      const list = [...this.sites.values()].flat().filter((e) => e.keys.has(key)).sort((a, b) => a.starts - b.starts || a.id.localeCompare(b.id));
      if (!list.length) { this.pages.delete(key); this.counts.delete(key); continue; }
      const [language, subject] = key.split("|");
      const count = Math.ceil(list.length / PAGE);
      this.counts.set(key, list.length);
      this.pages.set(key, Array.from({ length: count }, (_, i) => JSON.stringify({
        language, subject, name: this.board.subjects.label(subject), written_at, total: list.length,
        note: "Seat counts are from read_at. Open source for the current ones and to apply.",
        about_subject: this.vocabUrl(subject),
        events: list.slice(i * PAGE, (i + 1) * PAGE).map(({ site, readAt, facts: { covered_topics: _, ...facts } }) => ({ group: site.name, read_at: new Date(readAt).toISOString(), ...facts })),
        ...(i + 1 < count ? { next: this.listUrl(key, i + 2) } : {}),
      }, null, 1)));
    }
  }

  list(language: string, subject: string, page = 1): string | undefined { return this.pages.get(`${language}|${subject}`)?.[page - 1]; }

  subject(raw: string): string | undefined {
    const { subjects } = this.board;
    if (!subjects.has(raw)) return undefined;
    const id = subjects.current(raw)!, data = subjects.data.find((s) => s.id === id)!;
    const link = (other: string) => ({ id: other, name: subjects.label(other), url: this.vocabUrl(other) });
    return JSON.stringify({
      id, ...(id === raw ? {} : { replaces: raw }),
      names: data.names, other_names: data.alt || {},
      ...(data.wikidata ? { wikidata: `https://www.wikidata.org/wiki/${data.wikidata}` } : {}),
      broader: subjects.broader(id).map(link), narrower: subjects.narrower(id).map(link), related: subjects.related(id).map(link),
      catalogs: [...this.counts].filter(([key]) => key.endsWith(`|${id}`)).sort()
        .map(([key, events]) => ({ language: key.split("|")[0], events, url: this.listUrl(key) })),
    }, null, 1);
  }

  llms(): string {
    const { subjects } = this.board;
    return `# OntoShelf

> Online gatherings on any subject, such as study groups and seminars, each with its own site and assistant. This file and the files it links to are public: no key, no sign-in.

How to find a session to join:

1. Open the closest subject below. Its "narrower" links lead to finer subjects, and its names are given in several languages.
2. Its "catalogs" link to the coming sessions held in each language, soonest first. A catalog also lists sessions on narrower subjects. When it has a "next" link, more follow there.
3. Give the person the session's "source" link. It is the page to read and to apply on.

What to know:

- Times are ISO 8601 with an offset. Languages are BCP 47 codes. A missing field means the organizer has not registered it.
- Each gathering runs its own site. Seat counts are from read_at, when that site was read. The session's own page has the current ones.
- Nobody can apply through these files. The person opens the session's page, signs in and confirms there.

## Subjects

${subjects.roots.map((id) => `- [${subjects.label(id)}](${this.vocabUrl(id)}): ${subjects.narrower(id).map((n) => subjects.label(n)).join(", ")}`).join("\n")}
`;
  }
}
