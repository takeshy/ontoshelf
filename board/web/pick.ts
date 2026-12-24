import { el, say } from "../../shared/web/common.ts";
import { MOST_ASKED } from "./handover.ts";

/** The gatherings the visitor ticked, by id. A gathering can be in the list and in the chat, and both show the same. */
const picked = new Map<string, string>();
const boxes = new Set<HTMLInputElement>();
let go: (ids: string[]) => void = () => {};
const bar = el("div", { className: "picked", role: "region", hidden: true });
bar.setAttribute("aria-label", say("Gatherings to ask", "質問するコミュニティ"));

function draw() {
  for (const box of boxes) {
    if (!box.isConnected) { boxes.delete(box); continue; }
    box.checked = picked.has(box.value); box.disabled = !box.checked && picked.size >= MOST_ASKED;
  }
  bar.hidden = !picked.size;
  if (picked.size) bar.replaceChildren(
    el("p", {}, el("strong", {}, [...picked.values()].join(say(", ", "、"))), picked.size >= MOST_ASKED ? el("span", {}, say(` ${MOST_ASKED} at most`, ` ${MOST_ASKED}つまで`)) : ""),
    el("button", { type: "button", onclick: () => go([...picked.keys()]) }, say("Ask them", "質問する")));
}

/** A box that picks one gathering to ask. */
export function pickBox(id: string, name: string): HTMLElement {
  const box = el("input", { type: "checkbox", value: id, onchange: () => { if (box.checked) picked.set(id, name); else picked.delete(id); draw(); } });
  box.setAttribute("aria-label", say(`Pick ${name} to ask`, `${name}を質問する相手に選ぶ`));
  boxes.add(box); queueMicrotask(draw);
  return el("label", { className: "pick" }, box, " ", say("Pick to ask", "質問する相手に選ぶ"));
}

/** Shows what is picked at the bottom of the page, with the button that goes on. */
export function pickToAsk(next: (ids: string[]) => void) { go = next; document.body.append(bar); }
