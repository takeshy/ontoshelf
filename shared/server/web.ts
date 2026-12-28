import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import type { Files } from "./agentic.ts";
import { type Auth, localPath, userId } from "./auth.ts";
import { cookie, HttpError, json, PUBLIC, readBody, redirect, send, setCookie, wordsOf } from "./http.ts";
import { pick } from "../lang.ts";
import { devLoginPage, messagePage, type Lang, type Person } from "./pages.ts";
import type { User } from "./records.ts";

export const TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".map": "application/json", ".jpg": "image/jpeg", ".webp": "image/webp", ".wasm": "application/wasm" };

const LANG = "lang";

/** How many requests one address may make in a minute. */
class Limiter {
  private readonly seen = new Map<string, { until: number; count: number }>();
  check(key: string, max: number, now: number) {
    if (this.seen.size > 20_000) for (const [k, v] of this.seen) if (v.until < now) this.seen.delete(k);
    const entry = this.seen.get(key);
    if (!entry || entry.until < now) { this.seen.set(key, { until: now + 60_000, count: 1 }); return; }
    if ((entry.count += 1) > max) throw new HttpError(429, "Too many requests. Please wait a minute.", "操作が多すぎます。1分ほど待ってください。");
  }
}

export interface Context { req: IncomingMessage; res: ServerResponse; url: URL; path: string; method: string; origin: string; lang: Lang; user: User | undefined }
export interface WebConfig {
  /** The server's own address. Sign-in happens there. */
  origin: string;
  /** Real use, over https. Everything else is work on one machine. */
  secure: boolean;
  devLogin: boolean;
}
/** A site this server answers for. */
export interface Place { origin: string; answer: (context: Context) => Promise<boolean> }

/** What a board and a gathering server have in common. */
export abstract class WebServer {
  abstract readonly auth: Auth;
  protected readonly web: WebConfig;
  private readonly root: string;
  private readonly people: Person[];
  private readonly limiter = new Limiter();
  protected readonly brand: string = "OntoShelf";

  /** `root` is the folder that holds dist/. `people` can be signed in as on a local machine. */
  constructor(web: WebConfig, root: string, people: Person[] = []) { this.web = web; this.root = root; this.people = people; }

  /** The site at a host, if there is one. */
  protected abstract at(host: string): Promise<Place | undefined>;

  server() { return createServer((req, res) => void this.handle(req, res)); }

  async handle(req: IncomingMessage, res: ServerResponse) {
    let lang: Lang = cookie(req, LANG) === "ja" ? "ja" : "en";
    try {
      // For the machine itself, whatever name it uses: is the server up, and may the proxy get a certificate for this host?
      if (req.url === "/healthz") return json(res, { ok: true });
      if (req.url?.startsWith("/tls-check?")) {
        const wanted = new URL(req.url, this.web.origin).searchParams.get("domain") || "", known = !!wanted && !!(await this.at(wanted.toLowerCase()));
        return json(res, { ok: known }, known ? 200 : 404);
      }
      const place = await this.at(String(req.headers.host || "").toLowerCase());
      if (!place) throw new HttpError(404, "There is no site at this address.", "このアドレスにサイトはありません。");
      const { origin } = place, url = new URL(req.url || "/", origin), method = req.method === "HEAD" ? "GET" : req.method || "GET";
      let at = url.pathname;
      try { at = decodeURIComponent(at); } catch { throw new HttpError(404, "There is no such page.", "ページが見つかりません。"); }
      // A page of another site can make this browser send a request, but not with this Origin.
      // /open/ is for other servers: it reads no cookie.
      if (method !== "GET" && !at.startsWith("/open/") && req.headers.origin !== origin) throw new HttpError(403, "This request came from another site.", "ほかのサイトからの依頼なので、受け付けませんでした。");
      if (this.web.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
      const wanted = url.searchParams.get("lang");
      if (method === "GET" && wanted && !/^\/(api|auth|open)\//.test(at)) {
        // The language switch, or a link from another of these sites. The address stays without it.
        url.searchParams.delete("lang");
        // A gathering inside the board may not receive third-party cookies after a redirect.
        if (req.headers["sec-fetch-dest"] === "iframe" && (wanted === "en" || wanted === "ja")) lang = wanted;
        else {
          if (wanted === "en" || wanted === "ja") setCookie(res, LANG, wanted, 365 * 86400, this.web.secure);
          return redirect(res, `${origin}${url.pathname}${url.search}`);
        }
      }
      const context: Context = { req, res, url, path: at, method, origin, lang, user: /^\/(api|auth|meet)\/|^\/(manage|new|admin)$/.test(at) ? await this.auth.user(req) : undefined };
      if (method === "GET" && await this.assets(context)) return;
      if (await place.answer(context)) return;
      throw new HttpError(404, "There is no such page.", "ページが見つかりません。");
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) console.error(error);
      const status = known ? error.status : 500, words = known ? wordsOf(error) : { en: "Something went wrong on our side.", ja: "サーバーで問題が起きました。" }, say = pick(lang);
      if (res.headersSent) return void res.end();
      const pathname = (req.url || "").split("?")[0];
      if (!/^\/api\/|\.(json|js|txt)$/.test(pathname) && /text\/html/.test(req.headers.accept || "")) this.html(res, messagePage(lang, status === 404 ? say("Not found", "見つかりません") : say("This did not work", "うまくいきませんでした"), words[lang]), { status });
      else json(res, { error: words[lang], ...(pathname.startsWith("/open/") ? { ja: words.ja } : {}), ...(known && error.code ? { code: error.code } : {}) }, status, /\.(json|txt)$/.test(pathname) ? PUBLIC : {});
    }
  }

  protected limit({ req }: Context, name: string, max: number) {
    const forwarded = this.web.secure ? String(req.headers["x-forwarded-for"] || "").split(",").at(-1)?.trim() : "";
    this.limiter.check(`${name}:${forwarded || req.socket.remoteAddress}`, max, Date.now());
  }

  protected html(res: ServerResponse, body: string, { status = 200, frames = [], forms = "'self'", meeting = false, framedBy }: { status?: number; frames?: string[]; forms?: string; meeting?: boolean; framedBy?: string } = {}) {
    send(res, status, TYPES[".html"], body, {
      "Cache-Control": "no-store", "Referrer-Policy": "strict-origin-when-cross-origin",
      // The visitor chooses the AI provider, so the browser may connect to any address.
      "Content-Security-Policy": [
        "default-src 'self'", `script-src 'self'${meeting ? " 'wasm-unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", `img-src 'self' data: https:${this.web.secure ? "" : " http://localhost:* http://*.localhost:* http://127.0.0.1:*"}${meeting ? " blob:" : ""}`, "connect-src *", "worker-src 'self' blob:", "media-src 'self' blob:",
        `frame-src ${["'self'", ...frames].join(" ")}`, "object-src 'none'", "base-uri 'none'", ...(forms ? [`form-action ${forms}`] : []), `frame-ancestors ${framedBy || "'none'"}`,
      ].join("; "),
    });
  }

  private async assets({ res, path: name }: Context): Promise<boolean> {
    const folder = /^\/(runtime|assets)\//.exec(name)?.[1];
    if (!folder) return false;
    const relative = name.split("/").slice(2).join("/");
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(relative) || relative.split("/").some((part) => part.startsWith("."))) throw new HttpError(404, "There is no such file.", "ファイルが見つかりません。");
    let body: Buffer;
    try { body = await readFile(path.join(this.root, "dist", folder, relative)); } catch { throw new HttpError(404, "There is no such file.", "ファイルが見つかりません。"); }
    send(res, 200, TYPES[path.extname(relative)] || "application/octet-stream", body, {
      // Nine megabytes that change only with the version in their address.
      "Cache-Control": name.startsWith("/assets/vision/") ? "public, max-age=31536000, immutable" : "no-cache",
      ...(name.startsWith("/assets/covers/") ? { "Access-Control-Allow-Origin": "*" } : {}),
      ...(name === "/runtime/sandbox-worker.js" ? { "Content-Security-Policy": "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" } : {}),
    });
    return true;
  }

  /** agent-manifest.json and its network, as any site on the web may read them. */
  protected publish({ res }: Context, name: string, files: Files): boolean {
    const body = name === "agent-manifest.json" ? files.manifest : name === `${files.network.name}.network.json` ? files.network.body
      : name === "links.json" ? files.links : name === "agent-mcp.json" ? files.mcp : undefined;
    if (body) send(res, 200, TYPES[".json"], JSON.stringify(body, null, 1), PUBLIC);
    return !!body;
  }

  /** The address of a site on this server that asked for a sign-in. */
  protected async returnTo(host: string | undefined): Promise<string | undefined> {
    if (!host) return undefined;
    const place = await this.at(host);
    if (!place) throw new HttpError(400, "There is no such site.", "サイトが見つかりません。");
    return place.origin;
  }
  private async signedIn(res: ServerResponse, user: User, host: string | undefined, nonce: string | undefined, next: string) {
    const origin = await this.returnTo(host);
    await this.auth.signIn(res, user, this.web.origin);
    this.auth.forgetState(res);
    await this.auth.finish(res, user, { ...(origin ? { origin } : {}), ...(nonce ? { nonce } : {}), next });
  }

  /** Sign-in, on the server's own address. */
  protected async signIn(context: Context): Promise<boolean> {
    const { req, res, url, path: at, method, user, lang } = context;
    if (at === "/auth/login" && method === "GET") {
      this.limit(context, "login", 30);
      const host = url.searchParams.get("host") || undefined, nonce = url.searchParams.get("nonce") || undefined, next = localPath(url.searchParams.get("next"));
      if (nonce && !/^[a-f0-9]{64}$/.test(nonce)) throw new HttpError(400, "This sign-in link is not valid.", "このログイン用リンクは正しくありません。");
      const origin = await this.returnTo(host), back = { ...(host ? { host } : {}), ...(nonce ? { nonce } : {}), next };
      if (user) await this.auth.finish(res, user, { ...(origin ? { origin } : {}), ...(nonce ? { nonce } : {}), next });
      else if (this.web.devLogin) this.html(res, devLoginPage(lang, this.people, back), { forms: "" });
      else await this.auth.startGoogle(res, back);
      return true;
    }
    if (at === "/auth/logout" && method === "GET") {
      // Signing out of a group also signs out here, or the next sign-in would skip the question who it is.
      const back = await this.returnTo(url.searchParams.get("host") || undefined);
      await this.auth.signOut(req, res, this.web.origin);
      redirect(res, `${back || this.web.origin}/`);
      return true;
    }
    if (at === "/auth/google" && method === "GET") {
      const { user: found, host, nonce, next } = await this.auth.finishGoogle(req, url);
      await this.signedIn(res, found, host, nonce, next);
      return true;
    }
    if (at === "/auth/dev" && method === "POST" && this.web.devLogin) {
      const form = new URLSearchParams(await readBody(req)), person = this.people.find((p) => p.email === form.get("email"));
      if (!person) throw new HttpError(400, "Choose one of the people.", "人物を1人選んでください。");
      await this.signedIn(res, { id: userId(person.email), email: person.email, name: person.name }, form.get("host") || undefined, form.get("nonce") || undefined, form.get("next") || "/");
      return true;
    }
    return false;
  }

  /** Runs `work` once a minute, never twice at once. Returns how to stop everything. */
  run(work: () => Promise<void>, stop: () => void) {
    let running = false;
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try { await work(); } catch (error) { console.error(error); } finally { running = false; }
    }, 60_000);
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { clearInterval(timer); stop(); });
  }
}

/** The settings both kinds of server read the same way. */
export function webConfig(env: NodeJS.ProcessEnv, port: number) {
  const url = new URL(env.ORIGIN || `http://localhost:${port}`), secure = url.protocol === "https:", devLogin = env.DEV_LOGIN === "true";
  if (!secure && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.hostname.endsWith(".localhost") && env.NODE_ENV !== "test") throw new Error("ORIGIN must use https, except on this computer.");
  if (secure && devLogin) throw new Error("DEV_LOGIN is for local work only.");
  if (secure && !(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)) throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required, so people can sign in.");
  return {
    origin: url.origin, secure, devLogin,
    port: Number(env.PORT || url.port || port), host: env.HOST || (secure ? "127.0.0.1" : "localhost"),
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } } : {}),
  };
}
export const listOf = (value: string | undefined) => (value || "").split(",").map((v) => v.trim()).filter(Boolean);
