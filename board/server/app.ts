import { toneOf } from "../../shared/tone.ts";
import { fileURLToPath } from "node:url";
import { isId, isLanguage, plainLine } from "../../shared/facts.ts";
import { siteOrigin } from "../../shared/feed.ts";
import { detailsKey, type Peer, MODEL, ROUTER } from "../../shared/server/agentic.ts";
import { Auth } from "../../shared/server/auth.ts";
import { HttpError, json, PUBLIC, readJson, redirect, send, wordsOf } from "../../shared/server/http.ts";
import { simplePage, type Person } from "../../shared/server/pages.ts";
import { type Context, type Place, TYPES, WebServer } from "../../shared/server/web.ts";
import { askFiles, topFiles } from "./agentic.ts";
import type { Board } from "./board.ts";
import { manualPage } from "../../shared/server/manual.ts";
import { hostPage, joinPage } from "./lp.ts";
import { MOST_ASKED } from "../web/handover.ts";
import { askPage, visitPage, runPage, topPage } from "./pages.ts";
import { browse, languagesHeld, readQuery, search } from "./search.ts";

// Fictional people for work on one machine.
export const DEV_PEOPLE: Person[] = [
  { email: "opal@example.com", name: "Opal Operator", role: { en: "runs the board", ja: "掲示板の運営" } },
  { email: "max@example.com", name: "Max Member", role: { en: "a visitor", ja: "訪問者" } },
];

/** The board: finds the gatherings whose sites it reads. */
export class App extends WebServer {
  readonly board: Board;
  readonly auth: Auth;
  constructor(board: Board) {
    super(board.config, fileURLToPath(new URL("..", import.meta.url)), DEV_PEOPLE);
    this.board = board;
    this.auth = new Auth(board.config, board.store, board.now, "ob");
  }
  private isAdmin(context: Context) {
    const { config } = this.board, email = context.user?.email;
    return !!email && (config.adminEmails.includes(email) || (config.devLogin && email === DEV_PEOPLE[0].email));
  }

  protected async at(host: string): Promise<Place | undefined> {
    const { origin } = this.board.config;
    return new URL(origin).host === host ? { origin, answer: (c) => this.answer(c) } : undefined;
  }

  private async answer(context: Context): Promise<boolean> {
    const { req, res, url, path: at, method, origin, lang, user } = context, { board } = this, ja = lang === "ja";
    if (await this.signIn(context)) return true;
    if (at.startsWith("/api/admin")) return this.admin(context);
    if (method === "POST") {
      if (at === "/auth/logout") { await this.auth.signOut(req, res, origin); json(res, { ok: true }); return true; }
      if (at === "/open/sites") {
        // Gathering servers call this after a change, and visitors to add a site. The site decides.
        this.limit(context, "sites", 120);
        const wanted = siteOrigin((await readJson(req)).site, !board.config.secure);
        if (!wanted || wanted === origin) throw new HttpError(400, "Give the https address of a gathering's site.", "コミュニティのサイトのアドレスを、https:// から入力してください。");
        try { const site = await board.read(wanted); json(res, { ok: true, id: site.id, name: site.name, site: `${site.origin}/` }); }
        catch (error) { const { en, ja } = wordsOf(error); throw new HttpError(422, en, ja); }
        return true;
      }
      return false;
    }
    if (method !== "GET") return false;
    if (at === "/") {
      const { example } = board.config, words = (url.searchParams.get("q") || "").trim().slice(0, 80), held = languagesHeld(board), language = held.find((l) => l === url.searchParams.get("in"));
      if (words) this.limit(context, "search", 60);
      this.html(res, topPage(lang, { words, language, held, result: browse(board, words, language, lang) }, example.length > 1 && example.every((id) => board.site(id)) ? `/ask/${example.join(",")}/` : undefined, origin), { frames: this.siteFrames });
      return true;
    }
    const visit = /^\/visit\/([a-z0-9-]+)(\/?)$/.exec(at);
    if (visit) {
      if (!visit[2]) { redirect(res, `${at}/`); return true; }
      this.html(res, visitPage(lang, this.visited(visit[1]), origin), { frames: this.siteFrames });
      return true;
    }
    if (at === "/api/visit") { json(res, this.visited(url.searchParams.get("id") || "")); return true; }
    if (at === "/api/sessions") {
      const { id } = this.visited(url.searchParams.get("id") || "");
      json(res, { sessions: board.coming(id) });
      return true;
    }
    if (at === "/join") { this.html(res, joinPage(lang, origin)); return true; }
    if (at === "/host") { this.html(res, hostPage(lang, board.config.hosted, origin)); return true; }
    const manual = manualPage(lang, at, { origin });
    if (manual) { this.html(res, manual); return true; }
    if (at === "/run") { this.html(res, runPage(lang, origin, board.config.hosted)); return true; }
    if (at === "/llms.txt") { send(res, 200, TYPES[".txt"], board.catalog.llms(), PUBLIC); return true; }
    if (at === "/robots.txt") { send(res, 200, TYPES[".txt"], "User-agent: *\nAllow: /\n"); return true; }
    if (at === "/vocab.json") { json(res, board.subjects.data, 200, PUBLIC); return true; }
    if (/^\/[\w-]+(\.network)?\.json$/.test(at) && this.publish(context, at.slice(1), topFiles(origin))) return true;
    const file = (body: string | undefined): true => {
      if (body === undefined) throw new HttpError(404, "There is no such file.", "ファイルが見つかりません。");
      send(res, 200, TYPES[".json"], body, PUBLIC);
      return true;
    };
    const subject = /^\/vocab\/([a-z0-9-]+)\.json$/.exec(at);
    if (subject) return file(board.catalog.subject(subject[1]));
    const list = /^\/catalog\/([a-z0-9-]+)\/([a-z0-9-]+)(?:\/(\d{1,4}))?\.json$/i.exec(at);
    if (list) return file(board.catalog.list(list[1].toLowerCase(), list[2], Number(list[3] || 1)));
    const old = /^\/compare\/([^/]+)\/?$/.exec(at);
    if (old) { redirect(res, `/ask/${old[1]}/`); return true; }
    const asked = /^\/ask\/([^/]+)(\/.*)?$/.exec(at);
    if (asked) return this.askPage(context, asked[1], asked[2]);
    if (at === "/api/me") { json(res, user ? { user: { name: user.name }, admin: this.isAdmin(context) } : { user: null }); return true; }
    if (at === "/api/subjects") { json(res, board.subjects.data, 200, { "Cache-Control": "public, max-age=60" }); return true; }
    if (at === "/api/search") {
      this.limit(context, "search", 60);
      const query = readQuery(url.searchParams);
      if (typeof query === "string") throw new HttpError(400, query, query);
      json(res, { today: new Date(board.now()).toISOString(), ...search(board, query) });
      return true;
    }
    if (at === "/admin") {
      if (!user) { redirect(res, "/auth/login?next=/admin"); return true; }
      if (!this.isAdmin(context)) throw new HttpError(403, "This page is for the operator.", "このページは運営専用です。");
      this.html(res, simplePage({ lang, title: ja ? "運営" : "Operator", script: "admin", page: { lang }, body: `<div id="app"></div>` }));
      return true;
    }
    return false;
  }

  /** A listed group's site opens inside these pages, so they may show any site. Each site decides who shows it. */
  private get siteFrames() { return [this.web.secure ? "https:" : "http:"]; }
  private visited(id: string) {
    const site = isId(id) ? this.board.site(id) : undefined;
    if (!site) throw new HttpError(404, "There is no such gathering.", "このコミュニティはありません。");
    return { id: site.id, name: site.name, origin: site.origin, tone: toneOf(site.id), router: ROUTER, model: MODEL };
  }

  /** The page that asks is made on the spot for the groups in its address, so its agent may reach only those. Only listed ones work. */
  private async askPage(context: Context, list: string, rest: string | undefined): Promise<boolean> {
    const { res, origin, lang } = context, ids = list.split(",");
    if (ids.length > MOST_ASKED || !ids.every(isId) || new Set(ids).size !== ids.length) throw new HttpError(404, "There is no such page.", "このページはありません。");
    const sites = ids.map((id) => this.board.site(id)).filter((s) => s !== undefined);
    if (sites.length !== ids.length) throw new HttpError(404, "There is no such page.", "このページはありません。");
    if (rest === undefined) { redirect(res, `/ask/${list}/`); return true; }
    const peers = sites.map((s): Peer => ({ name: s.name, origin: s.origin }));
    if (rest !== "/") return this.publish(context, rest.slice(1), askFiles(peers));
    this.html(res, askPage(lang, `${origin}/ask/${list}/`, sites.map((s, i) => ({ id: s.id, name: s.name, origin: s.origin, details: detailsKey(i + 1), ask: `ask_${i + 1}` }))), { frames: this.siteFrames });
    return true;
  }

  private async admin(context: Context): Promise<boolean> {
    const { req, res, path: at, method, user } = context, { board } = this;
    if (!this.isAdmin(context)) throw new HttpError(user ? 403 : 401, "This is for the operator.", "この操作は運営だけができます。");
    if (at === "/api/admin" && method === "GET") { json(res, { wanted: board.wanted(), sites: board.overview() }); return true; }
    if (method !== "POST") return false;
    const input = await readJson(req);
    if (at === "/api/admin/decline") {
      if (!board.wanted().some((w) => w.key === input.key)) throw new HttpError(404, "There is no such request.", "申請が見つかりません。");
      await board.decline(String(input.key));
    } else if (at === "/api/admin/sites") {
      if (!isId(input.id) || typeof input.hidden !== "boolean" || !(await board.hide(input.id, input.hidden))) throw new HttpError(404, "There is no such site.", "サイトが見つかりません。");
    } else if (at === "/api/admin/subjects") await this.saveSubject(input);
    else return false;
    json(res, { ok: true });
    return true;
  }

  private async saveSubject(input: Record<string, unknown>) {
    const { board } = this, { subjects } = board;
    if (!isId(input.id)) throw new HttpError(400, "The id must be lowercase letters, digits and hyphens.", "IDには、英小文字、数字、ハイフンだけを使ってください。");
    const list = (value: unknown) => {
      const ids = Array.isArray(value) ? value : [];
      for (const id of ids) if (typeof id !== "string" || !subjects.has(id) || id === input.id) throw new HttpError(400, `Unknown subject: ${String(id).slice(0, 64)}`, `知らない分野です：${String(id).slice(0, 64)}`);
      return ids as string[];
    };
    // The form knows a few languages. What a subject has in the others stays.
    const old = subjects.data.find((s) => s.id === input.id), names: Record<string, string> = { ...old?.names }, alt: Record<string, string[]> = { ...old?.alt };
    for (const [lang, given] of Object.entries((input.names || {}) as object)) if (isLanguage(lang)) { const text = plainLine(given, 60); if (text) names[lang] = text; else delete names[lang]; }
    if (!names.en) throw new HttpError(400, "Give the subject an English name.", "分野の英語名を入力してください。");
    const broader = list(input.broader), replacedBy = input.replacedBy ? list([input.replacedBy])[0] : undefined;
    if (!broader.length && !replacedBy) throw new HttpError(400, "Put the subject under a broader one.", "上位の分野を選んでください。");
    if (broader.some((id) => subjects.withAncestors([id]).includes(input.id as string))) throw new HttpError(400, "A subject cannot be under itself.", "分野を、それ自身の下には置けません。");
    for (const [lang, given] of Object.entries((input.alt || {}) as object)) if (isLanguage(lang) && Array.isArray(given)) { const words = given.map((n) => plainLine(n, 60)).filter((n) => n !== undefined); if (words.length) alt[lang] = words; else delete alt[lang]; }
    await board.store.put("subject", input.id, { id: input.id, broader, related: list(input.related), names, alt, ...(old?.wikidata ? { wikidata: old.wikidata } : {}), ...(replacedBy ? { replacedBy } : {}) });
    await board.loadSubjects();
  }
}
