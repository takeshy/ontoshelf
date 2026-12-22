import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { App } from "../server/app.ts";
import { loadConfig } from "../server/config.ts";
import type { Rooms } from "../server/meeting.ts";
import type { Writer } from "../server/gemini.ts";
import { DEV_ADMIN, seed } from "../server/seed.ts";
import { Service } from "../server/service.ts";
import { MemoryStore, type Store } from "../server/store.ts";

export const TOP = "ontomeet.test";
export interface Answer { status: number; headers: Record<string, string | string[] | undefined>; text: string; json: any }

export async function start({ rooms, writer, demo = true, store = new MemoryStore() }: { rooms?: Rooms; writer?: Writer; demo?: boolean; store?: Store } = {}) {
  const clock = { now: Date.UTC(2027, 0, 5, 12) };
  const config = loadConfig({ APP_ORIGIN: `http://${TOP}`, DEV_LOGIN: "true", NODE_ENV: "test" });
  config.adminEmails.push(DEV_ADMIN);
  const service = new Service(config, store, () => clock.now);
  await service.start();
  const app = new App(service, rooms, writer);
  if (demo) await seed(app);
  await app.catalog.rebuild();
  const server = app.server();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;

  const call = (url: string, { method = "GET", body, cookie, origin, accept }: { method?: string; body?: unknown; cookie?: string; origin?: string | null; accept?: string } = {}) => new Promise<Answer>((resolve, reject) => {
    const at = new URL(url, `http://${TOP}`), text = typeof body === "string" ? body : body === undefined ? undefined : JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port, path: at.pathname + at.search, method, headers: {
      Host: at.host, ...(cookie ? { Cookie: cookie } : {}), ...(accept ? { Accept: accept } : {}),
      ...(method === "GET" ? {} : origin === null ? {} : { Origin: origin || at.origin }),
      ...(text === undefined ? {} : { "Content-Type": typeof body === "string" ? "application/x-www-form-urlencoded" : "application/json", "Content-Length": Buffer.byteLength(text) }),
    } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c)).on("end", () => {
        const out = Buffer.concat(chunks).toString();
        let json: unknown;
        try { json = JSON.parse(out); } catch { /* a page */ }
        resolve({ status: res.statusCode!, headers: res.headers, text: out, json });
      });
    });
    req.on("error", reject);
    req.end(text);
  });
  const cookies = (answer: Answer) => ([] as string[]).concat(answer.headers["set-cookie"] || []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
  /** Signs in on a group's site, through the service's sign-in, as a browser would. */
  const signIn = async (group: string, email: string) => {
    const site = `http://${group}.${TOP}`;
    const first = await call(`${site}/auth/login?next=/`), nonce = cookies(first);
    const login = new URL(String(first.headers.location));
    const back = await call(`http://${TOP}/auth/dev`, { method: "POST", body: new URLSearchParams({ email, ...Object.fromEntries(login.searchParams) }).toString() });
    const complete = String(back.headers.location);
    const done = await call(complete, { cookie: nonce });
    return { cookie: cookies(done), nonce, complete, done };
  };
  const signInTop = async (email: string) => cookies(await call(`http://${TOP}/auth/dev`, { method: "POST", body: new URLSearchParams({ email, next: "/" }).toString() }));
  const site = (group: string) => `http://${group}.${TOP}`;
  return { app, service, store, clock, call, signIn, signInTop, site, stop: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
}
export type Running = Awaited<ReturnType<typeof start>>;
