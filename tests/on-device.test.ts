import assert from "node:assert/strict";
import { test } from "node:test";
import { BUNDLED } from "../shared/server/vocabulary.ts";
import { Subjects } from "../shared/vocab.ts";
import type { ChatReply, ChatRequest } from "../shared/web/assistant.ts";

// The pages read their data from the document when they load.
(globalThis as any).document = { getElementById: () => null };
const { numbered } = await import("../shared/web/steps.ts");
const { FORM, onDeviceGroup } = await import("../packages/ontoshelf/web/on-device-group.ts");
const { factsFor, onDeviceCompare } = await import("../board/web/on-device-compare.ts");
const { ANOTHER_AI } = await import("../shared/web/assistant.ts");

const subjects = new Subjects(BUNDLED), vocabulary = Promise.resolve(subjects);
const blank = { wants: "dates_or_details", session: "not_said", number: 0, topic: "", level: "not_said", held_in: "not_said", has: [], lacks: [] };
const at = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
const session = (n: number, days: number, more = {}) => ({ event_id: `g-${n}`, title: `Session ${n}: Part ${n}`, starts_at: at(days), ends_at: at(days + 0.1), source: `https://g.example/events/g-${n}`, requires: ["Laptop"], ...more });
const past = [session(2, -7), session(1, -14)], coming = [session(3, 7), session(4, 14)];
const far = session(9, 90);
const facts = async (input: { past?: boolean; event_id?: string }) => ({ ok: true, today: at(0), sessions: input.event_id ? [...past, ...coming, far].filter((s) => s.event_id === input.event_id) : input.past ? past : coming });
const asked = (reply: ChatReply) => reply.toolCalls.map((c) => [c.function.name, JSON.parse(c.function.arguments)]);
const user = (content: string, ...tools: string[]): ChatRequest => ({ messages: [{ role: "user", content }], tools: tools.map((name) => ({ function: { name } })) });
const after = (request: ChatRequest, name: string, result: object): ChatRequest => ({ ...request, messages: [...request.messages, { role: "tool", name, content: JSON.stringify({ status: "succeeded", result }) }] });

test("the number of a session", () => {
  const titled = (title: string, id: string, days: number) => ({ event_id: id, title, starts_at: at(days) });
  assert.equal(numbered([...coming, ...past], 1)?.event_id, "g-1");
  assert.equal(numbered([titled("第12回 復習", "a", 1), titled("第2回 内包表記", "b", 2)], 2)?.event_id, "b");
  assert.equal(numbered([titled("Part one", "xk", -3), titled("Part two", "yk", 3)], 2)?.event_id, "yk", "without numbers, their order counts");
  assert.equal(numbered(coming, 9), undefined);
});

test("on a group's site, each wish leads to one of the page's actions", async () => {
  const cases: [object, string, object][] = [
    [{}, "website_get_event_facts", {}],
    [{ session: "next" }, "website_get_event_facts", { event_id: "g-3" }],
    [{ session: "last" }, "website_get_event_facts", { event_id: "g-2" }],
    [{ number: 4 }, "website_get_event_facts", { event_id: "g-4" }],
    [{ wants: "which_session_covered_a_topic", topic: "型ガード" }, "website_get_event_facts", { topic: "type-guards" }],
    [{ wants: "what_happened_in_it", number: 1 }, "website_get_minutes", { event_id: "g-1" }],
    [{ wants: "what_happened_in_it" }, "website_get_minutes", { event_id: "g-2" }],
    [{ wants: "can_i_join" }, "website_check_application", { event_id: "g-3" }],
    [{ wants: "can_i_join", level: "beginner", lacks: ["laptop", "a dragon"] }, "website_check_match", { event_id: "g-3", level: "beginner", lacks: ["Laptop"] }],
    [{ wants: "apply", number: 4 }, "website_apply_to_event", { event_id: "g-4" }],
    [{ wants: "cancel_application", number: 4 }, "website_cancel_application", { event_id: "g-4" }],
  ];
  for (const [form, action, input] of cases) assert.deepEqual(asked(await onDeviceGroup(async () => ({ ...blank, ...form }), vocabulary, facts)(user("?"))), [[action, input]], JSON.stringify(form));
  assert.deepEqual(Object.keys(blank).sort(), [...FORM.required].sort());
  assert.match((await onDeviceGroup(async () => ({ ...blank, wants: "apply", number: 9 }), vocabulary, facts)(user("?"))).content, /no such session/);
});

test("it stays with the session the talk is about", async () => {
  const forms = [{ ...blank, number: 4 }, { ...blank, wants: "apply", session: "same_as_before" }], chat = onDeviceGroup(async () => forms.shift(), vocabulary, facts);
  await chat(user("session 4?"));
  assert.deepEqual(asked(await chat(user("sign me up"))), [["website_apply_to_event", { event_id: "g-4" }]]);
});

test("a cancellation without a session names the one applied to, and never guesses", async () => {
  const chat = (applied: string[]) => onDeviceGroup(async () => ({ ...blank, wants: "cancel_application" }), vocabulary, facts, async () => applied)(user("cancel it"));
  assert.deepEqual(asked(await chat(["g-4", "g-1"])), [["website_cancel_application", { event_id: "g-4" }]]);
  assert.deepEqual(asked(await chat(["g-9"])), [["website_cancel_application", { event_id: "g-9" }]], "also one too far ahead for the list");
  assert.match((await chat(["g-3", "g-4"])).content, /Which session/); assert.match((await chat([])).content, /no application/);
  const said = async (content: string) => (await onDeviceGroup(async () => blank, vocabulary, facts)({ messages: [{ role: "user", content: "?" }, { role: "tool", name: "website_cancel_application", content }] })).content;
  assert.equal(await said('{"result":{"ok":true}}'), "Your application is cancelled.");
  assert.equal(await said('Error: Not possible: You have not applied to this session.'), "You have not applied to this session.");
});

test("a visitor who finds an answer wrong is told of another AI", async () => {
  assert.equal((await onDeviceGroup(async () => ({ ...blank, wants: "answer_was_wrong" }), vocabulary, facts)(user("that is wrong"))).content, ANOTHER_AI);
  const answer = await onDeviceGroup(async () => ({ ...blank, wants: "something_else" }), vocabulary, facts)(user("weather?"));
  assert.ok(answer.toVisitor && /another AI, such as Otari/.test(answer.content));
});

test("answers on a group's site repeat what the rules said", async () => {
  const chat = onDeviceGroup(async () => blank, vocabulary, facts), say = async (name: string, result: object) => (await chat(after(user("?"), name, result))).content;
  const base = { ok: true, session: "S", source: "https://g.example/", not_met: [], missing: [] };
  assert.match(await say("website_check_match", { ...base, status: "unknown", missing: [{ condition: "requires", item: "Laptop" }] }), /fits if you have: Laptop/);
  assert.match(await say("website_check_application", { ...base, status: "refuted", not_met: [{ condition: "seats" }] }), /^No.*it is full/);
  assert.match(await say("website_apply_to_event", { ok: true }), /You have applied/);
  const line = (more: object) => say("website_get_event_facts", { ok: true, sessions: [{ ...session(3, 7), when: "soon", ...more }] });
  assert.match(await line({ full: false }), /seats available/); assert.match(await line({ full: true }), /full/); assert.match(await line({}), /not open for applications/);
  assert.match((await chat({ messages: [{ role: "user", content: "?" }, { role: "tool", name: "website_apply_to_event", content: '{"status":"unknown"}' }] })).content, /do not know whether/);
});

test("the comparison asks every group with its fixed request, then lets the rules judge", async () => {
  const never = async () => { throw new Error("the page's own button needs no reading"); };
  const chat = onDeviceCompare(never, vocabulary, "Compare.", { names: ["A", "B"], complete: () => false }), start = user("Compare.", "website_get_comparison", "website_judge_candidates", "ask_1", "ask_2");
  assert.deepEqual(asked(await chat(start)), [["website_get_comparison", {}]]);
  const plan = after(start, "website_get_comparison", { ok: true, groups: [{ ask: "ask_1", request: "Facts of session a-3, please." }, { ask: "ask_2", request: "Facts of the coming sessions, please." }] });
  assert.deepEqual(asked(await chat(plan)), [["ask_1", { request: "Facts of session a-3, please." }], ["ask_2", { request: "Facts of the coming sessions, please." }]]);
  const back = after(after(plan, "ask_1", {}), "ask_2", {});
  assert.deepEqual(asked(await chat(back)), [["website_judge_candidates", {}]]);
  const answer = await chat(after(back, "website_judge_candidates", { ok: true, results: [{ name: "A", status: "entailed" }, { name: "B", status: "refuted", not_met: ["level"] }] }));
  assert.match(answer.content, /A — fits your conditions\n- B — does not fit \(Level\)/);
  assert.deepEqual(asked(await chat(user('{"request": "Facts of session a-3, please."}', "https://a.example/study_group"))), [["https://a.example/study_group", { request: "Facts of session a-3, please." }]]);
  assert.deepEqual([factsFor("Facts of session a-3, please."), factsFor("Which sessions covered Type guards? Facts, please."), factsFor("Facts of the coming sessions, please.")], [{ event_id: "a-3" }, { topic: "Type guards" }, {}]);
});

test("an application goes through the group's own agent, and only its answer counts", async () => {
  const offers = ["website_get_comparison", "website_judge_candidates", "website_prepare_application", "ask_1", "ask_2"], apply = "Apply to session b-3, please.";
  const form = { wants: "apply", group: "B", place: 0, number: 3 }, page = { names: ["A", "B"], complete: () => true };
  const chat = onDeviceCompare(async () => form, vocabulary, "Compare.", page), start = user("Apply to session 3 of B", ...offers);
  assert.deepEqual(asked(await chat(start)), [["website_prepare_application", { place: 2, session: "3" }]]);
  const ready = after(start, "website_prepare_application", { ok: true, ask: "ask_2", request: apply });
  assert.deepEqual(asked(await chat(ready)), [["ask_2", { request: apply }]]);
  const said = async (text: string) => (await chat({ ...ready, messages: [...ready.messages, { role: "tool", name: "ask_2", content: text }] })).content;
  assert.match(await said("Applied."), /^You have applied/);
  assert.match(await said("On the waiting list."), /^The session is full, so you are on the waiting list/);
  assert.match(await said("Not applied: No seats are left."), /^Nothing was applied. No seats are left/);
  assert.match(await said("Unknown: check the session's page."), /do not know whether/);
  assert.match(await said("declined"), /^Nothing was applied/);
  // The page asks for the coming sessions once when it does not know the session yet.
  const unknown = { ok: false, reason: "No such session.", ask: "ask_2", request: "Facts of the coming sessions, please." }, first = after(start, "website_prepare_application", unknown);
  assert.deepEqual(asked(await chat(first)), [["ask_2", { request: unknown.request }]]);
  const again = after(first, "ask_2", {});
  assert.deepEqual(asked(await chat(again)), [["website_prepare_application", { place: 2, session: "3" }]]);
  assert.match((await chat(after(again, "website_prepare_application", unknown))).content, /^Nothing was applied. No such session/);
});

test("the group's agent opens its window only for the fixed request", async () => {
  const chat = onDeviceCompare(async () => ({}), vocabulary, "Compare.", { names: ["A"], complete: () => true }), start = user("Apply to session a-3, please.", "website_get_event_facts", "website_apply_to_event");
  assert.deepEqual(asked(await chat(start)), [["website_apply_to_event", { event_id: "a-3" }]]);
  assert.equal((await chat(after(start, "website_apply_to_event", { ok: true }))).content, "Applied.");
  assert.equal((await chat(after(start, "website_apply_to_event", { ok: true, waiting_list: true }))).content, "On the waiting list.");
  assert.equal((await chat(after(start, "website_apply_to_event", { ok: false, reason: "Full." }))).content, "Not applied: Full.");
  assert.match((await chat({ ...start, messages: [...start.messages, { role: "tool", name: "website_apply_to_event", content: '{"status":"unknown"}' }] })).content, /^Unknown/);
});
