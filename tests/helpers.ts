import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { App as BoardApp } from "../board/server/app.ts";
import { Board } from "../board/server/board.ts";
import { loadConfig as boardConfig } from "../board/server/config.ts";
import { App } from "../packages/ontogather/server/app.ts";
import { loadConfig } from "../packages/ontogather/server/config.ts";
import type { Writer } from "../packages/ontogather/server/openai.ts";
import type { Rooms } from "../packages/ontogather/server/meeting.ts";
import { seed } from "../packages/ontogather/server/seed.ts";
import { Service } from "../packages/ontogather/server/service.ts";
import type { Remote } from "../shared/server/remote.ts";
import { MemoryStore, type Store } from "../shared/server/store.ts";

export const BOARD = "http://board.test", HOME = "http://groups.test", ALONE = "http://alone.test";
export const DEMO_KEY = "demo-key-for-the-tests-0001";
export interface Answer { status: number; headers: Record<string, string | string[] | undefined>; text: string; json: any }
interface CallOptions { method?: string; body?: unknown; cookie?: string; origin?: string | null; accept?: string; headers?: Record<string, string> }

/** A board, a server with many groups and, on request, a server for one group. They talk to each other as in use. */
export async function start({ rooms, writer, demo = true, store = new MemoryStore(), alone, env = {} }: { env?: Record<string, string>;  rooms?: Rooms; writer?: Writer; demo?: boolean; store?: Store; alone?: Record<string, string> } = {}) {
  const clock = { now: Date.UTC(2027, 0, 5, 12) }, servers: Server[] = [], ports = new Map<string, number>(), now = () => clock.now;
  /** Sites that do not answer, by host. */
  const down = new Set<string>();
  const listen = async (host: string, server: Server) => {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    ports.set(host, (server.address() as AddressInfo).port);
    servers.push(server);
  };
  const portOf = (host: string) => ports.get([...ports.keys()].find((h) => host === h || host.endsWith(`.${h}`)) || "board.test")!;
  const call = (url: string, { method = "GET", body, cookie, origin, accept, headers }: CallOptions = {}) => new Promise<Answer>((resolve, reject) => {
    const at = new URL(url, BOARD), text = typeof body === "string" ? body : body === undefined ? undefined : JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port: portOf(at.host), path: at.pathname + at.search, method, headers: {
      Host: at.host, ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(accept ? { Accept: accept } : {}),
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
  const reach: Remote = async (url, send) => {
    if (down.has(new URL(url).host)) throw new Error("No answer.");
    const answer = await call(url, send === undefined ? {} : { method: "POST", body: send, origin: null });
    if (answer.status !== 200 || answer.json === undefined) throw new Error(answer.json?.error || `The site answered ${answer.status}.`);
    return answer.json;
  };

  const board = new Board(boardConfig({ ORIGIN: BOARD, DEV_LOGIN: "true", NODE_ENV: "test", HOSTED: HOME, EXAMPLE: "ts-circle,type-night" }), new MemoryStore(), now, reach, 0);
  await board.start();
  const boardApp = new BoardApp(board);
  await listen("board.test", boardApp.server());

  const common = { DEV_LOGIN: "true", NODE_ENV: "test", BOARD };
  const service = new Service(loadConfig({ ...common, ORIGIN: HOME, MANY_GROUPS: "true", DEMO_LOGIN_KEY: DEMO_KEY, ...env }), store, now, reach);
  await service.start();
  const app = new App(service, rooms, writer);
  if (demo) await seed(app);
  await listen("groups.test", app.server());
  await service.tellBoard();

  const single = alone && await (async () => {
    const service = new Service(loadConfig({ ...common, ORIGIN: ALONE, ...alone }), new MemoryStore(), now, reach);
    await service.start();
    const app = new App(service);
    if (alone.DEMO_DATA) await seed(app);
    await listen("alone.test", app.server());
    return { service, app };
  })();

  const cookies = (answer: Answer) => ([] as string[]).concat(answer.headers["set-cookie"] || []).map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
  /** Signs in on a group's site, through its server's sign-in, as a browser would. */
  const signIn = async (group: string, email: string) => {
    const first = await call(`${site(group)}/auth/login?next=/`), nonce = cookies(first), login = new URL(String(first.headers.location));
    const back = await call(`${login.origin}/auth/dev`, { method: "POST", body: new URLSearchParams({ email, ...Object.fromEntries(login.searchParams) }).toString() });
    const complete = String(back.headers.location), done = await call(complete, { cookie: nonce });
    return { cookie: cookies(done), nonce, complete, done };
  };
  const signInAt = async (origin: string, email: string) => cookies(await call(`${origin}/auth/dev`, { method: "POST", body: new URLSearchParams({ email, next: "/" }).toString() }));
  const site = (group: string) => `http://${group}.groups.test`;
  return { app, service, store, board, single: single!, clock, down, call, reach, signIn, signInAt, site, stop: () => Promise.all(servers.map((server) => new Promise((done) => { server.close(done); server.closeAllConnections(); }))) };
}
export type Running = Awaited<ReturnType<typeof start>>;
