import assert from "node:assert/strict";
import { test } from "node:test";
import { App } from "../packages/ontogather/server/app.ts";
import { loadConfig } from "../packages/ontogather/server/config.ts";
import { seed } from "../packages/ontogather/server/seed.ts";
import { Service } from "../packages/ontogather/server/service.ts";
import { MemoryStore, type Store } from "../shared/server/store.ts";

const DEMOS = ["ts-circle", "type-night", "rust-evenings", "python-asa", "jazz-kenban", "nihongo-n2"], DAY = 86400_000;
const run = async (store: Store, now: number) => {
  const service = new Service(loadConfig({ NODE_ENV: "test", DEV_LOGIN: "true", ORIGIN: "http://groups.test", MANY_GROUPS: "true" }), store, () => now);
  await service.start();
  const app = new App(service);
  await seed(app);
  return app;
};

test("a server already in use gets the later demo sessions, and every group has two to join until January 25", async () => {
  // What a server started on December 23 had before the later sessions were added.
  const store = new MemoryStore(), first = Date.UTC(2026, 11, 23, 2);
  await run(store, first);
  const LATER = /^(ts-circle-([7-9]|10)|type-night-[6-9]|rust-evenings-(9|1[0-2])|python-asa-[4-7]|jazz-kenban-[4-7]|nihongo-n2-[3-6])$/;
  const all = (await store.list("event")).filter((e) => e.group !== "open-room"), old = new Map(all.filter((e) => !LATER.test(e.id)).map((e) => [e.id, e]));
  assert.equal(all.length - old.size, 24);
  for (const e of all) if (!old.has(e.id)) await store.delete("event", e.id);
  // Someone applied, and the organizer moved a session.
  const changed = { ...old.get("ts-circle-5")!, registered: 4, title: "Moved" };
  await store.put("event", changed.id, changed);

  const app = await run(store, Date.UTC(2027, 0, 5, 3)), events = (await store.list("event")).filter((e) => e.group !== "open-room");
  assert.equal(events.length, all.length);
  assert.deepEqual(await store.get("event", "ts-circle-5"), changed);
  for (const id of DEMOS) {
    const group = (await app.service.group(id))!, sessions = await app.events.of(group), numbers = sessions.filter((e) => e.id !== "ts-circle-now").map((e) => Number(e.id.split("-").at(-1)));
    assert.deepEqual(numbers, numbers.toSorted((a, b) => a - b), `${id}: in order`);
    for (let at = Date.UTC(2027, 0, 11); at < Date.UTC(2027, 0, 26); at += DAY) {
      const open = sessions.filter((e) => e.starts_ms > at && Date.parse(e.deadline || "") > at && e.registered < e.capacity!);
      assert.ok(open.length >= 2, `${id} on ${new Date(at).toISOString().slice(0, 10)}: ${open.length}`);
    }
  }
  assert.equal(events.find((e) => e.id === "ts-circle-7")!.starts_at, "2027-01-25T19:00:00+00:00");

  // Starting again changes nothing that is still to come. Sessions that are over have their minutes by then.
  await run(store, Date.UTC(2027, 0, 12)); const later = (await store.list("event")).filter((e) => e.group !== "open-room");
  const coming = (list: typeof events) => list.filter((e) => e.group !== "open-room" && e.ends_ms > Date.UTC(2027, 0, 12));
  assert.deepEqual(coming(later), coming(events));
  for (const e of later) if (e.ends_ms < Date.UTC(2027, 0, 11, 20) && e.id !== "ts-circle-now") assert.equal((await store.get("minutes", e.id))?.status, "confirmed", e.id);
  const again = await store.list("event"); await run(store, Date.UTC(2027, 0, 12)); assert.deepEqual(await store.list("event"), again);
});

test("while the judges look, a meeting is open at every hour, and every demo page has something to read", async () => {
  const store = new MemoryStore(), first = Date.UTC(2026, 11, 23, 2); await run(store, first);
  for (const kind of ["group", "event"] as const) for (const r of await store.list(kind)) assert.ok(r.description.length > 15, r.id);
  for (let now = Date.UTC(2027, 0, 11, 18); now < Date.UTC(2027, 0, 19, 2); now += 6 * 3600_000) {
    const app = await run(store, now), room = (await app.service.group("open-room"))!, sessions = await app.events.of(room), when = new Date(now).toISOString();
    assert.equal(sessions.filter((e) => e.starts_ms <= now && now < e.ends_ms).length, 1, when); assert.equal(sessions.filter((e) => e.ends_ms > now).length, 3, when);
    assert.ok(sessions.length <= 4, "old days go"); assert.equal(room.listed, true);
  }
  // A day someone came to stays, and a day the organizer deleted does not come back.
  const now = Date.UTC(2027, 0, 19, 12), app = await run(store, now), room = (await app.service.group("open-room"))!, id = "open-room-2027-01-19", ann = { id: "a".repeat(24), email: "ann@example.com", name: "Ann" };
  assert.equal((await app.events.apply(room, id, ann)).ok, true); await app.events.remove(room, "open-room-2027-01-20");
  await run(store, now + 3 * DAY); const left = (await store.list("event", "group", "open-room")).map((e) => e.id);
  assert.ok(left.includes(id)); assert.ok(!left.includes("open-room-2027-01-20"));
});

test("one demo site has no chat, also when it was made before, and the organizer's choice stays", async () => {
  const store = new MemoryStore(), now = Date.UTC(2026, 11, 23, 2), without = async () => (await store.list("group")).filter((g) => g.noChat).map((g) => g.id).sort();
  await run(store, now); assert.deepEqual(await without(), ["jazz-kenban"]);
  // An earlier version had set others.
  for (const { noChat: _, demoChat: __, ...g } of await store.list("group")) await store.put("group", g.id, g.id === "rust-evenings" ? { ...g, noChat: true } : g);
  await run(store, now); assert.deepEqual(await without(), ["jazz-kenban"]);
  for (const [id, noChat] of [["jazz-kenban", false], ["python-asa", true]] as const) await store.put("group", id, { ...(await store.get("group", id))!, noChat });
  await run(store, now); assert.deepEqual(await without(), ["python-asa"]);
});

test("a demo that is already in use gets the new texts once, and keeps what real people changed", async () => {
  const store = new MemoryStore(), now = Date.UTC(2026, 11, 23, 2); await run(store, now);
  for (const { demoText: _, ...g } of await store.list("group")) await store.put("group", g.id, { ...g, description: "old" });
  for (const e of await store.list("event")) await store.put("event", e.id, { ...e, description: "", registered: 1 });
  await store.put("application", "ts-circle-6_real", { id: "ts-circle-6_real", event: "ts-circle-6", group: "ts-circle", user: "real", name: "Real", at: "2026-12-23T00:00:00Z" });
  await run(store, now + 60_000);
  assert.match((await store.get("group", "ts-circle"))!.description, /### How an evening goes/); assert.match((await store.get("event", "ts-circle-3"))!.description, /~~~ts/);
  const full = (await store.get("event", "ts-circle-7"))!; assert.equal(full.registered, full.capacity); assert.equal((await store.get("event", "ts-circle-6"))!.registered, 1);
  await store.put("group", "ts-circle", { ...(await store.get("group", "ts-circle"))!, description: "Mine" }); await run(store, now + 120_000);
  assert.equal((await store.get("group", "ts-circle"))!.description, "Mine");
});

test("every word of the demo is in English, also in a demo that was in use before", async () => {
  const store = new MemoryStore(), now = Date.UTC(2026, 11, 23, 2), words = /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u; await run(store, now);
  const kinds = ["group", "event", "minutes", "application"] as const, clean = async () => { for (const kind of kinds) for (const r of await store.list(kind)) assert.ok(!words.test(JSON.stringify(r)), `${kind} ${JSON.stringify(r).slice(0, 200)}`); };
  const fresh = await store.list("event", "group", "python-asa");
  await store.put("group", "python-asa", { ...(await store.get("group", "python-asa"))!, name: "朝のPython会", description: "朝", languages: ["ja"], demoText: 1 });
  for (const e of fresh) await store.put("event", e.id, { ...e, title: "第1回", description: "説明", requires: ["ノートPC"] });
  await store.put("minutes", "python-asa-1", { ...(await store.get("minutes", "python-asa-1"))!, summary: "要約", open: true });
  await store.put("event", "python-asa-3", { ...(await store.get("event", "python-asa-3"))!, registered: 1 });
  await store.put("application", "python-asa-3_real", { id: "python-asa-3_real", event: "python-asa-3", group: "python-asa", user: "real", name: "Real", at: "2026-12-23T00:00:00Z" });
  await run(store, now + 60_000); await clean();
  assert.equal((await store.get("group", "python-asa"))!.name, "Morning Python"); assert.equal((await store.get("minutes", "python-asa-1"))!.open, true);
  assert.deepEqual(await store.list("event", "group", "python-asa"), fresh.map((e) => (e.id === "python-asa-3" ? { ...e, registered: 1 } : e)), "a real application still counts");
  await run(store, Date.UTC(2027, 0, 26)); await clean();
});
