import type { Format, Level } from "./types.ts";

/** English is what everyone sees first. A visitor switches to Japanese in the page's header. */
export type Lang = "en" | "ja";
/** One sentence in every language of the pages. */
export type Words = Record<Lang, string>;
export const pick = (lang: Lang) => (en: string, ja: string) => (lang === "ja" ? ja : en);

/** A link to another of these sites, which keeps the visitor's language. English is named too, because that site may remember Japanese. */
export function inLang(address: string, lang: Lang): string {
  if (!URL.canParse(address)) return address;
  const url = new URL(address);
  url.searchParams.set("lang", lang);
  return url.href;
}

/** The parts of a date for its block on the page. The year shows only when the date is more than half a year away. */
export function dayParts(iso: string, lang: Lang, timeZone?: string): [day: string, month: string, weekday: string] {
  const at = new Date(iso), part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { timeZone, ...options }).format(at);
  const day = new Intl.DateTimeFormat("en", { timeZone, day: "numeric" }).format(at), year = Math.abs(at.getTime() - Date.now()) > 180 * 86400_000;
  return [day, part({ month: "short", ...(year ? { year: "numeric" } : {}) }), part({ weekday: "short" })];
}

const LEVEL: Record<Level, Words> = { beginner: { en: "Beginner", ja: "初級" }, intermediate: { en: "Intermediate", ja: "中級" }, advanced: { en: "Advanced", ja: "上級" } };
const FORMAT: Record<Format, Words> = {
  talk: { en: "Talks", ja: "発表" }, "hands-on": { en: "Hands-on", ja: "ハンズオン" }, reading: { en: "Reading", ja: "輪読" }, "co-working": { en: "Co-working", ja: "もくもく会" }, discussion: { en: "Discussion", ja: "ディスカッション" },
};
export const levelName = (level: Level, lang: Lang) => LEVEL[level][lang];
export const formatName = (format: Format, lang: Lang) => FORMAT[format][lang];
/** A language in the words of the page. */
export const languageName = (code: string, lang: Lang) => { try { return new Intl.DisplayNames([lang], { type: "language" }).of(code) || code; } catch { return code; } };
