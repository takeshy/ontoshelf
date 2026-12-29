import type { Lang } from "../../shared/lang.ts";
/** The conditions go from the start page to the page that asks, in this tab's sessionStorage. */
export const HANDOVER = "ontoshelf:ask";
/** How many gatherings can be asked at once. Each one is asked with the visitor's permission and AI, and the runtime runs four at a time. */
export const MOST_ASKED = 4;
/** The board or a comparison in this tab. Never trust a return address from browser storage. */
export function boardPath(value: unknown): string | undefined {
  return typeof value === "string" && /^\/(?:ask\/[a-z0-9,-]+\/)?(?:[?#].*)?$/.test(value) ? value : undefined;
}
/** The words of the button that asks the first ones of a list. */
export const askTogether = (asked: number, all: number, lang: Lang) => lang === "ja" ? `${all > asked ? "上から" : "この"}${asked}つにまとめて質問する` : all > asked ? `Ask the first ${asked} at once` : `Ask ${asked === 2 ? "both" : `all ${asked}`} at once`;
