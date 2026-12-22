import { App } from "./app.ts";
import { loadConfig } from "./config.ts";
import { geminiWriter } from "./gemini.ts";
import { demoRooms, liveKitRooms } from "./meeting.ts";
import { DEV_ADMIN, EXAMPLE, seed } from "./seed.ts";
import { Service } from "./service.ts";
import { FirestoreStore, MemoryStore } from "./store.ts";

const config = loadConfig();
if (config.devLogin) config.adminEmails.push(DEV_ADMIN);
const service = new Service(config, config.firestore ? await FirestoreStore.open(config.firestore) : new MemoryStore());
await service.start();
const app = new App(service, config.livekit ? await liveKitRooms(config.livekit) : demoRooms,
  config.gemini ? await geminiWriter(config.gemini, () => service.subjects) : undefined);
if (config.demo) { await seed(app); app.example = EXAMPLE; }
await app.catalog.rebuild();

const server = app.server();
server.listen(config.port, config.host, () => console.log(`Ontomeet: ${config.appOrigin}`));
// On one machine, a group with an address of its own needs a port of its own.
const extra = [...new Set([...config.groupOrigins.values()])].map((origin) => new URL(origin))
  .filter((url) => !config.production && url.port && Number(url.port) !== config.port)
  .map((url) => { const s = app.server(); s.listen(Number(url.port), url.hostname.replace(/^\[|\]$/g, ""), () => console.log(`Study group: ${url.origin}`)); return s; });

let running = false;
const timer = setInterval(async () => {
  if (running) return;
  running = true;
  try { app.catalog.sweep(); await app.meetings.tick(); } catch (error) { console.error(error); } finally { running = false; }
}, 60_000);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => {
  clearInterval(timer);
  for (const s of [server, ...extra]) { s.close(); s.closeAllConnections(); }
});
