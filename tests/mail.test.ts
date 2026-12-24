import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { loadConfig } from "../packages/ontogather/server/config.ts";
import { Mailer } from "../packages/ontogather/server/mail.ts";
import type { User } from "../shared/server/records.ts";
import { userId } from "../shared/server/auth.ts";
import { DEMO_KEY, start } from "./helpers.ts";

const TS = "http://ts-circle.groups.test", KEY = "re_test_key_0001", HOUR = 3600_000;
const person = (name: string): User => ({ id: userId(`${name}@example.com`), email: `${name}@example.com`, name });

async function mailing(t: TestContext, env: Record<string, string> = {}) {
  const own = await start({ env: { RESEND_API_KEY: KEY, MAIL_FROM: "OntoShelf <no-reply@example.com>", ...env } }); t.after(() => own.stop());
  const sent: { to: string; subject: string; text: string; id: string }[] = [], reply = { status: 200, name: "" };
  let asked = 0;
  const mailer = new Mailer(own.service, own.service.config.mail!, (async (url: string, init: RequestInit) => {
    asked += 1;
    assert.equal(url, "https://api.resend.com/emails");
    const headers = init.headers as Record<string, string>, body = JSON.parse(String(init.body));
    assert.equal(headers.Authorization, `Bearer ${KEY}`); assert.equal(body.from, "OntoShelf <no-reply@example.com>"); assert.equal(body.to.length, 1, "one person a letter: nobody sees another's address");
    if (reply.status === 200) sent.push({ to: body.to[0], subject: body.subject, text: body.text, id: headers["Idempotency-Key"] });
    return Response.json({ name: reply.name }, { status: reply.status });
  }) as unknown as typeof fetch);
  const group = (await own.service.group("ts-circle"))!, now = own.clock.now, at = (ms: number) => new Date(now + ms).toISOString();
  const input = { title: "Mail night", starts_at: at(48 * HOUR), ends_at: at(50 * HOUR), capacity: 1, deadline: at(40 * HOUR) };
  /** What went out since the last time, as person and subject. */
  const out = async () => { sent.length = 0; await mailer.tick(); return sent.map((m) => `${m.to.split("@")[0]}: ${m.subject.replace(/^\[.*?\] /, "").replace(/: .*$/, "")}`).sort(); };
  return { own, sent, reply, mailer, group, input, at, out, asked: () => asked, waiting: () => own.service.store.list("mail"), events: own.app.events };
}

test("people hear by mail what happens to their application", async (t) => {
  const { events, group, input, at, out, sent, waiting } = await mailing(t);
  const { id } = await events.create(group, input), [ann, bob, cy] = ["ann", "bob", "cy"].map(person);
  await events.apply(group, id, ann); await events.apply(group, id, bob, { wait: true, lang: "ja" }); await events.apply(group, id, cy, { wait: true });
  assert.deepEqual(await out(), ["ann: You have applied"], "the waiting list needs no letter");
  assert.match(sent[0].text, /http:\/\/ts-circle\.groups\.test\/events\//); assert.deepEqual(await out(), [], "each goes once"); assert.equal((await waiting()).length, 0);
  await events.cancel(group, id, ann);
  assert.deepEqual(await out(), ["bob: 席が空き、参加が確定しました"], "who cancels knows, and the letter is in the language of the page");
  await events.update(group, id, { ...input, title: "New name" }); assert.deepEqual(await out(), [], "only a new time is worth a letter");
  await events.update(group, id, { ...input, starts_at: at(47 * HOUR) }); assert.deepEqual(await out(), ["bob: 日時が変わりました", "cy: The time has changed"]);
  await events.dismiss(group, id, `${id}_${bob.id}`); assert.deepEqual(await out(), ["bob: 申し込みが取り消されました", "cy: You have a seat now"]);
  await events.remove(group, id); assert.deepEqual(await out(), ["cy: The session was called off"]); assert.ok(!sent[0].text.includes("/events/"), "its page is gone");
});

test("named presenters get the link once, and a deleted group tells those who applied", async (t) => {
  const { own, events, group, input, out } = await mailing(t);
  const named = { ...input, presenters: 2, invited: ["ann@example.com"] }, { id } = await events.create(group, named, undefined, "ja");
  assert.deepEqual(await out(), ["ann: 発表者に指定されました"]);
  await events.update(group, id, { ...named, invited: ["ann@example.com", "bob@example.com"] }); assert.deepEqual(await out(), ["bob: You are named as a presenter"]);
  await events.apply(group, id, person("ann"), { presenter: true, talk: "Types" }); assert.deepEqual(await out(), ["ann: You are a presenter"]);
  const olivia = (await own.signIn("ts-circle", "olivia@example.com")).cookie, page = await own.call(`${TS}/api/manage`, { cookie: olivia });
  assert.equal(page.json.applications.find((a: any) => a.event === id).mailed, true);
  const cy = (await own.signIn("ts-circle", "nina@example.com")).cookie; await own.call(`${TS}/api/events/${id}/apply`, { method: "POST", cookie: cy, body: {} });
  const seen = await own.call(`${TS}/api/manage`, { cookie: olivia });
  for (const text of [seen.text, (await own.call(`${TS}/events/${id}`)).text, (await own.call(`${TS}/api/events/${id}/people`, { cookie: olivia })).text]) assert.ok(!text.includes("nina@example.com") && !text.includes(KEY), "the address is for letters alone");
  assert.deepEqual((await own.call(`${TS}/api/me`, { cookie: cy })).json.mailed, [id]);
  await out();
  assert.equal((await own.call(`${TS}/api/manage/delete`, { method: "POST", cookie: olivia, body: { name: group.name } })).status, 200);
  assert.deepEqual(await out(), ["ann: The session was called off", "nina: The session was called off"]);
});

test("nobody gets a letter by way of the demo link", async (t) => {
  const { own, events, group, input, waiting } = await mailing(t);
  const { id } = await events.create(group, input), first = await own.call(`http://groups.test/auth/demo/${DEMO_KEY}`);
  assert.ok(first.status < 400);
  await events.apply(group, id, { ...person("guest"), demo: true });
  await events.create({ ...group, byVisitor: true }, { ...input, presenters: 1, invited: ["stranger@example.com"] });
  assert.equal((await waiting()).length, 0); assert.equal((await own.service.store.get("application", `${id}_${person("guest").id}`))!.email, undefined);
});

test("a letter that fails waits, and one person or group cannot use up the day", async (t) => {
  const quiet = t.mock.method(console, "error", () => {});
  const { own, events, group, input, out, reply, waiting, asked } = await mailing(t, { MAIL_PER_DAY: "24" });
  const { id } = await events.create(group, { ...input, capacity: 50 });
  await events.apply(group, id, person("ann"));
  reply.status = 500; assert.deepEqual(await out(), []); assert.equal((await waiting())[0].tries, 1);
  reply.status = 200; assert.deepEqual(await out(), [], "not before its time"); own.clock.now += 61_000; assert.equal((await out()).length, 1);
  await events.apply(group, id, person("bob"));
  reply.status = 429; reply.name = "daily_quota_exceeded"; await out(); const before = asked(); await out(); assert.equal(asked(), before, "it does not keep asking");
  reply.status = 200; own.clock.now += 31 * 60_000; assert.deepEqual(await out(), ["bob: You have applied"]);
  reply.status = 422; await events.apply(group, id, person("cy")); await out(); assert.equal((await waiting()).length, 0, "an address that cannot be is given up");
  assert.ok(quiet.mock.calls.every((c) => !String(c.arguments[0]).includes("@")), "no address in the log");
  reply.status = 200;
  for (let n = 0; n < 21; n++) { await events.cancel(group, id, person("ann")); await events.apply(group, id, person("ann")); }
  await out(); await out(); assert.equal((await waiting()).length, 2, "20 a day for one person");
  await events.apply(group, id, person("dee")); assert.deepEqual(await out(), ["dee: You have applied"], "others still get theirs");
  for (const name of ["eve", "fay", "gus"]) await events.apply(group, id, person(name));
  assert.equal((await out()).length, 2, "24 in all"); own.clock.now += 13 * HOUR; assert.ok((await out()).includes("gus: You have applied"), "the rest the next day");
});

test("without a key no letter is kept, and no address", async (t) => {
  const own = await start(); t.after(() => own.stop());
  const group = (await own.service.group("ts-circle"))!, id = "ts-circle-4", event = (await own.service.store.get("event", id))!;
  await own.app.events.change(group, id, (e) => ({ ...e, capacity: event.registered + 5 }));
  assert.equal((await own.app.events.apply(group, id, person("ann"))).ok, true);
  assert.equal((await own.service.store.get("application", `${id}_${person("ann").id}`))!.email, undefined); assert.equal((await own.service.store.list("mail")).length, 0);
  assert.throws(() => loadConfig({ ORIGIN: "http://localhost:3000", DEV_LOGIN: "true", RESEND_API_KEY: KEY }), /MAIL_FROM/);
});
