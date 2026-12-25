import { el, say } from "./common.ts";

/** How long a message may take to leave the box before Enter works again, whatever happened to it. */
const LONGEST_MS = 20_000;

/** The runtime keeps a reference to its one-line input. Forward its reads and resets
 * to the editor so that even pasted line breaks reach the existing Send handler. */
function multiline(original: HTMLInputElement, send: HTMLButtonElement) {
  const input = el("textarea", {
    id: original.id, className: original.className, rows: 1, value: original.value,
    placeholder: original.placeholder, disabled: original.disabled, enterKeyHint: "enter",
    "aria-label": say("Message to the assistant", "アシスタントへのメッセージ"),
  });
  original.replaceWith(input);
  const shortcut = navigator.platform.startsWith("Mac") ? "⌘+Enter" : "Ctrl+Enter";
  const hint = el("small", { className: "message-keys", id: "message-keys" },
    say(`Enter for a new line · ${shortcut} to send`, `Enter で改行 ・ ${shortcut} で送信`));
  input.setAttribute("aria-describedby", hint.id);
  input.parentElement!.after(hint);
  send.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) send.click();
  });

  // Browsers with field-sizing grow and shrink automatically, including on resize.
  const native = CSS.supports("field-sizing", "content");
  function fit() {
    if (native) return;
    input.style.height = "";
    if (input.value) input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }
  if (!native) {
    input.addEventListener("input", fit);
    let width = 0;
    new ResizeObserver(() => {
      if (width !== input.offsetWidth) { width = input.offsetWidth; fit(); }
    }).observe(input);
  }
  Object.defineProperties(original, {
    value: { get: () => input.value, set: (value: string) => { input.value = value; fit(); } },
    disabled: { get: () => input.disabled, set: (disabled: boolean) => { input.disabled = disabled; } },
    placeholder: { get: () => input.placeholder, set: (text: string) => { input.placeholder = text; } },
  });
  return input;
}

/**
 * Shows at once that a message was taken, and keeps a second click from sending it twice.
 * The runtime first asks the provider for its models, and until then changes nothing on the screen.
 * Only then does it take a turn. Either a new message in the chat or a hint in the settings says that
 * this wait is over. If nothing was sent, the words go back in the box.
 */
export function sendOnce(root: HTMLElement) {
  const original = root.querySelector<HTMLInputElement>("input#ns-input"), send = root.querySelector<HTMLButtonElement>("#ns-send"), messages = root.querySelector("#ns-msgs"), hint = root.querySelector("#ns-profile-hint"), bar = root.querySelector<HTMLElement>(".ns-inputbar");
  if (!original || !send || !messages || !bar) return;
  const input = multiline(original, send);
  let waiting: { text: string; draft: string; shown: HTMLElement[]; timer: ReturnType<typeof setTimeout> } | undefined;
  const over = (sent: boolean) => {
    if (!waiting) return;
    const { text, draft, shown, timer } = waiting;
    waiting = undefined;
    clearTimeout(timer);
    for (const node of shown) node.remove();
    send.removeAttribute("aria-busy");
    // What the visitor typed meanwhile stays, though the runtime empties the box when it sends.
    if (sent) { if (!input.value) original.value = draft; }
    else original.value = [text, input.value === text ? "" : input.value].filter(Boolean).join("\n");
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
    setTimeout(() => { if (waiting && !waiting.draft) original.value = ""; }, 0);
  };
  // Before the runtime's own listeners.
  root.addEventListener("click", (e) => { if ((e.target as Element).closest?.("#ns-send")) guard(e); }, true);
}
