import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readFacts } from "../shared/facts.ts";
import { seed } from "../packages/ontogather/server/seed.ts";
import { start } from "./helpers.ts";

test("session covers belong to the gathering, appear in listings and survive file cleanup", async (t) => {
  const run = await start();
  t.after(() => run.stop());
  const site = run.site("ts-circle"), group = (await run.service.group("ts-circle"))!;
  const { cookie } = await run.signIn(group.id, "olivia@example.com");
  const create = { title: "A cover", starts_at: "2027-01-06T00:00:00Z", ends_at: "2027-01-06T01:00:00Z" };
  const save = (cover?: unknown, id?: string) => run.call(site + "/api/manage/events" + (id ? "/" + id : ""), { method: "POST", cookie, body: { ...create, cover } });
  const bytes = await readFile(new URL("../packages/ontogather/web/static/covers/ts-circle-1.webp", import.meta.url));
  const other = await run.app.files.add((await run.service.group("type-night"))!, "other.webp", bytes);
  const document = await run.app.files.add(group, "fake.jpg", Buffer.from("not an image"));
  for (const bad of [other.url, document.url, "https://other.example/x.jpg", "/files/f123/cover.png", "/assets/covers/bogus.webp", 42]) {
    assert.equal((await save(bad)).status, 400);
  }
  const image = await run.app.files.add(group, "private-name.png", bytes);
  const created = await save(image.url);
  assert.equal(created.status, 200);
  const id = created.json.id, path = `/files/${image.url.split("/")[2]}/cover.webp`, url = site + path;
  assert.equal((await run.store.get("event", id))?.cover, path);
  assert.equal((await save(undefined, id)).status, 200, "old clients may omit the cover");
  const back = await run.call(url);
  assert.equal(back.headers["content-type"], "image/webp");
  assert.equal(back.headers["access-control-allow-origin"], "*");
  await run.service.tellBoard();
  const feed = (await run.call(site + "/ontoshelf.json")).json;
  assert.equal(feed.sessions.find((s: any) => s.event_id === id).cover_url, url);
  for (const page of ["/", site + "/", site + "/events/" + id]) {
    const { text } = await run.call(page, { accept: "text/html" });
    assert.ok(text.includes(`src="${url}"`), page);
    assert.ok(!text.includes("private-name"));
  }
  run.clock.now += 26 * 3600_000;
  await run.app.files.tidy(group);
  assert.equal((await run.call(url)).status, 200, "still in use by a past session");
  assert.equal((await save(null, id)).status, 200);
  assert.equal((await run.call(url)).status, 404);
  assert.match((await run.call(site + "/events/" + id, { accept: "text/html" })).text, /og:image" content="[^"]+\/assets\/card-group.jpg"/);
});

test("the board accepts only public cover paths on the session's own site", () => {
  const origin = "https://study.example", event = { event_id: "test", source: origin + "/events/test" };
  const read = (cover_url: string) => readFacts({ ...event, cover_url }, origin)?.cover_url;
  const path = "/files/f12/cover.jpg";
  assert.equal(read(origin + path), origin + path);
  for (const url of ["javascript:bad", "https://study.example.evil" + path, "https://elsewhere.example" + path, origin + "/auth/login", origin + path + "?id=1", origin + "/assets/covers/../bad.svg"]) {
    assert.equal(read(url), undefined);
  }
});

test("all seeded sessions have bundled covers and backfilling respects edits and removals", async (t) => {
  const run = await start();
  t.after(() => run.stop());
  const covers = new Set<string>();
  // Open Room publishes three days at a time and cycles through five covers.
  for (const day of [0, 1, 2]) {
    if (day) {
      run.clock.now += 24 * 3600_000;
      await seed(run.app);
    }
    for (const e of await run.store.list("event")) {
      assert.ok(e.cover, e.id);
      covers.add(e.cover);
    }
  }
  assert.equal(covers.size, 41);
  for (const cover of covers) {
    const bytes = await readFile(new URL("../packages/ontogather/web/static/" + cover.replace("/assets/", ""), import.meta.url));
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  }
  const { cover, ...old } = (await run.store.get("event", "ts-circle-3"))!;
  await run.store.put("event", old.id, old);
  const previous = (await run.store.get("event", "jazz-kenban-2"))!;
  await run.store.put("event", previous.id, { ...previous, cover: "/assets/covers/jazz-kenban-0.webp" });
  const changed = (await run.store.get("event", "ts-circle-4"))!;
  const removed = (await run.store.get("event", "ts-circle-1"))!;
  await run.store.put("event", changed.id, { ...changed, cover: "/files/f123/cover.png" });
  await run.store.put("event", removed.id, { ...removed, cover: null });
  await seed(run.app);
  assert.deepEqual(await run.store.get("event", previous.id), previous);
  assert.deepEqual(await run.store.get("event", old.id), { ...old, cover });
  assert.equal((await run.store.get("event", changed.id))?.cover, "/files/f123/cover.png");
  assert.equal((await run.store.get("event", removed.id))?.cover, null);
});
