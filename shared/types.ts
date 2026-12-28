/** The facts of one session (回), as the plan's "Session facts" table defines them. A value
 * nobody registered is left out, never sent as an empty value: a rule that needs it is then
 * undecided. */
export type Level = "beginner" | "intermediate" | "advanced";
export const LEVELS: readonly Level[] = ["beginner", "intermediate", "advanced"];
export const FORMATS = ["talk", "hands-on", "reading", "co-working", "discussion"] as const;
export type Format = (typeof FORMATS)[number];

export interface EventFacts {
  event_id: string;
  title?: string;
  /** Public image on the same site as the session. */
  cover_url?: string;
  starts_at?: string;
  ends_at?: string;
  capacity?: number;
  registered?: number;
  /** Whether every seat is taken. Only where the organizer keeps the two numbers above to themselves. */
  full?: boolean;
  /** The organizer takes no waiting list: a full session is closed until someone cancels. */
  no_waiting?: true;
  deadline?: string;
  level?: Level[];
  /** What to bring or have. [] means the organizer said nothing is needed. */
  requires?: string[];
  subjects?: string[];
  languages?: string[];
  format?: Format;
  /** Only topics the organizer confirmed. */
  covered_topics?: string[];
  /** Where people apply when the site itself takes no applications, such as a form. */
  apply_url?: string;
  source?: string;
}

/** What the visitor is looking for. An axis they did not name is not part of the rule. */
export interface MatchRequest {
  subject?: string;
  language?: string;
  level?: Level;
  /** Items the visitor said they have, and said they do not have. Anything else is unanswered. */
  has?: string[];
  lacks?: string[];
  /** The visitor's own plans. [] means they said they are free. */
  busy?: { start: string; end: string }[];
}

/** Passed from the top page to the page that asks through sessionStorage. */
export interface Conditions {
  subject?: string;
  language?: string;
  level?: Level;
  format?: Format;
  from?: string;
  to?: string;
  /** The session found for each group, by group id. */
  events?: Record<string, string>;
}

export type Status = "entailed" | "refuted" | "unknown";
