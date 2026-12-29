import { inLang } from "../lang.ts";
import { el, framed, lang, say } from "./common.ts";
import { boardsAi, tellBoard } from "./relay.ts";
import { arrangeSettings } from "./ai-settings.ts";
import { canResume } from "./ai-profiles.ts";
import type { LocalModel } from "./local-llm.ts";
import { chosen, development, filler, localModel, state, useLocal, type Fill } from "./on-device.ts";
import { sendOnce } from "./once.ts";
import { steady } from "./steady.ts";
import { preferLuna, viaResponses } from "./responses.ts";
import { waitForPartnerWindows } from "./partner-window.ts";

// Mounts the agent runtime in the page. The runtime is the reference implementation, unchanged,
// served from /runtime. It keeps the visitor's key in this browser and calls the model itself.
export interface ActionContext { requestId: string; signal?: AbortSignal; callerOrigin?: string; slyData: Record<string, unknown> }
export interface ActionDefinition {
  name: string; description: string; effect: "read" | "write" | "irreversible"; availability: "local-only" | "bridge";
  callerOrigins?: string[]; confirmsInWindow?: boolean; timeoutMs?: number; slyData?: { reads?: string[]; writes?: string[] };
  inputSchema: object; execute: (args: any, context: ActionContext) => unknown;
}
export interface Actions { register(definition: ActionDefinition): unknown }
interface Item { action: string; description: string; origin: string; effect: string; arguments: Record<string, unknown> }
interface Engine {
  mockLLM: boolean; publisherFundedLLM: boolean; byokKey: string;
  onActionConfirm(items: Item[]): Promise<boolean>; onConsent(info: object): Promise<string>; runTurn(...args: unknown[]): Promise<unknown>;
}
export interface ChatRequest { messages: { role: string; name?: string; content?: unknown }[]; tools?: { function: { name: string } }[]; onContentDelta?: (text: string) => void; signal?: AbortSignal }
export interface ChatReply { content: string; toolCalls: { id: string; type: "function"; function: { name: string; arguments: string } }[]; finishReason: string; usage: null; model: string; toVisitor?: boolean }
type Chat = (request: ChatRequest) => Promise<ChatReply>;
/** How this computer's AI stands in for the chat model on a page, and what it can do there. */
export interface OnDevice { can: string; chat(fill: Fill): Chat }
export const ANOTHER_AI = say("I may have misunderstood. Try rephrasing your question or switching models in AI settings.", "質問を読み違えた可能性があります。言い方を変えるか、AIモデル設定でモデルを切り替えてみてください。");
const ADVICE = say("Answered by this computer's AI. If something looks wrong, try another AI, such as Otari.", "このパソコンのAIの回答です。内容がおかしいと思ったら、Otariなど別のAIをお試しください。");
const FAILED = say("This computer's AI could not read that. Try other words, or use another AI, such as Otari.", "このパソコンのAIでは読み取れませんでした。言い方を変えるか、Otariなど別のAIをお試しください。");
/** Ends each answer with the way out for a visitor who finds it odd. */
const withAdvice = (chat: Chat, model: string, local = false): Chat => async (request) => {
  let reply: ChatReply;
  try { reply = await chat(request); } catch (error) {
    if (request.signal?.aborted) throw error;
    console.warn("On-device AI", error);
    const failure = local ? say("Check the LLM connection, model and JSON Schema support.", "LLMの接続設定、モデル名、JSON Schema対応を確認してください。") : FAILED;
    reply = { content: failure, toolCalls: [], finishReason: "stop", usage: null, model };
  }
  const { toVisitor, ...rest } = reply, content = toVisitor && reply.content !== ANOTHER_AI && !local ? `${reply.content}\n\n*${ADVICE}*` : reply.content;
  if (content) request.onContentDelta?.(content);
  return { ...rest, content, model };
};
/** What the dialog says before an irreversible action. A refusal opens no dialog. */
export interface Review { title: string; sentence: string; confirm: string; decline?: string; details: [string, string][]; fields?: HTMLElement }

let engine: Engine | undefined;
const afterTurn: (() => void)[] = [];
let turns = 0;
/** Runs something once the assistant has finished its answer, such as going to another page. */
export function whenAnswered(run: () => void) { if (turns) afterTurn.push(run); else run(); }

export const hasKey = () => !!engine && (engine.mockLLM || engine.publisherFundedLLM || (!!engine.byokKey && engine.byokKey !== "demo"));

/** A question pressed while the assistant was still loading. It is asked as soon as it can be. */
let early: string | undefined;
/** One pressed before an AI was connected. Connecting loads the page again, and then it stands in the box, ready to send. */
const UNSENT = "ontoshelf:unsent";
/** Puts a question in the chat and sends it, as if the visitor typed it. */
export function ask(text: string): boolean {
  const input = document.querySelector<HTMLTextAreaElement>("#ns-input"), send = document.querySelector<HTMLButtonElement>("#ns-send");
  if (!engine) { early = text; document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth", block: "start" }); return true; }
  if (!input || !send) return false;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  if (!hasKey()) {
    try { sessionStorage.setItem(UNSENT, JSON.stringify([location.pathname, text])); } catch { /* It stays in the box until then. */ }
    document.querySelector<HTMLButtonElement>("#assistant-status button")?.click();
    return false;
  }
  send.click();
  return true;
}

function keepUnsent() {
  try {
    const [path, text] = JSON.parse(sessionStorage.getItem(UNSENT) || "[]"), input = document.querySelector<HTMLTextAreaElement>("#ns-input");
    sessionStorage.removeItem(UNSENT);
    if (path !== location.pathname || typeof text !== "string" || !input || input.value) return;
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  } catch { /* Then the visitor asks again. */ }
}

function dialog(review: Review): Promise<boolean> {
  return new Promise((resolve) => {
    const box = el("dialog", { className: "review", "aria-labelledby": "review-title" },
      el("h2", { id: "review-title", tabIndex: -1, autofocus: true }, review.title), el("p", {}, review.sentence),
      el("dl", { className: "facts" }, ...review.details.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])), review.fields || "",
      el("div", { className: "actions" },
        el("button", { type: "button", onclick: () => { if ([...box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].every((f) => f.reportValidity())) box.close("confirm"); } }, review.confirm),
        el("button", { type: "button", className: "secondary", onclick: () => box.close("decline") }, review.decline || say("Don't apply", "申し込まない"))));
    box.addEventListener("close", () => { box.remove(); resolve(box.returnValue === "confirm"); });
    document.body.append(box);
    box.showModal();
  });
}
export const confirmDialog = dialog;

export async function mount(options: { base: string; greeting: string; review?: (action: string, args: Record<string, unknown>) => Promise<Review>; onDevice?: OnDevice }) {
  const status = document.getElementById("assistant-status")!;
  window.fetch = viaResponses(window.fetch.bind(window));
  try {
    const [{ boot }, { API_KEY_PROVIDERS, providerForApiKey }, profiles, models, { isPublishedMockRouter }, model] = await Promise.all([
      import("/runtime/index.js" as string), import("/runtime/ui.js" as string), import("/runtime/byok.js" as string),
      import("/runtime/model.js" as string), import("/runtime/engine.js" as string), options.onDevice ? state() : undefined,
    ]);
    preferLuna(API_KEY_PROVIDERS);
    // Inside the board, the AI connected there answers. The key stays there.
    const board = framed ? await boardsAi() : undefined, onBoard = board?.kind === "model";
    const selected = chosen();
    const relayed = board?.kind === "on-device" || board?.kind === "local";
    const computer = relayed && options.onDevice ? { state: "available" as const, inUse: "board" as const }
      : board && board.kind !== "none" ? undefined : model && { state: model, inUse: selected === "local" || model === "available" ? selected : undefined };
    const booted = await boot("#agent-app", { originUrl: options.base, sandboxWorkerUrl: new URL("/runtime/sandbox-worker.js", location.origin).href,
      // Not a key, and an address no browser can parse or fetch: they only tell the runtime that an AI is there.
      // The model below answers in its place.
      ...(computer?.inUse || onBoard ? { router: "https://[on-device]", byokKey: "on-device" } : {}) });
    waitForPartnerWindows(booted.engine);
    // A live switch also affects already compiled peers. The runtime never receives the local key.
    const runtime = booted.engine, compile = runtime._compile.bind(runtime);
    const blocked = !onBoard && !computer?.inUse && !!runtime.byokKey && runtime.byokKey !== "demo"
      && !canResume(profiles.loadTabByokSetup(), runtime.top.llm.baseUrl, providerForApiKey, development());
    if (blocked) runtime.byokKey = runtime.top.llm.apiKey = "";
    const localChat = (ai: LocalModel) => ai.ontology ? withAdvice(options.onDevice!.chat(ai.fill), ai.model, true) : steady(ai.chat);
    let override: Chat | undefined;
    if (onBoard) override = board.chat;
    else if (computer?.inUse === "local") override = localChat(localModel()!);
    else if (computer?.inUse) {
      const fill = relayed ? board.fill : filler();
      override = withAdvice(options.onDevice!.chat(fill), relayed ? "OntoShelf" : "Gemini Nano", board?.kind === "local");
    }
    const bind = (llm: { chat: Chat }) => {
      const normal = steady(llm.chat.bind(llm));
      llm.chat = (request) => (override || normal)(request);
    };
    bind(runtime.top.llm);
    runtime._compile = async (...args: unknown[]) => { const made = await compile(...args); bind(made.llm); return made; };
    if (override) runtime.agentRunner = null;
    engine = runtime as Engine;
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
    const assistant = document.getElementById("assistant")!;
    function showLocal(ai: LocalModel) {
      assistant.classList.remove("no-key");
      assistant.classList.add("on-device");
      const mode = ai.ontology ? say("Ontology rules", "オントロジー優先") : say("Model chooses tools", "モデルがツールを選択");
      status.textContent = say(`Using ${ai.model} (${mode}).`, `${ai.model} を使用中です（${mode}）。`) + (ai.ontology ? " " + options.onDevice!.can : "");
      const note = assistant.querySelector(":scope > .note");
      if (note) note.textContent = ai.ontology
        ? say(`Questions go directly to ${ai.server.url} for interpretation.`, `質問の読み取りのため、${ai.server.url} に直接送ります。`)
        : say(`Conversation and tool results go directly to ${ai.server.url}.`, `会話とツールの結果を ${ai.server.url} に直接送ります。`);
    }
    function connectLocal(next: LocalModel) {
      if (turns) throw new Error("busy");
      override = localChat(next);
      runtime.resetHistory();
      runtime.consent.clear();
      runtime.agentRunner = null;
      runtime.byokKey = "on-device";
      runtime.routerOverride = "https://[on-device]";
      runtime.modelOverride = next.model;
      useLocal(next);
      showLocal(next);
      const settings = assistant.querySelector<HTMLDetailsElement>(".ns-settings");
      if (settings) settings.open = false;
      keepUnsent();
      assistant.querySelector<HTMLTextAreaElement>("#ns-input")?.focus();
    }
    if (hasKey()) {
      assistant.classList.toggle("on-board", onBoard || relayed);
      assistant.classList.toggle("on-device", !!computer?.inUse);
      const note = assistant.querySelector(":scope > .note");
      if (computer?.inUse === "local") showLocal(localModel()!);
      else if (onBoard || relayed) {
        status.textContent = say("The assistant uses the AI you connected on OntoShelf.", "OntoShelfでつないだAIを使います。");
        if (note) note.textContent = say("This site never gets your key.", "このサイトにキーは渡りません。");
      } else if (computer?.inUse) {
        status.textContent = say("This computer's AI is ready. ", "このパソコンのAIを使えます。") + options.onDevice!.can;
        if (note) note.textContent = say("Your messages are read by the AI on this computer.", "あなたの発言は、このパソコンのAIが読みます。");
      } else status.textContent = say("The assistant is ready.", "アシスタントを使えます。");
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
      status.replaceChildren(framed ? say("To talk to it, connect an AI on OntoShelf first. Then it works in every gathering's site you open from there.", "相談するには、先にOntoShelfでAIをつなぎます。一度つなげば、そこから開くどのコミュニティでも使えます。") : model && model !== "unavailable" ? say("To talk to it, connect an AI first. This computer has one you can use for free, with no account.", "相談するには、先にAIをつなぎます。このパソコンのAIなら、無料で、アカウントなしで使えます。")
        : say("To talk to it, connect an AI first. You can start for free with an OpenRouter account.", "相談するには、先にAIをつなぎます。OpenRouterのアカウントがあれば、無料で始められます。"), " ",
        el("button", { type: "button", className: "secondary", onclick: () => { if (framed) tellBoard({ ontoshelf: "connect" }); else if (form) { form.open = true; form.scrollIntoView({ behavior: "smooth", block: "start" }); } } }, framed ? say("Connect an AI on OntoShelf", "OntoShelfでAIをつなぐ") : say("Connect an AI", "AIをつなぐ")));
    }
    arrangeSettings(document.getElementById("agent-app")!, {
      providers: API_KEY_PROVIDERS, identify: providerForApiKey, profiles, models, isPublishedMockRouter, blocked,
    }, computer && { ...computer, can: options.onDevice!.can }, window.parent === window ? connectLocal : undefined);
    if (computer?.inUse) document.querySelector("#agent-app .assistant-panels")!.after(el("p", { className: "another-ai" }, say("Does an answer look wrong?", "回答がおかしいと思ったら"), " ",
      el("button", { type: "button", className: "secondary", onclick: () => { const form = document.querySelector<HTMLDetailsElement>("#agent-app .ns-settings"); if (framed) tellBoard({ ontoshelf: "connect" }); else if (form) { form.open = true; form.scrollIntoView({ behavior: "smooth", block: "start" }); } } }, say("Connect another AI", "別のAIをつなぐ"))));
    if (location.hash === "#ai") { const form = document.querySelector<HTMLDetailsElement>("#agent-app .ns-settings"); if (form) { form.open = true; form.scrollIntoView({ block: "start" }); } }
    // A group's window opens on its own site, which does not know the language chosen here.
    const open = window.open.bind(window);
    window.open = (url, ...rest) => open(url && String(url).endsWith("/bridge/action-bridge.html") ? inLang(String(url), lang) : url, ...rest);
    sendOnce(document.getElementById("agent-app")!);
    if (ja) ja.speakJapanese(document.getElementById("agent-app")!);
    // Move the translated runtime button so it keeps its reset handler and busy state.
    const newChat = assistant.querySelector<HTMLButtonElement>("#ns-newchat");
    const heading = assistant.querySelector("#assistant-heading");
    if (newChat && heading) {
      newChat.removeAttribute("style");
      newChat.prepend(el("span", { ariaHidden: "true" }, "+"));
      heading.after(newChat);
    }
    if (hasKey()) keepUnsent();
    if (early) { const text = early; early = undefined; ask(text); }
    return booted;
  } catch (error) {
    status.textContent = say("The assistant could not load. The rest of this page still works.", "アシスタントを読み込めませんでした。ほかの部分はそのまま使えます。");
    console.error("Assistant startup failed", error);
    return null;
  }
}
