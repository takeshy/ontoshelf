import type { Judgement } from "../../shared/judge.ts";
import type { EventFacts } from "../../shared/types.ts";
import { coverImage, el, say, when } from "../../shared/web/common.ts";
import { visitPath } from "./visit.ts";
import { conditionList, diagramButton, statusText } from "../../shared/web/judgement.ts";

export interface Verdict { facts: EventFacts; judgement: Judgement }
interface Options { answer: (item: string, yes: boolean) => void; choices?: HTMLElement[] }

/** One group's card on the page that asks. Returns the things to bring that it asks the visitor about. */
export function fillCard(card: HTMLElement, group: { id: string; name: string }, verdict: Verdict | undefined, { answer, choices = [] }: Options): string[] {
  const site = el("p", {}, el("a", { href: visitPath(group.id) }, say("Open this gathering's site", "このコミュニティのサイトを開く")));
  card.className = "card";
  card.replaceChildren(el("h3", {}, group.name));
  if (!verdict) {
    card.append(el("p", { className: "verdict" }, say("No session is planned yet.", "次の回は、まだ決まっていません。")), site);
    return [];
  }
  const { facts, judgement } = verdict;
  card.classList.add(judgement.status);
  card.append(coverImage(facts.cover_url), el("p", { className: "verdict" }, statusText(judgement.status)),
    el("p", {}, el("a", { href: visitPath(group.id, facts.source) }, facts.title || facts.event_id), el("br"), when(facts.starts_at, facts.ends_at)));
  const open = judgement.conditions.find((c) => c.key === "requires" && c.status === "unknown")?.items || [];
  const button = (item: string, yes: boolean) => el("button", { type: "button", className: "secondary", onclick: () => answer(item, yes) }, yes ? say("Yes", "はい") : say("No", "いいえ"));
  card.append(conditionList(judgement), diagramButton(judgement, facts.title || facts.event_id), ...open.map((item) => el("p", { className: "question" }, say(`Do you have: ${item}? `, `「${item}」はありますか？ `), button(item, true), " ", button(item, false))), ...choices, site);
  return open;
}
