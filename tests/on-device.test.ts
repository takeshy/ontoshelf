import assert from "node:assert/strict";
import { test } from "node:test";
import { BUNDLED } from "../shared/server/vocabulary.ts";
import { Subjects } from "../shared/vocab.ts";
import type { ChatReply, ChatRequest } from "../shared/web/assistant.ts";

// The pages read their data from the document when they load.
(globalThis as any).document = { getElementById: () => null };
const { askFor, questionIn, readDetails } = await import("../shared/web/details.ts");
const { numbered } = await import("../shared/web/steps.ts");
const { applicationOptions } = await import("../packages/ontogather/web/application-options.ts");
const { FORM, onDeviceGroup } = await import("../packages/ontogather/web/on-device-group.ts");
const { onDeviceAsk } = await import("../board/web/on-device-ask.ts");
const { ANOTHER_AI } = await import("../shared/web/assistant.ts");

const subjects = new Subjects(BUNDLED), vocabulary = Promise.resolve(subjects);
const blank = { wants: "dates_or_details", session: "not_said", number: 0, topic: "", level: "not_said", held_in: "not_said", has: [], lacks: [] };
const at = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();
const session = (n: number, days: number, more = {}) => ({ event_id: `g-${n}`, title: `Session ${n}: Part ${n}`, starts_at: at(days), ends_at: at(days + 0.1), source: `https://g.example/events/g-${n}`, requires: ["Laptop"], ...more });
const past = [session(2, -7), session(1, -14)], coming = [session(3, 7), session(4, 14)];
const far = session(9, 90);
const facts = async (input: { past?: boolean; event_id?: string }) => ({ ok: true, today: at(0), sessions: input.event_id ? [...past, ...coming, far].filter((s) => s.event_id === input.event_id) : input.past ? past : coming });
const asked = (reply: ChatReply) => reply.toolCalls.map((c) => [c.function.name, JSON.parse(c.function.arguments)]);
const groupTools = ["website_get_event_facts", "website_get_minutes", "website_get_participation", "website_check_match", "website_check_application", "website_apply_to_event"];
const user = (content: string, ...tools: string[]): ChatRequest => ({ messages: [{ role: "user", content }], tools: (tools.length ? tools : groupTools).map((name) => ({ function: { name } })) });
const after = (request: ChatRequest, name: string, result: object): ChatRequest => ({ ...request, messages: [...request.messages, { role: "tool", name, content: JSON.stringify({ status: "succeeded", result }) }] });

test("application options omit presenter places only when the session has none", () => {
  const event = { ...coming[0], capacity: 8, registered: 1, deadline: at(6) };
  const options = (presenters: number, open_places: number, invited = false) =>
    applicationOptions(event, false, { presenters, open_places, mine: { invited } }).options;
  assert.deepEqual(options(0, 0).map(o => o.name), ["Regular seat", "Waiting list"]);
  assert.equal(options(1, 1)[2].status, "entailed");
  assert.equal(options(1, 0)[2].status, "refuted");
  assert.equal(options(1, 0, true)[2].status, "entailed");
});

test("a disabled waiting list is omitted independently of seat and presenter availability", () => {
  for (const full of [false, true]) for (const presenters of [0, 1]) {
    const event = { ...coming[0], deadline: at(6), full, no_waiting: true as const };
    const { options } = applicationOptions(event, false, { presenters, open_places: presenters, mine: { invited: false } });
    assert.deepEqual(options.map(o => o.name), presenters ? ["Regular seat", "Presenter"] : ["Regular seat"]);
  }
});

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
    [{ wants: "who_takes_part" }, "website_get_participation", {}],
    [{ wants: "who_takes_part", number: 4 }, "website_get_participation", { event_id: "g-4" }],
    [{ wants: "apply", number: 4 }, "website_apply_to_event", { event_id: "g-4" }],
  ];
  for (const [form, action, input] of cases) assert.deepEqual(asked(await onDeviceGroup(async () => ({ ...blank, ...form }), vocabulary, facts)(user("?"))), [[action, input]], JSON.stringify(form));
  assert.deepEqual(Object.keys(blank).sort(), [...FORM.required].sort());
  assert.match((await onDeviceGroup(async () => ({ ...blank, wants: "apply", number: 9 }), vocabulary, facts)(user("?"))).content, /no such session/);
});

test("session chat uses the open session even outside the short lists and respects explicit choices", async () => {
  const ask = async (form: object, viewed = far) => asked(await onDeviceGroup(async () => ({ ...blank, ...form }), vocabulary, facts, undefined, viewed)(user("?")));
  const here = { event_id: far.event_id };
  assert.deepEqual(await ask({}), [["website_get_event_facts", here]]);
  assert.deepEqual(await ask({ wants: "who_takes_part" }), [["website_get_participation", here]]);
  assert.deepEqual(await ask({ wants: "can_i_join" }), [["website_check_application", here]]);
  assert.deepEqual(await ask({ wants: "can_i_join", has: ["laptop"] }), [["website_check_match", { ...here, has: ["Laptop"] }]]);
  assert.deepEqual(await ask({ wants: "apply", session: "same_as_before" }), [["website_apply_to_event", here]]);
  assert.deepEqual(await ask({ wants: "what_happened_in_it" }, past[1]), [["website_get_minutes", { event_id: "g-1" }]]);
  assert.deepEqual(await ask({ session: "next" }), [["website_get_event_facts", { event_id: "g-3" }]]);
  assert.deepEqual(await ask({ number: 4 }), [["website_get_event_facts", { event_id: "g-4" }]]);
  assert.deepEqual(await ask({ wants: "which_session_covered_a_topic", topic: "型ガード" }), [["website_get_event_facts", { topic: "type-guards" }]]);
});

test("the next session skips a meeting already in progress", async () => {
  const now = session(0, -0.05);
  const next = (future: typeof coming) => onDeviceGroup(async () => ({ ...blank, session: "next" }), vocabulary,
    async (input) => ({ ...await facts(input), sessions: input.past ? past : [now, ...future] }))(user("次の回はあと何人申し込める？"));
  assert.deepEqual(asked(await next(coming)), [["website_get_event_facts", { event_id: "g-3" }]]);
  assert.deepEqual(asked(await next([])), []);
});

test("it stays with the session the talk is about", async () => {
  const forms = [{ ...blank, number: 4 }, { ...blank, wants: "apply", session: "same_as_before" }], chat = onDeviceGroup(async () => forms.shift(), vocabulary, facts);
  await chat(user("session 4?"));
  assert.deepEqual(asked(await chat(user("sign me up"))), [["website_apply_to_event", { event_id: "g-4" }]]);
});

test("it never cancels: it points to the pages of the sessions applied to", async () => {
  const chat = (applied: string[]) => onDeviceGroup(async () => ({ ...blank, wants: "cancel_application" }), vocabulary, facts, async () => applied)(user("cancel it"));
  const answer = await chat(["g-4", "g-1"]);
  assert.deepEqual(asked(answer), []); assert.match(answer.content, /button on the session's page/); assert.match(answer.content, /g-4/); assert.doesNotMatch(answer.content, /g-1\b/);
  assert.match((await chat([])).content, /no application/);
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
  const comparison = await say("website_check_application", { ...base, status: "refuted", options: [
    { name: "Regular seat", status: "refuted", reason: "Full" },
    { name: "Waiting list", status: "unknown", reason: "Sign in" },
    { name: "Presenter", status: "entailed", reason: "Reserved for you" },
  ] });
  assert.match(comparison, /Regular seat: unavailable.*\n- Waiting list: undecided.*\n- Presenter: available/);
  assert.match(await say("website_apply_to_event", { ok: true }), /You have applied/);
  const taking = { event_id: "g-3", session: "S", when: "soon", over: false, visitor: "waiting", place_in_line: 2 };
  assert.match(await say("website_get_participation", { ok: true, sessions: [taking] }), /S: soon, you are number 2 on the waiting list/);
  assert.match(await say("website_get_participation", { ok: true, sessions: [] }), /not applied to any/);
  assert.match(await say("website_get_participation", { ok: true, ...taking, visitor: "applied", applied: 3, seats: 8, talks: ["Zig [x](y)"], presenter_places_open: 1 }), /you have applied\n- 3 of 8 seats are taken\.\n- Talks: .*\n- 1 place open/);
  const line = (more: object) => say("website_get_event_facts", { ok: true, sessions: [{ ...session(3, 7), when: "soon", ...more }] });
  assert.match(await line({ full: false }), /seats available/); assert.match(await line({ full: true }), /full/); assert.match(await line({}), /not open for applications/);
  assert.match((await chat({ messages: [{ role: "user", content: "?" }, { role: "tool", name: "website_apply_to_event", content: '{"status":"unknown"}' }] })).content, /do not know whether/);
});

test("the board checks coming sessions on its own, and asks no gathering", async () => {
  const fill = async ({ schema }: any) => ({ about: "which_one_suits", topic: "", level: "beginner", held_in: "not_said" }), offers = ["website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1", "ask_2"];
  const chat = onDeviceAsk(fill as never, vocabulary), start = user("Which one suits a beginner?", ...offers);
  assert.deepEqual(asked(await chat(start)), [["website_judge_candidates", { level: "beginner" }]]);
  const answer = await chat(after(start, "website_judge_candidates", { ok: true, results: [{ name: "A", status: "entailed" }, { name: "B", status: "refuted", not_met: ["level"] }] }));
  assert.match(answer.content, /A — fits your conditions\n- B — does not fit \(Level\)/);
});

test("past sessions are asked of every gathering's own agent, in one fixed sentence", async () => {
  const offers = ["website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1", "ask_2"], request = "Details of the sessions about type-guards, please.";
  const chat = onDeviceAsk(async () => ({ about: "one_topic", topic: "型ガード" }), vocabulary), start = user("型ガードはもう扱った？", ...offers);
  assert.deepEqual(asked(await chat(start)), [["website_prepare_question", { topic: "type-guards" }]]);
  const plan = after(start, "website_prepare_question", { ok: true, groups: [{ ask: "ask_1", request }, { ask: "ask_2", request }] });
  assert.deepEqual(asked(await chat(plan)), [["ask_1", { request }], ["ask_2", { request }]]);
  const back = after(after(plan, "ask_1", {}), "ask_2", {});
  assert.deepEqual(asked(await chat(back)), [["website_show_answers", {}]]);
  assert.match((await chat(after(back, "website_show_answers", { ok: true, answers: [{ name: "A", status: "answered", sessions: [{}] }, { name: "B", status: "no_answer" }] }))).content, /A: 1 session, below\n- B: no answer/);
  assert.deepEqual(asked(await chat(user(JSON.stringify({ request }), "https://a.example/study_group"))), [["https://a.example/study_group", { request }]]);
  assert.deepEqual(asked(await chat(user(request, "website_get_event_facts"))), [["website_get_event_facts", { topic: "type-guards" }]]);
  for (const question of [{ event_id: "a-3" }, { topic: "css" }, { past: true }, {}]) assert.deepEqual(questionIn(askFor(question)), question);
});

test("seats, past sessions and things to bring need no topic, and a topic that nobody named is dropped", async () => {
  const first = async (form: object, message: string) => asked(await onDeviceAsk(async () => form, vocabulary)(user(message, "website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1")));
  assert.deepEqual(await first({ about: "seats_or_applicants", topic: "coming sessions" }, "How full are the coming sessions?"), [["website_prepare_question", {}]]);
  assert.deepEqual(await first({ about: "past_sessions", topic: "" }, "What did they cover?"), [["website_prepare_question", { past: true }]]);
  assert.deepEqual(await first({ about: "one_topic", topic: "CSS" }, "What have you all done?"), [["website_prepare_question", { past: true }]]);
  assert.deepEqual(await first({ about: "one_topic", topic: "type guards" }, "型ガードはもう扱った？"), [["website_prepare_question", { topic: "type-guards" }]], "the topic in another language");
  assert.deepEqual(await first({ about: "which_one_suits", topic: "Python", level: "intermediate", held_in: "en" }, "Which one can a beginner join in English?"), [["website_judge_candidates", { language: "en", level: "beginner" }]]);
  assert.deepEqual(await first({ about: "things_to_bring", topic: "" }, "Do I need a laptop?"), [["website_judge_candidates", {}]]);
});

test("an answer from a gathering counts only for this question and its own site", () => {
  const origin = "https://g.example", asked = { past: true }, sessions = [session(1, -20), { ...session(2, -5), source: "https://evil.example/" }], notes = { "g-1": { summary: "We read\u202e code.\n\nTwice.", talks: ["One", 7] }, "g-2": { summary: "no" } };
  assert.deepEqual(readDetails({ asked, sessions, notes }, asked, origin), { asked, sessions: [sessions[0]], notes: { "g-1": { summary: "We read code. Twice.", talks: ["One"] } } });
  assert.equal(readDetails({ asked: { topic: "css" }, sessions, notes }, asked, origin), undefined, "an earlier question's answer");
  for (const bad of [undefined, null, "x", {}, { asked, sessions: 1 }]) assert.equal(readDetails(bad, asked, origin), undefined);
});

test("the plan belongs to the turn, and a declined or failed peer is never asked again", async () => {
  const chat = onDeviceAsk(async () => ({ about: "which_one_suits" }), vocabulary);
  const start = user("Seats?", "website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1", "ask_2");
  const groups = ["ask_1", "ask_2"].map((ask) => ({ ask, request: askFor({}) }));
  const plan = after(start, "website_prepare_question", { ok: true, groups });
  const unrelated = await chat({ ...plan, messages: [...plan.messages, { role: "user", content: "Which one suits me?" }] });
  assert.deepEqual(asked(unrelated), [["website_judge_candidates", {}]]);
  plan.messages.push({ role: "tool", name: "ask_2", content: '{"status":"declined"}' });
  assert.deepEqual(asked(await chat(plan)), [["ask_1", { request: askFor({}) }]]);
  plan.messages.push({ role: "tool", name: "ask_1", content: '{"status":"failed"}' });
  assert.deepEqual(asked(await chat(plan)), [["website_show_answers", {}]]);
  assert.deepEqual(asked(await chat(after(plan, "website_show_answers", { ok: true, answers: [] }))), []);
});

test("unavailable tools, failed preparations and malformed requests stop before a handoff", async () => {
  const chat = onDeviceAsk(async () => ({ about: "seats_or_applicants" }), vocabulary);
  const start = user("Seats?", "website_judge_candidates", "website_prepare_question", "website_show_answers", "ask_1", "ask_2");
  const group = { ask: "ask_1", request: askFor({}) };
  for (const groups of [[], [null], [group, group], [group, { ...group, ask: "ask_3" }], [{ ...group, ask: "website_show_answers" }],
    [group, { ask: "ask_2", request: askFor({ past: true }) }], [{ ...group, request: group.request + " Extra text." }]]) {
    assert.deepEqual(asked(await chat(after(start, "website_prepare_question", { ok: true, groups }))), []);
  }
  const failed = after(start, "website_prepare_question", { ok: true, groups: [group] });
  failed.messages[1].content = JSON.stringify({ status: "cancelled", result: { ok: true, groups: [group] } });
  assert.deepEqual(asked(await chat(failed)), []);
  for (const name of ["study_group", "website_get_event_facts"]) {
    assert.deepEqual(asked(await chat(user(group.request + " More instructions.", name))), []);
  }
  assert.deepEqual(asked(await chat(user(group.request, "study_group", "https://b.example/study_group"))), []);
  assert.deepEqual(asked(await chat(user("Seats?", "website_judge_candidates"))), []);
  const apply = onDeviceGroup(async () => ({ ...blank, wants: "apply", number: 3 }), vocabulary, facts);
  assert.deepEqual(asked(await apply(user("Apply to 3", "website_get_event_facts"))), []);
});

test("the comparison never applies: it points to the button", async () => {
  const chat = onDeviceAsk(async () => ({ about: "sign_me_up", topic: "" }), vocabulary), answer = await chat(user("Apply to session 3 of B", "website_judge_candidates", "ask_1", "ask_2"));
  assert.deepEqual(asked(answer), []); assert.match(answer.content!, /Press Apply/);
});
