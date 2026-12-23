import assert from "node:assert/strict";
import { test } from "node:test";
import { App } from "../packages/ontoshelf/server/app.ts";
import { loadConfig } from "../packages/ontoshelf/server/config.ts";
import { seed } from "../packages/ontoshelf/server/seed.ts";
import { Service } from "../packages/ontoshelf/server/service.ts";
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
  const all = await store.list("event"), old = new Map(all.filter((e) => !LATER.test(e.id)).map((e) => [e.id, e]));
  assert.equal(all.length - old.size, 24);
  for (const e of all) if (!old.has(e.id)) await store.delete("event", e.id);
  // Someone applied, and the organizer moved a session.
  const changed = { ...old.get("ts-circle-5")!, registered: 4, title: "Moved" };
  await store.put("event", changed.id, changed);

  const app = await run(store, Date.UTC(2027, 0, 5, 3)), events = await store.list("event");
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

  // Starting again changes nothing.
  await run(store, Date.UTC(2027, 0, 12));
  assert.deepEqual(await store.list("event"), events);
});
