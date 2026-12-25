// Opt in with npm run check:local-llm. Use a real model and simulated tool results.
// No browser, credentials, applications or calls to other sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BUNDLED } from "../shared/server/vocabulary.ts";
import { Subjects } from "../shared/vocab.ts";
import { DEV_URL, localServer } from "../shared/web/local-llm.ts";
import { read } from "../board/web/reading.ts";
import { askFor } from "../shared/web/details.ts";
import { route } from "../shared/routing.ts";

const server = localServer(DEV_URL, "", true);
let model;
try { [model] = await server.models(); } catch (error) {
  console.error(`Start an OpenAI-compatible model server on ${DEV_URL} first. ${error.message}`);
  process.exit(1);
}

const { fill } = server.use(model, true);

// The page modules look up the language at import time.
globalThis.document = { getElementById: (id) => id === "page-data" ? { textContent: '{"lang":"ja"}' } : null };
const { onDeviceAsk } = await import("../board/web/on-device-ask.ts");
const { onDeviceGroup } = await import("../packages/ontogather/web/on-device-group.ts");
const subjects = new Subjects(BUNDLED), vocabulary = Promise.resolve(subjects);

for (const [question, wish] of [
  ["型ガードを学べるコミュニティは？", { subject: "type-guards" }],
  ["日本語でジャズピアノを練習できる会は？", { subject: "jazz-piano", language: "ja" }],
]) test(question, async () => {
  const reading = await read(question, undefined, subjects, fill, "ja");
  assert.deepEqual(reading, { kind: "search", wish });
  const step = route("Guide", { called: [], offers: (name) => name === "website_search_groups" }, { intent: reading.kind });
  assert.equal(step?.action, "website_search_groups");
});

const message = (content, ...names) => ({
  messages: [{ role: "user", content }], tools: names.map((name) => ({ function: { name } })),
});
const calls = (reply) => reply.toolCalls.map(({ function: fn }) => [fn.name, JSON.parse(fn.arguments)]);
const returned = (turn, name, result) => turn.messages.push({ role: "tool", name, content: JSON.stringify({ status: "succeeded", result }) });
for (const [question, action, args] of [
  ["日本語で参加できるのはどっち？", "website_judge_candidates", { language: "ja" }],
  ["英語で初心者が参加できるのはどっち？", "website_judge_candidates", { level: "beginner", language: "en" }],
  ["これからの回はどれくらい埋まっている？", "website_prepare_question", {}],
  ["まだ空きはある？", "website_prepare_question", {}],
  ["過去の回では何を扱った？", "website_prepare_question", { past: true }],
  ["型ガードはやった？", "website_prepare_question", { topic: "type-guards" }],
]) test(question, async () => {
  const chat = onDeviceAsk(fill, vocabulary);
  const board = message(question, "website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1", "ask_2");
  assert.deepEqual(calls(await chat(board)), [[action, args]]);
  if (action !== "website_prepare_question") return;
  const request = askFor(args), groups = ["ask_1", "ask_2"].map((ask) => ({ ask, request }));
  returned(board, action, { ok: true, groups });
  assert.deepEqual(calls(await chat(board)), groups.map(({ ask }) => [ask, { request }]));
  for (const { ask } of groups) {
    const peer = `https://${ask}.example/study_group`;
    assert.deepEqual(calls(await chat(message(request, peer))), [[peer, { request }]]);
    assert.deepEqual(calls(await chat(message(request, "website_get_event_facts"))), [["website_get_event_facts", args]]);
    returned(board, ask, { ok: true });
  }
  assert.deepEqual(calls(await chat(board)), [["website_show_answers", {}]]);
});

for (const question of ["第3回の空きはあと何席？", "次の回はあと何人申し込める？"]) test(question, async () => {
  const facts = async ({ past }) => ({ ok: true, today: "2026-12-25T10:00Z", sessions: past ? [] : [
    { event_id: "now", starts_at: "2026-12-25T09:00Z" },
    { event_id: "group-3", title: "第3回", starts_at: "2026-12-30T10:00Z" },
  ] });
  const reply = await onDeviceGroup(fill, vocabulary, facts)(message(question, "website_get_event_facts"));
  assert.deepEqual(calls(reply), [["website_get_event_facts", { event_id: "group-3" }]]);
});
