import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { isId } from "../shared/facts.ts";
import type { EventFacts } from "../shared/types.ts";
import { Subjects, type SubjectData } from "../shared/vocab.ts";
import type { Config } from "./config.ts";
import type { EventRecord, Group, User } from "./records.ts";
import type { Store } from "./store.ts";

const BUNDLED = JSON.parse(readFileSync(new URL("../vocab/subjects.json", import.meta.url), "utf8")) as SubjectData[];

/** Names a group cannot take, because the service or its servers use them as hosts. */
const RESERVED = new Set(["www", "app", "api", "admin", "auth", "mail", "livekit", "turn", "meet", "static", "assets", "compare", "new"]);
const GROUPS_MS = 30_000;

export const newId = (prefix: string) => `${prefix}${BigInt(`0x${randomBytes(8).toString("hex")}`).toString(36)}`;

/** What every part of the server shares: settings, data, the groups and the vocabulary. */
export class Service {
  readonly config: Config;
  readonly store: Store;
  readonly now: () => number;
  subjects = new Subjects(BUNDLED);
  private groups = new Map<string, Group>();
  private hosts = new Map<string, string>();
  private loaded = 0;

  constructor(config: Config, store: Store, now: () => number = Date.now) {
    this.config = config; this.store = store; this.now = now;
  }

  async start() { await this.loadSubjects(); await this.loadGroups(); }

  /** The bundled vocabulary, with the subjects the operator added or changed on top. */
  async loadSubjects() {
    const merged = new Map(BUNDLED.map((s) => [s.id, s]));
    for (const subject of await this.store.list("subject")) merged.set(subject.id, subject);
    this.subjects = new Subjects([...merged.values()]);
  }

  private async loadGroups() {
    const groups = await this.store.list("group");
    this.groups = new Map(groups.map((g) => [g.id, g]));
    this.hosts = new Map(groups.map((g) => [new URL(this.originOf(g)).host, g.id]));
    this.loaded = this.now();
  }
  private async fresh() { if (this.now() - this.loaded > GROUPS_MS) await this.loadGroups(); }

  /** Each group is a site of its own: its own domain, or a subdomain of the service. */
  originOf(group: Group): string {
    if (group.domain) return `https://${group.domain}`;
    const fixed = this.config.groupOrigins.get(group.id);
    if (fixed) return fixed;
    const app = new URL(this.config.appOrigin);
    return `${app.protocol}//${group.id}.${app.host}`;
  }
  eventUrl(group: Group, event: string) { return `${this.originOf(group)}/events/${event}`; }

  async group(id: string) { await this.fresh(); return this.groups.get(id); }
  async groupAt(host: string) { await this.fresh(); return this.groups.get(this.hosts.get(host.toLowerCase()) || ""); }
  async groupsOf(user: User) { await this.fresh(); return [...this.groups.values()].filter((g) => g.owner === user.id); }
  async saveGroup(group: Group) { await this.store.put("group", group.id, group); await this.loadGroups(); }
  freeName(id: unknown): id is string { return isId(id) && id.length >= 3 && id.length <= 40 && !id.endsWith("-") && !RESERVED.has(id) && !this.groups.has(id); }

  /** The groups this one is connected to, both ways, so each can ask the other. */
  async linked(group: Group): Promise<Group[]> {
    await this.fresh();
    return [...this.groups.values()].filter((g) => g.id !== group.id && group.links.includes(g.id) && g.links.includes(group.id)).slice(0, 4);
  }

  isOrganizer(group: Group, user: User | undefined) { return !!user && group.owner === user.id; }
  applicationId(event: string, user: string) { return `${event}_${user}`; }
  async applied(event: string, user: User | undefined) { return !!user && !!(await this.store.get("application", this.applicationId(event, user.id))); }
  /** Members are the organizer and everyone who applied to one of the group's sessions. */
  async isMember(group: Group, user: User | undefined) {
    if (!user) return false;
    if (this.isOrganizer(group, user)) return true;
    return (await this.store.list("application", "user", user.id)).some((a) => a.group === group.id);
  }

  subjectsOf(group: Group, event: EventRecord) {
    return [...new Set([...group.subjects, ...event.subjects].map((id) => this.subjects.current(id)).filter((id) => id !== undefined))];
  }
  languagesOf(group: Group, event: EventRecord) { return [...new Set([...group.languages, ...event.languages])]; }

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
