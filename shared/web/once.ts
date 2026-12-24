import { el, say } from "./common.ts";

/** How long a message may take to leave the box before Enter works again, whatever happened to it. */
const LONGEST_MS = 20_000;

/**
 * Shows at once that a message was taken, and keeps an impatient Enter or click from sending it twice.
 * The runtime first asks the provider for its models, and until then changes nothing on the screen.
 * Only then does it take a turn. Either a new message in the chat or a hint in the settings says that
 * this wait is over. If nothing was sent, the words go back in the box.
 */
export function sendOnce(root: HTMLElement) {
  const input = root.querySelector<HTMLInputElement>("#ns-input"), send = root.querySelector<HTMLButtonElement>("#ns-send"), messages = root.querySelector("#ns-msgs"), hint = root.querySelector("#ns-profile-hint"), bar = root.querySelector<HTMLElement>(".ns-inputbar");
  if (!input || !send || !messages || !bar) return;
  // The runtime gives the box a placeholder only, which is not a name for a screen reader.
  input.setAttribute("aria-label", say("Message to the assistant", "アシスタントへのメッセージ"));
  let waiting: { text: string; draft: string; shown: HTMLElement[]; timer: ReturnType<typeof setTimeout> } | undefined;
  const over = (sent: boolean) => {
    if (!waiting) return;
    const { text, draft, shown, timer } = waiting;
    waiting = undefined;
    clearTimeout(timer);
    for (const node of shown) node.remove();
    send.removeAttribute("aria-busy");
    // What the visitor typed meanwhile stays, though the runtime empties the box when it sends.
    if (sent) { if (!input.value) input.value = draft; }
    else input.value = [text, input.value === text ? "" : input.value].filter(Boolean).join(" ");
  };
  new MutationObserver((changes) => {
    const added = changes.flatMap((c) => [...c.addedNodes]).filter((n): n is HTMLElement => n instanceof HTMLElement && !n.dataset.waiting && !n.classList.contains("candidates"));
    if (added.length) over(added.some((n) => n.classList.contains("user")));
  }).observe(messages, { childList: true });
  if (hint) new MutationObserver(() => over(false)).observe(hint, { childList: true, characterData: true, subtree: true });
  input.addEventListener("input", () => { if (waiting) waiting.draft = input.value; });

  const guard = (event: Event) => {
    if (waiting) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    const text = input.value.trim();
    // While the agents work, a message is guidance for them and leaves at once.
    if (!text || bar.dataset.turnActive === "true") return;
    const shown = [el("div", { className: "ns-msg user" }, text), el("div", { className: "ns-msg bot ns-turn-status", role: "status" }, el("span", { className: "ns-turn-status-spinner", ariaHidden: "true" }), el("span", { className: "ns-turn-status-text" }, say("Sending…", "送信しています…")))];
    for (const node of shown) node.dataset.waiting = "true";
    waiting = { text, draft: "", shown, timer: setTimeout(() => over(false), LONGEST_MS) };
    send.setAttribute("aria-busy", "true");
    messages.append(...shown);
    messages.scrollTop = messages.scrollHeight;
    // The runtime reads the box in its own listener, right after this one.
    setTimeout(() => { if (waiting && !waiting.draft) input.value = ""; }, 0);
  };
  // Before the runtime's own listeners.
  root.addEventListener("keydown", (e) => { if (e.target === input && e.key === "Enter" && !e.isComposing && e.keyCode !== 229) guard(e); }, true);
  root.addEventListener("click", (e) => { if ((e.target as Element).closest?.("#ns-send")) guard(e); }, true);
}
