import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Subjects, type SubjectData } from "../shared/vocab.ts";

const data = JSON.parse(readFileSync(new URL("../shared/vocab/subjects.json", import.meta.url), "utf8")) as SubjectData[];
const subjects = new Subjects(data);

test("names in any language and case lead to one subject", () => {
  for (const words of ["TS", "ts", "タイプスクリプト", "TypeScript", "ＴｙｐｅＳｃｒｉｐｔ"]) assert.equal(subjects.lookup(words).id, "typescript", words);
  for (const words of ["プログラミング", "Programming", "programming"]) assert.equal(subjects.lookup(words).id, "programming", words);
});

test("words with no single subject give candidates from the vocabulary only", () => {
  const two = new Subjects([...data, { id: "go-game", broader: ["games"], related: [], names: { en: "Go" } }]);
  const go = two.lookup("go");
  assert.equal(go.id, undefined);
  assert.deepEqual(go.candidates.map((c) => c.id).sort(), ["go-game", "go-language"]);
  const none = subjects.lookup("zzzz");
  assert.equal(none.id, undefined);
  assert.ok(none.candidates.length >= 9);
  for (const c of none.candidates) assert.ok(subjects.has(c.id));
});

test("every subject reaches a top subject, and merged subjects lead to the current one", () => {
  for (const { id } of data) assert.ok(!subjects.broader(id).length || subjects.ancestors(id).some((up) => subjects.roots.includes(up)), id);
  const merged = new Subjects([...data, { id: "typescript-old", broader: [], related: [], names: { en: "TypeScript (old)" }, replacedBy: "typescript" }]);
  assert.equal(merged.lookup("TypeScript (old)").id, "typescript");
  assert.ok(!merged.roots.includes("typescript-old"));
});

test("subjects named in a text", () => {
  assert.deepEqual(subjects.mentionedIn("A gentle TypeScript meetup about type guards"), ["type-guards"]);
  assert.deepEqual(subjects.mentionedIn("ジャズピアノを楽しむ会"), ["jazz-piano"]);
});
