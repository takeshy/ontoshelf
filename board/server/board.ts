import { createHash } from "node:crypto";
import { FEED_PATH, readFeed, type Feed, type Proposal } from "../../shared/feed.ts";
import { SaidError, wordsOf } from "../../shared/server/http.ts";
import { type Remote, remote } from "../../shared/server/remote.ts";
import type { Site } from "../../shared/server/records.ts";
import type { Store } from "../../shared/server/store.ts";
import { BUNDLED } from "../../shared/server/vocabulary.ts";
import type { EventFacts } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { Catalog } from "./catalog.ts";
import type { Config } from "./config.ts";
import { searchKeys } from "./search.ts";

const READ_MS = 10 * 60_000;
/** A site that has not answered this long is left out of searches until it does. */
const STALE_MS = 24 * 3600_000;
/** The same site is read this often at most, however many times it is asked for. */
const GAP_MS = 3_000;
const AT_ONCE = 8;

/** A coming session of a listed site, as it was read last. */
export interface Entry { id: string; site: Site; facts: EventFacts; starts: number; ends: number; keys: Set<string>; readAt: number }
export interface Wanted { key: string; site: string; name: string; lang: string; note: string; proposal?: Proposal }

/** The listed sites, what was read from them, and the vocabulary. */
export class Board {
  readonly config: Config;
  readonly store: Store;
  readonly now: () => number;
  readonly catalog: Catalog;
  subjects = new Subjects(BUNDLED);
  private readonly remote: Remote;
  private readonly gap: number;
  private readonly sites = new Map<string, Site>();
  private readonly feeds = new Map<string, { feed: Feed; at: number }>();
  private readonly entries = new Map<string, Entry[]>();
  /** The search keys of each listed site itself, for when it has no session planned. */
  private readonly keys = new Map<string, Set<string>>();
  private readonly tried = new Map<string, number>();
  private readonly reading = new Map<string, Promise<Site>>();
  private refreshed = -Infinity;
  private declined = new Set<string>();

  constructor(config: Config, store: Store, now: () => number = Date.now, reach: Remote = remote({ local: !config.secure }), gap = GAP_MS) {
    this.config = config; this.store = store; this.now = now; this.remote = reach; this.gap = gap;
    this.catalog = new Catalog(this);
  }

  async start() {
    await this.loadSubjects();
    for (const site of await this.store.list("site")) this.sites.set(site.id, site);
    this.declined = new Set((await this.store.list("declined")).map((d) => d.id));
  }

  /** The bundled vocabulary, with the subjects the operator added or changed on top. */
  async loadSubjects() {
    const merged = new Map(BUNDLED.map((s) => [s.id, s]));
    for (const subject of await this.store.list("subject")) merged.set(subject.id, subject);
    this.subjects = new Subjects([...merged.values()]);
    // Broader subjects may have changed, so every session gets its search keys again.
    for (const id of this.feeds.keys()) this.place(id);
  }

  site(id: string): Site | undefined { const site = this.sites.get(id); return site && !site.hidden ? site : undefined; }
  /** What a listed site last published about its coming sessions. */
  coming(id: string): EventFacts[] { return (this.entries.get(id) || []).filter((e) => e.starts > this.now()).map((e) => e.facts); }
  /** Listed sites with no session to come. */
  *resting(): Iterable<{ site: Site; keys: Set<string> }> {
    for (const [id, keys] of this.keys) { const site = this.site(id); if (site && !this.coming(id).length) yield { site, keys }; }
  }
  *all(): Iterable<Entry> { for (const list of this.entries.values()) yield* list; }

  /** Puts a site's sessions in the search and the catalog, or takes them out. */
  private place(id: string) {
    const site = this.site(id), read = this.feeds.get(id), seen = new Set<string>();
    const list = !site || !read ? [] : read.feed.sessions.flatMap((facts): Entry[] => {
      const starts = Date.parse(facts.starts_at || ""), ends = Date.parse(facts.ends_at || "");
      if (!facts.title || !(ends > starts) || ends <= this.now() || seen.has(facts.event_id)) return [];
      seen.add(facts.event_id);
      return [{ id: `${id}/${facts.event_id}`, site, facts, starts, ends, keys: searchKeys(this.subjects, facts), readAt: read.at }];
    });
    if (list.length) this.entries.set(id, list); else this.entries.delete(id);
    if (site && read) this.keys.set(id, searchKeys(this.subjects, read.feed)); else this.keys.delete(id);
    this.catalog.set(id, list);
  }

  /** A site's address in this board: the name it asks for, or one made from its host. */
  private freeId(feed: Feed, origin: string): string {
    const host = new URL(origin).host.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    for (const id of [feed.id, host, ...Array.from({ length: 8 }, (_, i) => `${host}-${i + 2}`)]) if (!this.sites.has(id)) return id;
    throw new SaidError("No free name was found for this site.", "このサイトに割り当てる名前が見つかりませんでした。");
  }

  /**
   * Reads a site, and lists it if it wants to be here. Anyone may ask for this: the site itself
   * says whether it belongs on this board. Throws with the reason when it is not listed.
   */
  read(origin: string): Promise<Site> {
    const running = this.reading.get(origin);
    if (running) return running;
    const now = this.now();
    if (now - (this.tried.get(origin) ?? -Infinity) < this.gap) return Promise.reject(new SaidError("This site was read a moment ago. Try again in a few seconds.", "このサイトは読んだばかりです。数秒待ってからお試しください。"));
    if (this.tried.size > 50_000) this.tried.clear();
    this.tried.set(origin, now);
    const work = this.readNow(origin).finally(() => this.reading.delete(origin));
    this.reading.set(origin, work);
    return work;
  }
  private async readNow(origin: string): Promise<Site> {
    const known = [...this.sites.values()].find((s) => s.origin === origin);
    if (known?.hidden) throw new SaidError("The operator removed this site from the board.", "運営が、このサイトを掲示板から取り下げています。");
    let value: unknown;
    try { value = await this.remote(origin + FEED_PATH); }
    catch (error) {
      if (known && this.now() - (this.feeds.get(known.id)?.at ?? -Infinity) > STALE_MS) { this.feeds.delete(known.id); this.place(known.id); }
      throw new SaidError(`The site could not be read. ${wordsOf(error).en}`, `サイトを読めませんでした。${wordsOf(error).ja}`);
    }
    const feed = readFeed(value, origin, !this.config.secure);
    if (!feed) throw new SaidError("This is not a gathering's site made with ontogather.", "ontogatherで作ったコミュニティのサイトではありません。");
    if (!feed.boards.includes(this.config.origin)) {
      if (known) await this.remove(known);
      throw new SaidError("The organizer has not chosen to list this site here.", "主催が、この掲示板への掲載を選んでいません。");
    }
    // The operator may have hidden it while it was being read.
    if (known && !this.site(known.id)) throw new SaidError("The operator removed this site from the board.", "運営が、このサイトを掲示板から取り下げています。");
    const site: Site = known ? { ...known, name: feed.name } : { id: this.freeId(feed, origin), origin, name: feed.name, hidden: false, added_at: new Date(this.now()).toISOString() };
    this.sites.set(site.id, site);
    if (!known || known.name !== site.name) await this.store.put("site", site.id, site);
    this.feeds.set(site.id, { feed, at: this.now() });
    this.place(site.id);
    return site;
  }
  private async remove(site: Site) {
    this.sites.delete(site.id); this.feeds.delete(site.id); this.place(site.id);
    await this.store.delete("site", site.id);
  }

  /** Reads every listed site again, a few at a time. */
  async refresh(force = false) {
    this.catalog.sweep();
    if (!force && this.now() - this.refreshed < READ_MS) return;
    this.refreshed = this.now();
    const waiting = [...this.sites.values()].filter((s) => !s.hidden);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let site = waiting.pop(); site; site = waiting.pop()) await this.read(site.origin).catch(() => { /* tried again at the next round */ });
    }));
  }

  /** The operator's decision about a site stays until the operator changes it. */
  async hide(id: string, hidden: boolean): Promise<boolean> {
    const site = this.sites.get(id);
    if (!site) return false;
    const next = { ...site, hidden };
    this.sites.set(id, next);
    await this.store.put("site", id, next);
    if (hidden) this.feeds.delete(id);
    this.place(id);
    if (!hidden) await this.read(site.origin).catch(() => { /* listed once it can be read */ });
    return true;
  }
  overview() {
    return [...this.sites.values()].map((s) => ({ ...s, sessions: this.entries.get(s.id)?.length || 0, read_at: this.feeds.has(s.id) ? new Date(this.feeds.get(s.id)!.at).toISOString() : null }));
  }

  /** Subjects that listed groups ask for and the vocabulary does not have. */
  wanted(): Wanted[] {
    return [...this.feeds].flatMap(([id, { feed }]) => feed.wanted_subjects.map((w) => ({
      key: createHash("sha256").update(JSON.stringify([id, w.name])).digest("hex").slice(0, 24), site: feed.name, ...w,
    }))).filter((w) => !this.declined.has(w.key) && !this.subjects.lookup(w.name, w.lang).id);
  }
  async decline(key: string) { this.declined.add(key); await this.store.put("declined", key, { id: key }); }
}
