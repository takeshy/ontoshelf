import { dayParts, pick, type Lang } from "../lang.ts";
import type { SubjectData } from "../vocab.ts";

export const page = JSON.parse(document.getElementById("page-data")?.textContent || "{}");
export const lang: Lang = page.lang === "ja" ? "ja" : "en";
/** The page's words in the visitor's language. */
export const say = pick(lang);

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** Makes an element. Text always goes in as text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value as EventListener);
    else if (key in node && key !== "list" && key !== "form") (node as unknown as Props)[key] = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false) as (Node | string)[]);
  return node;
}

export const coverImage = (src?: string) => src ? el("img", {
  className: "cover-small", alt: "", loading: "lazy", crossOrigin: "anonymous", referrerPolicy: "no-referrer", src,
}) : "";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error || body.reason || say("This did not work.", "うまくいきませんでした。")));
    this.status = status; this.body = body;
    if (typeof body.code === "string") this.code = body.code;
  }
}
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const answer = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let value: any = {};
  try { value = await answer.json(); } catch { /* not JSON */ }
  if (!answer.ok) throw new ApiError(answer.status, value);
  return value;
}

export function when(iso: string | undefined, end?: string): string {
  if (!iso) return "";
  const day = new Intl.DateTimeFormat(lang, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(end ? {} : { timeZoneName: "short" }) });
  if (!end) return day.format(new Date(iso));
  return `${day.format(new Date(iso))} – ${clock(end, true)}`;
}
const clock = (iso: string, zone = false) => new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", ...(zone ? { timeZoneName: "short" } : {}) }).format(new Date(iso));
const hours = (start: string, end: string) => `${clock(start)} – ${clock(end, true)}`;
/** Shows every time on the page in the visitor's own zone. */
export function localTimes(root: ParentNode = document) {
  for (const time of root.querySelectorAll("time")) {
    const { dateTime: start, dataset: { end } } = time;
    time.title = when(start, end);
    if (time.className === "day") time.querySelectorAll("b, span").forEach((part, i) => { const [day, month, weekday] = dayParts(start, lang); part.textContent = [month, day, weekday][i]; });
    else time.textContent = time.className === "clock" ? hours(start, end!) : when(start, end);
  }
}

let vocabulary: Promise<SubjectData[]> | undefined;
/** `fresh` skips what the browser kept, after the vocabulary was changed on this page. */
export const loadSubjects = (fresh = false) => (fresh ? (vocabulary = fetch("/api/subjects", { cache: "reload" }).then((r) => r.json())) : (vocabulary ||= api<SubjectData[]>("/api/subjects")));

export interface Me { user: { name: string } | null; admin?: boolean; recorded?: boolean; organizer?: boolean; member?: boolean; applied?: string[]; waiting?: Record<string, number>; mail?: boolean; mailed?: string[]; groups?: { name: string; url: string }[] }
export const me = () => api<Me>("/api/me");
export const signInUrl = (next = location.pathname) => `/auth/login?next=${encodeURIComponent(next)}`;
/** Whether this page is a group's site shown inside its board. No other page may show it. */
export const framed = typeof window !== "undefined" && window.parent !== window && typeof page.board === "string";
/** Google's sign-in works in no frame, so the whole page goes there and comes back to this place. */
export const signInFramed = (at = location.pathname) => window.parent.postMessage({ ontoshelf: "sign-in", at }, page.board);
export function signInLink(text: string, className = "") {
  if (!framed) return el("a", { className, href: signInUrl() }, text);
  // Back from the sign-in and still nobody: this browser keeps the session of another domain out of frames.
  if (location.hash === "#signed-in") return el("a", { className, href: location.pathname, target: "_blank" }, say("Continue on this gathering's site", "このコミュニティのサイトで続ける"));
  return el("a", { className, href: signInUrl(), onclick: (event: Event) => { event.preventDefault(); signInFramed(); } }, text);
}
export async function showAccount(): Promise<Me> {
  const account = document.getElementById("account"), who = await me();
  account?.replaceChildren(who.user
    ? el("span", {}, who.user.name, " ", framed ? null : el("button", { type: "button", className: "link", onclick: async () => { location.assign((await api<{ next?: string }>("/auth/logout", {})).next || location.href); } }, say("Sign out", "ログアウト")))
    : signInLink(say("Sign in", "ログイン")));
  const manage = document.getElementById("manage-link");
  if (manage) manage.hidden = !who.organizer;
  return who;
}
