import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { answer, FORM, read, span, toSearch, type Wish } from "../board/web/reading.ts";
import type { SearchResult } from "../board/server/search.ts";
import { Subjects } from "../shared/vocab.ts";

const file = JSON.parse(readFileSync(new URL("../shared/vocab/subjects.json", import.meta.url), "utf8"));
const subjects = new Subjects(Array.isArray(file) ? file : file.subjects);
const blank = Object.fromEntries(FORM.required.map((name) => [name, name === "wants" ? "find_groups" : name === "subject" ? "" : name.startsWith("a") ? false : "not_said"]));
/** Answers each form in turn, and keeps what was asked. */
const model = (...replies: object[]) => { const asked: { text: string; schema: any }[] = []; return { asked, fill: async (form: { text: string; schema: object }) => { asked.push(form as never); return replies[asked.length - 1]; } }; };
const typeGuards = subjects.lookup("type guards").id!;

test("the vocabulary names the subject when it knows the words", async () => {
  const { fill, asked } = model({ ...blank, subject: "型ガード", level: "beginner" });
  assert.deepEqual(await read("型ガードをやっている初心者向けの会は？", undefined, subjects, fill, "ja"), { kind: "search", wish: { subject: typeGuards, level: "beginner" } });
  assert.equal(asked.length, 1);
});

test("for other words the model chooses among subjects that exist", async () => {
  const { fill, asked } = model({ ...blank, subject: "telling values apart by hand" }, { subject: typeGuards });
  assert.deepEqual(await read("telling values apart by hand", undefined, subjects, fill, "en"), { kind: "search", wish: { subject: typeGuards } });
  const offered = asked[1].schema.properties.subject.enum as string[];
  assert.ok(offered.includes("none") && offered.every((id) => id === "none" || subjects.data.some((s) => s.id === id)));
  // A subject it makes up is not taken. The search then offers subjects to choose from.
  const invented = await read("telling values apart by hand", undefined, subjects, model({ ...blank, subject: "telling values apart by hand" }, { subject: "made_up" }).fill, "en");
  assert.deepEqual(invented, { kind: "search", wish: { subject: "telling values apart by hand" } });
});

test("values outside the form are dropped, and a follow-up keeps the earlier wish", async () => {
  const earlier: Wish = { subject: typeGuards, level: "beginner" };
  assert.deepEqual(await read("日本語がいい", earlier, subjects, model({ ...blank, adds_to_earlier: true, held_in: "ja", level: "expert" }).fill, "ja"), { kind: "search", wish: { ...earlier, language: "ja" } });
  assert.deepEqual(await read("hello", earlier, subjects, model({ ...blank, wants: "something_else" }).fill, "en"), { kind: "other" });
  assert.deepEqual(await read("that is wrong", earlier, subjects, model({ ...blank, wants: "answer_was_wrong" }).fill, "en"), { kind: "wrong" });
  assert.deepEqual(await read("hello", undefined, subjects, model(blank).fill, "en"), { kind: "other" });
});

test("the days of a wish", () => {
  const now = new Date(2026, 11, 23, 15), local = (iso: string) => { const d = new Date(iso); return [d.getMonth() + 1, d.getDate(), d.getHours()]; };
  assert.deepEqual([local(span("this_week", now).from), local(span("this_week", now).to)], [[12, 23, 15], [12, 27, 23]]);
  assert.deepEqual([local(span("weekend", now).from), local(span("weekend", now).to)], [[12, 26, 0], [12, 27, 23]]);
  assert.deepEqual([local(span("next_week", now).from), local(span("next_week", now).to)], [[12, 28, 0], [1, 3, 23]]);
  assert.deepEqual([local(span("next_month", now).from), local(span("next_month", now).to)], [[1, 1, 0], [1, 31, 23]]);
  // On Sunday the weekend is today.
  assert.deepEqual(local(span("weekend", new Date(2026, 11, 27, 15)).from), [12, 27, 15]);
  assert.ok(!("time" in toSearch({ time: "weekend" }, now)));
});

test("the rules say what fits, and names stay names", () => {
  const event = { event_id: "x-1", title: "Guards", starts_at: "2099-01-05T10:00:00Z", deadline: "2099-01-04T10:00:00Z", capacity: 10, registered: 2, subjects: [typeGuards], languages: ["en"], level: ["beginner" as const] };
  const say = (requires: string[] | undefined, extra: object = {}, name = "A") => answer({ status: "found", subject: { id: typeGuards, name: "Type guards" }, total: 1, groups: [{ group: "a", name, site: "https://a.example/", event: { ...event, ...(requires ? { requires } : {}), ...extra } }] } as SearchResult, { subject: typeGuards, level: "beginner" }, subjects, { lang: "en", when: () => "Monday", link: (s) => s });
  assert.match(say([]), /fits your conditions$/);
  assert.match(say(["a laptop"]), /fits if you have: a laptop$/);
  assert.match(say(undefined), /not decided yet/);
  assert.match(say(["a laptop"], { level: undefined }), /not registered: level$/);
  assert.match(say([], { capacity: undefined, registered: undefined }), /fits your conditions$/, "a board has no seats");
  assert.ok(say([], {}, "x](https://evil.example)").includes("x\\](https://evil.example)"));
});
