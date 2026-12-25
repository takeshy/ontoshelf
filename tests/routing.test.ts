import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluateOntologySuite, extractOntologyTests, lintSchema, schemaFromJSON } from "onto-ts-core";
import { route } from "../shared/routing.ts";
import { readRules } from "../shared/rules.ts";

const markdown = readFileSync(new URL("../shared/rules/assistant.md", import.meta.url), "utf8");
const turn = { called: [], offers: () => true };

test("the assistant ontology passes its examples and has sources for its rules", () => {
  const schema = schemaFromJSON(readRules(markdown));
  const suite = evaluateOntologySuite(schema, extractOntologyTests(markdown).map((block) => JSON.parse(block)));
  assert.deepEqual(lintSchema(schema), []);
  assert.deepEqual(suite.errors, []);
  assert.deepEqual(suite.checks.filter((c) => c.actual !== c.expected), []);
  assert.ok(suite.passed > 0);
});

test("changing who knows the answer changes the chosen action, ambiguous rules stop", () => {
  const seats = { intent: "seats_or_applicants" };
  assert.equal(route("Asker", turn, seats)?.action, "website_prepare_question");
  const rules = readRules(markdown), { ListedOnBoard, KnownByGathering } = rules.concepts;
  const ambiguous = { ...rules.concepts, ListedOnBoard: KnownByGathering };
  assert.equal(route("Asker", turn, seats, schemaFromJSON({ ...rules, concepts: ambiguous })), undefined);
  const swapped = { ...ambiguous, KnownByGathering: ListedOnBoard };
  assert.equal(route("Asker", turn, seats, schemaFromJSON({ ...rules, concepts: swapped }))?.action, "website_judge_candidates");
});

test("missing facts, wrong roles and unavailable tools do not authorize actions", () => {
  assert.equal(route("Asker", turn, {}), undefined);
  assert.equal(route("Gathering", turn, { intent: "can_i_join" }), undefined);
  assert.equal(route("Relay", turn, { fixedRequest: false }), undefined);
  assert.equal(route("Provider", turn, { intent: "apply" }), undefined);
  assert.equal(route("Asker", turn, { intent: "apply" }), undefined);
  assert.equal(route("Guide", { ...turn, offers: () => false }, { intent: "search" }), undefined);
  const rules = readRules(markdown);
  const concepts = { ...rules.concepts, website_apply_to_event: { equivalentTo: ["Gathering", "Initial"] } };
  assert.equal(route("Gathering", turn, { intent: "unrecognized" }, schemaFromJSON({ ...rules, concepts })), undefined);
});

test("showing answers requires a known, nonempty set of finished recipients", () => {
  const prepared = { ...turn, called: ["website_prepare_question"] };
  assert.equal(route("Asker", prepared, {}), undefined);
  assert.equal(route("Asker", prepared, { recipients: [] }), undefined);
  const recipients = ["ask_1", "ask_2"];
  assert.deepEqual(route("Asker", prepared, { recipients }), { action: "ask_gatherings", pending: recipients });
  prepared.called.push("ask_2");
  assert.deepEqual(route("Asker", prepared, { recipients }), { action: "ask_gatherings", pending: ["ask_1"] });
  prepared.called.push("ask_1");
  assert.equal(route("Asker", prepared, { recipients })?.action, "website_show_answers");
  prepared.called.push("website_show_answers");
  assert.equal(route("Asker", prepared, { recipients }), undefined);
});
