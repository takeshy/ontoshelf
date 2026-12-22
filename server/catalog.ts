import type { EventFacts } from "../shared/types.ts";
import type { EventRecord } from "./records.ts";
import { ANY } from "./search.ts";
import type { Service } from "./service.ts";

export const PAGE = 50;
interface Entry { id: string; group: string; starts: number; ends: number; keys: string[]; facts: EventFacts }

/**
 * The files any agent can read without a key or a sign-in: /llms.txt, one file per subject and
 * one list of coming sessions per language and subject. They are written when a session is
 * registered, changes or ends, and only the lists that session is in are written again.
 */
export class Catalog {
  private readonly service: Service;
  private readonly entries = new Map<string, Entry>();
  /** The pages of each list, by "en|programming". */
  private readonly pages = new Map<string, string[]>();
  private readonly counts = new Map<string, number>();
  constructor(service: Service) { this.service = service; }

  private get base() { return this.service.config.appOrigin; }
  private vocabUrl(id: string) { return `${this.base}/vocab/${id}.json`; }
  private listUrl(key: string, page = 1) {
    const [lang, subject] = key.split("|");
    return `${this.base}/catalog/${lang}/${subject}${page > 1 ? `/${page}` : ""}.json`;
  }

  async rebuild() {
    this.entries.clear(); this.pages.clear(); this.counts.clear();
    const events = await this.service.store.findEvents({ keys: [`${ANY}|${ANY}`], from: this.service.now(), limit: 100_000 });
    for (const event of events) await this.set(event, false);
    this.write(new Set([...this.entries.values()].flatMap((e) => e.keys)));
  }

  /** Call after a session was registered or changed. */
  async set(event: EventRecord, write = true) {
    const changed = new Set(this.entries.get(event.id)?.keys || []);
    this.entries.delete(event.id);
    const group = await this.service.group(event.group);
    if (group && event.ends_ms > this.service.now()) {
      const keys = event.search_keys.filter((key) => !key.includes(ANY) && !key.startsWith("past:"));
      const { covered_topics: _, ...facts } = this.service.facts(group, event);
      this.entries.set(event.id, { id: event.id, group: group.name, starts: event.starts_ms, ends: event.ends_ms, keys, facts });
      for (const key of keys) changed.add(key);
    }
    if (write) this.write(changed);
    return changed;
  }
  /** Takes out sessions that ended. */
  sweep() {
    const now = this.service.now(), changed = new Set<string>();
    for (const [id, entry] of this.entries) if (entry.ends <= now) { this.entries.delete(id); for (const key of entry.keys) changed.add(key); }
    this.write(changed);
    return changed;
  }

  private write(keys: Set<string>) {
    const written_at = new Date(this.service.now()).toISOString();
    for (const key of keys) {
      const list = [...this.entries.values()].filter((e) => e.keys.includes(key)).sort((a, b) => a.starts - b.starts || a.id.localeCompare(b.id));
      if (!list.length) { this.pages.delete(key); this.counts.delete(key); continue; }
      const [language, subject] = key.split("|");
      const count = Math.ceil(list.length / PAGE);
      this.counts.set(key, list.length);
      this.pages.set(key, Array.from({ length: count }, (_, i) => JSON.stringify({
        language, subject, name: this.service.subjects.label(subject), written_at, total: list.length,
        note: "Seat counts are from written_at. Open source for the current ones and to apply.",
        about_subject: this.vocabUrl(subject),
        events: list.slice(i * PAGE, (i + 1) * PAGE).map((e) => ({ group: e.group, ...e.facts })),
        ...(i + 1 < count ? { next: this.listUrl(key, i + 2) } : {}),
      }, null, 1)));
    }
  }

  list(language: string, subject: string, page = 1): string | undefined { return this.pages.get(`${language}|${subject}`)?.[page - 1]; }

  subject(raw: string): string | undefined {
    const { subjects } = this.service;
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
    const { subjects } = this.service;
    return `# Ontomeet

> Study groups on any subject, each with its own site and assistant. This file and the files it links to are public: no key, no sign-in.

How to find a session to join:

1. Open the closest subject below. Its "narrower" links lead to finer subjects, and its names are given in several languages.
2. Its "catalogs" link to the coming sessions held in each language, soonest first. A catalog also lists sessions on narrower subjects. When it has a "next" link, more follow there.
3. Give the person the session's "source" link. It is the page to read and to apply on.

What to know:

- Times are ISO 8601 with an offset. Languages are BCP 47 codes. A missing field means the organizer has not registered it.
- Seat counts are from the catalog's written_at. The session's own page has the current ones.
- Nobody can apply through these files. The person opens the session's page, signs in and confirms there.

## Subjects

${subjects.roots.map((id) => `- [${subjects.label(id)}](${this.vocabUrl(id)}): ${subjects.narrower(id).map((n) => subjects.label(n)).join(", ")}`).join("\n")}
`;
  }
}
