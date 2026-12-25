import assert from "node:assert/strict";
import { test } from "node:test";
import { preferLuna, viaResponses } from "../shared/web/responses.ts";
// The runtime's own client, so that a change to it shows here.
const { LlmClient } = await import("../vendor/agentic/runtime/llm.js" as string), { API_KEY_PROVIDERS, providerForApiKey } = await import("../vendor/agentic/runtime/ui.js" as string);

const OPENAI = "https://api.openai.com/v1", tools = [{ type: "function", function: { name: "search", description: "d", parameters: { type: "object", properties: { subject: { type: "string" } } } } }];
const thought = { type: "reasoning", id: "rs_1", encrypted_content: "x", summary: [] }, call = { type: "function_call", call_id: "call_1", name: "search", arguments: '{"subject":"型ガード"}' };
/** The events in small pieces, cut anywhere, also inside a letter. */
function stream(events: object[]) {
  const bytes = new TextEncoder().encode(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } }));
}
const CREATED = { type: "response.created", response: { model: "gpt-6.2-sol" } }, DONE = { type: "response.completed", response: {} };
const refused = (message: string) => new Response(JSON.stringify({ error: { message } }), { status: 400 });

function client(answers: Response[], baseUrl = OPENAI) {
  const sent: { url: string; body: any; headers: any }[] = [];
  globalThis.fetch = viaResponses((async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)), headers: init.headers }); return answers.shift()!; }) as typeof fetch);
  return { sent, llm: new LlmClient({ baseUrl, apiKey: "test-key" }) };
}

test("OpenAI is asked at its newer address, and tools and text come back as before", async () => {
  const { sent, llm } = client([
    stream([CREATED, { type: "response.output_item.done", item: thought }, { type: "response.output_item.done", item: call }, { type: "response.output_item.done", item: { ...call, call_id: "call_2" } }, DONE]),
    stream([CREATED, { type: "response.output_text.delta", delta: "型ガードは" }, { type: "response.output_text.delta", delta: "あります。" }, DONE]),
  ]);
  const messages: object[] = [{ role: "system", content: "Rules" }, { role: "user", content: "型ガードは？" }], first = await llm.chat({ model: "gpt-6.2-sol", messages, tools });
  assert.deepEqual(first.toolCalls, ["call_1", "call_2"].map((id) => ({ id, type: "function", function: { name: "search", arguments: call.arguments } })));
  assert.equal(first.finishReason, "tool_calls"); assert.equal(first.model, "gpt-6.2-sol");
  assert.equal(sent[0].url, `${OPENAI}/responses`); assert.equal(sent[0].headers.Authorization, "Bearer test-key");
  assert.equal(sent[0].body.store, false); assert.deepEqual(sent[0].body.input, messages);
  assert.deepEqual(sent[0].body.tools, [{ type: "function", strict: false, ...tools[0].function }]);

  const deltas: string[] = [];
  const second = await llm.chat({ model: "gpt-6.2-sol", tools, onContentDelta: (t: string) => deltas.push(t), messages: [...messages, { role: "assistant", content: "", tool_calls: first.toolCalls }, { role: "tool", tool_call_id: "call_1", name: "search", content: "{}" }, { role: "tool", tool_call_id: "call_2", name: "search", content: "[]" }] });
  assert.equal(second.content, "型ガードはあります。"); assert.deepEqual(deltas, ["型ガードは", "あります。"]); assert.equal(second.finishReason, "stop");
  assert.deepEqual(sent[1].body.input.slice(2), [thought, call, { ...call, call_id: "call_2" }, { type: "function_call_output", call_id: "call_1", output: "{}" }, { type: "function_call_output", call_id: "call_2", output: "[]" }]);
});

test("a refusal and a broken answer reach the visitor", async () => {
  const wrong = client([refused("No such model")]);
  await assert.rejects(wrong.llm.chat({ model: "gpt-0", messages: [] }), /400[\s\S]*No such model/); assert.equal(wrong.sent.length, 1);
  await assert.rejects(client([stream([CREATED, { type: "response.failed", response: { error: { message: "It broke" } } }])]).llm.chat({ model: "gpt-6.2-sol", messages: [] }), /It broke/);
  await assert.rejects(client([stream([CREATED, { type: "error", error: { message: "Too long" } }])]).llm.chat({ model: "gpt-6.2-sol", messages: [] }), /Too long/);
});

test("only Luna is asked to think less", async () => {
  const { sent, llm } = client(["gpt-6-luna", "gpt-6.2-sol", "gpt-4.1"].map(() => stream([CREATED, DONE])));
  for (const model of ["gpt-6-luna", "gpt-6.2-sol", "gpt-4.1"]) await llm.chat({ model, messages: [] });
  assert.deepEqual(sent.map((s) => s.body.reasoning), [{ effort: "low" }, undefined, undefined]);
});

test("other providers get the request as the runtime wrote it", async () => {
  const { sent, llm } = client([new Response('data: {"model":"m","choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n')], "https://openrouter.ai/api/v1");
  assert.equal((await llm.chat({ model: "m", messages: [{ role: "user", content: "Hi" }], tools })).content, "ok");
  assert.equal(sent[0].url, "https://openrouter.ai/api/v1/chat/completions"); assert.ok(sent[0].body.messages);
});

test("an OpenAI key starts with GPT-6 Luna, and other keys with the runtime's choice", () => {
  const before = API_KEY_PROVIDERS.map((p: { name: string; model: string }) => [p.name, p.model]);
  preferLuna(API_KEY_PROVIDERS);
  assert.equal(providerForApiKey("sk-proj-x").model, "gpt-6-luna");
  assert.deepEqual(API_KEY_PROVIDERS.map((p: { name: string; model: string }) => [p.name, p.model]), before.map(([name, model]: string[]) => [name, name === "OpenAI" ? "gpt-6-luna" : model]));
});
