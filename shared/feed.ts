import { isId, plainLine, readFacts } from "./facts.ts";
import type { EventFacts } from "./types.ts";

/** Every study group's site publishes this file. A board and partner groups read it. */
export const FEED_PATH = "/ontoshelf.json";
export const FEED_SESSIONS = 500;

export interface Feed {
  ontoshelf: 1;
  /** The short name the group would like in a board's addresses. */
  id: string;
  name: string;
  /** Boards that may list this group. A board lists nobody who does not name it here. */
  boards: string[];
  /** Groups this one wants to be connected to. It counts once both name each other. */
  partners: string[];
  wanted_subjects: { name: string; lang: string; note: string }[];
  /** Facts only: no people, no minutes and none of the organizer's prose. */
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
  return {
    ontoshelf: 1, id: raw.id, name, boards: origins(raw.boards), partners: origins(raw.partners),
    wanted_subjects: (Array.isArray(raw.wanted_subjects) ? raw.wanted_subjects : []).slice(0, 20).flatMap((w) => {
      const wanted = plainLine(w?.name, 60);
      return wanted ? [{ name: wanted, lang: w.lang === "ja" ? "ja" : "en", note: plainLine(w.note, 200) || "" }] : [];
    }),
    sessions: (Array.isArray(raw.sessions) ? raw.sessions : []).slice(0, FEED_SESSIONS).map((s) => readFacts(s, origin)).filter((s) => s !== null),
  };
}
