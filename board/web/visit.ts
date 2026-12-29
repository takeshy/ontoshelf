// Shows a group's own site inside the board, under a thin bar. The page below stays as it was.
import { api, el, lang, page, say } from "../../shared/web/common.ts";
import { chosen, development, filler, localModel, state } from "../../shared/web/on-device.ts";
import { canResume, profileModel } from "../../shared/web/ai-profiles.ts";
import type { ChatRequest } from "../../shared/web/assistant.ts";
import type { FromSite, Kind } from "../../shared/web/relay.ts";
import { type Ai, Permission, serve } from "./ai-for-sites.ts";
import { boardPath } from "./handover.ts";

export interface Site { id: string; name: string; origin: string; tone: string; router: string; model: string }
export const visitPath = (id: string, source?: string) => `/visit/${id}/${source && URL.canParse(source) && new URL(source).pathname !== "/" ? `?at=${encodeURIComponent(new URL(source).pathname)}` : ""}`;
const localPath = (path: unknown) => (typeof path === "string" && /^\/(?![/\\])[\w./,-]{0,200}$/.test(path) ? path : "/");

/** The AI connected on this board, in this tab. */
async function connected(site: Site): Promise<Ai & { kind: Kind }> {
  if (chosen() === "chrome" && await state() === "available") return { kind: "on-device", fill: filler() };
  const [profiles, { LlmClient }, { providerForApiKey }] = await Promise.all([
    import("/runtime/byok.js" as string), import("/runtime/llm.js" as string), import("/runtime/ui.js" as string),
  ]);
  const setup = profiles.loadTabByokSetup();
  const local = localModel() ?? profileModel(profiles, providerForApiKey, development());
  if (local) return local.ontology ? { kind: "local", key: setup.key, fill: local.fill }
    : { kind: "model", chat: (request) => local.chat(request as ChatRequest) };
  const { key, router, model } = setup;
  if (!key || !canResume(setup, router || site.router, providerForApiKey, development())) return { kind: "none" };
  const client = new LlmClient({ baseUrl: router || site.router, apiKey: key });
  return { kind: "model", key, chat: (request) => client.chat({ ...request, model: model || site.model }) };
}

/** Each visit keeps its own return address. Only sign-in crosses history entries. */
const BEFORE = "ontoshelf:before";
const here = () => location.pathname + location.search + location.hash;
let close: (() => void) | undefined;
const permissions = new Map<string, Permission>();
export function visit(site: Site, at: string, before?: string) {
  close?.();
  const opener = document.activeElement, depth = history.length;
  const title = document.title, question = el("div", { className: "visit-ask", role: "alert", hidden: true });
  const src = new URL(localPath(at), site.origin); src.searchParams.set("lang", lang);
  // Coming back from the sign-in: a browser may still keep the session from a frame of another domain.
  if (new URLSearchParams(location.search).has("back")) src.hash = "signed-in";
  const frame = el("iframe", { title: site.name, src: src.href, referrerPolicy: "strict-origin" });
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox");
  // The words lie behind the frame, so the site covers them as soon as it draws anything.
  const loading = el("p", { role: "status" }, say(`Opening ${site.name}…`, `${site.name}を開いています…`));
  const view = el("div", { className: "visit-frame loading" }, loading, frame);
  frame.addEventListener("load", () => { loading.remove(); view.classList.remove("loading"); }, { once: true });
  // After a reload or sign-in there is no board underneath. Find the selected card on the rebuilt page.
  const href = before && page.visit ? `${before.split("#")[0]}#group-${site.id}` : before || "/";
  const back = el("a", { href, onclick: (event: MouseEvent) => {
    if (!before || page.visit || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (history.length === depth) history.back();
    else {
      // Following links inside the frame adds its own history entries. Close it in one click.
      history.replaceState(null, "", before);
      close?.();
    }
  } }, say("← Back to OntoShelf", "← OntoShelfに戻る"));
  const layer = el("div", { className: "visit" }, el("div", { className: "visit-bar" }, back, el("span", {}, site.name)), question, view);
  layer.style.setProperty("--tone", site.tone);
  const ask = () => new Promise<boolean>((resolve) => {
    const answer = (yes: boolean) => { question.hidden = true; resolve(yes); };
    question.replaceChildren(el("p", {}, say(`Let ${site.name}'s assistant use the AI you connected here? It never gets your key, but you pay for what it uses (up to 40 requests in 30 minutes).`, `${site.name}のアシスタントに、ここでつないだAIを使わせますか？ キーは渡りませんが、使った分の料金はあなたにかかります（30分で40回まで）。`)),
      el("button", { type: "button", onclick: () => answer(true) }, say("Allow", "許可する")), el("button", { type: "button", className: "secondary", onclick: () => answer(false) }, say("Don't allow", "許可しない")));
    question.hidden = false;
  });
  let stop: (() => void) | undefined;
  const hear = async (event: MessageEvent) => {
    if (event.origin !== site.origin || event.source !== frame.contentWindow || !event.data) return;
    const message = event.data as FromSite;
    if (message.ontoshelf === "sign-in") {
      const next = `/auth/board?${new URLSearchParams({ id: site.id, at: localPath(message.at) })}`;
      try { sessionStorage.setItem(BEFORE + ":" + site.id, before || ""); } catch { /* storage is off */ }
      location.assign(`${site.origin}/auth/login?${new URLSearchParams({ next })}`);
    } else if (message.ontoshelf === "connect") location.assign("/#ai");
    else if (message.ontoshelf === "ai") {
      const ai = await connected(site).catch((): Ai & { kind: Kind } => ({ kind: "none" }));
      if (event.source !== frame.contentWindow) return;
      stop?.(); stop = undefined;
      const channel = ai.kind === "none" ? undefined : new MessageChannel();
      if (channel) {
        // A user-supplied endpoint can be remote or metered, including in ontology mode.
        const permission = ai.kind === "on-device" ? new Permission(async () => true) : permissions.get(site.id) || new Permission(() => ask());
        if (ai.kind !== "on-device") permissions.set(site.id, permission);
        stop = serve(channel.port1, ai, permission, { declined: say("You did not allow this site to use your AI.", "このサイトにAIを使わせることを許可しませんでした。"), bad: say("The AI could not take this request.", "この依頼はAIに渡せませんでした。") });
      }
      frame.contentWindow!.postMessage({ ontoshelf: "ai", kind: ai.kind }, site.origin, channel ? [channel.port2] : []);
    }
  };
  window.addEventListener("message", hear);
  close = () => {
    close = undefined;
    window.removeEventListener("message", hear);
    stop?.(); permissions.delete(site.id); layer.remove();
    document.body.classList.remove("visiting"); document.title = title;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  };
  document.title = `${site.name} · OntoShelf`;
  document.body.classList.add("visiting");
  document.body.append(layer);
  back.focus({ preventScroll: true });
}

/** Opens a group from a link on this page, and keeps the page. */
export async function open(path: string, replay = false) {
  const url = new URL(path, location.origin), from = here(), id = /^\/visit\/([a-z0-9-]+)\/$/.exec(url.pathname)?.[1];
  const before = boardPath(replay ? history.state?.[BEFORE] : from);
  let site: Site;
  try { site = await api<Site>(`/api/visit?id=${id}`); } catch { if (here() === from) location.assign(url); return; }
  if (here() !== from) return;
  if (!replay) history.pushState({ [BEFORE]: before }, "", url.pathname + url.search);
  visit(site, url.searchParams.get("at") || "/", before);
}
export function visitLinks() {
  document.addEventListener("click", (event) => {
    const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/visit/")) return;
    event.preventDefault(); event.stopPropagation();
    void open(url.href);
  }, true);
  window.addEventListener("popstate", () => { if (location.pathname.startsWith("/visit/")) void open(location.href, true); else close?.(); });
}
if (page.visit) {
  const params = new URLSearchParams(location.search);
  let before = boardPath(history.state?.[BEFORE]);
  if (!before && params.has("back")) {
    const key = BEFORE + ":" + page.visit.id;
    try {
      before = boardPath(sessionStorage.getItem(key));
      sessionStorage.removeItem(key);
      if (before) history.replaceState({ [BEFORE]: before }, "");
    } catch { /* storage is off */ }
  }
  visit(page.visit, params.get("at") || "/", before);
}
