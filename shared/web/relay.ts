// A group's site shown inside the board uses the AI that the visitor connected on the board.
// The board keeps the key. Only the messages go out to it, and only the answers come back.
import type { ChatReply, ChatRequest } from "./assistant.ts";
import { page } from "./common.ts";
import type { Fill } from "./on-device.ts";

export type Kind = "model" | "on-device" | "local" | "none";
/** What a framed site may tell the board. */
export type FromSite = { ontoshelf: "ai" } | { ontoshelf: "connect" } | { ontoshelf: "sign-in"; at: string };
export type Work = { chat: Pick<ChatRequest, "messages" | "tools"> } | { fill: Omit<Parameters<Fill>[0], "signal"> };
export type ToBoard = ({ id: number } & Work) | { id: number; stop: true };
export type ToSite = { id: number; delta: string } | { id: number; done: unknown } | { id: number; error: string };

export const tellBoard = (message: FromSite) => window.parent.postMessage(message, page.board);

export interface Relayed { kind: Kind; chat(request: ChatRequest): Promise<ChatReply>; fill: Fill }
export function boardsAi(): Promise<Relayed | undefined> {
  return new Promise((resolve) => {
    const late = setTimeout(() => { window.removeEventListener("message", hear); resolve(undefined); }, 5000);
    const hear = (event: MessageEvent) => {
      if (event.origin !== page.board || event.source !== window.parent || event.data?.ontoshelf !== "ai") return;
      clearTimeout(late); window.removeEventListener("message", hear);
      const port = event.ports[0], open = new Map<number, (message: ToSite) => void>();
      let last = 0;
      if (port) port.onmessage = ({ data }) => open.get(data.id)?.(data);
      const send = (work: Work, signal?: AbortSignal, delta?: (text: string) => void) => new Promise<unknown>((done, fail) => {
        const id = ++last, stop = () => { port.postMessage({ id, stop: true } satisfies ToBoard); end(); fail(signal!.reason); }, end = () => { open.delete(id); signal?.removeEventListener("abort", stop); };
        if (signal?.aborted) return fail(signal.reason);
        signal?.addEventListener("abort", stop, { once: true });
        open.set(id, (message) => {
          if ("delta" in message) return delta?.(message.delta);
          end();
          if ("error" in message) fail(new Error(message.error)); else done(message.done);
        });
        // Only plain data crosses.
        port.postMessage({ id, ...JSON.parse(JSON.stringify(work)) } satisfies ToBoard);
      });
      resolve({
        kind: port ? event.data.kind : "none",
        chat: ({ messages, tools, signal, onContentDelta }) => send({ chat: { messages, tools } }, signal, onContentDelta) as Promise<ChatReply>,
        fill: ({ signal, ...form }) => send({ fill: form }, signal),
      });
    };
    window.addEventListener("message", hear);
    tellBoard({ ontoshelf: "ai" });
  });
}
