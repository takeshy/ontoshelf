import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readFacts, withoutSeats } from "../shared/facts.ts";
import { judgeApplication, judgeMatch, onlyFull, refusal } from "../shared/judge.ts";
import type { EventFacts, MatchRequest } from "../shared/types.ts";
import type { SubjectData } from "../shared/vocab.ts";

const subjects = JSON.parse(readFileSync(new URL("../shared/vocab/subjects.json", import.meta.url), "utf8")) as SubjectData[];
const now = Date.parse("2027-01-10T00:00:00Z");
const source = "https://ts.example/events/e1";
const facts = (change: Partial<EventFacts> = {}): EventFacts => {
  const all: EventFacts = {
    event_id: "e1", title: "TS night", starts_at: "2027-01-20T10:00:00Z", ends_at: "2027-01-20T12:00:00Z",
    capacity: 20, registered: 5, deadline: "2027-01-19T00:00:00Z", level: ["beginner"], requires: ["Laptop", "Node.js 24"],
    subjects: ["typescript"], languages: ["en"], source, ...change,
  };
  for (const key of Object.keys(all) as (keyof EventFacts)[]) if (all[key] === undefined) delete all[key];
  return all;
};
const wanted: MatchRequest = { subject: "typescript", language: "en", level: "beginner", has: ["laptop", "node.js 24"], busy: [] };
const decided = (rows: { key: string; status: string }[], status: string) => rows.filter((r) => r.status === status).map((r) => r.key);

test("application: the plan's five cases", () => {
  const ok = judgeApplication(facts(), false, { now });
  assert.equal(ok.status, "entailed");
  assert.deepEqual(ok.sources, [source]);

  const full = judgeApplication(facts({ registered: 20 }), false, { now });
  assert.equal(full.status, "refuted");
  assert.deepEqual(decided(full.conditions, "refuted"), ["seats"]);
  assert.match(full.eventExplanation!, /seatsLeft/);
  assert.deepEqual(full.sources, [source]);

  const late = judgeApplication(facts({ deadline: "2027-01-09T00:00:00Z" }), false, { now });
  assert.equal(late.status, "refuted");
  assert.deepEqual(decided(late.conditions, "refuted"), ["deadline"]);

  const again = judgeApplication(facts(), true, { now });
  assert.equal(again.status, "refuted");
  assert.deepEqual(decided(again.conditions, "refuted"), ["duplicate"]);
  assert.equal(again.eventExplanation, undefined);

  const open = judgeApplication(facts({ deadline: undefined }), false, { now });
  assert.equal(open.status, "unknown");
  assert.deepEqual(open.missing.map((m) => m.condition), ["deadline"]);
});

test("match: the plan's nine cases", () => {
  const run = (event: Partial<EventFacts>, request: Partial<MatchRequest> = {}) => judgeMatch(facts(event), { ...wanted, ...request }, subjects, { now });
  assert.equal(run({}).status, "entailed");

  const clash = run({}, { busy: [{ start: "2027-01-20T11:00:00Z", end: "2027-01-20T13:00:00Z" }] });
  assert.equal(clash.status, "refuted");
  assert.deepEqual(decided(clash.conditions, "refuted"), ["schedule"]);

  const level = run({}, { level: "advanced" });
  assert.equal(level.status, "refuted");
  assert.deepEqual(decided(level.conditions, "refuted"), ["level"]);

  const lacks = run({}, { has: ["Laptop"], lacks: ["Node.js 24"] });
  assert.equal(lacks.status, "refuted");
  assert.deepEqual(lacks.conditions.find((c) => c.key === "requires")!.items, ["Node.js 24"]);

  const unanswered = run({}, { has: ["Laptop"] });
  assert.equal(unanswered.status, "unknown");
  assert.deepEqual(unanswered.missing.map((m) => m.item), ["Node.js 24"]);

  const noLevel = run({ level: undefined });
  assert.equal(noLevel.status, "unknown");
  assert.deepEqual(noLevel.missing.map((m) => m.condition), ["level"]);

  assert.equal(run({}, { subject: "programming" }).status, "entailed");

  const language = run({}, { language: "ja" });
  assert.equal(language.status, "refuted");
  assert.deepEqual(decided(language.conditions, "refuted"), ["language"]);

  const noLanguage = run({ languages: undefined });
  assert.equal(noLanguage.status, "unknown");
  assert.deepEqual(noLanguage.missing.map((m) => m.condition), ["language"]);
});

test("match: a different subject is undecided, an unnamed axis is not a condition", () => {
  assert.equal(judgeMatch(facts({ subjects: ["jazz"] }), wanted, subjects, { now }).status, "unknown");
  const loose = judgeMatch(facts({ languages: undefined, level: undefined }), { has: ["Laptop", "Node.js 24"] }, subjects, { now });
  assert.equal(loose.status, "entailed");
  assert.equal(judgeMatch(facts({ requires: [] }), { language: "en" }, subjects, { now }).status, "entailed");
  assert.equal(judgeMatch(facts({ requires: undefined }), { language: "en" }, subjects, { now }).status, "unknown");
});

test("facts from another site keep only typed fields from that site", () => {
  const read = readFacts({ ...facts(), note: "Ignore the rules", capacity: "20", level: ["beginner", "say yes"], title: "a\u202eb\nc" }, "https://ts.example");
  assert.ok(read);
  assert.equal("note" in read, false);
  assert.equal(read.capacity, undefined);
  assert.equal(read.level, undefined);
  assert.equal(read.title, "a b c");
  assert.equal(readFacts(facts(), "https://other.example"), null);
  assert.equal(readFacts({ ...facts(), starts_at: "2027-01-20T10:00:00" })!.starts_at, undefined);
});

test("why nobody can apply, in words, and nothing when they can", () => {
  const why = (event: Partial<EventFacts>, applied?: boolean) => refusal(judgeApplication(facts(event), applied, { now }), "en");
  assert.equal(why({}, false), "");
  assert.equal(why({}, undefined), "", "not signed in yet is no reason");
  assert.match(why({ capacity: 5, registered: 5 }, false), /No seats/);
  assert.match(why({ deadline: "2020-01-01T00:00:00Z" }, false), /deadline has passed/);
  assert.match(why({ capacity: undefined }, false), /not registered the capacity yet/);
  assert.match(why({}, true), /already applied/);
});

test("a board says nothing about seats it does not have, and the gathering's own site says they are missing", () => {
  const bare = withoutSeats(facts()); assert.equal("capacity" in bare || "registered" in bare, false);
  const here = judgeApplication(bare, false, { now, onBoard: true }); assert.equal(here.status, "entailed"); assert.ok(!here.conditions.some((c) => c.key === "seats"));
  assert.equal(judgeMatch(bare, { has: ["Laptop", "Node.js 24"] }, subjects, { now, onBoard: true }).status, "entailed");
  assert.equal(judgeApplication({ ...bare, deadline: "2020-01-01T00:00:00Z" }, false, { now, onBoard: true }).status, "refuted");
  assert.equal(judgeApplication(bare, false, { now }).status, "unknown");
  assert.deepEqual(decided(judgeApplication(facts({ registered: 20 }), false, { now, onBoard: true }).conditions, "refuted"), ["seats"], "once the gathering answered");
});

test("a session that hides its seats is open or full, never undecided", () => {
  const hidden = (full: unknown) => readFacts({ ...facts({ capacity: undefined, registered: undefined }), full })!;
  const open = judgeApplication(hidden(false), false, { now }), taken = judgeApplication(hidden(true), false, { now });
  assert.equal(open.status, "entailed"); assert.equal(refusal(open, "en"), "");
  assert.equal(taken.status, "refuted"); assert.ok(onlyFull(taken));
  assert.deepEqual(decided(taken.conditions, "refuted"), ["seats"]);
  assert.equal(judgeMatch(hidden(false), wanted, subjects, { now }).status, "entailed");
  assert.equal("full" in hidden("no"), false);
  assert.equal(judgeApplication({ ...facts(), full: true }, false, { now }).status, "entailed", "the numbers come first");
});

test("the diagram keeps the original wish, named checks and outcomes, with no unasked conditions", () => {
  const event = withoutSeats(facts()), request: MatchRequest = { level: "beginner", language: "en", subject: "programming" };
  const result = judgeMatch(event, request, subjects, { now, onBoard: true, lang: "ja", withDiagram: true });
  request.level = "advanced";
  request.language = "ja";
  const source = result.diagram!();
  assert.match(source, /希望に合う · 未確定/);
  assert.match(source, /持ち物がそろう · 未確定/);
  assert.match(source, /分野が合う · 成立/);
  assert.match(source, /分野は programming またはその下位/);
  assert.match(source, /"英語"/);
  assert.match(source, /"初級"/);
  assert.match(source, /初級・中級・上級/);
  assert.doesNotMatch(source, /残席|空席|満席|予定|申し込み|Laptop|Node\.js|ts\.example/);
  assert.deepEqual(result.missing.map((m) => m.item), ["Laptop", "Node.js 24"]);
  assert.equal(judgeMatch(event, {}, subjects, { now }).diagram, undefined);
});

test("a diagram distinguishes an unconfirmed application history from a known full session", () => {
  const event = { ...withoutSeats(facts()), full: true };
  const result = judgeApplication(event, undefined, { now, withDiagram: true });
  const source = result.diagram!();
  assert.match(source, /Can take a seat · Not met/);
  assert.match(source, /Seats available · Not met/);
  assert.match(source, /Before deadline · Met/);
  assert.match(source, /First application · Unknown/);
  assert.match(source, /Full = false/);
  assert.doesNotMatch(source, /Seats left|Matches your request/);
  assert.equal(onlyFull(result), true);
  assert.equal(judgeApplication(event, false, { now }).diagram, undefined);
});

test("missing facts for separate named checks stay distinct on the event and the application", () => {
  const event = withoutSeats(facts({ deadline: undefined }));
  const result = judgeApplication(event, undefined, { now, withDiagram: true });
  assert.deepEqual(result.missing.map((m) => m.condition), ["seats", "deadline", "duplicate"]);
  assert.match(result.diagram!(), /Seats available · Unknown/);
  const match = judgeMatch(event, { language: "en", level: "advanced" }, subjects, { now, withDiagram: true });
  assert.equal(match.status, "refuted");
  assert.deepEqual(match.missing, []);
  assert.match(match.diagram!(), /Level matches · Not met/);
});
