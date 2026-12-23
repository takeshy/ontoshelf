/** How long a message may take to leave the box before Enter works again, whatever happened to it. */
const LONGEST_MS = 20_000;

/**
 * Keeps an impatient Enter or click from sending the same message twice. The runtime first asks the
 * provider for its models, and leaves the text in the box meanwhile. Only then does it take a turn.
 * Either a new message in the chat or a hint in the settings says that this wait is over.
 */
export function sendOnce(root: HTMLElement) {
  const input = root.querySelector<HTMLInputElement>("#ns-input"), messages = root.querySelector("#ns-msgs"), hint = root.querySelector("#ns-profile-hint"), bar = root.querySelector<HTMLElement>(".ns-inputbar");
  if (!input || !messages || !bar) return;
  let since = -Infinity;
  const over = new MutationObserver(() => { since = -Infinity; });
  over.observe(messages, { childList: true });
  if (hint) over.observe(hint, { childList: true, characterData: true, subtree: true });
  const guard = (event: Event) => {
    if (performance.now() - since < LONGEST_MS) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    // While the agents work, a message is guidance for them and leaves at once.
    if (input.value.trim() && bar.dataset.turnActive !== "true") since = performance.now();
  };
  // Before the runtime's own listeners.
  root.addEventListener("keydown", (e) => { if (e.target === input && e.key === "Enter" && !e.isComposing && e.keyCode !== 229) guard(e); }, true);
  root.addEventListener("click", (e) => { if ((e.target as Element).closest?.("#ns-send")) guard(e); }, true);
}
