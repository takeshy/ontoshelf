import { isId, isLanguage, plainLine } from "../../../shared/facts.ts";
import { type Feed, FEED_PATH, FEED_SESSIONS, readFeed } from "../../../shared/feed.ts";
import type { Words } from "../../../shared/lang.ts";
import { wordsOf } from "../../../shared/server/http.ts";
import type { EventRecord, Group, User } from "../../../shared/server/records.ts";
import { type Remote, remote } from "../../../shared/server/remote.ts";
import type { Store } from "../../../shared/server/store.ts";
import { BUNDLED } from "../../../shared/server/vocabulary.ts";
import type { EventFacts } from "../../../shared/types.ts";
import { Subjects, type SubjectData } from "../../../shared/vocab.ts";
import type { Config } from "./config.ts";

/** Names a group cannot take on a server for many groups, because they are used as hosts. */
const RESERVED = new Set(["www", "app", "api", "admin", "auth", "mail", "livekit", "turn", "meet", "static", "assets", "compare", "new", "board"]);
const GROUPS_MS = 30_000, PARTNER_MS = 10 * 60_000, VOCABULARY_MS = 60 * 60_000;

/** A vocabulary read from a board: only entries of the right form. */
function readSubjects(value: unknown): SubjectData[] {
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter(isId) : []);
  return (Array.isArray(value) ? value.slice(0, 20_000) : []).flatMap((raw): SubjectData[] => {
    const names = Object.fromEntries(Object.entries(raw?.names || {}).flatMap(([lang, name]) => { const text = plainLine(name, 60); return isLanguage(lang) && text ? [[lang, text]] : []; }));
    if (!isId(raw?.id) || !names.en) return [];
    const alt = Object.fromEntries(Object.entries(raw.alt || {}).flatMap(([lang, list]) => (isLanguage(lang) && Array.isArray(list) ? [[lang, list.map((n) => plainLine(n, 60)).filter((n) => n !== undefined)]] : [])));
    return [{ id: raw.id, broader: ids(raw.broader), related: ids(raw.related), names, alt, ...(isId(raw.replacedBy) ? { replacedBy: raw.replacedBy } : {}) }];
  });
}

interface Partner { name: string; partners: string[] }
export interface Listing { ok: boolean; text: Words }

/** What every part of the server shares: settings, data, the groups, their partners and the vocabulary. */
export class Service {
  readonly config: Config;
  readonly store: Store;
  readonly now: () => number;
  private readonly remote: Remote;
  subjects = new Subjects(BUNDLED);
  private groups = new Map<string, Group>();
  private hosts = new Map<string, string>();
  private loaded = 0;
  /** Partner sites as they were last read. */
  private readonly partners = new Map<string, Partner>();
  private partnersRead = -Infinity;
  private vocabularyRead = -Infinity;
  /** Groups whose changes the board has not read yet, and what it said last. */
  private readonly unread = new Set<string>();
  readonly listings = new Map<string, Listing>();
  private telling = false;

  constructor(config: Config, store: Store, now: () => number = Date.now, reach: Remote = remote({ local: !config.secure })) {
    this.config = config; this.store = store; this.now = now; this.remote = reach;
  }

  async start() {
    const saved = await this.store.get("vocabulary", "board");
    if (saved) this.useSubjects(saved.subjects);
    await this.loadGroups();
    for (const group of this.groups.values()) this.changed(group);
  }

  /** The bundled vocabulary, with what the board added or changed on top. */
  private useSubjects(added: SubjectData[]): boolean {
    const merged = new Map(BUNDLED.map((s) => [s.id, s]));
    for (const subject of added) merged.set(subject.id, subject);
    try { this.subjects = new Subjects([...merged.values()]); return true; }
    catch (error) { console.error("The board's vocabulary cannot be used:", error instanceof Error ? error.message : error); return false; }
  }

  /** Reads what other sites publish: partners every 10 minutes, the board's vocabulary every hour. */
  async refresh(force = false) {
    const now = this.now();
    if (this.config.board && (force || now - this.vocabularyRead > VOCABULARY_MS)) {
      this.vocabularyRead = now;
      try {
        const subjects = readSubjects(await this.remote(`${this.config.board}/vocab.json`));
        if (subjects.length && this.useSubjects(subjects)) await this.store.put("vocabulary", "board", { subjects });
      } catch (error) { console.error("Reading the board's vocabulary:", error instanceof Error ? error.message : error); }
    }
    if (force || now - this.partnersRead > PARTNER_MS) {
      this.partnersRead = now;
      await this.fresh();
      await Promise.all([...new Set([...this.groups.values()].flatMap((g) => g.links))].map((origin) => this.readPartner(origin)));
    }
  }
  /** A partner that does not answer keeps what was read last. */
  private async readPartner(origin: string) {
    if (this.hosts.has(new URL(origin).host)) return;
    try {
      const feed = readFeed(await this.remote(origin + FEED_PATH), origin, !this.config.secure);
      if (feed) this.partners.set(origin, { name: feed.name, partners: feed.partners });
    } catch { /* tried again later */ }
  }

  private async loadGroups() {
    const groups = await this.store.list("group");
    this.groups = new Map(groups.map((g) => [g.id, g]));
    this.hosts = new Map(groups.map((g) => [new URL(this.originOf(g)).host, g.id]));
    this.loaded = this.now();
  }
  private async fresh() { if (this.now() - this.loaded > GROUPS_MS) await this.loadGroups(); }

  /** Each group is a site of its own. */
  originOf(group: { id: string }): string {
    if (!this.config.many) return this.config.origin;
    const fixed = this.config.groupOrigins.get(group.id);
    if (fixed) return fixed;
    const base = new URL(this.config.origin);
    return `${base.protocol}//${group.id}.${base.host}`;
  }
  eventUrl(group: Group, event: string) { return `${this.originOf(group)}/events/${event}`; }

  async group(id: string) { await this.fresh(); return this.groups.get(id); }
  async groupAt(host: string) { await this.fresh(); return this.groups.get(this.hosts.get(host) || ""); }
  async groupsOf(user: User) { await this.fresh(); return [...this.groups.values()].filter((g) => g.owner === user.id); }
  async saveGroup(group: Group) {
    await this.store.put("group", group.id, group);
    await this.loadGroups();
    await Promise.all(group.links.map((origin) => this.readPartner(origin)));
    this.changed(group);
  }
  freeName(id: unknown): id is string { return isId(id) && id.length >= 3 && id.length <= 40 && !id.endsWith("-") && !RESERVED.has(id) && !this.groups.has(id); }

  /** The groups this one is connected to, both ways, so each can ask the other. */
  linked(group: Group): { name: string; origin: string }[] {
    const own = this.originOf(group);
    return group.links.flatMap((origin) => {
      const here = this.groups.get(this.hosts.get(new URL(origin).host) || "");
      const partner = here ? { name: here.name, partners: here.links } : this.partners.get(origin);
      return partner?.partners.includes(own) ? [{ name: partner.name, origin }] : [];
    }).slice(0, 4);
  }

  /** Something other sites can see has changed. */
  changed(group: Group) { if (this.config.board) this.unread.add(group.id); }
  /** Asks the board to read the groups that changed. What it could not read yet is tried again. */
  async tellBoard() {
    if (this.telling || !this.config.board) return;
    this.telling = true;
    try {
      for (const id of [...this.unread]) {
        const group = await this.group(id);
        this.unread.delete(id);
        // A group that left also says so, but only if this server knows it was listed.
        if (!group || (!group.listed && !this.listings.has(id))) continue;
        try {
          await this.remote(`${this.config.board}/open/sites`, { site: this.originOf(group) });
          this.listings.set(id, { ok: true, text: { en: "", ja: "" } });
        } catch (error) {
          if (!group.listed) { this.listings.delete(id); continue; }
          this.listings.set(id, { ok: false, text: wordsOf(error) });
          this.unread.add(id);
        }
      }
    } finally { this.telling = false; }
  }

  /** What this group's site publishes for boards and partners. */
  async feed(group: Group): Promise<Feed> {
    const [events, wanted] = await Promise.all([this.store.list("event", "group", group.id), this.store.list("subjectRequest", "group", group.id)]), now = this.now();
    // The coming sessions, soonest first, then the past ones, latest first.
    events.sort((a, b) => Number(a.ends_ms <= now) - Number(b.ends_ms <= now) || (a.ends_ms > now ? a.starts_ms - b.starts_ms : b.starts_ms - a.starts_ms));
    return {
      ontoshelf: 1, id: group.id, name: group.name, boards: this.config.board && group.listed ? [this.config.board] : [], partners: group.links,
      wanted_subjects: wanted.filter((w) => !this.subjects.lookup(w.name, w.lang).id).slice(0, 20).map(({ name, lang, note }) => ({ name, lang, note })),
      sessions: events.slice(0, FEED_SESSIONS).map((e) => this.facts(group, e)),
    };
  }

  isOrganizer(group: Group, user: User | undefined) { return !!user && group.owner === user.id; }
  /** Who may set up the site of a server for one group. */
  maySetUp(user: User | undefined) { return !!user && (this.config.organizer ? user.email === this.config.organizer : this.config.devLogin); }
  applicationId(event: string, user: string) { return `${event}_${user}`; }
  async applied(event: string, user: User | undefined) { return !!user && !!(await this.store.get("application", this.applicationId(event, user.id))); }
  /** Members are the organizer and everyone who applied to one of the group's sessions. */
  async isMember(group: Group, user: User | undefined) {
    if (!user) return false;
    if (this.isOrganizer(group, user)) return true;
    return (await this.store.list("application", "user", user.id)).some((a) => a.group === group.id);
  }

  subjectsOf(group: Group, event: Pick<EventRecord, "subjects">) {
    return [...new Set([...group.subjects, ...event.subjects].map((id) => this.subjects.current(id)).filter((id) => id !== undefined))];
  }
  languagesOf(group: Group, event: Pick<EventRecord, "languages">) { return [...new Set([...group.languages, ...event.languages])]; }

  /** The facts of a session. A value nobody registered is left out. `forPublic` also leaves
   * out what the organizer chose not to share. */
  facts(group: Group, event: EventRecord, forPublic = true): EventFacts {
    const seats = !forPublic || event.share.seats, topics = !forPublic || event.share.topics;
    const subjects = this.subjectsOf(group, event), languages = this.languagesOf(group, event);
    const covered = (event.covered_topics || []).map((id) => this.subjects.current(id)).filter((id) => id !== undefined);
    return {
      event_id: event.id, title: event.title, starts_at: event.starts_at, ends_at: event.ends_at,
      ...(seats && event.capacity !== undefined ? { capacity: event.capacity, registered: event.registered } : {}),
      ...(event.deadline ? { deadline: event.deadline } : {}),
      ...(event.level?.length ? { level: event.level } : {}),
      ...(event.requires ? { requires: event.requires } : {}),
      ...(subjects.length ? { subjects } : {}),
      ...(languages.length ? { languages } : {}),
      ...(event.format ? { format: event.format } : {}),
      ...(topics && covered.length ? { covered_topics: [...new Set(covered)] } : {}),
      source: this.eventUrl(group, event.id),
    };
  }
}
