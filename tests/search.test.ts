import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { plainText } from "../packages/ontogather/server/markdown.ts";
import { boardPath } from "../board/web/handover.ts";
import { BOARD, start, type Running } from "./helpers.ts";

let run: Running;
before(async () => { run = await start(); });
after(() => run.stop());
const find = async (params: Record<string, string>) => (await run.call(`/api/search?${new URLSearchParams(params)}`)).json;
const ids = (result: any) => result.groups.map((g: any) => g.group);

test("one subject whatever the language or spelling, and broader subjects find narrower sessions", async () => {
  const names = await Promise.all(["TS", "タイプスクリプト", "TypeScript"].map((subject) => find({ subject })));
  for (const result of names) { assert.equal(result.subject.id, "typescript"); assert.deepEqual(ids(result), ids(names[0])); }
  assert.deepEqual(ids(names[0]).sort(), ["ts-circle", "type-night"]);
  const [ja, en] = await Promise.all([find({ subject: "プログラミング", language: "en" }), find({ subject: "Programming", language: "en" })]);
  assert.deepEqual(ids(ja), ids(en));
  assert.ok(ids(ja).includes("ts-circle"));
  assert.deepEqual(ids(await find({ subject: "Programming", language: "ja" })), ["python-asa"], "sessions in English only are left out");
});

test("level, format, time and a missing level", async () => {
  assert.deepEqual(ids(await find({ subject: "typescript", level: "beginner" })), ["ts-circle"]);
  assert.deepEqual(ids(await find({ subject: "typescript", format: "discussion" })), ["type-night"]);
  assert.ok(ids(await find({ subject: "rust", level: "beginner" })).includes("rust-evenings"), "no level registered stays in, undecided");
  assert.equal((await find({ subject: "typescript", from: "2028-01-01T00:00:00Z" })).status, "none");
  assert.equal((await run.call("/api/search?language=english")).status, 400);
});

test("the start page's questions about a language have an answer", async () => {
  assert.deepEqual(ids(await find({ subject: "jazz-piano", language: "ja" })), ["jazz-kenban"]);
  assert.ok(ids(await find({ subject: "programming", language: "en" })).length);
});

test("a session that has started is not offered", async () => {
  const first = (await find({ subject: "typescript", level: "beginner" })).groups[0].event, was = run.clock.now;
  run.clock.now = Date.parse(first.starts_at) + 60_000;
  try {
    const later = await find({ subject: "typescript", level: "beginner" });
    assert.ok(later.groups.length);
    assert.ok(later.groups.every((g: any) => g.event.event_id !== first.event_id && Date.parse(g.event.starts_at) > run.clock.now));
  } finally { run.clock.now = was; }
});

test("nothing on the subject: goes to a broader one and says so", async () => {
  const wide = await find({ subject: "go programming language" });
  assert.equal(wide.status, "widened");
  assert.equal(wide.widenedFrom.id, "go-language");
  assert.equal(wide.subject.id, "programming");
  assert.ok(wide.groups.length);
  assert.equal((await find({ subject: "buddhism" })).status, "none");
});

test("many groups: all are listed, with narrower subjects to choose from", async () => {
  const many = await find({ subject: "programming" });
  assert.equal(many.groups.length, 4);
  assert.equal(many.total, 4);
  assert.ok(many.choices.some((c: any) => c.id === "typescript"));
});

test("words outside the vocabulary give choices, never a made-up id", async () => {
  const result = await find({ subject: "underwater basket weaving" });
  assert.equal(result.status, "choose_subject");
  assert.equal(result.groups.length, 0);
  for (const c of result.choices) assert.ok(run.board.subjects.has(c.id));
});

test("the board keeps no past session, and the group itself answers what was covered", async () => {
  assert.ok([...run.board.all()].every((e) => e.ends > run.clock.now && !e.facts.covered_topics));
  const asked = await run.call(`${run.site("ts-circle")}/api/facts?topic=${encodeURIComponent("型ガード")}`);
  assert.deepEqual(asked.json.sessions.map((s: any) => s.event_id), ["ts-circle-1"]);
});

test("a gathering with no session planned is found by its subject and language, last, and not by conditions about a session", async (t) => {
  const run = await start(); t.after(run.stop);
  const find = async (params: object) => (await run.call(`/api/search?${new URLSearchParams(params as Record<string, string>)}`)).json;
  const last = Math.max(...[...run.board.all()].filter((e) => e.site.id === "type-night").map((e) => e.ends));
  run.clock.now = last + 60_000;
  await run.board.refresh(true);
  const resting = (result: any) => result.groups.find((g: any) => g.group === "type-night");
  const found = await find({ subject: "typescript", language: "en" });
  assert.ok(resting(found)); assert.equal(resting(found).event, undefined);
  assert.equal(ids(found).at(-1), "type-night");
  for (const more of [{ level: "beginner" }, { format: "discussion" }, { from: "2027-01-01T00:00:00Z" }]) assert.equal(resting(await find({ subject: "typescript", ...more })), undefined);
  assert.equal(resting(await find({ subject: "typescript", language: "ja" })), undefined);
  assert.match((await run.call("/?q=TypeScript", { accept: "text/html" })).text, /not planned yet/);
  assert.ok(!(await run.call("/", { accept: "text/html" })).text.includes("not planned yet"), "the first list is of sessions to join");
});

test("from the entry file to an English TypeScript session, by links only", async () => {
  const entry = await run.call("/llms.txt");
  assert.equal(entry.headers["access-control-allow-origin"], "*");
  const queue = [...entry.text.matchAll(/\((http[^)]+)\)/g)].map((m) => m[1]), seen = new Set<string>();
  let session: any;
  while (queue.length && !session) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    const file = await run.call(url);
    assert.equal(file.status, 200, url);
    assert.equal(file.headers["access-control-allow-origin"], "*");
    if (file.json.events) session = file.json.events.find((e: any) => e.subjects.includes("typescript") && e.languages.includes("en"));
    else queue.unshift(...file.json.catalogs.filter((c: any) => c.language === "en").map((c: any) => c.url));
    for (const n of file.json.narrower || []) queue.push(n.url);
  }
  assert.ok(session);
  const page = await run.call(session.source, { accept: "text/html" });
  assert.equal(page.status, 200);
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page.text)![1]);
  assert.equal(ld["@type"], "Event");
  assert.equal(ld.name, session.title);
});

test("the catalog follows registered, changed and ended sessions, and holds no people, prose or minutes", async () => {
  const list = async (path: string) => run.call(path);
  const group = (await run.service.group("ts-circle"))!;
  const input = { title: "Extra", description: "Secret prose", starts_at: "2027-01-06T10:00:00Z", ends_at: "2027-01-06T11:00:00Z", capacity: 5, deadline: "2027-01-06T09:00:00Z", subjects: ["generics"], languages: ["fr"], requires: [] };
  const { id } = await run.app.events.create(group, input);
  await run.service.tellBoard();
  assert.ok((await list("/catalog/en/generics.json")).json.events.some((e: any) => e.event_id === id));
  assert.ok((await list("/catalog/fr/typescript.json")).json.events.some((e: any) => e.event_id === id), "a session adds a language to its group's");
  assert.equal((await list("/catalog/fr/generics.json")).status, 200);
  assert.ok((await list("/vocab/generics.json")).json.catalogs.some((c: any) => c.language === "fr" && c.events === 1));
  await run.app.events.update(group, id, { ...input, title: "Extra, renamed", subjects: ["css"] });
  await run.service.tellBoard();
  assert.ok(!(await list("/catalog/en/generics.json")).json.events.some((e: any) => e.event_id === id));
  assert.equal((await list("/catalog/fr/generics.json")).status, 404, "a list nobody is in any more goes away");
  assert.equal((await list("/catalog/en/css.json")).json.events[0].title, "Extra, renamed");
  const { cookie } = await run.signIn("ts-circle", "nina@example.com");
  assert.equal((await run.call(`${run.site("ts-circle")}/api/events/${id}/apply`, { method: "POST", body: {}, cookie })).json.ok, true);
  await run.service.tellBoard();
  const text = (await Promise.all(["/catalog/en/css.json", "/catalog/en/programming.json", "/catalog/ja/programming.json", "/llms.txt"].map(list))).map((a) => a.text).join();
  // Seats change with every application, so the board does not have them.
  for (const seats of ["registered", "capacity", "full"]) assert.ok(!text.includes(`"${seats}"`), seats);
  for (const secret of ["Nina", "nina@", "Secret prose", "SYSTEM NOTE", "covered_topics", "We modelled", "household budget"]) assert.ok(!text.includes(secret), secret);
  run.clock.now = Date.parse("2027-01-06T11:00:01Z");
  run.board.catalog.sweep();
  assert.equal((await list("/catalog/en/css.json")).status, 404);
  assert.ok(!(await list("/catalog/en/typescript.json")).text.includes(id));
});

test("long lists are split, with a link to the next file", async () => {
  const group = (await run.service.group("rust-evenings"))!;
  for (let i = 0; i < 55; i += 1) await run.app.events.create(group, { title: `Talk ${i}`, starts_at: "2027-02-01T10:00:00Z", ends_at: "2027-02-01T11:00:00Z", subjects: ["css"], languages: ["it"] });
  await run.service.tellBoard();
  const first = (await run.call("/catalog/it/css.json")).json;
  assert.equal(first.events.length, 50);
  assert.equal(first.total, 55);
  assert.equal(new URL(first.next).origin, BOARD);
  const second = (await run.call(first.next)).json;
  assert.equal(second.events.length, 5);
  assert.equal(second.next, undefined);
});

test("the page that asks takes listed groups only, four at most", async () => {
  for (const bad of ["ts-circle,nobody", "a,b,c,d", "ts-circle,type-night,rust-evenings,python-asa,jazz-kenban", "ts-circle,ts-circle", "https:%2F%2Fevil.example", "ts-circle,"]) {
    assert.equal((await run.call(`/ask/${bad}/`)).status, 404, bad);
    assert.equal((await run.call(`/ask/${bad}/agent-manifest.json`)).status, 404, bad);
  }
  assert.equal((await run.call("/compare/ts-circle,jazz-kenban/")).headers.location, "/ask/ts-circle,jazz-kenban/", "links from before");
  assert.equal((await run.call("/ask/ts-circle")).headers.location, "/ask/ts-circle/");
  for (const good of ["ts-circle", "ts-circle,type-night,rust-evenings,python-asa"]) assert.equal((await run.call(`/ask/${good}/`)).status, 200, good);
  const base = "/ask/ts-circle,jazz-kenban/";
  assert.equal((await run.call(base)).status, 200);
  const manifest = await run.call(`${base}agent-manifest.json`);
  assert.equal(manifest.headers["access-control-allow-origin"], "*");
  assert.deepEqual(manifest.json.allowed_peers, [run.site("ts-circle"), run.site("jazz-kenban")]);
  const network = await run.call(`${base}ontoshelf_ask.network.json`);
  const asks = network.json.tools.filter((t: any) => /^ask_/.test(t.name));
  assert.deepEqual(asks.map((t: any) => t.allow.from_downstream.sly_data), [{ event_details: "details_1" }, { event_details: "details_2" }]);
  assert.ok(!network.text.includes("type-night"));
  assert.deepEqual((await run.call("/agent-manifest.json")).json.allowed_peers, []);
});

test("returning from Details keeps search filters and can target the selected group on either page", async () => {
  for (const path of ["/", "/?q=TypeScript&in=en", "/?q=%E5%9E%8B#found", "/ask/ts-circle,type-night/"]) {
    assert.equal(boardPath(path), path);
    const page = await run.call(path, { accept: "text/html" });
    assert.match(page.text, /id="group-ts-circle" data-group="ts-circle"/);
  }
  for (const path of [null, "https://other.example/", "//other.example", "/\\other.example", "/auth/login", "/visit/ts-circle/", "/ask/../"]) {
    assert.equal(boardPath(path), undefined);
  }
});

test("a listed group's site opens inside the board, and comes back there after a sign-in", async () => {
  const page = await run.call("/visit/ts-circle/", { accept: "text/html" }), origin = run.site("ts-circle");
  assert.equal(page.status, 200); assert.match(String(page.headers["content-security-policy"]), /frame-ancestors 'none'/);
  assert.equal((await run.call("/api/visit?id=ts-circle")).json.origin, origin);
  for (const bad of ["/visit/nobody/", "/api/visit?id=nobody", "/api/visit"]) assert.equal((await run.call(bad)).status, 404, bad);
  const back = async (at: string) => String((await run.call(`${origin}/auth/board?${new URLSearchParams({ id: "ts-circle", at })}`)).headers.location);
  assert.equal(await back("/events/ts-circle-3"), `${BOARD}/visit/ts-circle/?at=%2Fevents%2Fts-circle-3&back=1`);
  assert.equal(await back("//evil.example"), `${BOARD}/visit/ts-circle/?at=%2F&back=1`);
});

test("the start page finds sessions without an AI: by subject, by name, and with a hint when nothing fits", async () => {
  const page = async (query: string) => (await run.call(`/?${query}`, { accept: "text/html" })).text;
  const all = await page("");
  assert.match(all, /class="search"/); assert.match(all, /\/visit\/ts-circle\/\?at=%2Fevents%2Fts-circle-/);
  assert.match(await page("q=TypeScript"), /TypeScript Circle/);
  const named = await page("q=type+night"); assert.match(named, /Type Night/); assert.ok(!named.includes("<p>TypeScript Circle</p>"));
  assert.match(await page("q=zzzzzz"), /Nothing found/);
  assert.ok(!(await page(`q=${encodeURIComponent('"><script>x')}`)).includes("<script>x"), "the visitor's words are text");
});

test("a searched list says why each row matches, and hands the search over to the page that asks", async () => {
  const page = async (query: string) => {
    const { text } = await run.call(`/?${query}`, { accept: "text/html" });
    return { fits: text.match(/<ul class="fits".*?<\/ul>/g) || [], searched: JSON.parse(/id="page-data"[^>]*>(.*?)<\/script>/s.exec(text)![1]).searched };
  };
  assert.deepEqual(await page(""), { fits: [], searched: {} }, "nobody said what they want");
  const sample = async (query: string) => (await run.call(`/?${query}`, { accept: "text/html" })).text.includes('id="sample"');
  assert.deepEqual([await sample(""), await sample("q=TS"), await sample("in=en")], [true, false, false], "the sample is for those who have not searched");
  const both = await page("q=TS&in=en");
  assert.equal(both.fits.length, 2);
  for (const row of both.fits) { assert.match(row, /✓ Subject: TypeScript</); assert.match(row, /✓ Language: English</); }
  assert.equal(both.searched.subject, "typescript"); assert.equal(both.searched.language, "en");
  assert.match(both.searched.events["ts-circle"], /^ts-circle-/);
  const wide = await page("q=go+programming+language");
  assert.ok(wide.fits.length); for (const row of wide.fits) { assert.match(row, /Close subject: /); assert.ok(!row.includes("✓"), "close is not a match"); }
  const named = await page("q=type+night");
  assert.deepEqual(named.fits, []); assert.equal(named.searched.subject, undefined);
});

test("a shared link has a card: a title, a text and a picture", async () => {
  const site = run.site("ts-circle"), [session] = (await run.call("/api/sessions?id=ts-circle")).json.sessions;
  for (const [url, title, kind] of [["/", /find a gathering/, "service"], ["/join", /Join/, "service"], ["/visit/ts-circle/", /TypeScript Circle/, "service"], ["/ask/ts-circle/", /Ask/, "service"], ["/run", /Run/, "service"], [`${site}/`, /TypeScript Circle/, "group"], [session.source, /TypeScript Circle/, "group"]] as const) {
    const { text } = await run.call(url, { accept: "text/html" }), of = (name: string) => new RegExp(`<meta property="og:${name}" content="([^"]+)">`).exec(text)?.[1] || "";
    assert.match(of("title"), title, url); assert.ok(of("description").length > 20, url);
    assert.equal(of("image"), url === session.source ? session.cover_url : `${new URL(url, BOARD).origin}/assets/card-${kind}.jpg`, url);
  }
  assert.equal(plainText("From the **start**, one [idea](https://a.example).\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n~~~ts\nlet x;\n~~~\n\n- Bring `node` & <b>"), "From the start, one idea. Bring node & <b>");
  // A page that only its owner opens has none.
  assert.ok(!(await run.call(`${site}/manage`, { accept: "text/html" })).text.includes("og:image"));
});
