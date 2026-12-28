import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readFacts } from "../shared/facts.ts";
import { judgeApplication } from "../shared/judge.ts";
import { readFeed } from "../shared/feed.ts";
import { BUNDLED } from "../shared/server/vocabulary.ts";
import { Subjects } from "../shared/vocab.ts";
import { readSite, SettingsError, siteFiles, writeSite } from "../packages/ontogather/server/static.ts";
import { answer, type Kept } from "../packages/ontogather/web/kept.ts";

const subjects = new Subjects(BUNDLED), now = Date.parse("2027-01-15T00:00:00Z"), example = async () => JSON.parse(await readFile(new URL("../packages/ontogather/static.example.json", import.meta.url), "utf8"));

test("a site of plain files gives a board the coming sessions, and the agents the past ones", async () => {
  const site = readSite(await example(), subjects), files = siteFiles(site, subjects, now), feed = readFeed(JSON.parse(files.get("ontoshelf.json")!), site.origin)!;
  assert.deepEqual([feed.id, feed.boards, feed.sessions.map((s) => s.event_id)], ["my-gathering", ["https://ontoshelf.com"], ["session-2"]]);
  assert.equal(feed.sessions[0].apply_url, "https://forms.gle/your-form");
  const kept = JSON.parse(files.get("sessions.json")!) as Kept[], ids = (input: object, at = now) => answer(kept, input, at).map((k) => k.facts.event_id);
  assert.deepEqual([ids({}), ids({ past: true }), ids({ event_id: "session-1" })], [["session-2"], ["session-1"], ["session-1"]]);
  assert.deepEqual([ids({ topic: "union-types" }), ids({ topic: "typescript" }), ids({ topic: "css" })], [["session-1"], ["session-1"], []], "a wider subject finds what is under it");
  assert.deepEqual(ids({ past: true }, Date.parse("2027-03-01T00:00:00Z")), ["session-2", "session-1"], "time passes without writing the files again");
  assert.match(files.get("sessions/session-2.html")!, /href="https:\/\/forms\.gle\/your-form"/);
  assert.equal([...files.values()].some((f) => /["(`]\/(api|auth)\//.test(f)), false, "nothing needs a server");
});

test("a mistake in the settings stops, and says where", async () => {
  const bad = async (change: (raw: any) => void) => { const raw = await example(); change(raw); try { readSite(raw, subjects); } catch (error) { assert.ok(error instanceof SettingsError); return error.message; } return assert.fail("was accepted"); };
  assert.match(await bad((r) => { r.sessions[1].aply_url = "x"; }), /session-2.*aply_url/);
  assert.match(await bad((r) => { r.sessions[1].apply_url = "javascript:alert(1)"; }), /apply_url.*https/);
  assert.match(await bad((r) => { r.sessions[1].starts_at = "2027-02-10T19:00"; }), /time zone/);
  assert.match(await bad((r) => { r.url = "https://someone.github.io/club/"; }), /not a folder/);
  assert.match(await bad((r) => { r.subjects = ["no such thing"]; }), /no such thing/);
  assert.match(await bad((r) => { r.sessions[1].id = "../x"; }), /"id"/);
});

test("without a link to apply, the board offers no button", async () => {
  const raw = await example(); delete raw.sessions[1].apply_url; delete raw.sessions[1].deadline;
  const [, { kept: { facts } }] = readSite(raw, subjects).sessions;
  assert.equal(judgeApplication(facts, undefined, { now, onBoard: true }).status, "unknown");
});

test("the organizer's text cannot run, and their own pages stay", async (t) => {
  const raw = await example(); raw.description = "<script>alert(1)</script>"; raw.name = "<b>x"; raw.sessions[1].title = "<img src=x>";
  const files = siteFiles(readSite(raw, subjects), subjects, now);
  for (const [name, body] of files) if (name.endsWith(".html")) assert.doesNotMatch(body, /<script>alert|<b>x|<img src=x/);
  const folder = await mkdtemp(path.join(tmpdir(), "static-")); t.after(() => rm(folder, { recursive: true }));
  await writeFile(path.join(folder, "index.html"), "mine");
  const dist = path.join(folder, "dist"); for (const part of ["static", "runtime"]) await mkdir(path.join(dist, part), { recursive: true });
  assert.deepEqual((await writeSite(folder, files, dist)).kept, ["index.html"]);
  assert.equal(await readFile(path.join(folder, "index.html"), "utf8"), "mine");
  assert.deepEqual((await writeSite(folder, files, dist)).kept, ["index.html"], "its own pages are replaced");
});

test("a link to apply is https, without a name or password", () => {
  const read = (apply_url: unknown) => readFacts({ event_id: "a", apply_url })?.apply_url;
  assert.deepEqual([read("https://forms.gle/x"), read("http://forms.gle/x"), read("javascript:alert(1)"), read("https://bank.example@evil.example/"), read(5)], ["https://forms.gle/x", undefined, undefined, undefined, undefined]);
});

test("a static session can use a cover hosted alongside its pages", async () => {
  const input = await example(), url = input.url + "/assets/covers/study.jpg";
  input.sessions[1].cover_url = url;
  const files = siteFiles(readSite(input, subjects), subjects, now);
  for (const name of ["index.html", "sessions/session-2.html", "ontoshelf.json"]) assert.ok(files.get(name)?.includes(url));
  input.sessions[1].cover_url = "https://other.example/assets/covers/study.jpg";
  assert.throws(() => readSite(input, subjects), /cover_url/);
});
