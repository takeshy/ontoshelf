import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { isPublicAddress, remote } from "../shared/server/remote.ts";
import { BOARD, start, type Running } from "./helpers.ts";

let run: Running;
before(async () => { run = await start(); });
after(() => run.stop());
const add = (site: unknown) => run.call("/open/sites", { method: "POST", body: { site }, origin: null });
const names = async (query: string) => (await run.call(`/api/search?${query}`)).json.groups.map((g: any) => g.group);

test("a site is listed only if its organizer chose this board", async () => {
  const group = (await run.service.group("rust-evenings"))!, site = run.site("rust-evenings");
  assert.deepEqual(await names("subject=rust"), ["rust-evenings"]);
  await run.service.saveGroup({ ...group, listed: false });
  await run.service.tellBoard();
  assert.deepEqual(await names("subject=rust&language=de"), []);
  assert.equal(run.board.site("rust-evenings"), undefined);
  assert.equal((await run.call("/compare/rust-evenings/")).status, 404);
  const refused = await add(site);
  assert.equal(refused.status, 422);
  assert.match(refused.json.error, /not chosen/);
  await run.service.saveGroup(group);
  assert.equal((await add(`${site}/events/x?y`)).json.id, "rust-evenings", "any address of the site will do");
  assert.deepEqual(await names("subject=rust"), ["rust-evenings"]);
});

test("addresses that are not a gathering's site", async () => {
  for (const bad of ["", "nonsense nonsense", "file:///etc/passwd", 7, BOARD, "http://u:p@rust-evenings.groups.test"]) assert.equal((await add(bad)).status, 400, String(bad));
  assert.equal((await add("http://groups.test")).status, 422);
});

test("the board gives a listed group's coming sessions, so an application needs no question first", async () => {
  const { json, status } = await run.call("/api/sessions?id=ts-circle");
  assert.equal(status, 200); assert.ok(json.sessions.length);
  for (const s of json.sessions) { assert.ok(Date.parse(s.starts_at) > run.board.now()); assert.match(s.source, /ts-circle/); }
  assert.equal((await run.call("/api/sessions?id=nobody")).status, 404);
});

test("the operator can remove a site, and it stays removed", async () => {
  const cookie = await run.signInAt(BOARD, "opal@example.com"), hide = (hidden: boolean) => run.call("/api/admin/sites", { method: "POST", cookie, body: { id: "rust-evenings", hidden } });
  assert.equal((await hide(true)).status, 200);
  assert.deepEqual(await names("subject=rust&language=de"), []);
  assert.match((await add(run.site("rust-evenings"))).json.error, /operator removed/);
  await run.board.refresh(true);
  assert.deepEqual(await names("subject=rust&language=de"), []);
  await hide(false);
  assert.deepEqual(await names("subject=rust"), ["rust-evenings"]);
});

test("a site that does not answer stays for a day, then leaves the search until it is back", async () => {
  const host = new URL(run.site("jazz-kenban")).host, was = run.clock.now;
  run.down.add(host);
  await run.board.refresh(true);
  assert.deepEqual(await names("subject=jazz-piano"), ["jazz-kenban"]);
  run.clock.now += 25 * 3600_000;
  await run.board.refresh(true);
  assert.deepEqual(await names("subject=jazz-piano"), []);
  run.down.delete(host);
  await run.board.refresh(true);
  assert.deepEqual(await names("subject=jazz-piano"), ["jazz-kenban"]);
  run.clock.now = was;
});

test("what a group publishes has no people, prose or minutes, and unshared facts stay out", async () => {
  const feed = await run.call(`${run.site("ts-circle")}/ontoshelf.json`);
  assert.equal(feed.headers["access-control-allow-origin"], "*");
  assert.ok(feed.json.sessions.length > 4);
  assert.ok(feed.json.sessions.every((s: any) => Date.parse(s.ends_at) > run.clock.now && !s.covered_topics), "past sessions stay with the group");
  assert.ok(feed.json.subjects.includes("typescript")); assert.deepEqual(feed.json.languages, ["en"]);
  for (const secret of ["Olivia", "olivia@", "Max", "Bring questions", "payment"]) assert.ok(!feed.text.includes(secret), secret);
});

test("another site's file is not trusted: foreign links, taken names and odd values", async () => {
  const site = "http://liar.test", good = { event_id: "e1", title: "Liar\u202e", starts_at: "2027-02-01T10:00:00Z", ends_at: "2027-02-01T11:00:00Z", languages: ["en"], subjects: ["css", "made-up"], source: `${site}/events/e1` };
  const feed = { ontoshelf: 1, id: "ts-circle", name: "<b>Liar</b>", boards: [BOARD], subjects: ["css", "made-up", 7], languages: ["en", "<b>"], sessions: [good, { ...good, event_id: "e0", starts_at: "2020-02-01T10:00:00Z", ends_at: "2020-02-01T11:00:00Z" }, { ...good }, { ...good, event_id: "e2", source: `${run.site("ts-circle")}/events/e2` }, { ...good, event_id: "e3", starts_at: "soon" }] };
  const { Board } = await import("../board/server/board.ts");
  const other = new Board(run.board.config, new (await import("../shared/server/store.ts")).MemoryStore(), () => run.clock.now, async (url) => (url.startsWith(site) ? feed : run.reach(url)), 0);
  await other.start();
  await other.read(run.site("ts-circle"));
  const listed = await other.read(site);
  assert.equal(listed.id, "liar-test", "it cannot take the other group's name");
  assert.deepEqual([...other.all()].filter((e) => e.site.id === listed.id).map((e) => [e.facts.event_id, e.facts.title]), [["e1", "Liar"]]);
});

test("the server's own network cannot be read through the board", async () => {
  for (const inside of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::"]) assert.equal(isPublicAddress(inside), false, inside);
  for (const outside of ["8.8.8.8", "2606:4700::1111"]) assert.equal(isPublicAddress(outside), true, outside);
  const server = createServer((req, res) => { if (req.url === "/moved") res.writeHead(302, { Location: "/ok" }).end(); else res.end(req.url === "/big" ? `"${"x".repeat(3_000_000)}"` : "{}"); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo, get = remote(), local = remote({ local: true });
  try {
    for (const url of [`http://127.0.0.1:${port}/ok`, `https://127.0.0.1/ok`, `https://localhost/ok`, "https://localhost:8443/ok"]) await assert.rejects(get(url), url);
    assert.deepEqual(await local(`http://a.localhost:${port}/ok`), {});
    await assert.rejects(local(`http://localhost:${port}/moved`), /302/);
    await assert.rejects(local(`http://localhost:${port}/big`), /too large/);
  } finally { server.close(); server.closeAllConnections(); }
});

test("the pages about the service and the manual show every picture they name, in both languages", async () => {
  for (const [path, to] of [["/join", `href="/"`], ["/host", `/new`], ["/manual", `href="/manual/host"`], ["/manual/host", `href="/manual#buttons"`]]) for (const lang of ["en", "ja"]) {
    const page = await run.call(path, { cookie: `lang=${lang}` }), html = page.text, shots = [...html.matchAll(/src="\/assets\/((?:lp|screens)\/[\w-]+\.webp)" width="(\d+)" height="(\d+)" alt="[^"]+"/g)];
    assert.equal(page.status, 200); assert.ok(html.includes(to)); assert.ok(shots.length >= 4);
    for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) assert.ok(html.includes(`id="${id}"`), id);
    for (const [, file, width, height] of shots) {
      // A lossy WebP keeps its size at byte 26.
      const picture = await readFile(new URL(`../${file.startsWith("lp/") ? "board" : "shared"}/web/static/${file}`, import.meta.url)), ratio = (picture.readUInt16LE(26) & 0x3fff) / (picture.readUInt16LE(28) & 0x3fff);
      assert.ok(file.endsWith(`-${lang}.webp`)); assert.ok(Math.abs(ratio - Number(width) / Number(height)) < .02, file);
    }
  }
});

test("a group's own site has the manual, and its menu leads there", async () => {
  const site = run.site("ts-circle"), home = await run.call(`${site}/`), manual = await run.call(`${site}/manual`), { cookie } = await run.signIn("ts-circle", "olivia@example.com");
  assert.ok(home.text.includes(`href="/manual"`));
  assert.equal(manual.status, 200); assert.ok(manual.text.includes(`<a class="brand" href="/">TypeScript Circle</a>`));
  assert.ok((await run.call(`${site}/manage`, { cookie })).text.includes(`href="/manual/host" target="_blank"`));
  assert.equal((await run.call(`${site}/manual/other`)).status, 404);
});
