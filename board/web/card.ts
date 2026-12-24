import type { Judgement } from "../../shared/judge.ts";
import type { EventFacts } from "../../shared/types.ts";
import { el, say, when } from "../../shared/web/common.ts";
import { visitPath } from "./visit.ts";
import { conditionList, statusText } from "../../shared/web/judgement.ts";

/** Without a judgement, the visitor asked who covered a subject, and this session did. */
export interface Verdict { facts: EventFacts; judgement?: Judgement }
interface Options { notCovered: boolean; note?: string; label: (subject: string) => string; answer: (item: string, yes: boolean) => void; choices?: HTMLElement[] }

/** One group's card on the comparison page. Returns the things to bring that it asks the visitor about. */
export function fillCard(card: HTMLElement, group: { id: string; name: string }, verdict: Verdict | undefined, { notCovered, note, label, answer, choices = [] }: Options): string[] {
  const site = el("p", {}, el("a", { href: visitPath(group.id) }, say("Open this gathering's site", "この集まりのサイトを開く")));
  card.className = "card";
  card.replaceChildren(el("h3", {}, group.name));
  if (!verdict) {
    card.append(el("p", { className: "verdict" }, notCovered ? say("No past session covered it.", "扱った回はありません。") : say("This gathering handed over no facts.", "事実を受け取れませんでした。")), site);
    return [];
  }
  const { facts, judgement } = verdict;
  if (judgement) card.classList.add(judgement.status);
  card.append(el("p", { className: "verdict" }, judgement ? statusText(judgement.status) : say("Covered it", "扱いました")),
    el("p", {}, el("a", { href: visitPath(group.id, facts.source) }, facts.title || facts.event_id), el("br"), when(facts.starts_at, facts.ends_at)));
  if (!judgement) {
    if (facts.covered_topics) card.append(el("p", {}, say("Covered: ", "扱った話題："), facts.covered_topics.map(label).join(", ")));
    card.append(...choices, site);
    return [];
  }
  const open = judgement.conditions.find((c) => c.key === "requires" && c.status === "unknown")?.items || [];
  const button = (item: string, yes: boolean) => el("button", { type: "button", className: "secondary", onclick: () => answer(item, yes) }, yes ? say("Yes", "はい") : say("No", "いいえ"));
  card.append(conditionList(judgement), ...open.map((item) => el("p", { className: "question" }, say(`Do you have: ${item}? `, `「${item}」はありますか？ `), button(item, true), " ", button(item, false))), ...choices, note ? el("p", { className: "note" }, note) : "", site);
  return open;
}
