// The board's end of shared/web/relay.ts. What a site sends is untrusted: it chooses neither the
// provider nor the model, and it never sees the key.
import type { Fill } from "../../shared/web/on-device.ts";
import type { ToBoard, ToSite, Work } from "../../shared/web/relay.ts";

export const MOST_REQUESTS = 40, MOST_MINUTES = 30, MOST_BYTES = 512 * 1024;
type Chat = (request: { messages: unknown[]; tools?: unknown[]; signal: AbortSignal; onContentDelta(text: string): void }) => Promise<unknown>;
export interface Ai { chat?: Chat; fill?: Fill; key?: string }

/** The visitor's permission for one site. After the limits, the visitor is asked again. */
export class Permission {
  private asked?: Promise<boolean>;
  private used = 0;
  private until = 0;
  private ask: () => Promise<boolean>;
  private now: () => number;
  constructor(ask: () => Promise<boolean>, now = () => Date.now()) { this.ask = ask; this.now = now; }
  async take(): Promise<boolean> {
    if (!this.asked && (this.used >= MOST_REQUESTS || this.now() > this.until)) this.asked = this.ask().then((yes) => { if (yes) { this.used = 0; this.until = this.now() + MOST_MINUTES * 60_000; } return yes; }).finally(() => { this.asked = undefined; });
    if (this.asked && !(await this.asked)) return false;
    this.used += 1;
    return true;
  }
}

export function serve(port: Pick<MessagePort, "postMessage" | "onmessage">, ai: Ai, permission: Permission, refused: { declined: string; bad: string }) {
  const running = new Map<number, AbortController>();
  port.onmessage = async ({ data }: MessageEvent<ToBoard>) => {
    if (!data || !Number.isInteger(data.id)) return;
    const { id } = data, send = (message: ToSite) => port.postMessage(message);
    if ("stop" in data) { running.get(id)?.abort(); return; }
    if (running.has(id)) return;
    const { chat, fill } = data as { chat?: Extract<Work, { chat: unknown }>["chat"]; fill?: Extract<Work, { fill: unknown }>["fill"] };
    if (new Blob([JSON.stringify(data)]).size > MOST_BYTES || !(ai.chat ? Array.isArray(chat?.messages) && chat.messages.length : typeof fill?.system === "string" && typeof fill.text === "string")) return send({ id, error: refused.bad });
    const controller = new AbortController(), { signal } = controller;
    running.set(id, controller);
    try {
      if (!(await permission.take())) return send({ id, error: refused.declined });
      if (signal.aborted) return;
      const done = ai.chat ? await ai.chat({ messages: chat!.messages, ...(Array.isArray(chat!.tools) && chat!.tools.length ? { tools: chat!.tools } : {}), signal, onContentDelta: (delta) => { if (!signal.aborted) send({ id, delta }); } })
        : await ai.fill!({ system: fill!.system, text: fill!.text, schema: fill!.schema, ...(Array.isArray(fill!.examples) ? { examples: fill!.examples } : {}), signal });
      if (!signal.aborted) send({ id, done });
    } catch (error) {
      // A provider may repeat the key in its message.
      if (!signal.aborted) send({ id, error: String((error as Error).message || error).split(ai.key || "\0").join("[key]").slice(0, 600) });
    } finally { running.delete(id); }
  };
  return () => { for (const controller of running.values()) controller.abort(); port.onmessage = null; };
}
