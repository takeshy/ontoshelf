import { Files } from "./files.ts";
import { isId, isLanguage, plainLine, withoutSeats } from "../../../shared/facts.ts";
import { type Feed, FEED_SESSIONS } from "../../../shared/feed.ts";
import type { Words } from "../../../shared/lang.ts";
import { wordsOf } from "../../../shared/server/http.ts";
import type { EventRecord, Group, Removed, User } from "../../../shared/server/records.ts";
import { type Remote, remote } from "../../../shared/server/remote.ts";
import type { Store } from "../../../shared/server/store.ts";
import { BUNDLED } from "../../../shared/server/vocabulary.ts";
import type { EventFacts } from "../../../shared/types.ts";
import { Subjects, type SubjectData } from "../../../shared/vocab.ts";
import type { Config } from "./config.ts";

/** Names a group cannot take on a server for many groups, because they are used as hosts. */
const RESERVED = new Set(["www", "app", "api", "admin", "auth", "mail", "livekit", "turn", "meet", "static", "assets", "compare", "new", "board"]);
const GROUPS_MS = 30_000, VOCABULARY_MS = 60 * 60_000;

/** A vocabulary read from a board: only entries of the right form. */
export function readSubjects(value: unknown): SubjectData[] {
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter(isId) : []);
  return (Array.isArray(value) ? value.slice(0, 20_000) : []).flatMap((raw): SubjectData[] => {
    const names = Object.fromEntries(Object.entries(raw?.names || {}).flatMap(([lang, name]) => { const text = plainLine(name, 60); return isLanguage(lang) && text ? [[lang, text]] : []; }));
    if (!isId(raw?.id) || !names.en) return [];
    const alt = Object.fromEntries(Object.entries(raw.alt || {}).flatMap(([lang, list]) => (isLanguage(lang) && Array.isArray(list) ? [[lang, list.map((n) => plainLine(n, 60)).filter((n) => n !== undefined)]] : [])));
    return [{ id: raw.id, broader: ids(raw.broader), related: ids(raw.related), names, alt, ...(isId(raw.replacedBy) ? { replacedBy: raw.replacedBy } : {}) }];
  });
}

export interface Listing { ok: boolean; text: Words }

/** What every part of the server shares: settings, data, the groups and the vocabulary. */
export class Service {
  readonly config: Config;
  readonly store: Store;
  readonly now: () => number;
  private readonly remote: Remote;
  subjects = new Subjects(BUNDLED);
  private groups = new Map<string, Group>();
  private removed = new Map<string, Removed>();
  private hosts = new Map<string, string>();
  private loaded = 0;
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
    // Whatever a deletion did not finish, or came in while it ran.
    for (const id of this.removed.keys()) await this.clear(id);
  }

  /** The bundled vocabulary, with what the board added or changed on top. */
  private useSubjects(added: SubjectData[]): boolean {
    const merged = new Map(BUNDLED.map((s) => [s.id, s]));
    for (const subject of added) merged.set(subject.id, subject);
    try { this.subjects = new Subjects([...merged.values()]); return true; }
    catch (error) { console.error("The board's vocabulary cannot be used:", error instanceof Error ? error.message : error); return false; }
  }

  /** Puts a group under a subject it asked for, once the board has it. The organizer can take it off again. */
  private async takeAdded() {
    for (const request of await this.store.list("subjectRequest")) {
      const id = request.added ? undefined : this.subjects.lookup(request.name, request.lang).id, group = id && (await this.group(request.group));
      if (!id || !group) continue;
      if (!group.subjects.includes(id)) await this.saveGroup({ ...group, subjects: [...group.subjects, id] });
      await this.store.put("subjectRequest", request.id, { ...request, added: true });
    }
  }

  /** Reads the board's vocabulary every hour. */
  async refresh(force = false) {
    const now = this.now();
    if (this.config.board && (force || now - this.vocabularyRead > VOCABULARY_MS)) {
      this.vocabularyRead = now;
      try {
        const subjects = readSubjects(await this.remote(`${this.config.board}/vocab.json`));
        if (subjects.length && this.useSubjects(subjects)) await this.store.put("vocabulary", "board", { subjects });
      } catch (error) { console.error("Reading the board's vocabulary:", error instanceof Error ? error.message : error); }
      await this.takeAdded();
    }
  }

  private async loadGroups() {
    const [groups, removed] = await Promise.all([this.store.list("group"), this.store.list("removed")]);
    this.groups = new Map(groups.map((g) => [g.id, g]));
    this.removed = new Map(removed.map((r) => [r.id, r]));
    this.hosts = new Map([...removed, ...groups].map((g) => [new URL(this.originOf(g)).host, g.id]));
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
  /** The group that was deleted at this address, if there is no new one. */
  async removedAt(host: string) { await this.fresh(); const id = this.hosts.get(host) || ""; return this.groups.has(id) ? undefined : this.removed.get(id); }
  wasRemoved(id: string) { return this.removed.has(id) && !this.groups.has(id); }
  /** A made-up group, to begin with. */
  async demoGroup() { await this.fresh(); return [...this.groups.values()].filter((g) => g.demo).sort((a, b) => Number(b.id === "ts-circle") - Number(a.id === "ts-circle"))[0] as Group | undefined; }
  async groupsOf(user: User) { await this.fresh(); return [...this.groups.values()].filter((g) => g.owner === user.id); }
  async saveGroup(group: Group) {
    await this.store.transaction(async (tx) => { tx.put("group", group.id, group); tx.delete("removed", group.id); });
    await this.loadGroups();
    this.changed(group);
  }
  /** Deletes a group with its sessions, applications and minutes. The site is gone first, so nothing new comes in. */
  /** `last` runs once the group is closed to new applications, and before the ones it has are deleted. */
  async removeGroup(group: Group, last?: () => Promise<unknown>) {
    await this.store.transaction(async (tx) => { tx.put("removed", group.id, { id: group.id, owner: group.owner, at: new Date(this.now()).toISOString() }); tx.delete("group", group.id); });
    await this.loadGroups();
    if (group.listed) this.changed(group);
    await last?.();
    await this.clear(group.id);
  }
  private async clear(group: string) {
    const { store } = this;
    await new Files(this).clear(group);
    // The sessions first: without them nobody can apply, and no minutes are saved.
    for (const event of await store.list("event", "group", group)) await store.delete("event", event.id);
    const [applications, minutes, notices, requests] = await Promise.all([store.list("application", "group", group), store.list("minutes", "group", group), store.list("notice", "group", group), store.list("subjectRequest", "group", group)]);
    for (const a of applications) await store.delete("application", a.id);
    for (const m of minutes) await store.delete("minutes", m.event);
    for (const n of notices) await store.delete("notice", n.id);
    for (const r of requests) await store.delete("subjectRequest", r.id);
  }
  /** The address of a deleted group is free only for the person who had it: its links are still around. */
  freeName(id: unknown, user: User): id is string { return isId(id) && id.length >= 3 && id.length <= 40 && !id.endsWith("-") && !RESERVED.has(id) && !this.groups.has(id) && (this.removed.get(id)?.owner ?? user.id) === user.id; }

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
        if (!group && this.wasRemoved(id)) {
          // The board reads that the group is gone, and answers that it does not list it. If it cannot be reached, its own round finds out.
          await this.remote(`${this.config.board}/open/sites`, { site: this.originOf({ id }) }).catch(() => {});
          this.listings.delete(id);
        }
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

  /** What the site of a deleted group publishes, so that boards drop it. */
  goneFeed({ id }: Removed): Feed { return { ontoshelf: 1, id, name: id, boards: [], subjects: [], languages: [], wanted_subjects: [], sessions: [] }; }

  /** What this group's site publishes for boards. */
  async feed(group: Group): Promise<Feed> {
    const [events, wanted] = await Promise.all([this.store.list("event", "group", group.id), this.store.list("subjectRequest", "group", group.id)]), now = this.now();
    // Past sessions stay here, however many there are: whoever wants to know asks this site.
    const coming = events.filter((e) => e.ends_ms > now).sort((a, b) => a.starts_ms - b.starts_ms);
    return {
      ontoshelf: 1, id: group.id, name: group.name, boards: this.config.board && group.listed ? [this.config.board] : [],
      subjects: this.subjectsOf(group, { subjects: [] }), languages: group.languages,
      wanted_subjects: wanted.filter((w) => !this.subjects.lookup(w.name, w.lang).id).slice(0, 20).map(({ name, lang, note, proposal }) => ({ name, lang, note, ...(proposal ? { proposal } : {}) })),
      sessions: coming.slice(0, FEED_SESSIONS).map((e) => withoutSeats(this.facts(group, e))),
    };
  }

  isOrganizer(group: Group, user: User | undefined) { return !!user && group.owner === user.id; }
  /** Who may set up the site of a server for one group. */
  maySetUp(user: User | undefined) { return !!user && (this.config.organizer ? user.email === this.config.organizer : this.config.devLogin); }
  applicationId(event: string, user: string) { return `${event}_${user}`; }
  async application(event: string, user: User) { return this.store.get("application", this.applicationId(event, user.id)); }
  /** Members are the organizer and everyone who has a seat in one of the group's sessions. */
  async isMember(group: Group, user: User | undefined) {
    if (!user) return false;
    if (this.isOrganizer(group, user)) return true;
    return (await this.store.list("application", "user", user.id)).some((a) => a.group === group.id && !a.waiting);
  }

  subjectsOf(group: Group, event: Pick<EventRecord, "subjects">) {
    return [...new Set([...group.subjects, ...event.subjects].map((id) => this.subjects.current(id)).filter((id) => id !== undefined))];
  }
  languagesOf(group: Group, event: Pick<EventRecord, "languages">) { return [...new Set([...group.languages, ...event.languages])]; }

  /** The facts of a session. A value nobody registered is left out. `forPublic` also leaves
   * out what the organizer chose not to share. Without the number of seats it still says whether
   * they are all taken, or no page could tell a visitor whether to apply or to wait. */
  facts(group: Group, event: EventRecord, forPublic = true): EventFacts {
    const seats = !forPublic || event.share.seats, topics = !forPublic || event.share.topics;
    const subjects = this.subjectsOf(group, event), languages = this.languagesOf(group, event);
    const covered = (event.covered_topics || []).map((id) => this.subjects.current(id)).filter((id) => id !== undefined);
    return {
      event_id: event.id, title: event.title, starts_at: event.starts_at, ends_at: event.ends_at,
      ...(seats && event.capacity !== undefined ? { capacity: event.capacity, registered: event.registered } : {}),
      ...(!seats && event.capacity !== undefined ? { full: event.registered >= event.capacity } : {}),
      ...(event.noWaiting ? { no_waiting: true as const } : {}),
      ...(event.deadline ? { deadline: event.deadline } : {}),
      ...(event.level?.length ? { level: event.level } : {}),
      ...(event.requires ? { requires: event.requires } : {}),
      ...(subjects.length ? { subjects } : {}),
      ...(languages.length ? { languages } : {}),
      ...(event.format ? { format: event.format } : {}),
      ...(topics && covered.length ? { covered_topics: [...new Set(covered)] } : {}),
      ...(event.cover ? { cover_url: this.originOf(group) + event.cover } : {}),
      source: this.eventUrl(group, event.id),
    };
  }
}
