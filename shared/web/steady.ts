import type { ChatReply, ChatRequest } from "./assistant.ts";
import { say } from "./common.ts";

type Chat = (request: ChatRequest) => Promise<ChatReply>;
const BROKEN = /^(network error|failed to fetch|load failed|networkerror\b.*|error in input stream|the network connection was lost\.?)$/i;
/** How long to wait before each new try, in milliseconds. Empty: this error stays. */
function waits(error: unknown): number[] {
  const { name, message, code, status } = (error || {}) as { name?: string; message?: string; code?: string; status?: number };
  if (name === "AbortError" || name === "TimeoutError") return [];
  if (BROKEN.test(message || "")) return [600, 2000];
  // It never connected. When a computer's network changes, it often changes again within two seconds.
  if (code === "LLM_NETWORK_ERROR") return [800, 2500];
  return status !== undefined && [429, 500, 502, 503, 504].includes(status) ? [2500] : [];
}
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done, fail) => {
  const stop = () => { clearTimeout(timer); fail(signal!.reason); }, timer = setTimeout(() => { signal?.removeEventListener("abort", stop); done(); }, ms);
  if (signal?.aborted) return stop();
  signal?.addEventListener("abort", stop, { once: true });
});

/**
 * Asks the model again when the connection broke or the provider was busy. One request takes many
 * calls to the model, and a single broken one would end it all. Nothing happens twice: the page acts
 * only on a whole answer.
 */
export const steady = (chat: Chat, wait: typeof pause = pause): Chat => async (request) => {
  for (let tries = 0; ; tries += 1) {
    try { return await chat(request); } catch (error) {
      const next = request.signal?.aborted ? undefined : waits(error)[tries];
      if (next !== undefined) { await wait(next, request.signal); continue; }
      if (!BROKEN.test(String((error as Error)?.message || ""))) throw error;
      throw new Error(say("The connection to the AI provider broke off, also after new tries. Send your message again in a moment, or choose another model in ⚙ AI model settings.", "AIの提供元との接続が途中で切れました。やり直してもつながりませんでした。少し待ってからもう一度送るか、⚙ AIモデル設定で別のモデルを選んでください。"), { cause: error });
    }
  }
};
