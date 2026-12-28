import type { Lang, Words } from "../lang.ts";
import type { Format, Level } from "../types.ts";
import type { Proposal } from "../feed.ts";
import type { SubjectData } from "../vocab.ts";

export interface User {
  id: string; email: string; name: string;
  /** Came in by the demo link, without an account. They take no seats, and groups they start are marked as demos. */
  demo?: true;
}
export interface Session { user: User; expires: number }

export interface Group {
  id: string;
  name: string;
  description: string;
  owner: string;
  languages: string[];
  subjects: string[];
  /** The time zone the organizer types times in. */
  timeZone: string;
  /** The organizer wants it on the board. */
  listed: boolean;
  /** Its site shows no chat. The board's page can still ask its assistant. */
  noChat?: boolean;
  /** Uses neither this server's AI nor its meeting rooms: the organizer types everything, and people meet at `meetingUrl`. */
  basic?: true;
  /** Where people meet when this server runs no meetings of its own, or the group is `basic`. */
  meetingUrl?: string;
  demo?: boolean;
  /** Started by a demo visitor. There, demo visitors take seats like everyone else. */
  byVisitor?: true;
  /** Sessions of a demo group that its organizer deleted. The next start must not add them again. */
  removedSessions?: string[];
  /** Which edition of the demo texts this demo group has. A newer one replaces them once. */
  demoText?: number;
  /** The same for whether this demo site has a chat. */
  demoChat?: number;
}

/** What stays of a group its organizer deleted. The site can then tell boards to drop it, and nobody else can take its address. */
export interface Removed { id: string; owner: string; at: string }

export interface Recording { egressId: string; path: string; state: "active" | "saved" | "failed" }

export interface EventRecord {
  id: string;
  group: string;
  title: string;
  description: string;
  /** Local public path. null records a deliberate removal, including on seeded sessions. */
  cover?: string | null;
  starts_at: string;
  ends_at: string;
  capacity?: number;
  registered: number;
  /** Applications waiting for a seat, the first in line first. */
  waiting?: string[];
  /** Nobody new can join that line. Those who are in it stay. */
  noWaiting?: true;
  /** Everyone can see who takes part. */
  openMembers?: true;
  /** Places for presenters, on top of the capacity. */
  presenters?: number;
  /** Addresses of presenters the organizer named. Each holds a place. Only the organizer ever sees them. */
  invited?: string[];
  /** Applications of presenters who said what they will talk about. */
  speakers?: string[];
  /** Applications the organizer cancelled, so that the page can tell the person. */
  removed?: string[];
  deadline?: string;
  level?: Level[];
  requires?: string[];
  /** On top of the group's own. */
  subjects: string[];
  languages: string[];
  format?: Format;
  covered_topics?: string[];
  /** What the organizer lets other sites see for this session. */
  share: { seats: boolean; topics: boolean };
  recordings: Recording[];
  minutesError?: Words;
  /** The start and end again, as numbers to search by. */
  starts_ms: number;
  ends_ms: number;
}

export interface Application { id: string; event: string; group: string; user: string; name: string; at: string; waiting?: true; demo?: true;
  /** A few words to the others. */
  comment?: string;
  /** What a presenter will talk about. Only presenters have it. */
  talk?: string;
  /** Applied knowing that the list of people is public. Only then is the name on it. */
  shown?: true;
  /** Where the letters about this session go, and in which language. Nobody is shown the address. */
  email?: string;
  lang?: Lang;
}

export interface TopicCandidate {
  /** The words the draft used, and the subject they name, if any. */
  words: string;
  subject?: string;
  quote?: string;
}
export interface Minutes {
  event: string;
  group: string;
  status: "draft" | "confirmed";
  summary: string;
  transcript: { at?: string; speaker?: string; text: string }[];
  topics: TopicCandidate[];
  origin: "recording" | "typed";
  /** Subjects the organizer has chosen so far. Only in a draft, where `topics` are suggestions. */
  chosen?: string[];
  /** The organizer lets everyone read the summary. The full text stays with the members. */
  open?: boolean;
}

export interface SubjectRequest { id: string; group: string; name: string; lang: string; note: string; at: string; proposal?: Proposal;
  /** The board has the subject now, and the group was put under it. */
  added?: true }

/** A gathering's site on a board. */
export interface Site { id: string; origin: string; name: string; hidden: boolean; added_at: string }

/** A letter that waits to be sent. It is deleted once it is out, or no longer of use after `until`. */
export interface Mail { id: string; to: string; subject: string; text: string; group: string; at: number; next: number; tries: number; until: number; invite?: true }

/** An image or a file in a description. Its bytes are in the parts, as base64. */
export interface StoredFile { id: string; group: string; name: string; type: string; size: number; parts: number; at: string }

export interface Kinds {
  // Sign-in, on both kinds of server.
  session: Session;
  ticket: { user: User; host: string; nonce: string; expires: number };
  login: { returnHost?: string; nonce?: string; next: string; verifier: string; expires: number };
  // A gathering server.
  group: Group;
  removed: Removed;
  event: EventRecord;
  application: Application;
  minutes: Minutes;
  mail: Mail;
  mailDay: { id: string; total: number; by: Record<string, number> };
  file: StoredFile;
  filePart: { id: string; file: string; data: string };
  subjectRequest: SubjectRequest;
  /** One notice per id for organizers, such as a meeting server that does not answer. */
  notice: { id: string; group: string; event: string; text: Words; at: string };
  /** The board's vocabulary as it was last read. */
  vocabulary: { subjects: SubjectData[] };
  // A board.
  site: Site;
  subject: SubjectData;
  declined: { id: string };
}
export type Kind = keyof Kinds;
