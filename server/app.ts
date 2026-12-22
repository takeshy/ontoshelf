import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isId, isLanguage, plainLine } from "../shared/facts.ts";
import type { EventFacts } from "../shared/types.ts";
import { bridgeManifest, bridgeModule, compareFiles, factsKey, groupFiles, GROUP_NETWORK, topFiles, type Files, type Peer } from "./agentic.ts";
import { Auth, localPath, userId } from "./auth.ts";
import { Catalog } from "./catalog.ts";
import { Events, languageCodes, prose, subjectIds } from "./events.ts";
import type { Writer } from "./gemini.ts";
import { HttpError, json, PUBLIC, readBody, readJson, redirect, send, setCookie } from "./http.ts";
import { demoRooms, Meetings, type Rooms } from "./meeting.ts";
import { comparePage, devLoginPage, eventPage, groupPage, langOf, messagePage, simplePage, topPage, type GroupView, type Lang } from "./pages.ts";
import type { Group, SubjectRequest, User } from "./records.ts";
import { readQuery, search } from "./search.ts";
import { DEV_PEOPLE } from "./seed.ts";
import { newId, type Service } from "./service.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".map": "application/json" };
export const MAX_COMPARED = 3;
const MAX_FACTS = 5;

/** How many requests one address may make in a minute. */
class Limiter {
  private readonly seen = new Map<string, { until: number; count: number }>();
  check(key: string, max: number, now: number) {
    if (this.seen.size > 20_000) for (const [k, v] of this.seen) if (v.until < now) this.seen.delete(k);
    const entry = this.seen.get(key);
    if (!entry || entry.until < now) { this.seen.set(key, { until: now + 60_000, count: 1 }); return; }
    if ((entry.count += 1) > max) throw new HttpError(429, "Too many requests. Please wait a minute.");
  }
}

interface Context { req: IncomingMessage; res: ServerResponse; url: URL; path: string; method: string; origin: string; lang: Lang; user: User | undefined }

export class App {
  readonly service: Service;
  readonly auth: Auth;
  readonly catalog: Catalog;
  readonly events: Events;
  readonly meetings: Meetings;
  private readonly limiter = new Limiter();
  /** Shown on the start page, so a visitor without a key can see a comparison. */
  example?: string;

  constructor(service: Service, rooms: Rooms = demoRooms, writer?: Writer) {
    this.service = service;
    this.auth = new Auth(service.config, service.store, service.now);
    this.catalog = new Catalog(service);
    this.events = new Events(service, this.catalog);
    this.meetings = new Meetings(service, this.events, rooms, writer);
  }
  server() { return createServer((req, res) => void this.handle(req, res)); }

  async handle(req: IncomingMessage, res: ServerResponse) {
    const { config } = this.service, lang = langOf(req.headers["accept-language"]);
    try {
      const host = String(req.headers.host || "").toLowerCase();
      // For the machine itself, whatever name it uses: is the server up, and may the proxy get a certificate for this host?
      if (req.url === "/healthz") return json(res, { ok: true });
      if (req.url?.startsWith("/tls-check?")) {
        const wanted = new URL(req.url, config.appOrigin).searchParams.get("domain") || "", known = wanted === new URL(config.appOrigin).hostname || !!(await this.service.groupAt(wanted));
        return json(res, { ok: known }, known ? 200 : 404);
      }
      const app = new URL(config.appOrigin).host === host;
      const group = app ? undefined : await this.service.groupAt(host);
      if (!app && !group) throw new HttpError(404, "There is no site at this address.");
      const origin = group ? this.service.originOf(group) : config.appOrigin;
      const url = new URL(req.url || "/", origin), method = req.method === "HEAD" ? "GET" : req.method || "GET";
      // A page of another site can make this browser send a request, but not with this Origin.
      if (method !== "GET" && req.headers.origin !== origin) throw new HttpError(403, "This request came from another site.");
      if (config.production) res.setHeader("Strict-Transport-Security", "max-age=31536000");
      let path = url.pathname;
      try { path = decodeURIComponent(path); } catch { throw new HttpError(404, "There is no such page."); }
      const needsUser = path.startsWith("/api/") || path.startsWith("/auth/") || path === "/manage" || path === "/new" || path === "/admin" || path.startsWith("/meet/");
      const context: Context = { req, res, url, path, method, origin, lang, user: needsUser ? await this.auth.user(req) : undefined };
      if (method === "GET" && await this.assets(context)) return;
      if (path === "/api/me" && method === "GET") return json(res, await this.me(context.user, group));
      if (path === "/api/subjects" && method === "GET") return json(res, this.service.subjects.data, 200, { "Cache-Control": "public, max-age=60" });
      if (path === "/auth/logout" && method === "POST") { await this.auth.signOut(req, res, origin); return json(res, { ok: true, ...(group ? { next: `${config.appOrigin}/auth/logout?host=${encodeURIComponent(host)}` } : {}) }); }
      if (group ? await this.group(group, context) : await this.top(context)) return;
      throw new HttpError(404, "There is no such page.");
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) console.error(error);
      const status = known ? error.status : 500, text = known ? error.message : "Something went wrong on our side.";
      if (res.headersSent) return void res.end();
      const pathname = (req.url || "").split("?")[0];
      if (!/^\/api\/|\.(json|js|txt)$/.test(pathname) && /text\/html/.test(req.headers.accept || "")) this.html(res, messagePage(lang, status === 404 ? "Not found" : "This did not work", text), { status });
      else json(res, { error: text, ...(known && error.code ? { code: error.code } : {}) }, status, /\.(json|txt)$/.test(pathname) ? PUBLIC : {});
    }
  }

  private limit({ req }: Context, name: string, max: number) {
    const forwarded = this.service.config.production ? String(req.headers["x-forwarded-for"] || "").split(",").at(-1)?.trim() : "";
    this.limiter.check(`${name}:${forwarded || req.socket.remoteAddress}`, max, Date.now());
  }

  private html(res: ServerResponse, body: string, { status = 200, frames = [], forms = "'self'" }: { status?: number; frames?: string[]; forms?: string } = {}) {
    send(res, status, TYPES[".html"], body, {
      "Cache-Control": "no-store", "Referrer-Policy": "strict-origin-when-cross-origin",
      // The visitor chooses the AI provider, so the browser may connect to any address.
      "Content-Security-Policy": [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https:", "connect-src *", "worker-src 'self' blob:", "media-src 'self' blob:",
        `frame-src ${["'self'", ...frames].join(" ")}`, "object-src 'none'", "base-uri 'none'", ...(forms ? [`form-action ${forms}`] : []), "frame-ancestors 'none'",
      ].join("; "),
    });
  }

  private async assets({ res, path: name }: Context): Promise<boolean> {
    const folder = name.startsWith("/runtime/") ? "vendor/agentic/runtime" : name.startsWith("/assets/") ? "dist" : undefined;
    if (!folder) return false;
    const relative = name.split("/").slice(2).join("/");
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(relative) || relative.split("/").some((part) => part.startsWith("."))) throw new HttpError(404, "There is no such file.");
    let body: Buffer;
    try { body = await readFile(path.join(ROOT, folder, relative)); } catch { throw new HttpError(404, "There is no such file."); }
    send(res, 200, TYPES[path.extname(relative)] || "application/octet-stream", body, {
      "Cache-Control": "no-cache",
      ...(name === "/runtime/sandbox-worker.js" ? { "Content-Security-Policy": "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" } : {}),
    });
    return true;
  }

  /** agent-manifest.json and its network, as any site on the web may read them. */
  private publish({ res }: Context, name: string, files: Files): boolean {
    const body = name === "agent-manifest.json" ? files.manifest : name === `${files.network.name}.network.json` ? files.network.body
      : name === "links.json" ? files.links : name === "agent-mcp.json" ? files.mcp : undefined;
    if (body) send(res, 200, TYPES[".json"], JSON.stringify(body, null, 1), PUBLIC);
    return !!body;
  }

  private async me(user: User | undefined, group?: Group) {
    if (!user) return { user: null };
    const applied = group ? (await this.service.store.list("application", "user", user.id)).filter((a) => a.group === group.id).map((a) => a.event) : [];
    return {
      user: { name: user.name }, admin: this.auth.isAdmin(user), applied,
      ...(group ? { organizer: this.service.isOrganizer(group, user), member: await this.service.isMember(group, user) } : { groups: (await this.service.groupsOf(user)).map((g) => ({ name: g.name, url: `${this.service.originOf(g)}/manage` })) }),
    };
  }

  // The service's own site: the start page, comparisons, public files and sign-in.
  private async top(context: Context): Promise<boolean> {
    const { req, res, url, path: at, method, origin, lang, user } = context, { service } = this;
    if (method === "GET") {
      if (at === "/") {
        const files = topFiles(origin) as { manifest: { networks: { sample_queries: string[] }[] } } & Files;
        this.html(res, topPage(lang, files.manifest.networks[0].sample_queries, this.example));
        return true;
      }
      if (at === "/llms.txt") { send(res, 200, TYPES[".txt"], this.catalog.llms(), PUBLIC); return true; }
      if (at === "/robots.txt") { send(res, 200, TYPES[".txt"], "User-agent: *\nAllow: /\n"); return true; }
      if (/^\/[\w-]+\.json$|^\/[\w-]+\.network\.json$/.test(at) && this.publish(context, at.slice(1), topFiles(origin))) return true;
      const subject = /^\/vocab\/([a-z0-9-]+)\.json$/.exec(at);
      if (subject) return this.file(res, this.catalog.subject(subject[1]));
      const list = /^\/catalog\/([a-z0-9-]+)\/([a-z0-9-]+)(?:\/(\d{1,4}))?\.json$/i.exec(at);
      if (list) return this.file(res, this.catalog.list(list[1].toLowerCase(), list[2], Number(list[3] || 1)));
      const compare = /^\/compare\/([^/]+)(\/.*)?$/.exec(at);
      if (compare) return this.compare(context, compare[1], compare[2]);
      if (at === "/api/search") {
        this.limit(context, "search", 60);
        const query = readQuery(url.searchParams);
        if (typeof query === "string") throw new HttpError(400, query);
        json(res, { today: new Date(service.now()).toISOString(), ...(await search(service, query)) });
        return true;
      }
      if (at === "/new" || at === "/admin") {
        if (!user) { redirect(res, `/auth/login?next=${encodeURIComponent(at)}`); return true; }
        if (at === "/admin" && !this.auth.isAdmin(user)) throw new HttpError(403, "This page is for the operator.");
        this.html(res, simplePage({ lang, title: at === "/new" ? (lang === "ja" ? "勉強会を開く" : "Run a study group") : "Subjects", script: "manage", page: { lang, view: at.slice(1), base: new URL(origin).host }, body: `<div id="app"></div>` }));
        return true;
      }
      if (at === "/auth/login") return this.login(context);
      if (at === "/auth/logout") {
        // Signing out of a group also signs out here, or the next sign-in would skip the question who it is.
        const back = await this.returnTo(url.searchParams.get("host") || undefined);
        await this.auth.signOut(req, res, origin);
        redirect(res, `${back || origin}/`);
        return true;
      }
      if (at === "/auth/google") {
        const { user: found, host, nonce, next } = await this.auth.finishGoogle(req, url);
        await this.signedIn(res, found, host, nonce, next);
        return true;
      }
    }
    if (at === "/auth/dev" && method === "POST" && service.config.devLogin) {
      const form = new URLSearchParams(await readBody(req)), person = DEV_PEOPLE.find((p) => p.email === form.get("email"));
      if (!person) throw new HttpError(400, "Choose one of the people.");
      await this.signedIn(res, { id: userId(person.email), email: person.email, name: person.name }, form.get("host") || undefined, form.get("nonce") || undefined, form.get("next") || "/");
      return true;
    }
    if (at === "/api/suggest" && method === "POST") { await this.suggest(context); return true; }
    if (at === "/api/groups" && method === "POST") {
      if (!user) throw new HttpError(401, "Sign in first.", "sign_in");
      this.limit(context, "groups", 10);
      const input = await readJson(req);
      if (!service.freeName(input.id)) throw new HttpError(400, "This address is taken or not allowed. Use 3 to 40 lowercase letters, digits and hyphens.");
      if ((await service.groupsOf(user)).length >= 20) throw new HttpError(403, "One person can run 20 groups at most.");
      const group: Group = { id: input.id, owner: user.id, links: [], ...this.readGroup(input) };
      await service.saveGroup(group);
      json(res, { ok: true, url: `${service.originOf(group)}/manage` });
      return true;
    }
    if (at.startsWith("/api/admin/")) return this.admin(context);
    return false;
  }

  private file(res: ServerResponse, body: string | undefined): true {
    if (body === undefined) throw new HttpError(404, "There is no such file.");
    send(res, 200, TYPES[".json"], body, PUBLIC);
    return true;
  }

  private async returnTo(host: string | undefined) {
    if (!host) return undefined;
    const group = await this.service.groupAt(host);
    if (!group) throw new HttpError(400, "There is no such study group.");
    return this.service.originOf(group);
  }
  private async signedIn(res: ServerResponse, user: User, host: string | undefined, nonce: string | undefined, next: string) {
    const origin = await this.returnTo(host);
    await this.auth.signIn(res, user, this.service.config.appOrigin);
    setCookie(res, "om_state", "", 0, this.service.config.appOrigin.startsWith("https:"));
    await this.auth.finish(res, user, { ...(origin ? { origin } : {}), ...(nonce ? { nonce } : {}), next });
  }
  private async login(context: Context): Promise<true> {
    const { res, url, user, lang } = context;
    this.limit(context, "login", 30);
    const host = url.searchParams.get("host") || undefined, nonce = url.searchParams.get("nonce") || undefined, next = localPath(url.searchParams.get("next"));
    if (nonce && !/^[a-f0-9]{64}$/.test(nonce)) throw new HttpError(400, "This sign-in link is not valid.");
    const origin = await this.returnTo(host);
    if (user) await this.auth.finish(res, user, { ...(origin ? { origin } : {}), ...(nonce ? { nonce } : {}), next });
    else if (this.service.config.devLogin) this.html(res, devLoginPage(lang, DEV_PEOPLE, { ...(host ? { host } : {}), ...(nonce ? { nonce } : {}), next }), { forms: "" });
    else await this.auth.startGoogle(res, { ...(host ? { host } : {}), ...(nonce ? { nonce } : {}), next });
    return true;
  }

  /** A comparison is made on the spot for the groups in its address. Only registered ids work. */
  private async compare(context: Context, list: string, rest: string | undefined): Promise<boolean> {
    const { res, origin, lang } = context, ids = list.split(",");
    if (ids.length > MAX_COMPARED || !ids.every(isId) || new Set(ids).size !== ids.length) throw new HttpError(404, "There is no such comparison.");
    const groups = await Promise.all(ids.map((id) => this.service.group(id)));
    if (!groups.every((g) => g !== undefined)) throw new HttpError(404, "There is no such comparison.");
    if (rest === undefined) { redirect(res, `/compare/${list}/`); return true; }
    const peers = groups.map((g): Peer => ({ id: g.id, name: g.name, origin: this.service.originOf(g) }));
    if (rest !== "/") return this.publish(context, rest.slice(1), compareFiles(peers));
    this.html(res, comparePage(lang, `${origin}/compare/${list}/`, peers.map((p, i) => ({ ...p, key: factsKey(i + 1), ask: `ask_${i + 1}` }))), { frames: peers.map((p) => p.origin) });
    return true;
  }

  private readGroup(input: Record<string, unknown>) {
    const name = plainLine(input.name, 60);
    if (!name) throw new HttpError(400, "Give the group a name.");
    const languages = languageCodes(input.languages), subjects = subjectIds(this.service, input.subjects);
    if (!languages.length || !subjects.length) throw new HttpError(400, "Choose at least one language and one subject.");
    let timeZone = "UTC";
    try { timeZone = new Intl.DateTimeFormat("en", { timeZone: String(input.timeZone || "UTC") }).resolvedOptions().timeZone; } catch { throw new HttpError(400, "This time zone is not known."); }
    return { name, description: prose(input.description, 4000), languages, subjects, timeZone };
  }
  private async suggest(context: Context) {
    const { req, res, user, lang } = context;
    if (!user) throw new HttpError(401, "Sign in first.", "sign_in");
    this.limit(context, "suggest", 20);
    const text = prose((await readJson(req)).text, 4000);
    json(res, { subjects: (await this.meetings.suggest(text)).map((id) => this.service.subjects.view(id, lang)) });
  }

  private async admin({ req, res, path: at, method, user }: Context): Promise<boolean> {
    if (!this.auth.isAdmin(user)) throw new HttpError(403, "This is for the operator.");
    const { store } = this.service;
    if (at === "/api/admin/requests" && method === "GET") { json(res, (await store.list("subjectRequest")).filter((r) => r.status === "open")); return true; }
    if (at === "/api/admin/requests" && method === "POST") {
      const input = await readJson(req), found = isId(input.request) ? await store.get("subjectRequest", input.request) : undefined;
      if (!found) throw new HttpError(404, "There is no such request.");
      await store.put("subjectRequest", found.id, { ...found, status: "declined" });
      json(res, { ok: true });
      return true;
    }
    if (at === "/api/admin/subjects" && method === "POST") {
      const input = await readJson(req), { subjects } = this.service;
      if (!isId(input.id)) throw new HttpError(400, "The id must be lowercase letters, digits and hyphens.");
      const list = (value: unknown) => {
        const ids = Array.isArray(value) ? value : [];
        for (const id of ids) if (typeof id !== "string" || !subjects.has(id) || id === input.id) throw new HttpError(400, `Unknown subject: ${String(id)}`);
        return ids as string[];
      };
      const names = Object.fromEntries(Object.entries((input.names || {}) as object).flatMap(([lang, name]) => { const text = plainLine(name, 60); return isLanguage(lang) && text ? [[lang, text]] : []; }));
      if (!names.en) throw new HttpError(400, "Give the subject an English name.");
      const broader = list(input.broader), replacedBy = input.replacedBy ? list([input.replacedBy])[0] : undefined;
      if (!broader.length && !replacedBy) throw new HttpError(400, "Put the subject under a broader one.");
      if (broader.some((id) => subjects.withAncestors([id]).includes(input.id as string))) throw new HttpError(400, "A subject cannot be under itself.");
      const alt = Object.fromEntries(Object.entries((input.alt || {}) as object).flatMap(([lang, given]) => (isLanguage(lang) && Array.isArray(given) ? [[lang, given.map((n) => plainLine(n, 60)).filter((n) => n !== undefined)]] : [])));
      await store.put("subject", input.id, { id: input.id, broader, related: list(input.related), names, alt, ...(replacedBy ? { replacedBy } : {}) });
      const request = isId(input.request) ? await store.get("subjectRequest", input.request) : undefined;
      if (request) await store.put("subjectRequest", request.id, { ...request, status: "added", subject: input.id });
      await this.service.loadSubjects();
      // Broader subjects may have changed, so every session gets its search keys again.
      await this.events.reindex();
      json(res, { ok: true });
      return true;
    }
    return false;
  }

  // One study group's own site.
  private async group(group: Group, context: Context): Promise<boolean> {
    const { req, res, url, path: at, method, origin, lang, user } = context, { service, events } = this, now = service.now();
    const linked = async () => (await service.linked(group)).map((g): Peer => ({ id: g.id, name: g.name, origin: service.originOf(g) }));
    const view = async (): Promise<GroupView> => ({ group, linked: await linked(), app: service.config.appOrigin, origin, subjects: service.subjects, lang });
    if (method === "GET") {
      if (at === "/") {
        const all = await events.of(group), v = await view();
        this.html(res, groupPage(v, all.filter((e) => e.ends_ms > now).slice(0, 20).map((e) => service.facts(group, e)), all.filter((e) => e.ends_ms <= now).reverse().slice(0, 30).map((e) => service.facts(group, e))), { frames: v.linked.map((l) => l.origin) });
        return true;
      }
      const page = /^\/events\/([a-z0-9-]+)$/.exec(at);
      if (page) {
        const event = await events.get(group, page[1]), v = await view();
        this.html(res, eventPage(v, event, service.facts(group, event), now), { frames: v.linked.map((l) => l.origin) });
        return true;
      }
      if (at === "/bridge/action-bridge.html") {
        send(res, 200, TYPES[".html"], `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Action bridge</title><script type="module" src="/runtime/action-bridge.js"></script></head><body></body></html>\n`, {
          "Cache-Control": "no-cache", "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
        });
        return true;
      }
      if (at === "/bridge/agent-manifest.json") { send(res, 200, TYPES[".json"], JSON.stringify(bridgeManifest), PUBLIC); return true; }
      if (at === "/bridge/bridge-actions.js") {
        send(res, 200, TYPES[".js"], bridgeModule([service.config.appOrigin, ...(await linked()).map((l) => l.origin)]), { "Cache-Control": "no-cache" });
        return true;
      }
      if (/^\/[\w-]+(\.network)?\.json$/.test(at) && this.publish(context, at.slice(1), groupFiles(group, await linked()))) return true;
      if (at === "/robots.txt") { send(res, 200, TYPES[".txt"], "User-agent: *\nAllow: /\n"); return true; }
      if (at === "/api/facts") { json(res, await this.facts(group, url.searchParams, lang)); return true; }
      if (at === "/auth/login") { this.limit(context, "login", 30); this.auth.startOnGroup(res, origin, url.searchParams.get("next") || "/"); return true; }
      if (at === "/auth/complete") { await this.auth.complete(req, res, origin, url); return true; }
      if (at === "/auth/done") { this.html(res, simplePage({ lang, kind: "group", brand: group.name, title: "Signed in", script: "plain", page: { close: true }, body: `<h1>${lang === "ja" ? "ログインしました" : "You are signed in"}</h1><p>${lang === "ja" ? "この窓は閉じてかまいません。" : "You can close this window."}</p>` })); return true; }
      const meet = /^\/meet\/([a-z0-9-]+)$/.exec(at);
      if (meet) {
        const event = await events.get(group, meet[1]);
        this.html(res, simplePage({ lang, kind: "group", brand: group.name, title: event.title, script: "meet", page: { lang, event: { id: event.id, title: event.title, starts_at: event.starts_at, ends_at: event.ends_at } }, body: `<p><a href="/events/${event.id}">${lang === "ja" ? "回のページへ" : "Back to the session"}</a></p><div id="app"></div>` }));
        return true;
      }
      const minutes = /^\/api\/events\/([a-z0-9-]+)\/minutes$/.exec(at);
      if (minutes) {
        const event = await events.get(group, minutes[1]);
        if (!(await service.isMember(group, user))) throw new HttpError(user ? 403 : 401, "Only members of this group can read the minutes. People who applied to a session are members.", user ? "not_member" : "sign_in");
        const found = await service.store.get("minutes", event.id);
        json(res, { event: event.id, title: event.title, source: service.eventUrl(group, event.id), minutes: found?.status === "confirmed" ? { summary: found.summary, transcript: found.transcript, topics: found.topics.flatMap((t) => (t.subject ? [{ id: t.subject, name: service.subjects.label(t.subject, lang), ...(t.quote ? { quote: t.quote } : {}) }] : [])) } : null });
        return true;
      }
      if (at === "/manage") {
        if (!user) { redirect(res, `/auth/login?next=/manage`); return true; }
        if (!service.isOrganizer(group, user)) throw new HttpError(403, "This page is for the organizer.");
        this.html(res, simplePage({ lang, kind: "group", brand: group.name, title: lang === "ja" ? "管理" : "Manage", script: "manage", page: { lang, view: "group" }, body: `<div id="app"></div>` }));
        return true;
      }
    }
    const action = /^\/api\/events\/([a-z0-9-]+)\/(apply|meeting)$/.exec(at);
    if (action && method === "POST") {
      this.limit(context, "write", 30);
      if (!user) throw new HttpError(401, "Sign in on this site first.", "sign_in");
      if (action[2] === "meeting") { json(res, await this.meetings.enter(group, action[1], user)); return true; }
      const result = await events.apply(group, action[1], user, lang);
      json(res, result.ok ? { ok: true } : { ok: false, reason: result.reason, explanation: result.judgement.eventExplanation || result.judgement.explanation }, result.ok ? 200 : 409);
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
      if (!event || event.group !== group.id) return { ok: false, reason: "This group has no session with that id.", today };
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
    return { ok: true, today, total: picked.length, sessions: picked.slice(0, MAX_FACTS).map((e): EventFacts => e.facts) };
  }

  private async manage(group: Group, context: Context): Promise<boolean> {
    const { req, res, path: at, method, user, lang } = context, { service, events } = this, { store } = service;
    if (!service.isOrganizer(group, user)) throw new HttpError(user ? 403 : 401, "This is for the organizer.", user ? undefined : "sign_in");
    if (at === "/api/manage" && method === "GET") {
      const [all, minutes, notices, requests, applications] = await Promise.all([
        events.of(group), store.list("minutes", "group", group.id), store.list("notice", "group", group.id), store.list("subjectRequest", "group", group.id), store.list("application", "group", group.id)]);
      json(res, {
        group, linked: (await service.linked(group)).map((g) => g.id), events: all.map(({ search_keys: _, ...e }) => e).reverse(), minutes, notices: notices.sort((a, b) => b.at.localeCompare(a.at)),
        requests, applications: applications.map((a) => ({ event: a.event, name: a.name, at: a.at })), now: service.now(), meeting: { demo: this.meetings.rooms.demo },
      });
      return true;
    }
    if (method !== "POST") return false;
    this.limit(context, "manage", 120);
    if (at === "/api/manage/suggest") { await this.suggest(context); return true; }
    const input = await readJson(req);
    if (at === "/api/manage/group") {
      const links = Array.isArray(input.links) ? [...new Set(input.links.filter(isId))].filter((id) => id !== group.id).slice(0, 4) : group.links;
      for (const id of links) if (!(await service.group(id))) throw new HttpError(400, `There is no group "${id}".`);
      const next: Group = { ...group, ...this.readGroup(input), links };
      await service.saveGroup(next);
      await events.reindex(next);
      json(res, { ok: true });
      return true;
    }
    if (at === "/api/manage/events") { json(res, { ok: true, id: (await events.create(group, input)).id }); return true; }
    if (at === "/api/manage/subject-requests") {
      const name = plainLine(input.name, 60);
      if (!name) throw new HttpError(400, "Name the subject.");
      const request: SubjectRequest = { id: newId("r"), group: group.id, name, lang, note: plainLine(input.note, 200) || "", at: new Date(service.now()).toISOString(), status: "open" };
      await store.put("subjectRequest", request.id, request);
      json(res, { ok: true });
      return true;
    }
    const one = /^\/api\/manage\/events\/([a-z0-9-]+)(?:\/(minutes|confirm))?$/.exec(at);
    if (!one) return false;
    if (one[2] === "minutes") json(res, await this.meetings.typed(group, one[1], prose(input.text, 20_000)));
    else if (one[2] === "confirm") json(res, await events.confirmMinutes(group, one[1], input));
    else json(res, { ok: true, id: (await events.update(group, one[1], input)).id });
    return true;
  }
}
export { GROUP_NETWORK };
