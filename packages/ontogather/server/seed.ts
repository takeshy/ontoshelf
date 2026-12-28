import type { App } from "./app.ts";
import { userId } from "../../../shared/server/auth.ts";
import type { Group } from "../../../shared/server/records.ts";
import { AFTER, OPEN_ROOM_DAY, PEOPLE, TEXTS } from "./demo-texts.ts";
import { zoned } from "../../../shared/time.ts";

// Every group and person here is fictional.
export const DEV_PEOPLE = [
  { email: "olivia@example.com", name: "Olivia Organizer", role: { en: "runs the demo gatherings", ja: "デモのコミュニティの主催" } },
  { email: "max@example.com", name: "Max Member", role: { en: "has applied before", ja: "申し込んだことがある人" } },
  { email: "nina@example.com", name: "Nina Newcomer", role: { en: "has not applied yet", ja: "まだ申し込んでいない人" } },
];

/** `open`: everyone may read the summary. */
interface Past { open?: true; cover: number; id: string; title: string; daysAgo: number; topics: string[]; summary: string; quotes?: Record<string, string>; transcript?: [string, string, string][] }
/** Without `inDays`, a session comes a week after the one before it. */
interface Next { cover: number; id: string; title: string; inDays?: number; hours?: number; capacity?: number; registered?: number; deadline?: false; level?: string[] | null; requires?: string[] | null; subjects?: string[]; format?: string; presenters?: number; openMembers?: true }
/** Raise it when another demo site is to have no chat. */
const CHAT_EDITION = 1;
/** `edition` is that of the texts, 1 unless given. With a higher number, a demo group that is there gets the new ones, over what it has. */
interface Demo { edition?: number; group: Omit<Group, "owner" | "demo" | "listed" | "description">; hour: number; past: Past[]; next: Next[] }

const DEMOS: Demo[] = [
  {
    edition: 2,
    group: {
      id: "ts-circle", name: "TypeScript Circle", timeZone: "Europe/London", languages: ["en"], subjects: ["typescript"],
    },
    hour: 19,
    past: [
      { id: "ts-circle-1", cover: 0, title: "Session 1: Unions and type guards", daysAgo: 28, topics: ["union-types", "type-guards"],
        summary: "We modelled a payment as a union of two shapes.\nWe narrowed it with typeof, in and a type guard function.\nWe stopped before generics, which open the next session.",
        quotes: { "type-guards": "This function is a type guard: after it returns true, the compiler knows which shape it is." },
        transcript: [["00:04", "Speaker 1", "Today we take one value that can have two shapes."], ["12:40", "Speaker 2", "This function is a type guard: after it returns true, the compiler knows which shape it is."], ["41:15", "Speaker 1", "We stop here. Generics come next time."]] },
      { id: "ts-circle-2", cover: 2, open: true, title: "Session 2: Generics without fear", daysAgo: 14, topics: ["generics"],
        summary: "We wrote a generic first() and gave it a constraint with extends.\nWe compared a generic with a union.\nWe stopped at default type parameters.",
        quotes: { generics: "The caller chooses T, and the function keeps the promise." } },
    ],
    next: [
      { id: "ts-circle-3", cover: 4, title: "Session 3: Conditional types, gently", inDays: 5, capacity: 20, registered: 12, subjects: ["conditional-types"] },
      { id: "ts-circle-4", cover: 1, title: "Session 4: Reading tsconfig together", inDays: 12, capacity: 12, registered: 12, subjects: ["typescript-config"] },
      { id: "ts-circle-5", cover: 3, title: "Session 5: Type guards again, with exercises", inDays: 19, capacity: 20, registered: 3, subjects: ["type-guards"] },
      { id: "ts-circle-6", cover: 2, title: "Session 6: Build a small library", inDays: 26, capacity: 20, registered: 3, openMembers: true },
      { id: "ts-circle-7", cover: 1, title: "Session 7: Generics in practice", capacity: 20, registered: 20, subjects: ["generics"] },
      { id: "ts-circle-8", cover: 5, title: "Session 8: Union types from the start", capacity: 20, registered: 2, subjects: ["union-types"] },
      { id: "ts-circle-9", cover: 3, title: "Session 9: Reading errors calmly", capacity: 20, registered: 1 },
      { id: "ts-circle-10", cover: 0, title: "Session 10: Conditional types, second try", capacity: 20, registered: 0, subjects: ["conditional-types"] },
    ],
  },
  {
    edition: 2,
    group: {
      id: "type-night", name: "Type Night", timeZone: "America/New_York", languages: ["en"], subjects: ["typescript", "type-systems"],
    },
    hour: 20,
    past: [
      { id: "type-night-1", cover: 1, title: "Night 1: Discriminated unions", daysAgo: 20, topics: ["union-types"], summary: "We solved five puzzles on discriminated unions and exhaustive checks." },
      { id: "type-night-2", cover: 2, open: true, title: "Night 2: Mapped and conditional types", daysAgo: 6, topics: ["conditional-types", "generics"], summary: "We rebuilt Pick, Omit and ReturnType." },
    ],
    next: [
      { id: "type-night-3", cover: 0, title: "Night 3: Inference puzzles", inDays: 6, capacity: 30, registered: 8, level: ["intermediate", "advanced"], format: "discussion" },
      { id: "type-night-4", cover: 4, title: "Night 4: Bring your own type", inDays: 13, capacity: 30, registered: 2, level: ["advanced"], format: "discussion" },
      { id: "type-night-5", cover: 5, title: "Night 5: Variance", inDays: 24, capacity: 30, registered: 0, level: ["advanced"], format: "talk", presenters: 3, openMembers: true },
      { id: "type-night-6", cover: 0, title: "Night 6: Template literal puzzles", capacity: 30, registered: 5, level: ["intermediate", "advanced"], format: "discussion", presenters: 2, openMembers: true },
      { id: "type-night-7", cover: 2, title: "Night 7: Recursive types", capacity: 30, registered: 3, level: ["advanced"], format: "discussion" },
      { id: "type-night-8", cover: 3, title: "Night 8: Generics, the hard parts", capacity: 30, registered: 1, level: ["intermediate", "advanced"], subjects: ["generics"], format: "talk" },
      { id: "type-night-9", cover: 1, title: "Night 9: Bring your own puzzle", capacity: 30, registered: 0, level: ["intermediate", "advanced"], format: "discussion" },
    ],
  },
  {
    edition: 2,
    group: { id: "rust-evenings", name: "Rust Evenings", timeZone: "Europe/Berlin", languages: ["en", "de"], subjects: ["rust"] },
    hour: 18, past: [],
    next: [
      { id: "rust-evenings-7", cover: 4, title: "Chapter 7: Modules", inDays: 8, capacity: 15, registered: 6, format: "reading", level: null },
      { id: "rust-evenings-8", cover: 1, title: "Chapter 8: Collections", inDays: 22, capacity: 15, registered: 1, format: "reading", level: null },
      { id: "rust-evenings-9", cover: 2, title: "Chapter 9: Error handling", capacity: 15, registered: 4, format: "reading", level: null },
      { id: "rust-evenings-10", cover: 0, title: "Chapter 10: Generics and traits", capacity: 15, registered: 2, format: "reading", level: null },
      { id: "rust-evenings-11", cover: 5, title: "Chapter 11: Writing tests", capacity: 15, registered: 1, format: "reading", level: null },
      { id: "rust-evenings-12", cover: 3, title: "Chapter 12: A command line program", capacity: 15, registered: 0, format: "hands-on", level: null },
    ],
  },
  {
    edition: 3,
    group: { id: "python-asa", name: "Morning Python", timeZone: "Asia/Tokyo", languages: ["en", "ja"], subjects: ["python"] },
    hour: 7,
    past: [{ id: "python-asa-1", cover: 1, open: true, title: "Session 1: Lists and dictionaries", daysAgo: 10, topics: ["python"], summary: "We chose between lists and dictionaries for a household budget.\nWe stopped just before list comprehensions." }],
    next: [
      { id: "python-asa-2", cover: 0, title: "Session 2: List comprehensions", inDays: 4, hours: 1, capacity: 10, registered: 4 },
      { id: "python-asa-3", cover: 4, title: "Session 3: Reading a file", inDays: 18, hours: 1, capacity: 10, registered: 0 },
      { id: "python-asa-4", cover: 3, title: "Session 4: Splitting into functions", hours: 1, capacity: 10, registered: 3 },
      { id: "python-asa-5", cover: 2, title: "Session 5: Dates and times", hours: 1, capacity: 10, registered: 2 },
      { id: "python-asa-6", cover: 5, title: "Session 6: Handling exceptions", hours: 1, capacity: 10, registered: 1 },
      { id: "python-asa-7", cover: 3, title: "Session 7: Build a small tool", hours: 1, capacity: 10, registered: 0 },
    ],
  },
  {
    edition: 4,
    group: { id: "jazz-kenban", noChat: true, name: "Jazz Keys", timeZone: "Asia/Tokyo", languages: ["en", "ja"], subjects: ["jazz-piano"] },
    hour: 20,
    past: [{ id: "jazz-kenban-1", cover: 1, open: true, title: "Session 1: Two-five-one", daysAgo: 12, topics: ["jazz-harmony"], summary: "We played the chords of a two-five-one in three keys." }],
    next: [
      { id: "jazz-kenban-2", cover: 4, title: "Session 2: Left-hand chords", inDays: 9, capacity: 8, registered: 5, requires: ["Keyboard or piano"], deadline: false },
      { id: "jazz-kenban-3", cover: 3, title: "Session 3: First steps in improvising", inDays: 23, capacity: 8, registered: 0, requires: ["Keyboard or piano"], subjects: ["improvisation"] },
      { id: "jazz-kenban-4", cover: 2, title: "Session 4: One blues, start to end", capacity: 8, registered: 3, requires: ["Keyboard or piano"] },
      { id: "jazz-kenban-5", cover: 0, title: "Session 5: Comping rhythms", capacity: 8, registered: 2, requires: ["Keyboard or piano"] },
      { id: "jazz-kenban-6", cover: 1, title: "Session 6: Two-five-one again", capacity: 8, registered: 1, requires: ["Keyboard or piano"], subjects: ["jazz-harmony"] },
      { id: "jazz-kenban-7", cover: 5, title: "Session 7: A small recital", capacity: 8, registered: 0, requires: ["Keyboard or piano"], presenters: 4, openMembers: true },
    ],
  },
  {
    edition: 3,
    group: { id: "nihongo-n2", name: "Nihongo N2 Study Room", timeZone: "Asia/Singapore", languages: ["en", "ja"], subjects: ["jlpt-n2"] },
    hour: 21, past: [],
    next: [
      { id: "nihongo-n2-1", cover: 4, title: "Grammar: wake and hazu", inDays: 7, capacity: 25, registered: 9, level: ["intermediate"], requires: [] },
      { id: "nihongo-n2-2", cover: 5, title: "Reading an editorial", inDays: 21, capacity: 25, registered: 2, level: ["intermediate"], requires: [], format: "reading" },
      { id: "nihongo-n2-3", cover: 2, title: "Grammar: mono no and nagara mo", capacity: 25, registered: 6, level: ["intermediate"], requires: [] },
      { id: "nihongo-n2-4", cover: 1, title: "Reading a short essay", capacity: 25, registered: 3, level: ["intermediate"], requires: [], format: "reading" },
      { id: "nihongo-n2-5", cover: 3, title: "Vocabulary: words for work", capacity: 25, registered: 1, level: ["intermediate"], requires: [] },
      { id: "nihongo-n2-6", cover: 0, title: "A practice test, half length", capacity: 25, registered: 0, level: ["intermediate"], requires: [] },
    ],
  },
];

const OPEN_ROOM_EDITION = 1, HOUR = 3600_000, DAY = 24 * HOUR, OPEN_ROOM = "open-room", OPENS_AT = 10 * HOUR;
const ROOM_COVERS = [0, 1, 2, 3, 4];
const roomCover = (starts: number) => ROOM_COVERS[Math.floor(starts / DAY) % ROOM_COVERS.length];
const demoCover = (group: Group, index: number) => `/assets/covers/${group.id}-${index}.webp`;
export function isDemoCover(group: Group, value: unknown): value is string {
  if (!group.demo || typeof value !== "string") return false;
  if (group.id === OPEN_ROOM) return ROOM_COVERS.some((index) => value === demoCover(group, index));
  const demo = DEMOS.find((d) => d.group.id === group.id);
  return !!demo && [...demo.past, ...demo.next].some((e) => value === demoCover(group, e.cover));
}

// Refresh bundled artwork only. A cleared cover is null and uploads belong to the organizer.
const needsCover = (group: Group, cover: string | null | undefined, index: number) =>
  cover === undefined || (cover !== demoCover(group, index) && isDemoCover(group, cover));
async function backfill({ service }: App, group: Group, id: string, index: number) {
  const changed = await service.store.transaction(async (tx) => {
    const event = await tx.get("event", id);
    if (!event || event.group !== group.id || !needsCover(group, event.cover, index)) return false;
    tx.put("event", id, { ...event, cover: demoCover(group, index) });
    return true;
  });
  if (changed) service.changed(group);
}

const text = (id: string) => (TEXTS[id] || "").trim();

/**
 * Adds the demo groups, and the sessions of theirs, that are not there yet. A server that is
 * already in use gets the sessions added here since, after the ones it has. It runs again every
 * hour: sessions that are over get their minutes, and the open room gets its next days.
 * A server for one group gets the first group.
 */
export async function seed(app: App) {
  const { service, events } = app, { store, config } = service, now = service.now();
  const owner = userId(config.devLogin ? "olivia@example.com" : config.organizer || "olivia@example.com"), max = DEV_PEOPLE[1];
  for (const { edition = 1, group: base, hour, past, next } of config.many ? DEMOS : DEMOS.slice(0, 1)) {
    const found = await service.group(base.id);
    // Someone's own group may have taken the name, or the organizer deleted this one.
    if ((found && !found.demo) || service.wasRemoved(base.id)) continue;
    const renew = !!found && (found.demoText || 0) < edition, group: Group = found || { ...base, description: text(base.id), owner, listed: true, demo: true, demoText: edition, demoChat: CHAT_EDITION };
    // Which demo sites have no chat is set once for each edition. After that it is the organizer's choice.
    if (found && (found.demoChat || 0) < CHAT_EDITION) { found.noChat = !!base.noChat; found.demoChat = CHAT_EDITION; await service.saveGroup(found); }
    if (!found) await service.saveGroup(group);
    const at = (days: number, add = 0) => zoned(now, days, hour + add, group.timeZone);
    const common = { level: ["beginner"], requires: ["Laptop", "Node.js 24"], format: "hands-on" };
    if (base.id !== "ts-circle") common.requires = ["Laptop"];
    const confirm = async (id: string, m: Pick<Past, "topics" | "summary" | "quotes" | "transcript" | "open">) => {
      await store.put("minutes", id, {
        event: id, group: group.id, status: "draft", origin: m.transcript ? "recording" : "typed", summary: m.summary,
        transcript: (m.transcript || []).map(([time, speaker, words]) => ({ at: time, speaker, text: words })),
        topics: m.topics.map((subject) => ({ words: service.subjects.label(subject), subject, ...(m.quotes?.[subject] ? { quote: m.quotes[subject] } : {}) })),
      });
      await events.saveMinutes(group, id, { topics: m.topics, summary: m.summary, open: !!m.open }, "confirmed");
    };
    // Minutes someone typed get the new words too. Those from a recording are what was really said.
    const reword = async (id: string, m?: Pick<Past, "topics" | "summary">) => {
      const there = m && await store.get("minutes", id);
      if (there?.origin === "typed") await events.saveMinutes(group, id, { topics: m!.topics, summary: m!.summary }, there.status);
    };
    const show = async (p: Past) => {
      const there = p.open && await store.get("minutes", p.id);
      if (there && there.status === "confirmed" && there.summary && !there.open) await store.put("minutes", p.id, { ...there, open: true });
    };
    for (const p of past) {
      if (found) {
        const previous = await store.get("event", p.id);
        if (previous && previous.cover === undefined) await backfill(app, group, p.id, p.cover);
        if (renew && previous) { await events.change(group, p.id, (e) => ({ ...e, title: p.title, description: text(p.id), requires: common.requires })); await reword(p.id, p); await show(p); }
        continue;
      }
      await events.create(group, { ...common, cover: demoCover(group, p.cover), title: p.title, description: text(p.id), starts_at: at(-p.daysAgo), ends_at: at(-p.daysAgo, 2), capacity: 20, deadline: at(-p.daysAgo, -3), subjects: p.topics }, p.id);
      await confirm(p.id, p);
    }
    let before = now;
    for (const n of next) {
      if (found?.removedSessions?.includes(n.id)) continue;
      const there = found && await store.get("event", n.id);
      if (there) {
        if (needsCover(group, there.cover, n.cover)) await backfill(app, group, n.id, n.cover);
        before = Math.max(before, there.starts_ms);
        if (renew) {
          const requires = n.requires === undefined ? common.requires : n.requires;
          await events.change(group, n.id, (e) => ({ ...e, title: n.title, description: text(n.id), ...(requires ? { requires } : {}) }));
          if (there.ends_ms > now) await dress(app, group, n); else await reword(n.id, AFTER[n.id]);
        }
        // A meeting that really took place has a recording, and its minutes are the organizer's.
        const after = AFTER[n.id];
        if (after && there.ends_ms + 3 * HOUR < now && !there.recordings.length && !there.minutesError && !(await store.get("minutes", n.id))) await confirm(n.id, after);
        continue;
      }
      const on = (add: number) => (n.inDays === undefined ? zoned(before, 7, hour + add, group.timeZone) : at(n.inDays, add)), starts_at = on(0);
      await events.create(group, {
        ...common, cover: demoCover(group, n.cover), title: n.title, starts_at, ends_at: on(n.hours ?? 2), capacity: n.capacity,
        ...(n.deadline === false ? {} : { deadline: on(-3) }),
        ...(n.level === undefined ? {} : { level: n.level }), ...(n.requires === undefined ? {} : { requires: n.requires }), ...(n.format ? { format: n.format } : {}), subjects: n.subjects || [],
      }, n.id);
      await dress(app, group, n);
      before = Date.parse(starts_at);
    }
    if (renew) await service.saveGroup({ ...(await service.group(base.id))!, name: base.name, languages: base.languages, description: text(base.id), demoText: edition });
    if (found && base.id === "ts-circle") {
      const practice = await store.get("event", "ts-circle-now");
      if (practice && practice.cover === undefined) await backfill(app, group, practice.id, 1);
    }
    if (!found && config.devLogin && base.id === "ts-circle") {
      // One session that is running now, to try the meeting page.
      await events.create(group, { ...common, cover: demoCover(group, 1), title: "Open practice hour", description: text("ts-circle-now"), starts_at: new Date(now - 600_000).toISOString(), ends_at: new Date(now + 3 * HOUR).toISOString(), capacity: 20, deadline: new Date(now + HOUR).toISOString(), format: "co-working" }, "ts-circle-now");
      for (const id of ["ts-circle-1", "ts-circle-now"]) {
        const key = service.applicationId(id, userId(max.email));
        await store.put("application", key, { id: key, event: id, group: group.id, user: userId(max.email), name: max.name, at: new Date(now).toISOString() });
      }
      await events.change(group, "ts-circle-now", (e) => ({ ...e, registered: 1 }));
    }
  }
  if (config.many) await openRoom(app, owner);
}

/** Gives a session its text, its places for presenters and the fictional people. A count that real people changed stays. */
async function dress({ service, events }: App, group: Group, n: Next) {
  const { store } = service, people = PEOPLE[n.id] || [], keys = people.map((p, i) => service.applicationId(n.id, userId(`${n.id}-${i}@example.com`)));
  const real = (await store.list("application", "event", n.id)).some((a) => !a.demo && !keys.includes(a.id));
  for (const [i, p] of people.entries()) await store.put("application", keys[i], { id: keys[i], event: n.id, group: group.id, user: userId(`${n.id}-${i}@example.com`), at: new Date(service.now()).toISOString(), shown: true, ...p });
  const speakers = keys.filter((_, i) => people[i].talk);
  await events.change(group, n.id, (e) => ({
    ...e, description: text(n.id), ...(n.presenters ? { presenters: n.presenters } : {}), ...(n.openMembers ? { openMembers: true as const } : {}),
    ...(speakers.length ? { speakers: [...new Set([...(e.speakers || []), ...speakers])] } : {}), ...(real ? {} : { registered: n.registered || 0 }),
  }));
}

/** A group whose meeting is open at any hour, so that anyone who looks at the demo can try one: a session a day, for today and the next two days. */
async function openRoom(app: App, owner: string) {
  const { service, events } = app;
  const { store } = service, now = service.now(), found = await service.group(OPEN_ROOM);
  if ((found && !found.demo) || service.wasRemoved(OPEN_ROOM)) return;
  const renew = !found || (found.demoText || 0) < OPEN_ROOM_EDITION, group: Group = found || { id: OPEN_ROOM, name: "Open Room", timeZone: "UTC", languages: ["en", "ja"], subjects: ["ai-agents"], description: text(OPEN_ROOM), owner, listed: true, demo: true, demoText: OPEN_ROOM_EDITION };
  if (renew) await service.saveGroup({ ...group, description: text(OPEN_ROOM), demoText: OPEN_ROOM_EDITION });
  const today = Math.floor((now - OPENS_AT) / DAY) * DAY + OPENS_AT, day = new Intl.DateTimeFormat("en", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  for (const starts of [0, 1, 2].map((n) => today + n * DAY)) {
    const id = `${OPEN_ROOM}-${new Date(starts).toISOString().slice(0, 10)}`, ends_at = new Date(starts + DAY).toISOString();
    if (group.removedSessions?.includes(id) || await store.get("event", id)) continue;
    const cover = demoCover(group, roomCover(starts));
    await events.create(group, { cover, title: `Open all day: ${day.format(starts)}`, description: OPEN_ROOM_DAY.trim(), starts_at: new Date(starts).toISOString(), ends_at, deadline: ends_at, capacity: 30, level: ["beginner", "intermediate", "advanced"], requires: [], format: "co-working" }, id);
  }
  // Days that nobody came to leave no trace.
  let gone = false;
  for (const e of await store.list("event", "group", OPEN_ROOM)) {
    if (e.ends_ms + 3 * HOUR < now && !(await store.list("application", "event", e.id)).length) { await store.delete("event", e.id); gone = true; }
    else if (e.id.startsWith(OPEN_ROOM + "-") && needsCover(group, e.cover, roomCover(e.starts_ms))) await backfill(app, group, e.id, roomCover(e.starts_ms));
  }
  if (gone) service.changed(group);
}
