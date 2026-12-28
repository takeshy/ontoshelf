import { isFull } from "../../shared/facts.ts";
import { languageName, levelName } from "../../shared/lang.ts";
import { judgeApplication, onlyFull, refusal } from "../../shared/judge.ts";
import type { EventFacts } from "../../shared/types.ts";
import { whenAnswered } from "../../shared/web/assistant.ts";
import { coverImage, el, lang, say, when } from "../../shared/web/common.ts";
import { applyInWindow, type Outcome } from "./apply-window.ts";
import { askTogether, MOST_ASKED } from "./handover.ts";
import { open, visitPath } from "./visit.ts";

export interface Group { id: string; name: string; origin: string }
export interface Candidate { group: Group; facts: EventFacts }
/** What the chat offers: a gathering may fit and have no session planned. */
export interface Offer { group: Group; facts?: EventFacts }

export const coming = (f: EventFacts) => Date.parse(f.starts_at || "") > Date.now();
/** Why nobody can apply. A full session has a waiting list, so it is no reason. */
export const refused = (f: EventFacts) => { const judged = judgeApplication(f, undefined, { lang, onBoard: true }); return onlyFull(judged) ? "" : refusal(judged, lang); };

/** What came of pressing Apply, by session, wherever on the page it was pressed. */
const outcomes = new Map<string, Outcome | "open">();
/** What shows an outcome: the cards of the page, and the latest candidates in the chat. */
const redraw: { page?: () => void; chat?: () => void } = {};
export const onOutcome = (run: () => void) => { redraw.page = run; };
function outcomeText(outcome: Outcome | "open"): string {
  if (outcome === "open") return say("Finish this in the window that opened.", "開いた窓で、手続きを終えてください。");
  if (outcome.kind === "applied") return say("You have applied.", "申し込みました。");
  if (outcome.kind === "waiting") return say("You are on the waiting list. When a seat becomes free, the first in line gets it at once.", "キャンセル待ちに入りました。席が空くと、先に並んだ人から自動で確定します。");
  return outcome.reason || "";
}
async function apply({ group, facts }: Candidate) {
  const key = `${group.id}/${facts.event_id}`, set = (outcome: Outcome | "open") => { outcomes.set(key, outcome); redraw.page?.(); redraw.chat?.(); };
  if (outcomes.get(key) === "open") return;
  const answer = applyInWindow(group.origin, facts.event_id);
  set("open"); set(await answer);
}

/** What to do with a session: read about it on the group's site, inside this page, apply in the group's window, or ask the group. */
export function choices(candidate: Candidate, ask?: HTMLElement): HTMLElement[] {
  const { group, facts } = candidate, outcome = outcomes.get(`${group.id}/${facts.event_id}`), settled = outcome === "open" || outcome?.kind === "applied" || outcome?.kind === "waiting";
  const can = coming(facts) && !refused(facts) && !settled, full = isFull(facts);
  return [
    el("div", { className: "actions" },
      el("button", { type: "button", className: "secondary", onclick: () => void open(visitPath(group.id, facts.source)) }, say("Details", "詳しく")),
      can && facts.apply_url ? el("a", { className: "button", href: facts.apply_url, target: "_blank", rel: "noopener noreferrer", title: new URL(facts.apply_url).host }, say("Apply ↗", "申し込む ↗"))
        : can ? el("button", { type: "button", onclick: () => void apply(candidate) }, full ? say("Join the waiting list", "キャンセル待ちに申し込む") : say("Apply", "申し込む")) : "", ask || ""),
    ...(outcome ? [el("p", { role: "status", className: "outcome" }, outcomeText(outcome))] : []),
  ];
}

/** What the session is like, in one line: what it does not state is left out. */
const about = (f: EventFacts) => [f.languages?.map((l) => languageName(l, lang)).join(say(", ", "、")), f.level?.map((l) => levelName(l, lang)).join(say(", ", "、")),
  isFull(f) ? say("Full", "満席") : f.capacity === undefined ? "" : say(`Seats left: ${f.capacity - (f.registered || 0)}`, `残り${f.capacity - (f.registered || 0)}席`),
  f.requires?.length ? say(`Bring: ${f.requires.join(", ")}`, `持ち物：${f.requires.join("、")}`) : ""].filter(Boolean).join(" · ");

/** A button that takes a gathering off a list, so that the visitor narrows it down before asking. */
export const remover = (name: string, run: () => void) => el("button", { type: "button", className: "remove", title: say("Remove from the list", "候補から外す"), "aria-label": say(`Remove ${name} from the list`, `${name}を候補から外す`), onclick: run }, "×");

/** Puts the candidates under the answer in the chat, whatever the AI wrote. Only the latest ones stay. */
export function offerInChat(candidates: Offer[], ask?: (ids: string[]) => void) {
  whenAnswered(() => {
    const messages = document.querySelector("#ns-msgs");
    document.querySelector("#ns-msgs .candidates")?.remove();
    if (!messages || !candidates.length) return;
    const box = el("div", { className: "ns-msg bot candidates" });
    let kept = candidates;
    const asking = ({ id }: Group) => (ask ? el("button", { type: "button", className: "secondary", onclick: () => ask([id]) }, say("Ask with AI", "AIで質問する")) : undefined);
    const one = (offer: Offer) => {
      const { group, facts } = offer, remove = ask && kept.length > 1 ? remover(group.name, () => { kept = kept.filter((k) => k !== offer); draw(); }) : "";
      return facts
        ? el("section", {}, remove, coverImage(facts.cover_url), el("p", {}, el("strong", {}, facts.title || facts.event_id), el("br"), `${group.name} · ${when(facts.starts_at)}`, el("br"), el("small", {}, about(facts))), ...choices({ group, facts }, asking(group)))
        : el("section", {}, remove, el("p", {}, el("strong", {}, group.name), el("br"), say("The next session is not planned yet.", "次の回は、まだ決まっていません。")),
          el("div", { className: "actions" }, el("button", { type: "button", className: "secondary", onclick: () => void open(visitPath(group.id)) }, say("Details", "詳しく")), asking(group) || ""));
    };
    const together = () => {
      const some = kept.slice(0, MOST_ASKED).map((k) => k.group.id), back = kept.length < candidates.length;
      if (!ask || (some.length < 2 && !back)) return "";
      return el("div", { className: "actions together" },
        some.length > 1 ? el("button", { type: "button", onclick: () => ask(some) }, askTogether(some.length, kept.length, lang)) : "",
        back ? el("button", { type: "button", className: "secondary", onclick: () => { kept = candidates; draw(); } }, say("Put all back", "全部戻す")) : "",
        kept.length > MOST_ASKED ? el("small", {}, say(`Up to ${MOST_ASKED} at once. Remove others with ×.`, `一度に${MOST_ASKED}つまで。×で外して絞れます。`)) : "");
    };
    const draw = () => box.replaceChildren(...kept.map(one), together());
    draw(); redraw.chat = draw;
    messages.append(box);
    // From the start of the answer, not only its last button.
    const answer = box.previousElementSibling || box;
    messages.scrollTop += answer.getBoundingClientRect().top - messages.getBoundingClientRect().top - 10;
  });
}
