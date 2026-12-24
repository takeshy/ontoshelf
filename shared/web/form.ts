import { Subjects } from "../vocab.ts";
import { el, lang, loadSubjects, say } from "./common.ts";

export const app = document.getElementById("app")!;
export let subjects: Subjects;
export async function useSubjects(fresh = false) { subjects = new Subjects(await loadSubjects(fresh)); }
export const message = el("p", { role: "alert" });
/** Runs the work of a form or a button, once at a time: a second press while it runs does nothing. */
export const run = (work: () => Promise<unknown>) => {
  let busy = false;
  return async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const pressed = event instanceof SubmitEvent ? event.submitter : event.currentTarget, button = pressed instanceof HTMLButtonElement ? pressed : undefined;
    if (button) button.disabled = true;
    message.textContent = "";
    try { await work(); } catch (error) { message.textContent = (error as Error).message; message.scrollIntoView({ block: "center" }); }
    finally { busy = false; if (button) button.disabled = false; }
  };
};
// A label around several buttons would press the first one, so those get a plain box.
export const field = (label: string, input: HTMLElement, hint?: string) => el(input.tagName === "SPAN" ? "div" : "label", { className: "field" }, el("span", {}, label), input, hint ? el("small", {}, hint) : null);
export const lines = (text: string) => text.split(/[\n,、]/).map((s) => s.trim()).filter(Boolean);

/** Subjects are picked from the vocabulary, by typing a name in any language. */
export function subjectPicker(chosen: string[]) {
  const picked = new Set(chosen), list = el("span", { className: "chips" }), options = el("div", { className: "options" });
  const input = el("input", { type: "text", placeholder: say("Type a subject", "分野の名前を入力") });
  const draw = () => list.replaceChildren(...[...picked].map((id) => el("button", { type: "button", className: "chip", title: say("Remove", "外す"), onclick: () => { picked.delete(id); draw(); } }, `${subjects.label(id, lang)} ×`)));
  const add = (id: string) => { picked.add(id); input.value = ""; options.replaceChildren(); draw(); };
  input.addEventListener("input", () => {
    if (!input.value.trim()) return options.replaceChildren();
    const found = subjects.lookup(input.value, lang), views = found.id ? [subjects.view(found.id, lang)] : found.candidates;
    options.replaceChildren(...views.slice(0, 12).map((v) => el("button", { type: "button", className: "secondary", onclick: () => add(v.id) }, v.name)));
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const { id } = subjects.lookup(input.value, lang); if (id) add(id); } });
  draw();
  return { box: el("span", { className: "picker" }, list, input, options), get: () => [...picked], add, set: (ids: string[]) => { picked.clear(); for (const id of ids) picked.add(id); draw(); } };
}
