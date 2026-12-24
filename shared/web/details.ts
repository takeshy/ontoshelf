import { isId, plainLine, readFacts } from "../facts.ts";
import type { EventFacts } from "../types.ts";

/** What a board may ask a gathering about, beyond the facts it compares. Exactly one is meant, or none for the coming sessions. */
export interface Question { event_id?: string; topic?: string; past?: boolean }
/** What someone at the gathering wrote about a session, and opened to everyone. */
export interface Notes { summary?: string; talks?: string[] }
export interface Details { asked: Question; sessions: EventFacts[]; notes: Record<string, Notes> }
export const DETAILS_KEY = "event_details", MOST_SESSIONS = 10;

/** The question as one fixed sentence: it is all that one site's agent says to the other's. Under 140 characters. */
export const askFor = ({ event_id, topic, past }: Question) =>
  event_id ? `Details of session ${event_id}, please.` : topic ? `Details of the sessions about ${topic}, please.` : past ? "Details of the past sessions, please." : "Details of the coming sessions, please.";
/** Reads that sentence again, for a site whose agent has no model of its own to read it. */
export function questionIn(request: string): Question | undefined {
  const [, event_id, topic, which] = /\bDetails of (?:session ([a-z0-9-]+)|the sessions about ([a-z0-9-]+)|the (past|coming) sessions), please/.exec(request) || [];
  return event_id ? { event_id } : topic ? { topic } : which ? (which === "past" ? { past: true } : {}) : undefined;
}

/** Takes only what answers this question and points to the site that was asked. An answer to an earlier question is none. */
export function readDetails(value: unknown, question: Question, origin: string): Details | undefined {
  const raw = value as { asked?: Question; sessions?: unknown; notes?: Record<string, { summary?: unknown; talks?: unknown }> } | undefined;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.sessions) || askFor(raw.asked || {}) !== askFor(question)) return undefined;
  const sessions = raw.sessions.slice(0, MOST_SESSIONS).map((v) => readFacts(v, origin)).filter((f) => f !== null), notes: Details["notes"] = {};
  for (const { event_id } of sessions) {
    const note = raw.notes && typeof raw.notes === "object" && Object.hasOwn(raw.notes, event_id) ? raw.notes[event_id] : undefined, summary = plainLine(note?.summary, 1500);
    const talks = (Array.isArray(note?.talks) ? note.talks : []).slice(0, 10).map((t) => plainLine(t, 300)).filter((t) => t !== undefined);
    if (isId(event_id) && (summary || talks.length)) notes[event_id] = { ...(summary ? { summary } : {}), ...(talks.length ? { talks } : {}) };
  }
  return { asked: question, sessions, notes };
}
