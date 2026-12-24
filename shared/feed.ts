import { isId, isLanguage, plainLine, readFacts, withoutSeats } from "./facts.ts";
import type { EventFacts } from "./types.ts";

/** Every gathering's site publishes this file. A board reads it. */
export const FEED_PATH = "/ontoshelf.json";
export const FEED_SESSIONS = 500;

/** What the board could add for a wanted subject. The operator checks it before anyone sees it. */
export interface Proposal {
  names: { en: string; ja?: string };
  alt: { en: string[]; ja: string[] };
  broader: string[];
}
/** Keeps a proposal only in the right form. Whether its subjects exist is for whoever uses it. */
export function readProposal(value: unknown): Proposal | undefined {
  const raw = (value || {}) as Record<string, any>, en = plainLine(raw.names?.en, 60), ja = plainLine(raw.names?.ja, 60);
  if (!en) return undefined;
  const words = (list: unknown) => (Array.isArray(list) ? [...new Set(list.slice(0, 12).map((n) => plainLine(n, 60)).filter((n) => n !== undefined))] : []);
  return {
    names: { en, ...(ja ? { ja } : {}) }, alt: { en: words(raw.alt?.en), ja: words(raw.alt?.ja) },
    broader: Array.isArray(raw.broader) ? raw.broader.slice(0, 5).filter(isId) : [],
  };
}

export interface Feed {
  ontoshelf: 1;
  /** The short name the group would like in a board's addresses. */
  id: string;
  name: string;
  /** Boards that may list this group. A board lists nobody who does not name it here. */
  boards: string[];
  wanted_subjects: { name: string; lang: string; note: string; proposal?: Proposal }[];
  /** What the gathering is about, so it can be found while no session is planned. */
  subjects: string[];
  languages: string[];
  /** The sessions to come. Facts only: no people, no minutes and none of the organizer's prose.
   * What past sessions covered is for the gathering itself to answer. */
  sessions: EventFacts[];
}

/** An address of a site as "https://host", or nothing. Plain http only where everything is local. */
export function siteOrigin(value: unknown, local = false): string | undefined {
  if (typeof value !== "string" || value.length > 300) return undefined;
  let url: URL;
  try { url = new URL(value.includes("://") ? value : `https://${value}`); } catch { return undefined; }
  if (url.username || url.password || !(url.protocol === "https:" || (local && url.protocol === "http:"))) return undefined;
  return url.origin;
}

/** Reads another site's file. Keeps only what has the right form and belongs to that site. */
export function readFeed(value: unknown, origin: string, local = false): Feed | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>, name = plainLine(raw.name, 60);
  if (raw.ontoshelf !== 1 || !name || !isId(raw.id)) return undefined;
  const origins = (list: unknown) => (Array.isArray(list) ? [...new Set(list.slice(0, 20).map((o) => siteOrigin(o, local)).filter((o) => o !== undefined))] : []);
  const some = (list: unknown, right: (v: unknown) => boolean) => (Array.isArray(list) ? [...new Set(list.slice(0, 40).filter(right) as string[])] : []);
  return {
    ontoshelf: 1, id: raw.id, name, boards: origins(raw.boards), subjects: some(raw.subjects, isId), languages: some(raw.languages, isLanguage),
    wanted_subjects: (Array.isArray(raw.wanted_subjects) ? raw.wanted_subjects : []).slice(0, 20).flatMap((w) => {
      const wanted = plainLine(w?.name, 60), proposal = readProposal(w?.proposal);
      return wanted ? [{ name: wanted, lang: w.lang === "ja" ? "ja" : "en", note: plainLine(w.note, 200) || "", ...(proposal ? { proposal } : {}) }] : [];
    }),
    sessions: (Array.isArray(raw.sessions) ? raw.sessions : []).slice(0, FEED_SESSIONS).map((s) => readFacts(s, origin)).filter((s) => s !== null).map(withoutSeats),
  };
}
