import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { cookie, HttpError, redirect, setCookie } from "./http.ts";
import type { User } from "./records.ts";
import type { Store } from "./store.ts";

// Sign-in happens on the server's own address. A server that hosts many groups has a site for
// each, and a cookie belongs to one site, so a ticket carries the result there. The ticket
// lasts 60 seconds, works once, only on the host that asked, and only in the browser that asked.
export interface AuthConfig { origin: string; google?: { clientId: string; clientSecret: string } }
export const TICKET_MS = 60_000;
const LOGIN_MS = 10 * 60_000;
const SESSION_MS = 30 * 86400_000;

const secret = () => randomBytes(32).toString("base64url");
export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const userId = (email: string) => digest(`user:${email.toLowerCase()}`).slice(0, 24);
export const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Where to go after sign-in: a path on the same site, never another address. */
export function localPath(value: string | null | undefined): string {
  if (!value || !/^\/(?![/\\])/.test(value) || /[\u0000-\u001f\\]/.test(value)) return "/";
  return value;
}

export class Auth {
  private readonly config: AuthConfig;
  private readonly store: Store;
  private readonly now: () => number;
  /** Starts the names of the cookies, since servers on different ports of one host share them. */
  private readonly prefix: string;
  constructor(config: AuthConfig, store: Store, now: () => number, prefix: string) { this.config = config; this.store = store; this.now = now; this.prefix = prefix; }
  private get names() { return { session: `${this.prefix}_session`, nonce: `${this.prefix}_login`, state: `${this.prefix}_state` }; }

  private secure(origin: string) { return origin.startsWith("https:"); }

  async user(req: IncomingMessage): Promise<User | undefined> {
    const id = cookie(req, this.names.session);
    if (!id) return undefined;
    const session = await this.store.get("session", digest(id));
    return session && session.expires > this.now() ? session.user : undefined;
  }
  async signIn(res: ServerResponse, user: User, origin: string) {
    const id = secret();
    await this.store.put("session", digest(id), { user, expires: this.now() + SESSION_MS });
    setCookie(res, this.names.session, id, SESSION_MS / 1000, this.secure(origin));
  }
  async signOut(req: IncomingMessage, res: ServerResponse, origin: string) {
    const id = cookie(req, this.names.session);
    if (id) await this.store.delete("session", digest(id));
    setCookie(res, this.names.session, "", 0, this.secure(origin));
  }

  forgetState(res: ServerResponse) { setCookie(res, this.names.state, "", 0, this.secure(this.config.origin)); }

  /** On a group's domain: remember this browser, then go to the server's sign-in. */
  startOnGroup(res: ServerResponse, origin: string, next: string) {
    const nonce = secret();
    setCookie(res, this.names.nonce, nonce, LOGIN_MS / 1000, this.secure(origin));
    const to = new URL("/auth/login", this.config.origin);
    to.search = new URLSearchParams({ host: new URL(origin).host, nonce: digest(nonce), next: localPath(next) }).toString();
    redirect(res, to.href);
  }

  /** On the server's own address, once the visitor is known: go back, with a ticket for a group. */
  async finish(res: ServerResponse, user: User, back: { origin?: string; nonce?: string; next: string }) {
    if (!back.origin || !back.nonce) return redirect(res, localPath(back.next));
    const ticket = secret();
    await this.store.put("ticket", digest(ticket), { user, host: new URL(back.origin).host, nonce: back.nonce, expires: this.now() + TICKET_MS });
    const to = new URL("/auth/complete", back.origin);
    to.search = new URLSearchParams({ ticket, next: localPath(back.next) }).toString();
    redirect(res, to.href);
  }

  /** On a group's domain: trade the ticket for this domain's own session. */
  async complete(req: IncomingMessage, res: ServerResponse, origin: string, url: URL) {
    const ticket = await this.store.take("ticket", digest(url.searchParams.get("ticket") || ""));
    const nonce = cookie(req, this.names.nonce);
    setCookie(res, this.names.nonce, "", 0, this.secure(origin));
    if (!ticket || ticket.host !== new URL(origin).host || ticket.expires < this.now() || !nonce || !same(digest(nonce), ticket.nonce)) {
      // The browser's Back button can lead here again after the sign-in. Then there is nothing left to do.
      if (await this.user(req)) return redirect(res, localPath(url.searchParams.get("next")));
      throw new HttpError(400, "This sign-in link has expired. Please sign in again.", "ログイン用リンクの期限が切れました。もう一度ログインしてください。");
    }
    await this.signIn(res, ticket.user, origin);
    redirect(res, localPath(url.searchParams.get("next")));
  }

  /** Starts Google sign-in. */
  async startGoogle(res: ServerResponse, back: { host?: string; nonce?: string; next: string }) {
    const google = this.config.google;
    if (!google) throw new HttpError(503, "Sign-in is not set up.", "ログインの設定がまだ済んでいません。");
    const state = secret(), verifier = secret();
    await this.store.put("login", digest(state), { ...(back.host ? { returnHost: back.host } : {}), ...(back.nonce ? { nonce: back.nonce } : {}), next: back.next, verifier, expires: this.now() + LOGIN_MS });
    setCookie(res, this.names.state, state, LOGIN_MS / 1000, this.secure(this.config.origin));
    const to = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    to.search = new URLSearchParams({
      client_id: google.clientId, redirect_uri: `${this.config.origin}/auth/google`, response_type: "code", scope: "openid email profile",
      state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    }).toString();
    redirect(res, to.href);
  }

  async finishGoogle(req: IncomingMessage, url: URL): Promise<{ user: User; host?: string; nonce?: string; next: string }> {
    const google = this.config.google;
    const state = url.searchParams.get("state") || "", code = url.searchParams.get("code");
    const pending = await this.store.take("login", digest(state));
    if (!google || !code || !pending || pending.expires < this.now() || !same(cookie(req, this.names.state) || "", state))
      throw new HttpError(400, "Sign-in was not completed. Please try again.", "ログインが完了しませんでした。もう一度お試しください。");
    const answer = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ code, client_id: google.clientId, client_secret: google.clientSecret, redirect_uri: `${this.config.origin}/auth/google`, grant_type: "authorization_code", code_verifier: pending.verifier }),
    });
    if (!answer.ok) throw new HttpError(502, "Google did not confirm the sign-in. Please try again.", "Googleでログインを確認できませんでした。もう一度お試しください。");
    // The token comes straight from Google over TLS, so its claims need no signature check here.
    const { id_token: token } = (await answer.json()) as { id_token?: string };
    const claims = JSON.parse(Buffer.from((token || "").split(".")[1] || "", "base64url").toString() || "{}") as Record<string, unknown>;
    if (claims.aud !== google.clientId || claims.email_verified !== true || typeof claims.email !== "string")
      throw new HttpError(403, "This Google account has no confirmed email address.", "このGoogleアカウントには、確認済みのメールアドレスがありません。");
    const email = claims.email.toLowerCase();
    const name = typeof claims.name === "string" && claims.name ? claims.name.slice(0, 80) : email.split("@")[0];
    return { user: { id: userId(email), email, name }, next: pending.next, ...(pending.returnHost ? { host: pending.returnHost } : {}), ...(pending.nonce ? { nonce: pending.nonce } : {}) };
  }
}
