import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { cleanRecordings, openRecordings, recordingFile } from "../packages/ontogather/server/meeting.ts";
import { FileStore } from "../shared/server/store.ts";

const login = (next: string) => ({ next, verifier: "", expires: 0 });
const inFolder = async (use: (folder: string) => Promise<void>) => {
  const folder = await mkdtemp(path.join(tmpdir(), "ontoshelf-test-"));
  try { await use(folder); } finally { await rm(folder, { recursive: true, force: true }); }
};

test("the SQLite file keeps everything, counts right and opens for one server only", () => inFolder(async (folder) => {
  const file = path.join(folder, "a.db"), store = await FileStore.open(file);
  await store.put("login", "n", login("0"));
  await store.put("login", "gone", login("x"));
  await store.delete("login", "gone");
  await Promise.all(Array.from({ length: 25 }, () => store.transaction(async (tx) => { tx.put("login", "n", login(String(Number((await tx.get("login", "n"))!.next) + 1))); })));
  await assert.rejects(store.transaction(async (tx) => { tx.put("login", "half", login("x")); throw new Error("stop"); }), /stop/);
  await assert.rejects(FileStore.open(file), /Another server/);
  store.close();
  const again = await FileStore.open(file);
  assert.equal((await again.get("login", "n"))!.next, "25");
  assert.equal((await again.list("login")).length, 1);
  again.close();
}));

test("recordings stay inside their folder, and old ones are deleted", () => inFolder(async (folder) => {
  assert.equal(recordingFile(folder, "/out/recordings/r/1.ogg"), path.join(folder, "recordings", "r", "1.ogg"));
  for (const bad of ["/out/../../x", "../x", "/etc/passwd"]) assert.throws(() => recordingFile(folder, bad), bad);
  const now = Date.UTC(2027, 0, 31), at = (name: string) => path.join(folder, "recordings", name);
  await mkdir(at("old"), { recursive: true }); await mkdir(at("new"));
  for (const [name, days] of [["old/1.ogg", 31], ["old/EG_1.json", 31], ["new/1.ogg", 29], ["new/keep.json", 90]] as const) {
    await writeFile(at(name), ""); await utimes(at(name), new Date(now - days * 86400_000), new Date(now - days * 86400_000));
  }
  await cleanRecordings(folder, 30, now);
  assert.deepEqual((await readdir(at("."))).sort(), ["new"]);
  assert.deepEqual((await readdir(at("new"))).sort(), ["1.ogg", "keep.json"]);
  await cleanRecordings(path.join(folder, "nothing"), 30, now);
}));

test("the site makes a room's folder, so it can delete what the recorder puts there", () => inFolder(async (folder) => {
  const at = path.join(folder, "recordings", "s-1");
  await openRecordings(folder, "s-1"); await openRecordings(folder, "s-1");
  // Windows has no such permissions. The recorder runs on Linux or a Mac.
  if (process.platform !== "win32") assert.equal((await stat(at)).mode & 0o777, 0o777);
  await assert.rejects(openRecordings(folder, "../../x"), /outside/);
  // Still empty while the meeting runs, so the clean-up leaves it.
  await cleanRecordings(folder, 30, Date.now());
  assert.deepEqual(await readdir(path.dirname(at)), ["s-1"]);
}));
