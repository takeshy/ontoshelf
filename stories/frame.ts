import type { StoryObj } from "@storybook/html-vite";
import { action } from "storybook/actions";
import type { Files } from "../shared/server/agentic.ts";
import type { Lang } from "../shared/server/pages.ts";
import { BUNDLED } from "../shared/server/vocabulary.ts";

/** A refusal from the server. */
export class Refusal { readonly status: number; readonly body: object; constructor(status: number, body: object) { this.status = status; this.body = body; } }
export interface Page {
  /** The page as the server writes it. */
  html: string;
  /** What the server answers, by path. */
  api?: Record<string, unknown>;
  /** The agent's public files. */
  files?: Files;
  /** The visitor has set a model key. It is a made-up one, and no request leaves the page. */
  key?: boolean;
}
const KEYS = "nsweb-byok-profiles-v1";

function storage(): Storage {
  const kept = new Map<string, string>();
  return {
    get length() { return kept.size; }, key: (n) => [...kept.keys()][n] ?? null, getItem: (name) => kept.get(name) ?? null,
    setItem: (name, value) => { kept.set(name, String(value)); }, removeItem: (name) => { kept.delete(name); }, clear: () => kept.clear(),
  };
}

/**
 * Shows a page in a frame of its own, with the script the server sends for it. Each page's
 * script runs once, on the whole document, so it cannot share the document with Storybook.
 */
function frame({ html, api = {}, files, key }: Page): HTMLElement {
  const box = document.createElement("iframe");
  box.title = "Page";
  box.style.cssText = "display:block;width:100%;height:100vh;border:0";
  box.addEventListener("load", () => {
    const win = box.contentWindow as Window & typeof globalThis, updatedAt = new Date().toISOString();
    // The agent runtime keeps the key where other tabs, and other ports of this machine, find it. A story neither reads those places nor writes to them.
    Object.defineProperties(win, { localStorage: { value: storage() }, sessionStorage: { value: storage() } });
    Object.defineProperty(win.document, "cookie", { get: () => "", set: () => {} });
    if (key) win.localStorage.setItem(KEYS, JSON.stringify({ version: 1, selectedId: "story", updatedAt, profiles: [{ id: "story", name: "Story", router: "https://model.example.com/v1", model: "story", key: "story", updatedAt }] }));
    const send = (body: unknown, status = 200) => new win.Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const answers: Record<string, unknown> = { "/api/subjects": BUNDLED, "/api/me": { user: null }, "/auth/logout": { next: "#" }, ...api };
    const real = win.fetch.bind(win);
    win.fetch = async (input, init) => {
      const url = new URL(typeof input === "object" && "url" in input ? input.url : String(input), location.href), name = url.pathname.split("/").pop()!;
      if (url.origin !== location.origin) return send({ error: { message: "Stories reach no other server." } }, 503);
      if (files) {
        const file = { "agent-manifest.json": files.manifest, [`${files.network.name}.network.json`]: files.network.body, "links.json": files.links, "agent-mcp.json": files.mcp }[name];
        if (file) return send(file);
      }
      const write = init?.method === "POST";
      if (write) action(`POST ${url.pathname}`)(init.body && JSON.parse(String(init.body)));
      const answer = answers[url.pathname];
      if (answer instanceof Refusal) return send(answer.body, answer.status);
      if (answer !== undefined) return send(answer);
      if (/^\/(api|open)\//.test(url.pathname)) return write ? send({ ok: true }) : send({ error: `The story has no answer for ${url.pathname}.` }, 404);
      return real(input, init);
    };
    win.open = (url) => { action("open window")(String(url)); return null; };
    const doc = win.document;
    doc.open(); doc.write(html); doc.close();
    // The other pages are other stories.
    doc.addEventListener("click", (event) => {
      const link = (event.target as Element).closest?.("a[href]");
      if (link) { event.preventDefault(); action("open")(link.getAttribute("href")); }
    });
    doc.addEventListener("submit", (event) => { if (!event.defaultPrevented) { event.preventDefault(); action("submit")((event.target as HTMLFormElement).action); } });
  }, { once: true });
  return box;
}

/** A story of one page, in the language chosen in the toolbar. `press` names buttons to press in turn. */
export const page = (make: (lang: Lang) => Page, ...press: string[]): StoryObj => ({
  render: (_args, { globals }) => frame(make(globals.lang)),
  ...(press.length ? { play: async ({ canvasElement }) => {
    const doc = canvasElement.querySelector("iframe")!.contentDocument!;
    for (const selector of press) {
      const until = Date.now() + 10_000;
      let button: HTMLElement | null;
      while (!(button = doc.querySelector<HTMLElement>(selector))) {
        if (Date.now() > until) throw new Error(`Nothing to press: ${selector}`);
        await new Promise((r) => setTimeout(r, 50));
      }
      button.click();
    }
  } } : {}),
});
