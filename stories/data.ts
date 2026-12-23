import { groupFiles } from "../packages/ontoshelf/server/agentic.ts";
import type { GroupView } from "../packages/ontoshelf/server/pages.ts";
import type { EventRecord, Group, Minutes } from "../shared/server/records.ts";
import type { Lang } from "../shared/server/pages.ts";
import { BUNDLED } from "../shared/server/vocabulary.ts";
import { zoned } from "../shared/time.ts";
import type { EventFacts } from "../shared/types.ts";
import { Subjects } from "../shared/vocab.ts";
import type { Page } from "./frame.ts";

// Every group and person here is fictional. Times are counted from now, so coming sessions stay ahead.
export const now = Date.now(), today = new Date(now).toISOString();
export const BOARD = "https://board.example.com";
export const circle: Group = {
  id: "ts-circle", name: "TypeScript Circle", owner: "olivia", timeZone: "Europe/London", languages: ["en"], subjects: ["typescript"], links: ["https://type-night.example.com"], listed: true, demo: true,
  description: "We learn TypeScript from the start, one small idea each time. Bring questions.\n\nEach session has a short talk and an exercise in pairs.",
};
export const origin = "https://ts-circle.example.com";
export const night = { id: "type-night", name: "Type Night", origin: "https://type-night.example.com" };
export const rust = { id: "rust-evenings", name: "Rust Evenings", origin: "https://rust-evenings.example.com" };

export function session(id: string, title: string, days: number, more: Partial<EventRecord> = {}): EventRecord {
  const at = (add: number) => zoned(now, days, 19 + add, circle.timeZone), starts_at = more.starts_at || at(0), ends_at = more.ends_at || at(2);
  return {
    id, group: circle.id, title, description: "", capacity: 20, registered: 0, deadline: at(-3), level: ["beginner"], requires: ["Laptop", "Node.js 24"], subjects: [], languages: [], format: "hands-on",
    share: { seats: true, topics: true }, recordings: [], ...more, starts_at, ends_at, starts_ms: Date.parse(starts_at), ends_ms: Date.parse(ends_at),
  };
}
export const coming = [
  session("ts-circle-3", "Session 3: Conditional types, gently", 5, { registered: 12, subjects: ["conditional-types"], description: "We read three small conditional types and write one together." }),
  session("ts-circle-4", "Session 4: Reading tsconfig together", 12, { capacity: 12, registered: 12, subjects: ["typescript-config"] }),
  session("ts-circle-5", "Session 5: Type guards again, with exercises", 19, { registered: 3, subjects: ["type-guards"] }),
];
export const past = [
  session("ts-circle-2", "Session 2: Generics without fear", -14, { registered: 9, covered_topics: ["generics"] }),
  session("ts-circle-1", "Session 1: Unions and type guards", -28, { registered: 11, covered_topics: ["union-types", "type-guards"] }),
];
export const running = session("ts-circle-now", "Open practice hour", 0, { starts_at: new Date(now - 600_000).toISOString(), ends_at: new Date(now + 3 * 3600_000).toISOString() });

export function facts({ id, title, starts_at, ends_at, capacity, registered, deadline, level, requires, subjects, languages, format, covered_topics }: EventRecord): EventFacts {
  return {
    event_id: id, title, starts_at, ends_at, ...(capacity === undefined ? {} : { capacity, registered }), ...(deadline ? { deadline } : {}), ...(level ? { level } : {}), ...(requires ? { requires } : {}),
    subjects: [...circle.subjects, ...subjects], languages: [...circle.languages, ...languages], ...(format ? { format } : {}), ...(covered_topics ? { covered_topics } : {}), source: `${origin}/events/${id}`,
  };
}

export const draft: Minutes = {
  event: "ts-circle-1", group: circle.id, status: "draft", origin: "recording",
  summary: "We modelled a payment as a union of two shapes.\nWe narrowed it with typeof, in and a type guard function.\nWe stopped before generics, which open the next session.",
  transcript: [{ at: "00:04", speaker: "Speaker 1", text: "Today we take one value that can have two shapes." }, { at: "12:40", speaker: "Speaker 2", text: "This function is a type guard: after it returns true, the compiler knows which shape it is." }],
  topics: [{ words: "Union types", subject: "union-types" }, { words: "Type guards", subject: "type-guards", quote: "This function is a type guard: after it returns true, the compiler knows which shape it is." }, { words: "Payment modelling" }],
};

export const max = { name: "Max Member" };
export const vocabulary = new Subjects(BUNDLED);
export const view = (lang: Lang, more: Partial<GroupView> = {}): GroupView => ({ group: circle, linked: [night], board: BOARD, recorded: true, origin, subjects: vocabulary, lang, ...more });
/** What every page of the group's site gets from its server. */
export const site = (me: object = { user: null }): Pick<Page, "api" | "files"> => ({ api: { "/api/me": me }, files: groupFiles(circle, [night], true) });
