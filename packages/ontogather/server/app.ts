import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { isId, plainLine } from "../../../shared/facts.ts";
import { FEED_PATH, readProposal } from "../../../shared/feed.ts";
import { toneOf } from "../../../shared/tone.ts";
import { Auth, same, userId, localPath } from "../../../shared/server/auth.ts";
import { HttpError, json, PUBLIC, readBytes, readJson, redirect, send } from "../../../shared/server/http.ts";
import { manualPage } from "../../../shared/server/manual.ts";
import { newId } from "../../../shared/server/ids.ts";
import { data, simplePage, type Lang, escape } from "../../../shared/server/pages.ts";
import type { Group, Removed, SubjectRequest, User } from "../../../shared/server/records.ts";
import { type Context, type Place, TYPES, WebServer } from "../../../shared/server/web.ts";
import type { EventFacts } from "../../../shared/types.ts";
import { Allowance } from "./allowance.ts";
import { bridgeManifest, bridgeModule, groupFiles } from "./agentic.ts";
import { Events, languageCodes, prose, subjectIds } from "./events.ts";
import type { Writer } from "./openai.ts";
import { demoRooms, Meetings, type Rooms } from "./meeting.ts";
import { askLink, eventPage, groupPage, type GroupView } from "./pages.ts";
import { Files, FILE_MAX } from "./files.ts";
import { DEV_PEOPLE } from "./seed.ts";
import type { Service } from "./service.ts";

const MAX_FACTS = 5, MAX_PAST = 20;

/** Gatherings one person can run on a server for many. */
const MOST_GROUPS = 3;
/** Drafts by the AI in one day, for one person and for the whole server. */
const DRAFTS_EACH = 20, DRAFTS_ALL = 300;

/** A server for one gathering's site, or for many of them. */
export class App extends WebServer {
  readonly service: Service;
  readonly auth: Auth;
  readonly events: Events;
  readonly meetings: Meetings;
  readonly files: Files;

  constructor(service: Service, rooms: Rooms = demoRooms, writer?: Writer) {
    super(service.config, fileURLToPath(new URL("..", import.meta.url)), DEV_PEOPLE);
    this.service = service;
    this.auth = new Auth(service.config, service.store, service.now, "om");
    this.events = new Events(service);
    this.files = new Files(service);
    this.meetings = new Meetings(service, this.events, rooms, writer);
  }

  protected async at(host: string): Promise<Place | undefined> {
    const { service } = this, { origin, many } = service.config, own = new URL(origin).host === host;
    if (many) {
      if (own) return { origin, answer: (c) => this.home(c) };
      const group = await service.groupAt(host);
      if (group) return { origin: service.originOf(group), answer: (c) => this.group(group, c) };
      const removed = await service.removedAt(host);
      return removed && { origin: service.originOf(removed), answer: (c) => this.gone(removed, c) };
    }
    if (!own) return undefined;
    const group = await service.groupAt(host);
    const removed = await service.removedAt(host);
    return { origin, answer: async (c) => (await this.signIn(c)) || (group ? this.group(group, c) : (removed && this.goneFeed(removed, c)) || this.setUp(c)) };
  }

  private goneFeed(removed: Removed, { res, path: at, method }: Context): boolean {
    if (method !== "GET" || at !== FEED_PATH) return false;
    json(res, this.service.goneFeed(removed), 200, PUBLIC);
    return true;
  }
  /** The address of a group that was deleted. */
  private async gone(removed: Removed, context: Context): Promise<boolean> {
    if (this.goneFeed(removed, context)) return true;
    throw new HttpError(404, "This gathering was deleted by its organizer.", "このコミュニティは、主催が削除しました。");
  }

  /** What every site here answers. */
  private async common(context: Context, group?: Group): Promise<boolean> {
    const { req, res, path: at, method, origin, user, lang } = context, { service } = this;
    if (at === "/api/me" && method === "GET") {
      const mine = user && group ? (await service.store.list("application", "user", user.id)).filter((a) => a.group === group.id) : [];
      if (!user) { json(res, { user: null, ...(group ? { recorded: this.meetings.recorded(group), mail: !!service.config.mail } : {}) }); return true; }
      json(res, { user: { name: user.name }, ...(group ? {
        recorded: this.meetings.recorded(group), organizer: service.isOrganizer(group, user), member: await service.isMember(group, user),
        applied: mine.map((a) => a.event),
        // Whether this visitor gets letters, and for which sessions.
        mail: !!service.config.mail && !user.demo, mailed: service.config.mail ? mine.filter((a) => a.email).map((a) => a.event) : [],
        // The place in line for each session this visitor waits for.
        waiting: Object.fromEntries(await Promise.all(mine.filter((a) => a.waiting).map(async (a) => [a.event, ((await service.store.get("event", a.event))?.waiting || []).indexOf(a.id) + 1]))),
      } : { groups: (await service.groupsOf(user)).map((g) => ({ name: g.name, url: `${service.originOf(g)}/manage` })) }) });
      return true;
    }
    const manual = method === "GET" ? manualPage(lang, at, group && { brand: group.name, tone: toneOf(group.id), origin }) : undefined;
    if (manual) { this.html(res, manual); return true; }
    if (at === "/api/subjects" && method === "GET") { json(res, service.subjects.data, 200, { "Cache-Control": "public, max-age=60" }); return true; }
    if (at === "/robots.txt" && method === "GET") { send(res, 200, TYPES[".txt"], "User-agent: *\nAllow: /\n"); return true; }
    if (at === "/auth/logout" && method === "POST") {
      await this.auth.signOut(req, res, origin);
      json(res, { ok: true, ...(origin === service.config.origin ? {} : { next: `${service.config.origin}/auth/logout?host=${encodeURIComponent(new URL(origin).host)}` }) });
      return true;
    }
    return false;
  }

  /** With many groups: the page where people start one, and the sign-in for all of them. */
  private async home(context: Context): Promise<boolean> {
    const { res, path: at, method, lang, user, origin } = context, ja = lang === "ja";
    if (await this.common(context) || await this.signIn(context) || await this.demoLink(context)) return true;
    if (method === "GET" && at === "/") { redirect(res, "/new"); return true; }
    if (method === "GET" && at === "/new") {
      if (!user) redirect(res, "/auth/login?next=/new");
      else this.html(res, simplePage({ lang, title: ja ? "コミュニティを開く" : "Run a gathering", script: "manage", manual: "/manual/host", page: { lang, view: "new", base: new URL(origin).host, board: this.service.config.board, offers: this.meetings.offers }, body: `<div id="app"></div>` }));
      return true;
    }
    return method === "POST" && this.start(context);
  }

  /**
   * The link that lets someone, a judge or a test, use everything without a Google account. Each
   * browser gets a visitor of its own, so people who try it at the same time do not meet each other's
   * applications. Someone who comes back stays the same visitor until they sign out.
   * A press of a button comes first: a program that only looks at links must not sign in.
   */
  private async demoLink(context: Context): Promise<boolean> {
    const { res, path: at, method, lang, user } = context, { demoKey } = this.service.config, given = /^\/auth\/demo\/([\w-]+)$/.exec(at)?.[1], ja = lang === "ja";
    if (!given) return false;
    this.limit(context, "demo", 20);
    const group = await this.service.demoGroup();
    if (!demoKey || !same(given, demoKey) || !group) throw new HttpError(404, "This demo link is not valid.", "このデモ用リンクは使えません。");
    if (method === "POST") {
      const back = `${this.service.originOf(group)}/auth/login?next=/`;
      if (user?.demo) { redirect(res, back); return true; }
      const id = randomBytes(8).toString("hex"), visitor: User = { id: userId(`demo-${id}`), email: `demo-${id}@demo.invalid`, name: `Demo Visitor ${id.slice(0, 4).toUpperCase()}`, demo: true };
      await this.auth.signIn(res, visitor, this.service.config.origin);
      redirect(res, back);
      return true;
    }
    if (method !== "GET") return false;
    const title = ja ? "デモを試す" : "Try the demo";
    this.html(res, simplePage({ lang, title, script: "plain", page: { lang }, body: `<h1>${title}</h1>
<p class="lead">${ja ? "Googleアカウントなしで、コミュニティへの申し込みや参加、開催を試せます。" : "Apply to gatherings, join them, and run one of your own, without a Google account."}</p>
<ul><li>${ja ? "作ったコミュニティは、デモと表示されて掲示板に載ります。" : "A gathering you start is marked as a demo and appears on the board."}</li><li>${ja ? "申し込みは本物と同じ流れですが、席は減りません。" : "Applying works as it does for everyone, but takes no seat."}</li><li>${ja ? "あなたの名前は「Demo Visitor」と番号になります。30日で使えなくなります。" : "Your name is “Demo Visitor” with a number. It works for 30 days."}</li></ul>
${user && !user.demo ? `<p>${ja ? "いまのログインは、デモ用に切り替わります。" : "You are signed in already. This changes to the demo visitor."}</p>` : user?.demo ? `<p>${ja ? "別の参加者になるには、先にログアウトしてください。" : "To become another visitor, sign out first."}</p>` : ""}<form method="post" action="${at}"><button>${user?.demo ? (ja ? `${escape(user.name)}として続ける` : `Continue as ${escape(user.name)}`) : ja ? "デモ参加者として入る" : "Enter as a demo visitor"}</button></form>` }), { forms: `'self' ${this.service.originOf(group)}` });
    return true;
  }

  /** With one group: the site before its organizer has set it up. */
  private async setUp(context: Context): Promise<boolean> {
    const { res, path: at, method, lang, user } = context, ja = lang === "ja";
    if (await this.common(context)) return true;
    if (method === "GET" && at === "/") {
      const title = ja ? "準備中です" : "Not ready yet";
      this.html(res, simplePage({ lang, title, script: "plain", body: `<h1>${title}</h1><p>${ja ? "主催の方は、ログインしてコミュニティを登録してください。" : "If you are the organizer, sign in and describe your gathering."}</p><p><a class="button" href="/new">${ja ? "主催としてログイン" : "Sign in as the organizer"}</a></p>` }));
      return true;
    }
    if (method === "GET" && at === "/new") {
      if (!user) { redirect(res, "/auth/login?next=/new"); return true; }
      if (!this.service.maySetUp(user)) throw new HttpError(403, "Only the person in ORGANIZER_EMAIL can set up this site.", "このサイトを設定できるのは、ORGANIZER_EMAILの人だけです。");
      this.html(res, simplePage({ lang, title: ja ? "コミュニティを開く" : "Set up your gathering", script: "manage", manual: "/manual/host", page: { lang, view: "new", board: this.service.config.board, offers: this.meetings.offers }, body: `<div id="app"></div>` }));
      return true;
    }
    return method === "POST" && this.start(context);
  }

  private async start(context: Context): Promise<boolean> {
    const { req, res, path: at, user, origin } = context, { service } = this, { many } = service.config;
    if (at === "/api/suggest") { await this.suggest(context); return true; }
    if (at === "/api/draft" || at === "/api/name-subject") { await this.draft(context, at === "/api/draft"); return true; }
    if (at !== "/api/groups") return false;
    if (!user) throw new HttpError(401, "Sign in first.", "先にログインしてください。", "sign_in");
    this.limit(context, "groups", 10);
    const input = await readJson(req);
    if (!many && !service.maySetUp(user)) throw new HttpError(403, "Only the person in ORGANIZER_EMAIL can set up this site.", "このサイトを設定できるのは、ORGANIZER_EMAILの人だけです。");
    const id = many ? input.id : new URL(origin).hostname.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "");
    if (many && !service.freeName(id, user)) throw /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(String(id))
      ? new HttpError(409, "This address is taken. Choose another one.", "このアドレスは使われています。別の名前にしてください。")
      : new HttpError(400, "Use 3 to 40 lowercase letters, digits and hyphens for the address.", "アドレスは、英小文字、数字、ハイフンで、3〜40文字にしてください。");
    // The groups that came with the demo do not count for the person they are registered to.
    if (many && (await service.groupsOf(user)).filter((g) => !g.demo || user.demo).length >= MOST_GROUPS) throw new HttpError(403, `One person can run ${MOST_GROUPS} gatherings at most.`, `1人で開けるコミュニティは${MOST_GROUPS}つまでです。`);
    const group: Group = { id: String(id), owner: user.id, ...this.readGroup(input), ...(user.demo ? { demo: true, byVisitor: true } : {}) };
    await service.saveGroup(group);
    if (service.config.board) {
      if (plainLine(input.wanted, 60)) await this.askForSubject(group, input.wanted, input.wantedNote, context.lang, input.wantedProposal);
      for (const raw of Array.isArray(input.proposals) ? input.proposals.slice(0, 2) : []) { const proposal = readProposal(raw); if (proposal) await this.askForSubject(group, proposal.names[context.lang] || proposal.names.en, "", context.lang, proposal); }
    }
    json(res, { ok: true, url: `${service.originOf(group)}/manage` });
    return true;
  }

  /** Asks the board's operator to add a subject to the shared list. */
  private async askForSubject(group: Group, wanted: unknown, note: unknown, lang: Lang, given?: unknown) {
    const name = plainLine(wanted, 60);
    if (!name) throw new HttpError(400, "Name the subject.", "分野の名前を入力してください。");
    const proposal = readProposal(given), request: SubjectRequest = { id: newId("r"), group: group.id, name, lang, note: plainLine(note, 200) || "", at: new Date(this.service.now()).toISOString(), ...(proposal ? { proposal } : {}) };
    await this.service.store.put("subjectRequest", request.id, request);
    this.service.changed(group);
  }

  private readGroup(input: Record<string, unknown>) {
    const name = plainLine(input.name, 60);
    if (!name) throw new HttpError(400, "Give the gathering a name.", "コミュニティの名前を入力してください。");
    const languages = languageCodes(input.languages), subjects = subjectIds(this.service, input.subjects);
    if (!languages.length || !subjects.length) throw new HttpError(400, "Choose at least one language and one subject.", "言語と分野を、1つ以上選んでください。");
    let timeZone = "UTC";
    try { timeZone = new Intl.DateTimeFormat("en", { timeZone: String(input.timeZone || "UTC") }).resolvedOptions().timeZone; } catch { throw new HttpError(400, "This time zone is not known.", "このタイムゾーンは分かりません。"); }
    const meetingUrl = plainLine(input.meetingUrl, 500);
    if (meetingUrl && !(URL.canParse(meetingUrl) && new URL(meetingUrl).protocol === "https:")) throw new HttpError(400, "The meeting address must start with https://.", "会議のアドレスは https:// で始めてください。");
    const basic = input.basic === true;
    if (!meetingUrl && (basic || !this.meetings.offers.rooms)) throw new HttpError(400, "Give the address where you meet, such as a Zoom link. This site does not hold the meeting.", "会議のURLを入力してください。このサイトでは会議を開かないので、Zoomなどのリンクが必要です。");
    return { name, description: prose(input.description, 10_000), languages, subjects, timeZone, listed: input.listed !== false, noChat: input.chat === false, ...(basic ? { basic } : {}), ...(meetingUrl ? { meetingUrl } : {}) };
  }
  private readonly drafts = new Allowance(DRAFTS_EACH, DRAFTS_ALL);
  private async draft(context: Context, whole: boolean) {
    const { req, res, user } = context;
    if (!user) throw new HttpError(401, "Sign in first.", "先にログインしてください。", "sign_in");
    this.limit(context, "draft", 10);
    const input = await readJson(req), text = whole ? prose(input.text, 2000) : plainLine(input.name, 60);
    if (!text) throw new HttpError(400, "Write a few words first.", "先に、ひとこと書いてください。");
    this.drafts.use(user.id, this.service.now());
    json(res, whole ? await this.meetings.plan(text) : await this.meetings.nameSubject(text, plainLine(input.note, 200) || ""));
  }
  private async suggest(context: Context, group?: Group) {
    const { req, res, user, lang } = context;
    if (!user) throw new HttpError(401, "Sign in first.", "先にログインしてください。", "sign_in");
    this.limit(context, "suggest", 20);
    const input = await readJson(req), text = prose(input.text, 4000);
    json(res, { subjects: (await this.meetings.suggest(text, group ? !group.basic : input.basic !== true)).map((id) => this.service.subjects.view(id, lang)) });
  }

  // One gathering's own site.
  private async group(group: Group, context: Context): Promise<boolean> {
    const { req, res, url, path: at, method, origin, lang, user } = context, { service, events } = this, now = service.now();
    if (await this.common(context, group)) return true;
    const recorded = this.meetings.recorded(group), board = group.listed ? service.config.board : undefined;
    const v: GroupView = { group, ...(board ? { board } : {}), ...(board && service.listings.get(group.id)?.ok ? { ask: askLink(board, group.id) } : {}), recorded, origin, subjects: service.subjects, lang };
    if (method === "GET") {
      if (at === "/") {
        const all = await events.of(group);
        this.html(res, groupPage(v, all.filter((e) => e.ends_ms > now).slice(0, 20).map((e) => service.facts(group, e)), all.filter((e) => e.ends_ms <= now).reverse().slice(0, 30).map((e) => service.facts(group, e))), { framedBy: board });
        return true;
      }
      const page = /^\/events\/([a-z0-9-]+)$/.exec(at);
      if (page) {
        const event = await events.get(group, page[1]);
        const minutes = event.starts_ms <= now ? await service.store.get("minutes", event.id) : undefined;
        this.html(res, eventPage(v, event, service.facts(group, event), now, minutes?.status === "confirmed" && minutes.open ? minutes.summary : undefined), { framedBy: board });
        return true;
      }
      if (at === "/bridge/action-bridge.html") {
        send(res, 200, TYPES[".html"], `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Action bridge</title><script type="application/json" id="page-data">${data({ lang, name: group.name, tone: toneOf(group.id) })}</script><script type="module" src="/runtime/action-bridge.js"></script></head><body></body></html>\n`, {
          "Cache-Control": "no-cache", "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
        });
        return true;
      }
      if (at === "/bridge/agent-manifest.json") { send(res, 200, TYPES[".json"], JSON.stringify(bridgeManifest), PUBLIC); return true; }
      if (at === "/bridge/bridge-actions.js") {
        send(res, 200, TYPES[".js"], bridgeModule(board ? [board] : []), { "Cache-Control": "no-cache" });
        return true;
      }
      if (at === FEED_PATH) { json(res, await service.feed(group), 200, PUBLIC); return true; }
      if (/^\/[\w-]+(\.network)?\.json$/.test(at) && this.publish(context, at.slice(1), groupFiles(group, recorded, !!service.config.mail))) return true;
      if (at === "/api/facts") { json(res, await this.facts(group, url.searchParams, lang)); return true; }
      if (at === "/auth/login") { this.limit(context, "login", 30); this.auth.startOnGroup(res, origin, url.searchParams.get("next") || "/"); return true; }
      if (at === "/auth/complete") { await this.auth.complete(req, res, origin, url); return true; }
      // A sign-in that began inside the board goes back there.
      if (at === "/auth/board") {
        const id = url.searchParams.get("id") || "", back = localPath(url.searchParams.get("at"));
        redirect(res, board && isId(id) ? `${board}/visit/${id}/?${new URLSearchParams({ at: back, back: "1" })}` : back);
        return true;
      }
      if (at === "/auth/done") { this.html(res, simplePage({ lang, kind: "group", brand: group.name, tone: toneOf(group.id), title: lang === "ja" ? "ログインしました" : "You are signed in", script: "plain", fixed: true, page: { close: true }, body: `<h1>${lang === "ja" ? "ログインしました" : "You are signed in"}</h1><p>${lang === "ja" ? "この窓は閉じてかまいません。" : "You can close this window."}</p>` })); return true; }
      const meet = /^\/meet\/([a-z0-9-]+)$/.exec(at);
      if (meet) {
        const event = await events.get(group, meet[1]);
        this.html(res, simplePage({ lang, kind: "group", brand: group.name, tone: toneOf(group.id), title: event.title, script: "meet", manual: "/manual#meeting", page: { lang, recorded, event: { id: event.id, title: event.title, starts_at: event.starts_at, ends_at: event.ends_at } }, body: `<p><a href="/events/${event.id}">${lang === "ja" ? "回のページへ" : "Back to the session"}</a></p><div id="app"></div>` }), { meeting: true });
        return true;
      }
      const minutes = /^\/api\/events\/([a-z0-9-]+)\/minutes$/.exec(at);
      if (minutes) {
        const event = await events.get(group, minutes[1]);
        const found = await service.store.get("minutes", event.id), member = await service.isMember(group, user), shown = found?.status === "confirmed" ? found : undefined;
        if (!member && !shown?.open) throw new HttpError(user ? 403 : 401, "Only members of this gathering can read the minutes. People who applied to a session are members.", "議事録を読めるのは、このコミュニティの会員だけです。回に申し込んだ人が会員になります。", user ? "not_member" : "sign_in");
        json(res, { event: event.id, title: event.title, source: service.eventUrl(group, event.id), minutes: shown ? { summary: shown.summary, transcript: member ? shown.transcript : [], ...(member ? {} : { summary_only: true }), topics: shown.topics.flatMap((t) => (t.subject ? [{ id: t.subject, name: service.subjects.label(t.subject, lang), ...(t.quote && member ? { quote: t.quote } : {}) }] : [])) } : null });
        return true;
      }
      const stored = /^\/files\/([a-z0-9-]+)\/[^/]+$/.exec(at);
      if (stored) {
        const { file, body } = await this.files.read(group, stored[1]);
        // Only images open in the page. Anything else is saved to disk, and nothing here can run as a page of this site.
        send(res, 200, file.type, body, { "Cache-Control": "public, max-age=86400", "Content-Security-Policy": "default-src 'none'; sandbox", ...(file.type.startsWith("image/") ? { "Access-Control-Allow-Origin": "*" } : { "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` }) });
        return true;
      }
      const people = /^\/api\/events\/([a-z0-9-]+)\/people$/.exec(at);
      if (people) { json(res, await events.people(group, people[1], user)); return true; }
      if (at === "/manage") {
        if (!user) { redirect(res, `/auth/login?next=/manage`); return true; }
        if (!service.isOrganizer(group, user)) throw new HttpError(403, "This page is for the organizer.", "このページは主催専用です。");
        this.html(res, simplePage({ lang, kind: "group", brand: group.name, tone: toneOf(group.id), title: lang === "ja" ? "管理" : "Manage", script: "manage", manual: "/manual/host", page: { lang, view: "group", invites: !!service.config.mail && !group.byVisitor, recorded, board: service.config.board, many: service.config.many, offers: this.meetings.offers }, body: `<div id="app"></div>` }));
        return true;
      }
    }
    const action = /^\/api\/events\/([a-z0-9-]+)\/(apply|cancel|meeting)$/.exec(at);
    if (action && method === "POST") {
      this.limit(context, "write", 30);
      if (!user) throw new HttpError(401, "Sign in on this site first.", "先に、このサイトでログインしてください。", "sign_in");
      if (action[2] === "meeting") { json(res, await this.meetings.enter(group, action[1], user)); return true; }
      if (action[2] === "cancel") { await events.cancel(group, action[1], user); json(res, { ok: true }); return true; }
      const given = await readJson(req), result = await events.apply(group, action[1], user, { lang, wait: given.wait === true, comment: given.comment, presenter: given.presenter === true, talk: given.talk, shown: given.shown === true });
      json(res, result.ok ? { ok: true, ...(result.place ? { waiting: result.place } : {}) } : { ok: false, ...(result.full ? { code: "full" } : {}), reason: result.reason, explanation: result.judgement.eventExplanation || result.judgement.explanation }, result.ok ? 200 : 409);
      return true;
    }
    if (at.startsWith("/api/manage")) return this.manage(group, context);
    return false;
  }

  /**
   * The typed facts the site's agent reads, and hands to other sites. Without fields it gives
   * the coming sessions. The organizer's prose, the people and the minutes are not in it.
   */
  private async facts(group: Group, params: URLSearchParams, lang: Lang) {
    const { service, events } = this, now = service.now(), one = params.get("event_id"), topic = params.get("topic")?.trim().slice(0, 80);
    const today = new Date(now).toISOString();
    if (one) {
      const event = isId(one) ? await service.store.get("event", one) : undefined;
      if (!event || event.group !== group.id) return { ok: false, reason: "This gathering has no session with that id.", today };
      return { ok: true, today, total: 1, sessions: [service.facts(group, event)] };
    }
    const all = (await events.of(group)).map((event) => ({ event, facts: service.facts(group, event) }));
    if (topic) {
      const found = service.subjects.current(topic) || service.subjects.lookup(topic, lang).id;
      if (!found) return { ok: false, reason: "That topic is not one subject of the vocabulary.", choices: service.subjects.lookup(topic, lang).candidates.slice(0, 12), today };
      const covered = all.filter((e) => e.facts.covered_topics?.some((id) => service.subjects.covers(found, id)));
      const planned = all.filter((e) => e.event.ends_ms > now && e.facts.subjects?.some((id) => service.subjects.covers(found, id)));
      const picked = covered.length ? covered.reverse() : planned;
      return { ok: true, today, topic: { id: found, name: service.subjects.label(found, lang), covered: covered.length > 0 }, total: picked.length, sessions: picked.slice(0, MAX_FACTS).map((e) => e.facts) };
    }
    const picked = params.get("past") === "true" ? all.filter((e) => e.event.ends_ms <= now).reverse() : all.filter((e) => e.event.ends_ms > now);
    return { ok: true, today, total: picked.length, sessions: picked.slice(0, params.get("past") === "true" ? MAX_PAST : MAX_FACTS).map((e): EventFacts => e.facts) };
  }

  private async manage(group: Group, context: Context): Promise<boolean> {
    const { req, res, path: at, method, user, lang } = context, { service, events } = this, { store } = service;
    if (!service.isOrganizer(group, user)) throw new HttpError(user ? 403 : 401, "This is for the organizer.", "この操作は主催だけができます。", user ? undefined : "sign_in");
    if (at === "/api/manage" && method === "GET") {
      const [all, minutes, notices, requests, applications] = await Promise.all([
        events.of(group), store.list("minutes", "group", group.id), store.list("notice", "group", group.id), store.list("subjectRequest", "group", group.id), store.list("application", "group", group.id)]), listing = service.listings.get(group.id);
      json(res, {
        group, listing: listing ? { ok: listing.ok, text: listing.text[lang] } : null, ask: group.listed && listing?.ok ? askLink(service.config.board!, group.id) : null, events: all.reverse().map((e) => ({ ...e, waiting: e.waiting?.length || 0, minutesError: e.minutesError?.[lang] })), minutes,
        notices: notices.sort((a, b) => b.at.localeCompare(a.at)).map((n) => ({ ...n, text: n.text[lang] })),
        requests: requests.map((r) => ({ id: r.id, name: r.name, added: !!service.subjects.lookup(r.name, r.lang).id })), applications: applications.sort((a, b) => Number(!!a.waiting) - Number(!!b.waiting) || a.at.localeCompare(b.at)).map((a) => ({ event: a.event, name: a.name, at: a.at, waiting: !!a.waiting, mailed: !!service.config.mail && !!a.email, id: a.id, comment: a.comment, talk: a.talk, email: all.find((e) => e.id === a.event)?.invited?.find((email) => a.id === service.applicationId(a.event, userId(email))) })), now: service.now(), meeting: { demo: this.meetings.rooms.demo }, summarize: this.meetings.canSummarize(group),
      });
      return true;
    }
    if (method !== "POST") return false;
    if (at === "/api/manage/files") {
      this.limit(context, "files", 30);
      const name = new URL(req.url || "/", context.origin).searchParams.get("name") || "";
      json(res, { ok: true, ...(await this.files.add(group, name, await readBytes(req, FILE_MAX))) });
      return true;
    }
    this.limit(context, "manage", 120);
    if (at === "/api/manage/suggest") { await this.suggest(context, group); return true; }
    if (at === "/api/manage/name-subject") {
      if (group.basic) throw new HttpError(403, "This gathering does not use the AI. You can change that in its settings.", "このコミュニティは、AIを使わない設定です。コミュニティの設定で変えられます。");
      await this.draft(context, false);
      return true;
    }
    // The full text of a long meeting is larger than anything else people send.
    const input = await readJson(req, 1024 * 1024);
    if (at === "/api/manage/group") {
      const { meetingUrl: _, basic: __, ...rest } = group;
      await service.saveGroup({ ...rest, ...this.readGroup(input) });
      await this.files.tidy(group);
      json(res, { ok: true });
      return true;
    }
    if (at === "/api/manage/delete") {
      if (plainLine(input.name, 60) !== group.name) throw new HttpError(400, "Type the name of the gathering exactly as it is.", "コミュニティの名前を、表示のとおりに入力してください。");
      const all = await events.of(group);
      await service.removeGroup(group, () => Promise.all(all.map((event) => events.tellAll(group, event, "deleted"))));
      await this.meetings.closeAll(all);
      json(res, { ok: true, next: service.config.many ? `${service.config.origin}/new` : "/" });
      return true;
    }
    if (at === "/api/manage/events") { json(res, { ok: true, id: (await events.create(group, input, undefined, lang)).id }); return true; }
    if (at === "/api/manage/subject-requests" && input.withdraw) {
      const found = isId(input.withdraw) ? await store.get("subjectRequest", input.withdraw) : undefined;
      if (found?.group === group.id) await store.delete("subjectRequest", found.id);
      service.changed(group);
      json(res, { ok: true });
      return true;
    }
    if (at === "/api/manage/subject-requests") {
      await this.askForSubject(group, input.name, input.note, lang, input.proposal);
      json(res, { ok: true });
      return true;
    }
    const one = /^\/api\/manage\/events\/([a-z0-9-]+)(?:\/(minutes|confirm|summarize|delete|dismiss))?$/.exec(at);
    if (!one) return false;
    if (one[2] === "minutes") json(res, await events.saveMinutes(group, one[1], input, "draft"));
    else if (one[2] === "summarize") { this.limit(context, "summarize", 10); await events.get(group, one[1]); if (group.basic) throw new HttpError(403, "This gathering does not use the AI. You can change that in its settings.", "このコミュニティは、AIを使わない設定です。コミュニティの設定で変えられます。"); json(res, await this.meetings.summarize(prose(input.text, 150_000))); }
    else if (one[2] === "dismiss") { await events.dismiss(group, one[1], input.application); json(res, { ok: true }); }
    else if (one[2] === "delete") { await this.meetings.closeAll([await events.remove(group, one[1])]); json(res, { ok: true }); }
    else if (one[2] === "confirm") json(res, await events.saveMinutes(group, one[1], input, "confirmed"));
    else { await events.update(group, one[1], input, lang); await this.files.tidy(group); json(res, { ok: true, id: one[1] }); }
    return true;
  }
}
