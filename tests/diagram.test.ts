import assert from "node:assert/strict";
import { test } from "node:test";
import { conclusion, judgeApplication, judgeMatch } from "../shared/judge.ts";
import { judgeSample } from "../board/web/sample.ts";
import { renderDiagram } from "../shared/web/flowchart.ts";

test("the downloadable diagrams render as standalone SVG in both languages", () => {
  const facts = { event_id: "e", capacity: 10, registered: 2, deadline: "2027-01-01T00:00:00Z", requires: [] };
  for (const lang of ["en", "ja"] as const) {
    const options = { now: 0, withDiagram: true, lang };
    const match = judgeMatch(facts, { level: "advanced" }, [], options);
    const apply = judgeApplication(facts, false, options);
    for (const judgement of [match, apply]) {
      const { svg } = renderDiagram(judgement.diagram!());
      assert.match(svg, /^<svg /);
      assert.ok(svg.includes(lang === "ja" ? "成立" : "Met"));
      assert.doesNotMatch(svg, /<(?:script|image|a)\b/);
    }
  }
});

test("every check with a result has its color, and the parts of a rule have none", () => {
  const facts = { event_id: "e", capacity: 12, registered: 1, deadline: "2027-01-01T00:00:00Z" };
  const colors = (source: string) => Object.fromEntries([...source.matchAll(/^ *n\d+\["(.*)"\](?::::(\w+))?$/gm)].map(([, label, color]) => [label, color]));
  const open = colors(judgeApplication(facts, undefined, { now: 0, withDiagram: true }).diagram!());
  assert.equal(open["Session open · Met"], "entailed");
  assert.equal(open["Seats available · Met"], "entailed");
  assert.equal(open["Before deadline · Met"], "entailed");
  assert.equal(open["Can take a seat · Unknown"], "unknown");
  assert.ok("Session (some)" in open); assert.equal(open["Session (some)"], undefined);
  const full = colors(judgeApplication({ ...facts, registered: 12 }, false, { now: 0, lang: "ja", withDiagram: true }).diagram!());
  assert.equal(full["空席あり · 不成立"], "refuted"); assert.equal(full["締め切り前 · 成立"], "entailed");
  for (const labels of [open, full]) for (const [label, color] of Object.entries(labels)) assert.equal(!!color, label.includes(" · "), label);
});

test("the start page's sample is judged by the rules, and fits", () => {
  for (const lang of ["en", "ja"] as const) {
    const sample = judgeSample(lang);
    assert.equal(sample.status, "entailed");
    assert.deepEqual(sample.conditions.map((c) => c.key), ["deadline", "subject", "language", "level", "requires"], "a board does not know the seats");
    assert.match(renderDiagram(sample.diagram!()).svg, /^<svg /);
  }
});

test("the conclusion says what is settled, and what would settle the rest", () => {
  const facts = { event_id: "e", capacity: 12, registered: 1, deadline: "2027-01-01T00:00:00Z", languages: ["en"], requires: ["Laptop"] };
  const apply = (more: object, duplicate?: boolean, now = 0) => conclusion(judgeApplication({ ...facts, ...more }, duplicate, { now }), "en");
  assert.equal(apply({}), "Seats are left, and the deadline has not passed. Sign in to check whether you have already applied.");
  assert.match(apply({}, false), /You can apply\.$/);
  assert.match(apply({}, true), /already applied to this session/);
  assert.match(apply({ registered: 12 }), /^No seats are left\. You can join the waiting list\.$/);
  assert.equal(apply({ registered: 12, no_waiting: true }), "No seats are left.");
  assert.equal(apply({}, undefined, Date.parse("2027-02-01T00:00:00Z")), "The deadline has passed.");
  assert.match(apply({ capacity: undefined }), /has not registered the capacity/);
  const match = (request: object) => conclusion(judgeMatch(facts, request, [], { now: 0 }), "en");
  assert.match(match({ language: "en", has: ["Laptop"] }), /^This session fits/);
  assert.match(match({ language: "en" }), /^Nothing rules this session out/);
  assert.match(match({ language: "ja" }), /^This session does not fit/);
});
