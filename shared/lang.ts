import type { Format, Level } from "./types.ts";

/** English is what everyone sees first. A visitor switches to Japanese in the page's header. */
export type Lang = "en" | "ja";
/** One sentence in every language of the pages. */
export type Words = Record<Lang, string>;
export const pick = (lang: Lang) => (en: string, ja: string) => (lang === "ja" ? ja : en);

/** A link to another of these sites, which keeps the visitor's language. Each site remembers it for itself. */
export function inLang(address: string, lang: Lang): string {
  if (lang === "en" || !URL.canParse(address)) return address;
  const url = new URL(address);
  url.searchParams.set("lang", lang);
  return url.href;
}

const LEVEL: Record<Level, Words> = { beginner: { en: "Beginner", ja: "初級" }, intermediate: { en: "Intermediate", ja: "中級" }, advanced: { en: "Advanced", ja: "上級" } };
const FORMAT: Record<Format, Words> = {
  talk: { en: "Talks", ja: "発表" }, "hands-on": { en: "Hands-on", ja: "ハンズオン" }, reading: { en: "Reading", ja: "輪読" }, "co-working": { en: "Co-working", ja: "もくもく会" }, discussion: { en: "Discussion", ja: "ディスカッション" },
};
export const levelName = (level: Level, lang: Lang) => LEVEL[level][lang];
export const formatName = (format: Format, lang: Lang) => FORMAT[format][lang];
