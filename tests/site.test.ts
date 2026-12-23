import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { MemoryStore } from "../shared/server/store.ts";
import type { Rooms } from "../packages/ontoshelf/server/meeting.ts";
import type { Writer } from "../packages/ontoshelf/server/openai.ts";
import { userId } from "../shared/server/auth.ts";
import { seed } from "../packages/ontoshelf/server/seed.ts";
import { ALONE, BOARD, DEMO_KEY, HOME, start, type Running } from "./helpers.ts";

let run: Running;
const log: string[] = [];
let up = true, state: "active" | "saved" | "failed" = "active", audio = 0;
const rooms: Rooms = {
  demo: false, ready: async () => up, open: async (e) => { log.push(`open ${e.id}`); }, close: async (e) => { log.push(`close ${e.id}`); },
  token: async (e, u) => ({ url: "wss://livekit.test", token: `${e.id}:${u.id}` }),
  recordings: async () => [{ egressId: "EG1", path: "recordings/x/1.ogg", state }],
  withRecording: async (r, use) => use(r.path),
};
const draft = { summary: "We narrowed types.", transcript: [{ at: "00:01", text: "Hello" }], topics: [{ words: "type guards", subject: "type-guards", quote: "a guard" }, { words: "mystery" }] };
const writer: Writer = { fromAudio: async () => { audio += 1; return structuredClone(draft); }, fromText: async () => structuredClone(draft), suggest: async () => ["TS", "nonsense words"] };
before(async () => { run = await start({ rooms, writer, alone: {} }); });
after(() => run.stop());
const TS = "http://ts-circle.groups.test";
const post = (path: string, cookie?: string, body: unknown = {}, extra = {}) => run.call(TS + path, { method: "POST", body, ...(cookie ? { cookie } : {}), ...extra });

test("the last seats are never given twice", async () => {
  const group = (await run.service.group("ts-circle"))!;
  const { id } = await run.app.events.create(group, { title: "Small", starts_at: "2027-01-20T10:00:00Z", ends_at: "2027-01-20T11:00:00Z", capacity: 7, deadline: "2027-01-19T10:00:00Z" });
  const people = Array.from({ length: 40 }, (_, i) => ({ id: userId(`p${i}@example.com`), email: `p${i}@example.com`, name: `P${i}` }));
  // Everyone asks at once, and each asks twice.
  const results = await Promise.all([...people, ...people].map((p) => run.app.events.apply(group, id, p)));
  assert.equal(results.filter((r) => r.ok).length, 7);
  assert.equal((await run.service.store.get("event", id))!.registered, 7);
  assert.equal((await run.service.store.list("application", "event", id)).length, 7);
  assert.ok(results.some((r) => !r.ok && /No seats/.test(r.reason)) && results.some((r) => !r.ok && /already applied/.test(r.reason)));
});

test("a transaction that lost a race runs again and sees the new value", async () => {
  const store = new MemoryStore();
  await store.put("login", "n", { next: "0", verifier: "", expires: 0 });
  await Promise.all(Array.from({ length: 25 }, () => store.transaction(async (tx) => {
    const value = (await tx.get("login", "n"))!;
    tx.put("login", "n", { ...value, next: String(Number(value.next) + 1) });
  })));
  assert.equal((await store.get("login", "n"))!.next, "25");
});

test("applying: sign-in, reasons and the other site's requests", async () => {
  assert.equal((await post("/api/events/ts-circle-3/apply")).status, 401);
  const { cookie } = await run.signIn("ts-circle", "nina@example.com");
  assert.equal((await post("/api/events/ts-circle-3/apply", cookie, {}, { origin: "http://type-night.groups.test" })).status, 403);
  assert.equal((await post("/api/events/ts-circle-3/apply", cookie, {}, { origin: null })).status, 403);
  assert.equal((await post("/api/events/ts-circle-3/apply", cookie)).json.ok, true);
  const again = await post("/api/events/ts-circle-3/apply", cookie);
  assert.equal(again.status, 409);
  assert.match(again.json.reason, /already applied/);
  assert.match((await post("/api/events/ts-circle-4/apply", cookie)).json.reason, /No seats/);
  assert.equal((await post("/api/events/type-night-3/apply", cookie)).status, 404, "another group's session");
  const jazz = await run.signIn("jazz-kenban", "nina@example.com");
  const open = await run.call(`${run.site("jazz-kenban")}/api/events/jazz-kenban-2/apply`, { method: "POST", body: {}, cookie: jazz.cookie });
  assert.match(open.json.reason, /has not registered the deadline/);
});

test("a sign-in ticket works once, on one host, in one browser, for 60 seconds", async () => {
  const first = await run.signIn("ts-circle", "max@example.com");
  assert.equal((await run.call(`${TS}/api/me`, { cookie: first.cookie })).json.user.name, "Max Member");
  assert.equal((await run.call(first.complete, { cookie: first.nonce })).status, 400, "used");
  assert.equal((await run.call("http://type-night.groups.test/api/me", { cookie: first.cookie })).json.user.name, "Max Member", "the cookie value itself is a session; browsers keep it on its own domain");

  const ticket = async (host: string, nonce: string) => {
    const answer = await run.call(`${HOME}/auth/dev`, { method: "POST", body: new URLSearchParams({ email: "max@example.com", host, nonce, next: "/" }).toString() });
    return answer;
  };
  const begin = await run.call(`${TS}/auth/login?next=//evil.example`), login = new URL(String(begin.headers.location));
  assert.equal(login.searchParams.get("next"), "/");
  const nonce = String((begin.headers["set-cookie"] as unknown as string[])[0]).split(";")[0], hash = login.searchParams.get("nonce")!;
  const other = String((await ticket("ts-circle.groups.test", hash)).headers.location);
  assert.equal((await run.call(other)).status, 400, "another browser");
  const moved = String((await ticket("ts-circle.groups.test", hash)).headers.location).replace("ts-circle", "type-night");
  assert.equal((await run.call(moved, { cookie: nonce })).status, 400, "another host");
  const late = String((await ticket("ts-circle.groups.test", hash)).headers.location);
  run.clock.now += 61_000;
  assert.equal((await run.call(late, { cookie: nonce })).status, 400, "too late");
  assert.equal((await ticket("evil.example", hash)).status, 400, "not a group");
});

test("minutes are for members only, and other sites see only the shared topics", async () => {
  const path = `${TS}/api/events/ts-circle-1/minutes`;
  assert.equal((await run.call(path)).status, 401);
  const nina = await run.signIn("type-night", "nina@example.com"), max = await run.signIn("ts-circle", "max@example.com");
  assert.equal((await run.call(`${run.site("type-night")}/api/events/type-night-1/minutes`, { cookie: nina.cookie })).status, 403);
  const minutes = (await run.call(path, { cookie: max.cookie })).json.minutes;
  assert.match(minutes.summary, /type guard/);
  const shared = await run.call(`${TS}/api/facts?topic=${encodeURIComponent("型ガード")}`);
  assert.deepEqual(shared.json.sessions.map((s: any) => s.event_id), ["ts-circle-1"]);
  assert.ok(!shared.text.includes("payment"));
  const page = await run.call(`${TS}/events/ts-circle-1`, { accept: "text/html" });
  assert.ok(!page.text.includes("payment"));
});

test("the organizer decides what a session shares", async () => {
  const group = (await run.service.group("ts-circle"))!;
  await run.app.events.change(group, "ts-circle-2", (e) => ({ ...e, share: { seats: false, topics: false } }));
  const [facts] = (await run.call(`${TS}/api/facts?event_id=ts-circle-2`)).json.sessions;
  for (const key of ["capacity", "registered", "covered_topics"]) assert.equal(key in facts, false, key);
  assert.equal((await run.service.tellBoard(), await run.call(`/api/search?subject=generics&covered=true`)).json.groups.some((g: any) => g.group === "ts-circle"), false);
});

test("the organizer's page is for the organizer", async () => {
  const max = await run.signIn("ts-circle", "max@example.com");
  assert.equal((await run.call(`${TS}/api/manage`, { cookie: max.cookie })).status, 403);
  assert.equal((await post("/api/manage/events", max.cookie, { title: "x" })).status, 403);
  const olivia = await run.signIn("ts-circle", "olivia@example.com");
  const made = await post("/api/manage/events", olivia.cookie, { title: "Made\u202e here", starts_at: "2027-01-09T10:00:00+09:00", ends_at: "2027-01-09T11:00:00+09:00" });
  assert.equal(made.json.ok, true);
  const event = (await run.service.store.get("event", made.json.id))!;
  assert.equal(event.title, "Made here");
  assert.equal("requires" in event, false, "nobody said what to bring");
  assert.equal((await post("/api/manage/events", olivia.cookie, { title: "x", starts_at: "2027-01-09T10:00", ends_at: "2027-01-09T11:00" })).status, 400, "no time zone");
  assert.equal((await post("/api/manage/events", olivia.cookie, { title: "x", starts_at: "2027-01-09T10:00:00Z", ends_at: "2027-01-09T11:00:00Z", subjects: ["made-up"] })).status, 400);
  assert.deepEqual((await post("/api/manage/suggest", olivia.cookie, { text: "We like generics" })).json.subjects.map((s: any) => s.id), ["generics", "typescript"]);
});

test("the meeting opens for people who applied, during the session only", async () => {
  const start = Date.parse((await run.service.store.get("event", "ts-circle-3"))!.starts_at), end = Date.parse((await run.service.store.get("event", "ts-circle-3"))!.ends_at);
  const nina = (await run.signIn("ts-circle", "nina@example.com")).cookie;
  assert.equal((await post("/api/events/ts-circle-3/meeting", nina)).json.code, "too_early");
  run.clock.now = start;
  const inside = (await run.signIn("ts-circle", "nina@example.com")).cookie, max = (await run.signIn("ts-circle", "max@example.com")).cookie;
  assert.equal((await post("/api/events/ts-circle-3/meeting")).status, 401);
  assert.equal((await post("/api/events/ts-circle-3/meeting", max)).json.code, "not_applied");
  up = false;
  assert.equal((await post("/api/events/ts-circle-3/meeting", inside)).json.state, "preparing");
  await run.app.meetings.tick();
  assert.match((await run.service.store.get("notice", "ts-circle-3_server"))!.text.en, /does not answer/);
  up = true;
  const entered = (await post("/api/events/ts-circle-3/meeting", inside)).json;
  assert.equal(entered.token, `ts-circle-3:${userId("nina@example.com")}`);
  assert.ok(log.includes("open ts-circle-3"));
  run.clock.now = end;
  assert.equal((await post("/api/events/ts-circle-3/meeting", inside)).json.code, "over");
});

test("a recording becomes a draft, and its topics become facts only after the organizer confirms", async () => {
  await run.app.meetings.tick();
  assert.ok(!log.includes("close ts-circle-3"), "people may finish");
  run.clock.now += 10 * 60_000;
  await run.app.meetings.tick();
  assert.ok(log.includes("close ts-circle-3"));
  assert.equal(await run.service.store.get("minutes", "ts-circle-3"), undefined, "the recording is still being saved");
  state = "saved";
  await run.app.meetings.tick(); await run.app.meetings.tick();
  assert.equal(audio, 1);
  const nina = (await run.signIn("ts-circle", "nina@example.com")).cookie, olivia = (await run.signIn("ts-circle", "olivia@example.com")).cookie;
  assert.equal((await run.call(`${TS}/api/events/ts-circle-3/minutes`, { cookie: nina })).json.minutes, null, "a draft is not shown");
  assert.equal("covered_topics" in (await run.call(`${TS}/api/facts?event_id=ts-circle-3`)).json.sessions[0], false);
  assert.equal((await post("/api/manage/events/ts-circle-3/confirm", olivia, { topics: ["type-guards"], summary: "Checked." })).status, 200);
  assert.deepEqual((await run.call(`${TS}/api/facts?event_id=ts-circle-3`)).json.sessions[0].covered_topics, ["type-guards"]);
  assert.equal((await run.call(`${TS}/api/events/ts-circle-3/minutes`, { cookie: nina })).json.minutes.summary, "Checked.");
});

test("the organizer saves minutes for later, then opens only the summary to everyone", async () => {
  const olivia = (await run.signIn("ts-circle", "olivia@example.com")).cookie, max = (await run.signIn("ts-circle", "max@example.com")).cookie, id = "ts-circle-1", read = async (cookie?: string) => run.call(`${TS}/api/events/${id}/minutes`, cookie ? { cookie } : {});
  const before = (await run.service.store.get("minutes", id))!, save = (to: string, body: object) => post(`/api/manage/events/${id}/${to}`, olivia, { topics: [], ...body });
  const text = "00:04 Speaker 1: Hello.\n\nNo time here.";
  assert.equal((await save("minutes", { text, summary: "In short.", topics: ["generics"], open: true, origin: before.origin })).status, 200);
  assert.deepEqual([(await read(max)).json.minutes, (await read()).status], [null, 401], "saved for later: nobody else sees it");
  assert.equal("covered_topics" in (await run.call(`${TS}/api/facts?event_id=${id}`)).json.sessions[0], false);
  assert.deepEqual((await run.service.store.get("minutes", id))!.chosen, ["generics"]);
  assert.ok(!(await run.call(`${TS}/events/${id}`)).text.includes("In short."));

  assert.equal((await save("confirm", { summary: "In short.", open: true })).status, 200, "topics are optional");
  assert.deepEqual((await read(max)).json.minutes.transcript, [{ at: "00:04", text: "Speaker 1: Hello." }, { text: "No time here." }]);
  const visitor = (await read()).json.minutes;
  assert.deepEqual([visitor.summary, visitor.transcript, visitor.summary_only], ["In short.", [], true]);
  const page = (await run.call(`${TS}/events/${id}`)).text;
  assert.ok(page.includes("In short.") && !page.includes("Hello."));
  assert.equal((await save("confirm", { summary: "", open: true })).status, 400);
  assert.equal((await save("confirm", { summary: "In short.", open: false })).status, 200);
  assert.equal((await read()).status, 401);
  assert.equal((await save("confirm", { summary: "x", origin: "typed" })).status, before.origin === "recording" ? 409 : 200);
  assert.equal((await post(`/api/manage/events/${id}/summarize`, max, { text })).status, 403);
  await run.service.store.put("minutes", id, before);
  await run.app.events.change((await run.service.group("ts-circle"))!, id, (e) => ({ ...e, covered_topics: before.topics.flatMap((t) => t.subject || []) }));
});

test("a new subject: asked for on a group's site, added on the board, used on both", async () => {
  const olivia = (await run.signIn("ts-circle", "olivia@example.com")).cookie;
  await post("/api/manage/subject-requests", olivia, { name: "Branded types", note: "for session 5" });
  await run.service.tellBoard();
  const max = await run.signInAt(BOARD, "max@example.com"), opal = await run.signInAt(BOARD, "opal@example.com");
  assert.equal((await run.call("/api/admin", { cookie: max })).status, 403);
  assert.equal((await run.call("/api/admin")).status, 401);
  const [wanted] = (await run.call("/api/admin", { cookie: opal })).json.wanted;
  assert.deepEqual([wanted.name, wanted.site], ["Branded types", "TypeScript Circle"]);
  const add = (body: object) => run.call("/api/admin/subjects", { method: "POST", cookie: opal, body });
  assert.equal((await add({ id: "branded-types", names: { en: "Branded types" }, broader: ["nowhere"] })).status, 400);
  assert.equal((await add({ id: "computing", names: { en: "Computing" }, broader: ["typescript"] })).status, 400, "no loops");
  assert.equal((await add({ id: "branded-types", names: { en: "Branded types", ja: "ブランド型" }, broader: ["type-systems"] })).status, 200);
  assert.deepEqual((await run.call("/api/admin", { cookie: opal })).json.wanted, []);
  assert.equal(run.service.subjects.lookup("ブランド型").id, undefined);
  await run.service.refresh(true);
  assert.equal(run.service.subjects.lookup("ブランド型").id, "branded-types");
  assert.equal((await run.call(TS + "/api/manage", { cookie: olivia })).json.requests[0].added, true);
  assert.equal((await add({ id: "typescript", names: { en: "TypeScript" }, alt: { en: ["TS"] }, broader: ["programming", "web-development"] })).status, 200);
  const found = (await run.call("/api/search?subject=web-development")).json;
  assert.ok(found.groups.some((g: any) => g.group === "type-night"), "sessions read before are found under the new broader subject");
});

test("a group's public files let only the board call", async () => {
  const manifest = await run.call(`${TS}/agent-manifest.json`);
  assert.equal(manifest.headers["access-control-allow-origin"], "*");
  assert.deepEqual(manifest.json.allowed_peers, []);
  const bridge = await run.call(`${TS}/bridge/bridge-actions.js`);
  assert.ok(bridge.text.includes(JSON.stringify([BOARD])));
  assert.ok(!String((await run.call(`${TS}/bridge/action-bridge.html`)).headers["content-security-policy"]).includes("frame-ancestors"));
  assert.match(String((await run.call(`${TS}/`)).headers["content-security-policy"]), /frame-ancestors 'none'/);
  assert.equal((await run.call("http://nobody.groups.test/")).status, 404);
  assert.equal((await run.call("/runtime/..%2f..%2f..%2fpackage.json")).status, 404);
});

test("a certificate only for hosts that exist here", async () => {
  const ask = async (domain: string) => (await run.call(`http://x.groups.test/tls-check?domain=${domain}`)).status;
  assert.deepEqual(await Promise.all(["groups.test", "ts-circle.groups.test", "nobody.groups.test", "example.org", ""].map(ask)), [200, 200, 404, 404, 404]);
});

test("a server for one group: only the organizer can set it up, and it signs people in itself", async () => {
  const at = (path: string, cookie?: string, body?: unknown) => run.call(ALONE + path, { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { method: "POST", body }) });
  const { service } = run.single, input = { name: "Alone", description: "One group.", languages: ["en"], subjects: ["css"], timeZone: "Asia/Tokyo", meetingUrl: "https://meet.example/x" };
  assert.equal((await run.call(ALONE + "/", { accept: "text/html" })).status, 200);
  assert.equal((await at("/ontoshelf.json")).status, 404);
  assert.equal((await at("/api/groups", undefined, input)).status, 401);
  service.config.organizer = "olivia@example.com";
  assert.equal((await at("/api/groups", await run.signInAt(ALONE, "max@example.com"), input)).status, 403);
  const olivia = await run.signInAt(ALONE, "olivia@example.com");
  assert.equal((await at("/api/groups", olivia, { ...input, meetingUrl: "javascript:alert(1)" })).status, 400);
  assert.equal((await at("/api/groups", olivia, input)).json.url, `${ALONE}/manage`);
  assert.equal((await at("/api/groups", olivia, input)).status, 404, "a second group");
  const group = (await service.group("alone-test"))!;
  const now = new Date(run.clock.now).toISOString(), later = new Date(run.clock.now + 3600_000).toISOString();
  const { id } = await run.single.app.events.create(group, { title: "Grid", starts_at: now, ends_at: later, capacity: 3, deadline: later });
  const nina = await run.signInAt(ALONE, "nina@example.com");
  assert.equal((await at(`/api/events/${id}/apply`, nina, {})).json.ok, true);
  assert.deepEqual((await at(`/api/events/${id}/meeting`, nina, {})).json, { state: "elsewhere", url: "https://meet.example/x" });
  assert.ok(!(await at(`/events/${id}`)).text.includes("meet.example"), "only people inside see the meeting's address");
  assert.equal((await at("/api/me", nina)).json.recorded, false);
  assert.equal((await run.call(`${ALONE}/auth/logout`, { method: "POST", body: {}, cookie: nina })).json.next, undefined);
  assert.equal((await at("/api/me", nina)).json.user, null);

  await service.tellBoard();
  assert.ok(!(await run.call("/api/search?subject=css")).json.groups.some((g: any) => g.group === "alone-test"), "a session that runs now is not offered");
  assert.ok(run.board.site("alone-test"));
});

test("English is the default, and the visitor's choice of Japanese is kept", async () => {
  const home = `${run.site("ts-circle")}/`, page = (await run.call(home, { headers: { "Accept-Language": "ja,en;q=0.5" } })).text;
  assert.ok(page.includes('<html lang="en">') && page.includes("Coming sessions"), "the browser's own language does not decide");
  const chosen = await run.call(`${home}events/ts-circle-3?x=1&lang=ja`), cookie = String(chosen.headers["set-cookie"]).split(";")[0];
  assert.equal(chosen.headers.location, `${home}events/ts-circle-3?x=1`);
  assert.ok((await run.call(home, { cookie })).text.includes("これからの回"));
  assert.ok(String((await run.call(`${run.site("ts-circle")}//evil.example/?lang=ja`)).headers.location).startsWith(home), "the switch stays on this site");
  // A link from a page in English brings back English, even where Japanese was chosen before.
  const link = /href="([^"]*\/\?lang=en)"/.exec((await run.call(home)).text)?.[1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
  assert.ok(link, "links to the other sites name the language");
  assert.match(String((await run.call(link, { cookie })).headers["set-cookie"]), /^lang=en;/);
  assert.equal((await run.call(`${home}?lang=xx`)).headers["set-cookie"], undefined);
  // What the server says follows the page.
  const missing = `${home}events/none`, accept = "text/html";
  assert.ok((await run.call(missing, { accept })).text.includes("There is no such session."));
  const ja = (await run.call(missing, { accept, cookie })).text;
  assert.ok(ja.includes("この回は見つかりません。") && ja.includes("見つかりません</h1>"));
  assert.match((await run.call(`${home}api/manage`, { cookie })).json.error, /主催だけ/);
  assert.match((await run.call(`${BOARD}/open/sites`, { method: "POST", origin: null, body: { site: "http://nobody.example/x" } })).json.error, /^[ -~]+$/);
});

test("a subject that is missing can be asked for while creating the group", async () => {
  const cookie = await run.signInAt(HOME, "nina@example.com"), body = { id: "bonsai-club", name: "Bonsai Club", languages: ["en"], subjects: ["css"], wanted: "Bonsai history", wantedNote: "trees" };
  assert.equal((await run.call(`${HOME}/api/groups`, { method: "POST", cookie, body: { ...body, subjects: [] } })).status, 400);
  assert.equal((await run.service.store.list("subjectRequest", "group", "bonsai-club")).length, 0, "nothing is sent for a group that was not created");
  assert.equal((await run.call(`${HOME}/api/groups`, { method: "POST", cookie, body })).status, 200);
  assert.deepEqual((await run.call("http://bonsai-club.groups.test/ontoshelf.json")).json.wanted_subjects.map((w: any) => [w.name, w.note]), [["Bonsai history", "trees"]]);
});

test("a new group's address: the reason says whether it is taken or badly written", async () => {
  const cookie = await run.signInAt(HOME, "nina@example.com"), ask = (id: unknown) => run.call(`${HOME}/api/groups`, { method: "POST", cookie, body: { id, name: "X", languages: ["en"], subjects: ["css"] } });
  for (const [id, status, said] of [["ts-circle", 409, /taken/], ["ab", 400, /3 to 40/], ["Not-OK", 400, /3 to 40/], ["x".repeat(41), 400, /3 to 40/]] as const) {
    const answer = await ask(id);
    assert.equal(answer.status, status, String(id)); assert.match(answer.json.error, said);
  }
});

test("the assistant is on the group's page, not on a session's page", async () => {
  const event = (await run.call(`${TS}/ontoshelf.json`)).json.sessions[0].source;
  assert.ok((await run.call(`${TS}/`, { accept: "text/html" })).text.includes('id="agent-app"'));
  const page = await run.call(event, { accept: "text/html" });
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('id="apply"') && !page.text.includes('id="agent-app"'));
});

test("the demo link signs in a visitor of its own, who can use every group", async () => {
  const link = `${HOME}/auth/demo/${DEMO_KEY}`, cookies = (a: { headers: Record<string, any> }) => [a.headers["set-cookie"] || []].flat().map((c: string) => c.split(";")[0]).filter((c: string) => !c.endsWith("=")).join("; ");
  assert.equal((await run.call(`${HOME}/auth/demo/${DEMO_KEY.replace("1", "2")}`)).status, 404);
  assert.equal((await run.call(link.replace(HOME, TS))).status, 404, "only on the server's own address");
  const page = await run.call(link);
  assert.equal(page.status, 200); assert.match(page.text, /Enter as a demo visitor/); assert.equal(cookies(page), "", "looking at the link signs nobody in");
  assert.equal((await run.call(link, { method: "POST", origin: "http://evil.test" })).status, 403);
  const enter = async () => {
    const pressed = await run.call(link, { method: "POST" }), home = cookies(pressed), first = await run.call(String(pressed.headers.location));
    const back = await run.call(String(first.headers.location), { cookie: home }), done = await run.call(String(back.headers.location), { cookie: cookies(first) });
    return { home, site: cookies(done) };
  };
  const a = await enter(), b = await enter(), who = async (cookie: string) => (await run.call(`${TS}/api/me`, { cookie })).json;
  assert.match(page.text, /30 days/);
  assert.match((await who(a.site)).user.name, /^Demo Visitor [0-9A-F]{4}$/); assert.equal((await who(a.site)).organizer, false);
  const group = (await run.service.group("ts-circle"))!, now = run.clock.now;
  const { id } = await run.app.events.create(group, { title: "Open", starts_at: new Date(now + 60_000).toISOString(), ends_at: new Date(now + 3600_000).toISOString(), capacity: 1, deadline: new Date(now + 50_000).toISOString() });
  for (const { site } of [a, b]) assert.equal((await post(`/api/events/${id}/apply`, site)).status, 200);
  assert.equal((await run.service.store.get("event", id))!.registered, 0, "no seat is taken");
  assert.deepEqual((await who(a.site)).applied, [id]);
  // Any group is open to them, and they can start one.
  const made = await run.call(`${HOME}/api/groups`, { method: "POST", cookie: a.home, body: { id: "by-demo", name: "By a visitor", languages: ["en"], subjects: ["css"] } });
  assert.equal(made.status, 200); assert.equal((await run.service.group("by-demo"))!.demo, true);
  await run.service.saveGroup({ ...group, id: "real-one", demo: undefined } as any);
  const real = (await run.service.group("real-one"))!, { id: other } = await run.app.events.create(real, { title: "Other", starts_at: new Date(now + 60_000).toISOString(), ends_at: new Date(now + 3600_000).toISOString(), capacity: 5, deadline: new Date(now + 50_000).toISOString() });
  const first = await run.call("http://real-one.groups.test/auth/login?next=/"), back = await run.call(String(first.headers.location), { cookie: b.home }), done = await run.call(String(back.headers.location), { cookie: cookies(first) });
  assert.equal((await run.call(`http://real-one.groups.test/api/events/${other}/apply`, { method: "POST", body: {}, cookie: cookies(done) })).status, 200);
});

test("a sign-in lasts 30 days", async () => {
  const { cookie, done } = await run.signIn("ts-circle", "nina@example.com"), start = run.clock.now, user = async () => (await run.call(`${TS}/api/me`, { cookie })).json.user;
  assert.match(String(done.headers["set-cookie"]), /Max-Age=2592000/);
  try {
    run.clock.now = start + 30 * 86400_000 - 1000; assert.equal((await user()).name, "Nina Newcomer");
    run.clock.now = start + 30 * 86400_000 + 1000; assert.equal(await user(), null);
  } finally { run.clock.now = start; }
});

test("an organizer deletes a group with everything in it, and the board drops it", async () => {
  const owner = await run.signInAt(HOME, "nina@example.com"), site = "http://to-delete.groups.test", create = (cookie: string) => run.call(`${HOME}/api/groups`, { method: "POST", cookie, body: { id: "to-delete", name: "To delete", languages: ["en"], subjects: ["css"] } });
  assert.equal((await create(owner)).status, 200);
  const group = (await run.service.group("to-delete"))!, now = run.clock.now, { store } = run.service;
  const { id } = await run.app.events.create(group, { title: "Only one", starts_at: new Date(now - 60_000).toISOString(), ends_at: new Date(now + 3600_000).toISOString(), capacity: 5, deadline: new Date(now + 50_000).toISOString() });
  const { cookie } = await run.signIn("to-delete", "nina@example.com"), other = await run.signIn("to-delete", "max@example.com");
  const manage = (path: string, body: object, cookie: string) => run.call(`${site}/api/manage/${path}`, { method: "POST", cookie, body });
  assert.equal((await run.call(`${site}/api/events/${id}/apply`, { method: "POST", body: {}, cookie: other.cookie })).status, 200);
  assert.equal((await manage(`events/${id}/minutes`, { text: "We met." }, cookie)).status, 200);
  assert.equal((await manage("subject-requests", { name: "Unheard of" }, cookie)).status, 200);
  await run.service.tellBoard();
  assert.ok(run.board.site("to-delete"));

  assert.equal((await manage("delete", { name: "To delete" }, other.cookie)).status, 403, "only the organizer");
  assert.equal((await manage("delete", { name: "Something else" }, cookie)).status, 400);
  assert.ok(await store.get("event", id));
  const others = (await store.list("application")).filter((a) => a.group !== "to-delete").length;
  assert.equal((await manage("delete", { name: "To delete" }, cookie)).json.next, `${HOME}/new`);
  for (const kind of ["event", "application", "minutes", "notice", "subjectRequest"] as const) assert.deepEqual(await store.list(kind, "group", "to-delete"), [], kind);
  assert.equal((await store.list("application")).length, others, "other groups keep theirs");
  assert.equal(await store.get("group", "to-delete"), undefined);
  const page = await run.call(`${site}/`, { accept: "text/html" });
  assert.equal(page.status, 404); assert.match(page.text, /deleted by its organizer/);
  assert.equal((await run.call(`${site}/events/${id}`)).status, 404);
  await run.service.tellBoard();
  assert.equal(run.board.site("to-delete"), undefined, "the board drops it at once");

  // Its links are still around, so only the same person can use the address again.
  assert.equal((await create(await run.signInAt(HOME, "max@example.com"))).status, 409);
  assert.equal((await create(owner)).status, 200);
  await run.service.tellBoard();
  assert.ok(run.board.site("to-delete"));
  assert.deepEqual(await run.app.events.of((await run.service.group("to-delete"))!), []);
});

test("a deleted demo group does not come back, and minutes being written for it are dropped", async () => {
  const group = (await run.service.group("nihongo-n2"))!, { store } = run.service, [event] = await run.app.events.of(group);
  await run.service.removeGroup(group);
  await assert.rejects(run.app.events.saveMinutes(group, event.id, { text: "Too late" }, "draft"), /no such session/);
  await store.put("minutes", event.id, { event: event.id, group: group.id, status: "draft", origin: "typed", summary: "left over", transcript: [], topics: [] });
  await run.service.start(); await seed(run.app);
  assert.equal(await run.service.group("nihongo-n2"), undefined);
  assert.equal(await store.get("minutes", event.id), undefined, "a start finishes what was left");
});

test("an organizer deletes one session, and a demo session stays away after the next start", async () => {
  const { store } = run.service, group = (await run.service.group("jazz-kenban"))!, all = await run.app.events.of(group), id = "jazz-kenban-4", site = "http://jazz-kenban.groups.test";
  const { cookie } = await run.signIn("jazz-kenban", "olivia@example.com"), other = await run.signIn("jazz-kenban", "nina@example.com"), remove = (cookie: string, which = id) => run.call(`${site}/api/manage/events/${which}/delete`, { method: "POST", body: {}, cookie });
  for (const which of [id, "jazz-kenban-5"]) assert.equal((await run.call(`${site}/api/events/${which}/apply`, { method: "POST", body: {}, cookie: other.cookie })).status, 200);
  assert.equal((await remove(other.cookie)).status, 403);
  assert.equal((await remove(cookie, "ts-circle-5")).status, 404, "not another group's");
  await store.put("minutes", id, { event: id, group: group.id, status: "draft", origin: "typed", summary: "x", transcript: [], topics: [] });
  assert.equal((await remove(cookie)).status, 200);
  assert.equal(await store.get("minutes", id), undefined);
  assert.deepEqual(await store.list("application", "event", id), []);
  assert.equal((await store.list("application", "event", "jazz-kenban-5")).length, 1, "other sessions keep theirs");
  assert.equal((await run.call(`${site}/events/${id}`)).status, 404);
  assert.equal((await remove(cookie)).status, 404);
  await run.service.tellBoard();
  assert.ok(![...run.board.all()].some((e) => e.facts.event_id === id)); assert.ok([...run.board.all()].some((e) => e.facts.event_id === "jazz-kenban-5"));
  await seed(run.app);
  assert.equal((await run.app.events.of((await run.service.group("jazz-kenban"))!)).length, all.length - 1);
});
