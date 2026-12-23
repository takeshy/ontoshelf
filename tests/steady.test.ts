import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatReply, ChatRequest } from "../shared/web/assistant.ts";

Object.assign(globalThis, { document: { getElementById: () => null }, location: { pathname: "/" } });
const { steady } = await import("../shared/web/steady.ts");
const answer = { content: "ok", toolCalls: [], finishReason: "stop", usage: null, model: "m" } satisfies ChatReply, broken = () => new TypeError("network error"), http = (status: number) => Object.assign(new Error("busy"), { status });
async function run(errors: unknown[], signal?: AbortSignal) {
  let asked = 0; const waited: number[] = [];
  const chat = steady(async () => { const error = errors[asked++]; if (error) throw error; return answer; }, async (ms) => { waited.push(ms); });
  try { return { reply: await chat({ messages: [], signal } as ChatRequest), asked, waited }; } catch (error) { return { error: error as Error, asked, waited }; }
}

test("a broken connection or a busy provider is asked again, and other errors are not", async () => {
  assert.deepEqual(await run([broken(), broken()]), { reply: answer, asked: 3, waited: [600, 2000] });
  const lost = await run([broken(), broken(), broken(), broken()]); assert.equal(lost.asked, 3); assert.match(lost.error!.message, /broke off/);
  assert.equal((await run([http(503)])).asked, 2); assert.equal((await run([http(429), http(429)])).error!.message, "busy");
  for (const status of [400, 401, 402, 404]) assert.equal((await run([http(status)])).asked, 1, String(status));
const away = () => Object.assign(new Error("Couldn’t connect"), { code: "LLM_NETWORK_ERROR" });
  assert.deepEqual((await run([away(), away()])).waited, [800, 2500]); assert.equal((await run([away(), away(), away(), away()])).asked, 3);
  assert.equal((await run([new DOMException("late", "TimeoutError")])).asked, 1); assert.equal((await run([broken()], AbortSignal.abort())).asked, 1, "not after the turn was stopped");
});
