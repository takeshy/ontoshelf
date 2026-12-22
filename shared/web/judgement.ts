import { inLang } from "../lang.ts";
import type { Condition, Judgement } from "../judge.ts";
import type { Status } from "../types.ts";
import { el, lang, say } from "./common.ts";

export const statusText = (status: Status) => ({
  entailed: say("Fits", "合う"), refuted: say("Does not fit", "合わない"), unknown: say("Undecided", "未確定"),
})[status];
export const conditionName = (key: Condition["key"]) => ({
  seats: say("Seats left", "残席"), deadline: say("Before the deadline", "締め切り前"), duplicate: say("First application", "初めての申し込み"),
  subject: say("Subject", "分野"), language: say("Language", "言語"), level: say("Level", "対象レベル"), requires: say("Things to bring", "持ち物・環境"), schedule: say("Your plans", "予定の重なり"),
})[key];
const mark: Record<Status, string> = { entailed: "✓", refuted: "✕", unknown: "?" };

/** One row per condition: which are met, which are not, and which fact is still missing. */
export function conditionList(judgement: Judgement) {
  return el("ul", { className: "conditions" }, ...judgement.conditions.map((c) =>
    el("li", { className: c.status }, el("span", { ariaHidden: "true" }, mark[c.status]), " ", conditionName(c.key), ": ",
      c.status === "entailed" ? say("yes", "満たす") : c.status === "refuted" ? say("no", "満たさない") : say("not known", "分からない"),
      c.items?.length ? ` (${c.items.join(", ")})` : "")));
}
export const proof = (judgement: Judgement) => el("details", {}, el("summary", {}, say("How this was decided", "判定の根拠")),
  el("pre", {}, [judgement.explanation, judgement.eventExplanation].filter(Boolean).join("\n\n")),
  judgement.sources.length ? el("p", {}, say("Facts from: ", "事実の出典："), ...judgement.sources.map((url) => el("a", { href: inLang(url, lang) }, url))) : null);
