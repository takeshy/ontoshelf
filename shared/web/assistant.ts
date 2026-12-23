import { el, lang, say } from "./common.ts";
import { arrangeSettings } from "./ai-settings.ts";
import { chosen, filler, state, type Fill } from "./on-device.ts";
import { sendOnce } from "./once.ts";

// Mounts the agent runtime in the page. The runtime is the reference implementation, unchanged,
// served from /runtime. It keeps the visitor's key in this browser and calls the model itself.
export interface ActionContext { requestId: string; signal?: AbortSignal; callerOrigin?: string; slyData: Record<string, unknown> }
export interface ActionDefinition {
  name: string; description: string; effect: "read" | "write" | "irreversible"; availability: "local-only" | "bridge";
  callerOrigins?: string[]; confirmsInWindow?: boolean; slyData?: { reads?: string[]; writes?: string[] };
  inputSchema: object; execute: (args: any, context: ActionContext) => unknown;
}
export interface Actions { register(definition: ActionDefinition): unknown }
interface Item { action: string; description: string; origin: string; effect: string; arguments: Record<string, unknown> }
interface Engine {
  mockLLM: boolean; publisherFundedLLM: boolean; byokKey: string;
  onActionConfirm(items: Item[]): Promise<boolean>; onConsent(info: object): Promise<string>; runTurn(...args: unknown[]): Promise<unknown>;
}
export interface ChatRequest { messages: { role: string; content?: unknown }[]; onContentDelta?: (text: string) => void; signal?: AbortSignal }
export interface ChatReply { content: string; toolCalls: { id: string; type: "function"; function: { name: string; arguments: string } }[]; finishReason: string; usage: null; model: string }
type Chat = (request: ChatRequest) => Promise<ChatReply>;
/** What the dialog says before an irreversible action. A refusal opens no dialog. */
export interface Review { title: string; sentence: string; confirm: string; details: [string, string][] }

let engine: Engine | undefined;
const afterTurn: (() => void)[] = [];
let turns = 0;
/** Runs something once the assistant has finished its answer, such as going to another page. */
export function whenAnswered(run: () => void) { if (turns) afterTurn.push(run); else run(); }

export const hasKey = () => !!engine && (engine.mockLLM || engine.publisherFundedLLM || (!!engine.byokKey && engine.byokKey !== "demo"));

/** Puts a question in the chat and sends it, as if the visitor typed it. */
export function ask(text: string): boolean {
  const input = document.querySelector<HTMLInputElement>("#ns-input"), send = document.querySelector<HTMLButtonElement>("#ns-send");
  if (!input || !send) return false;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  if (!hasKey()) { document.querySelector<HTMLButtonElement>("#assistant-status button")?.click(); return false; }
  send.click();
  return true;
}

function dialog(review: Review): Promise<boolean> {
  return new Promise((resolve) => {
    const box = el("dialog", { className: "review", "aria-labelledby": "review-title" },
      el("h2", { id: "review-title", tabIndex: -1, autofocus: true }, review.title), el("p", {}, review.sentence),
      el("dl", { className: "facts" }, ...review.details.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])),
      el("div", { className: "actions" },
        el("button", { type: "button", onclick: () => box.close("confirm") }, review.confirm),
        el("button", { type: "button", className: "secondary", onclick: () => box.close("decline") }, say("Don't apply", "申し込まない"))));
    box.addEventListener("close", () => { box.remove(); resolve(box.returnValue === "confirm"); });
    document.body.append(box);
    box.showModal();
  });
}
export const confirmDialog = dialog;

export async function mount(options: { base: string; greeting: string; review?: (action: string, args: Record<string, unknown>) => Promise<Review>; onDevice?: (fill: Fill) => Chat }) {
  const status = document.getElementById("assistant-status")!;
  try {
    const [{ boot }, { providerForApiKey }, model] = await Promise.all([import("/runtime/index.js" as string), import("/runtime/ui.js" as string), options.onDevice ? state() : undefined]);
    const computer = model && { state: model, inUse: model === "available" && chosen() };
    const booted = await boot("#agent-app", { originUrl: options.base, sandboxWorkerUrl: new URL("/runtime/sandbox-worker.js", location.origin).href,
      // Not a key, and an address no browser can parse or fetch: they only tell the runtime that an AI is there.
      // The model below answers in its place.
      ...(computer?.inUse ? { router: "https://[on-device]", byokKey: "on-device" } : {}) });
    if (computer?.inUse) booted.engine.top.llm.chat = options.onDevice!(filler());
    engine = booted.engine as Engine;
    const ja = lang === "ja" ? await import("./chat-ja.ts") : undefined;
    const current = engine, defaultReview = current.onActionConfirm, runTurn = current.runTurn.bind(current);
    current.onActionConfirm = async (items) => {
      if (!options.review || items.some((i) => i.origin !== location.origin)) return defaultReview(items);
      if (items.length > 1) throw new Error("Nothing ran. Ask for one application at a time.");
      return dialog(await options.review(items[0].action, items[0].arguments));
    };
    current.runTurn = async (...args) => {
      turns += 1;
      try { return await runTurn(...args); } finally {
        turns -= 1;
        // Leave the answer on the screen first.
        if (!turns) for (const run of afterTurn.splice(0)) setTimeout(run, 0);
      }
    };
    if (hasKey()) {
      status.textContent = computer?.inUse ? say("The assistant is ready. This computer's AI answers, and finds study groups only.", "アシスタントを使えます。このパソコンのAIが答えます。できるのは勉強会を探すことだけです。") : say("The assistant is ready.", "アシスタントを使えます。");
      document.getElementById("assistant")!.classList.toggle("on-device", !!computer?.inUse);
      const note = document.querySelector("#assistant > .note");
      if (computer?.inUse && note) note.textContent = say("Your messages are read by the AI on this computer. Only the conditions you see under “What I understood” go to our server, to search.", "あなたの発言は、このパソコンのAIが読みます。当サービスのサーバーへ送るのは、検索のための「読み取った条件」だけです。");
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) first.textContent = options.greeting;
    } else {
      // The runtime explains the key in three places. One is enough: the line above the chat, with a button to the form.
      document.getElementById("assistant")!.classList.add("no-key");
      const first = document.querySelector("#ns-msgs .ns-msg.bot"), repeated = document.querySelector("#agent-app .ns-settings-body > .ns-hint.warn:last-child, #agent-app #ns-profile-hint");
      if (first) first.textContent = options.greeting;
      if (repeated) repeated.textContent = "";
      const form = document.querySelector<HTMLDetailsElement>("#agent-app .ns-settings");
      if (form) form.open = false;
      status.replaceChildren(model && model !== "unavailable" ? say("To talk to it, connect an AI first. This computer has one you can use for free, with no account.", "相談するには、先にAIをつなぎます。このパソコンのAIなら、無料で、アカウントなしで使えます。")
        : say("To talk to it, connect an AI first. You can start for free with an OpenRouter account.", "相談するには、先にAIをつなぎます。OpenRouterのアカウントがあれば、無料で始められます。"), " ",
        el("button", { type: "button", className: "secondary", onclick: () => { if (form) { form.open = true; form.scrollIntoView({ behavior: "smooth", block: "start" }); } } }, say("Connect an AI", "AIをつなぐ")));
    }
    arrangeSettings(document.getElementById("agent-app")!, providerForApiKey, computer);
    sendOnce(document.getElementById("agent-app")!);
    if (ja) ja.speakJapanese(document.getElementById("agent-app")!);
    return booted;
  } catch (error) {
    status.textContent = say("The assistant could not load. The rest of this page still works.", "アシスタントを読み込めませんでした。ほかの部分はそのまま使えます。");
    console.error("Assistant startup failed", error);
    return null;
  }
}
