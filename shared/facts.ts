import { FORMATS, LEVELS, type EventFacts, type Format, type Level } from "./types.ts";

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
/** ISO 8601 with an offset: a time without one means a different moment for each reader. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
export const TITLE_MAX = 80;
export const ITEM_MAX = 60;
export const CAPACITY_MAX = 100_000;

export const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
export const isLanguage = (value: unknown): value is string => typeof value === "string" && LANGUAGE.test(value);
export const isMoment = (value: unknown): value is string =>
  typeof value === "string" && MOMENT.test(value) && Number.isFinite(Date.parse(value));
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= CAPACITY_MAX;

/** One line of plain text, without control or direction-changing characters. */
export function plainLine(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  return text ? [...text].slice(0, max).join("") : undefined;
}

function list<T>(value: unknown, max: number, pick: (item: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value) || value.length > max) return undefined;
  const out: T[] = [];
  for (const item of value) {
    const picked = pick(item);
    // One bad item makes the whole list unknown. Dropping it would claim a complete list.
    if (picked === undefined) return undefined;
    if (!out.includes(picked)) out.push(picked);
  }
  return out;
}
const only = <T>(test: (value: unknown) => value is T) => (value: unknown) => (test(value) ? value : undefined);
const nonEmpty = <T>(value: T[] | undefined) => (value?.length ? value : undefined);

const secureLink = (value: unknown) => {
  if (typeof value !== "string" || value.length > 500 || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
};

/**
 * Reads facts another site handed over. Keeps only known fields of the right type, and only
 * from the site that was asked: `origin` is that site's origin, and a fact whose source is
 * elsewhere is refused.
 */
export function readFacts(value: unknown, origin?: string): EventFacts | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!isId(raw.event_id)) return null;
  let source: string | undefined;
  try {
    const url = new URL(String(raw.source));
    if (url.protocol === "https:" || url.protocol === "http:") source = url.href;
    if (origin && url.origin !== origin) return null;
  } catch {
    if (origin) return null;
  }
  const facts: EventFacts = { event_id: raw.event_id };
  const add = <K extends keyof EventFacts>(key: K, item: EventFacts[K] | undefined) => { if (item !== undefined) facts[key] = item; };
  add("title", plainLine(raw.title, TITLE_MAX));
  // Only the gathering's public image paths, with no credentials, query or fragment.
  if (source && typeof raw.cover_url === "string") {
    const base = new URL(source).origin;
    if (raw.cover_url.startsWith(base) && /^\/(?:files\/f[a-z0-9]+\/cover|assets\/covers\/[a-z0-9_-]{1,80})\.(?:jpe?g|png|webp|gif)$/i.test(raw.cover_url.slice(base.length))) {
      facts.cover_url = raw.cover_url;
    }
  }
  add("starts_at", isMoment(raw.starts_at) ? raw.starts_at : undefined);
  add("ends_at", isMoment(raw.ends_at) ? raw.ends_at : undefined);
  add("capacity", isCount(raw.capacity) ? raw.capacity : undefined);
  add("registered", isCount(raw.registered) ? raw.registered : undefined);
  add("full", typeof raw.full === "boolean" ? raw.full : undefined);
  add("no_waiting", raw.no_waiting === true ? true : undefined);
  add("deadline", isMoment(raw.deadline) ? raw.deadline : undefined);
  add("level", nonEmpty(list(raw.level, 3, (v) => (LEVELS.includes(v as Level) ? (v as Level) : undefined))));
  add("requires", list(raw.requires, 20, (v) => plainLine(v, ITEM_MAX)));
  add("subjects", nonEmpty(list(raw.subjects, 20, only(isId))));
  add("languages", nonEmpty(list(raw.languages, 10, only(isLanguage))));
  add("format", FORMATS.includes(raw.format as Format) ? (raw.format as Format) : undefined);
  add("covered_topics", nonEmpty(list(raw.covered_topics, 40, only(isId))));
  add("apply_url", secureLink(raw.apply_url));
  add("source", source);
  return facts;
}

/** What a board keeps of a session. Seats change with every application, so only the gathering has them. */
export function withoutSeats({ capacity: _, registered: __, full: ___, no_waiting: ____, ...rest }: EventFacts): EventFacts { return rest; }
/** Whether every seat is taken. Undefined when nobody registered how many there are. */
export const isFull = ({ capacity, registered, full }: EventFacts) => (capacity !== undefined && registered !== undefined ? registered >= capacity : full);

export interface Computed {
  seatsLeft?: number;
  /** Stands in for seatsLeft when the organizer does not share the numbers. */
  full?: boolean;
  deadlinePassed?: boolean;
  scheduleClash?: boolean;
}

/** Arithmetic stays outside onto-ts. A missing input gives no value, not a guess. */
export function compute(facts: EventFacts, now: number, busy?: readonly { start: string; end: string }[]): Computed {
  const out: Computed = {};
  if (facts.capacity !== undefined && facts.registered !== undefined) out.seatsLeft = Math.max(0, facts.capacity - facts.registered);
  else if (facts.full !== undefined) out.full = facts.full;
  if (facts.deadline) out.deadlinePassed = now > Date.parse(facts.deadline);
  if (busy && facts.starts_at && facts.ends_at) {
    const start = Date.parse(facts.starts_at), end = Date.parse(facts.ends_at);
    out.scheduleClash = busy.some((plan) => Date.parse(plan.start) < end && start < Date.parse(plan.end));
  }
  return out;
}

/** Compares item names without case, width or spacing, so "Laptop " is the visitor's "laptop". */
export const fold = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\s_\-・]+/g, " ").trim();
