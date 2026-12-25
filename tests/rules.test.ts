import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluateOntologySuite, extractOntologyTests, lintSchema, schemaFromJSON } from "onto-ts-core";
import { readRules, RULES } from "../shared/rules.ts";
import { LEVELS } from "../shared/types.ts";

const markdown = readFileSync(new URL("../shared/rules/session.md", import.meta.url), "utf8");

test("the rules file passes the tests it carries", () => {
  const schema = schemaFromJSON(RULES), result = evaluateOntologySuite(schema, extractOntologyTests(markdown).map((block) => JSON.parse(block)));
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.checks.filter((c) => c.actual !== c.expected), []);
  assert.ok(result.passed > 0);
  assert.deepEqual(lintSchema(schema), []);
});

test("a change in the rules file is a change in the rules", () => {
  const range = (text: string) => JSON.stringify(readRules(text).concepts.HasSeats);
  assert.match(range(markdown), /"gte":1\b/);
  assert.match(range(markdown.replace(/("xsd:minInclusive": )1\b/, "$12")), /"gte":2\b/);
});

test("the site can name every condition in the rules file", () => {
  // A condition added there also needs a key in judge.ts, or a refused visitor would not see why.
  assert.deepEqual(RULES.concepts.OpenEvent.equivalentTo, ["HasSeats", "BeforeDeadline"]);
  assert.deepEqual(RULES.concepts.MatchesRequest.equivalentTo, ["OpenEvent", "SubjectFits", "LanguageFits", "LevelFits", "RequirementsMet", "FitsSchedule"]);
  assert.deepEqual(RULES.concepts.AcceptedApplication.equivalentTo, [{ op: "some", property: "event", isA: "OpenEvent" }, "FirstApplication"]);
});

test("the levels an organizer can choose are the levels in the rules file", () => {
  assert.deepEqual(RULES.concepts.Level.oneOf, LEVELS.map((level) => `level_${level}`));
  assert.equal(RULES.properties?.level.range, "Level");
});
