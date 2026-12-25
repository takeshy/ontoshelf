import assert from "node:assert/strict";
import { test } from "node:test";
import { DEV_URL, localServer } from "../shared/web/local-llm.ts";
import { choose, chosen, development, localModel, useLocal } from "../shared/web/on-device.ts";
import { shell } from "../shared/server/pages.ts";

const form = {
  system: "Pick the subject.", examples: [{ from: "Learn CSS", to: { subject: "CSS" } }], text: "型ガードを学びたい",
  schema: { type: "object", properties: { subject: { type: "string" } }, required: ["subject"] },
};
const reply = (content: string, finish_reason = "stop") => Response.json({ choices: [{ message: { content }, finish_reason }] });
const remote = "https://models.example/v1";

test("only an explicit development environment permits HTTP or a missing key, on any host", (t) => {
  const original = process.env.NODE_ENV;
  t.after(() => { if (original === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original; });
  for (const env of ["production", "test", "", "development"]) {
    process.env.NODE_ENV = env;
    const html = shell({ title: "Test", lang: "en", kind: "group", script: "group", body: "" });
    assert.equal(html.includes('data-development="true"'), env === "development");
  }
  for (const url of [DEV_URL, "http://localhost/v1", "http://[::1]:8082/v1", "http://lan.example:8080/v1"]) {
    assert.throws(() => localServer(url, "key"), /URL/);
    assert.throws(() => localServer(url, ""), /URL/);
    assert.equal(localServer(url, "", true).url, url);
  }
  for (const url of [remote, "https://localhost/v1"]) {
    assert.throws(() => localServer(url, "  "), /key/);
    assert.equal(localServer(url, "", true).authenticated, false);
    assert.equal(localServer(url + "/", "key").url, url);
  }
  for (const url of ["", "file:///tmp", "ftp://localhost", "https://name:secret@host", remote + "?key=k", remote + "#k"]) {
    assert.throws(() => localServer(url, "key", true));
  }
  assert.throws(() => localServer(remote, "key\r\nsecret"));
});

test("the API key stays in memory and a saved development choice cannot enable HTTP in production", () => {
  const store = new Map(), win = { parent: {} }, dataset = { development: "true" };
  win.parent = win;
  Object.defineProperties(globalThis, {
    window: { value: win }, document: { value: { getElementById: () => ({ dataset }) } },
    localStorage: { value: { getItem: store.get.bind(store), setItem: store.set.bind(store), removeItem: store.delete.bind(store) } },
  });
  assert.equal(chosen(), undefined);
  useLocal(localServer("http://lan.example/v1", "", development()).use("qwen", false));
  assert.equal(chosen(), "local");
  const saved = [...store.entries()];
  choose();
  for (const [key, value] of saved) store.set(key, value);
  dataset.development = "false";
  assert.equal(localModel(), undefined);
  dataset.development = "true";
  assert.equal(localModel()?.ontology, false);
  win.parent = {};
  assert.equal(localModel(), undefined);
  win.parent = win;
  useLocal(localServer(remote, "secret").use("model", true));
  assert.equal(store.size, 0);
  assert.doesNotMatch(JSON.stringify(localModel()), /secret/);
  choose("chrome");
  assert.equal(chosen(), "chrome");
  choose();
  assert.equal(chosen(), undefined);
});

test("ontology mode sends only the extraction form and selected model, with no ambient credentials", async (t) => {
  const sent: Request[] = [], stop = new AbortController();
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    sent.push(new Request(url, init));
    return url.pathname.endsWith("/models") ? Response.json({ data: [{ id: "a" }, { id: "b" }] }) : reply('{"subject":"型ガード"}');
  });
  const server = localServer(remote, "secret");
  assert.deepEqual(await server.models(), ["a", "b"]);
  assert.deepEqual(await server.use("b", true).fill({ ...form, signal: stop.signal }), { subject: "型ガード" });
  assert.deepEqual(sent.map((r) => r.url), [remote + "/models", remote + "/chat/completions"]);
  for (const r of sent) {
    assert.equal(r.credentials, "omit"); assert.equal(r.redirect, "error"); assert.equal(r.headers.get("Authorization"), "Bearer secret");
  }
  const body = await sent[1].json();
  assert.equal(body.model, "b");
  assert.equal(body.tools, undefined);
  assert.deepEqual(body.response_format.json_schema.schema, form.schema);
  assert.deepEqual(body.messages, [
    { role: "system", content: form.system }, { role: "user", content: "Learn CSS" },
    { role: "assistant", content: '{"subject":"CSS"}' }, { role: "user", content: form.text },
  ]);
  stop.abort();
  assert.ok(sent[1].signal.aborted);
});

test("free mode passes the tools and history, rejects unoffered calls, and supports keyless development", async (t) => {
  const tool = { id: "call_1", type: "function", function: { name: "search", arguments: "{}" } };
  const call = () => Response.json({ choices: [{ finish_reason: "tool_calls", message: { tool_calls: [tool] } }] });
  const responses = [call(), call(), reply("A free answer")], sent: Request[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    sent.push(new Request(url, init));
    return responses.shift()!;
  });
  const { chat } = localServer("http://lan.example/v1", "", true).use("qwen", false);
  const messages = [{ role: "user", content: "search" }], tools = [{ function: { name: "search" } }];
  assert.deepEqual((await chat({ messages, tools })).toolCalls, [tool]);
  assert.equal(sent[0].headers.has("Authorization"), false);
  assert.deepEqual(await sent[0].json(), { model: "qwen", messages, tools, stream: false });
  await assert.rejects(chat({ messages }), /tool call/);
  assert.equal((await chat({ messages })).content, "A free answer");
});

test("a missing catalog, a server error and incomplete forms fail without another provider", async (t) => {
  const replies = [Response.json({ data: [] }), new Response("secret", { status: 503 }), reply("{}", "length"), reply("broken")];
  const send = t.mock.method(globalThis, "fetch", async () => replies.shift()!);
  const server = localServer(remote, "secret"), { fill } = server.use("qwen", true);
  await assert.rejects(server.models(), /No model/);
  await assert.rejects(fill(form), { message: "LLM HTTP 503" });
  await assert.rejects(fill(form), /finish/);
  await assert.rejects(fill(form), SyntaxError);
  assert.equal(send.mock.callCount(), 4);
});
