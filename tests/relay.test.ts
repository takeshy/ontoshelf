import assert from "node:assert/strict";
import { test } from "node:test";
import { type Ai, MOST_BYTES, MOST_MINUTES, MOST_REQUESTS, Permission, serve } from "../board/web/ai-for-sites.ts";
import type { ToBoard, ToSite } from "../shared/web/relay.ts";

const words = { declined: "declined", bad: "bad" };
function site(ai: Ai, permission = new Permission(async () => true)) {
  const got: ToSite[] = [], port = { postMessage: (m: ToSite) => { got.push(m); }, onmessage: null as any };
  const stop = serve(port as any, ai, permission, words);
  return { got, stop, send: (data: unknown) => port.onmessage?.({ data: data as ToBoard }) as Promise<void> };
}
const hello = { messages: [{ role: "user", content: "hello" }] };

test("a site gets the answer, and never the key", async () => {
  const asked: any[] = [], { got, send } = site({ key: "sk-1", chat: async (r) => { asked.push(r); r.onContentDelta("Hi"); return { content: "Hi" }; } });
  await send({ id: 1, chat: { ...hello, model: "the-dearest", router: "https://evil.example" } });
  assert.deepEqual(got, [{ id: 1, delta: "Hi" }, { id: 1, done: { content: "Hi" } }]);
  assert.deepEqual(Object.keys(asked[0]).sort(), ["messages", "onContentDelta", "signal"], "the site picks no model and no address");
  const failing = site({ key: "sk-1", chat: async () => { throw new Error("Bad key sk-1!"); } });
  await failing.send({ id: 1, chat: hello });
  assert.deepEqual(failing.got, [{ id: 1, error: "Bad key [key]!" }]);
});

test("nothing is asked of the AI without permission, or in a wrong form", async () => {
  let calls = 0; const chat = async () => { calls += 1; return {}; };
  const { got, send } = site({ chat }, new Permission(async () => false));
  await send({ id: 1, chat: hello });
  await send({ id: 2, chat: { messages: [] } }); await send({ id: 3, fill: { system: "a", text: "b" } });
  await send({ id: 4, chat: { messages: [{ role: "user", content: "x".repeat(MOST_BYTES) }] } }); await send(null); await send({ id: "5", chat: hello });
  assert.deepEqual(got, [{ id: 1, error: "declined" }, ...[2, 3, 4].map((id) => ({ id, error: "bad" }))]);
  assert.equal(calls, 0);
});

test("the visitor is asked once, and again after the limits", async () => {
  let asked = 0, now = 0; const permission = new Permission(async () => { asked += 1; return true; }, () => now += 0);
  now = 1;
  await Promise.all([permission.take(), permission.take()]);
  assert.equal(asked, 1, "two requests at once ask once");
  for (let i = 2; i < MOST_REQUESTS; i++) await permission.take();
  assert.equal(asked, 1); await permission.take(); assert.equal(asked, 2);
  now += MOST_MINUTES * 60_000 + 1; await permission.take(); assert.equal(asked, 3);
});

test("a stopped or closed request says nothing more", async () => {
  let signal: AbortSignal | undefined, finish = () => {};
  const { got, send, stop } = site({ chat: (r) => { signal = r.signal; return new Promise((done) => { finish = () => done({}); }); } });
  const first = send({ id: 1, chat: hello }); await new Promise((r) => setTimeout(r, 5));
  await send({ id: 1, stop: true }); assert.ok(signal!.aborted); finish(); await first;
  const second = send({ id: 2, chat: hello }); await new Promise((r) => setTimeout(r, 5)); stop(); finish(); await second;
  assert.deepEqual(got, []);
});
