import type { Server } from "node:http";
import { openStore } from "../../../shared/server/store.ts";
import { App } from "./app.ts";
import type { Config } from "./config.ts";
import { Mailer } from "./mail.ts";
import { demoRooms, liveKitRooms } from "./meeting.ts";
import { openAIWriter } from "./openai.ts";
import { seed } from "./seed.ts";
import { Service } from "./service.ts";

const SEED_MS = 60 * 60_000, TELL_MS = 5_000, MAIL_MS = 15_000;

/** Runs the server until the process is told to stop. */
export async function start(config: Config) {
  const store = await openStore(config.data, "om"), service = new Service(config, store);
  await service.start();
  const app = new App(service, config.livekit ? await liveKitRooms(config.livekit) : demoRooms, config.openai ? openAIWriter(config.openai, () => service.subjects) : undefined);
  if (config.demo) await seed(app);

  const servers: Server[] = [];
  const listen = (port: number, host: string, text: string) => {
    const server = app.server();
    server.on("error", (error) => { console.error(error.message); process.exit(1); });
    server.listen(port, host, () => console.log(text));
    servers.push(server);
  };
  listen(config.port, config.host, `OntoShelf: ${config.origin}`);
  // On one machine, a group with an address of its own needs a port of its own.
  for (const origin of new Set(config.groupOrigins.values())) {
    const url = new URL(origin);
    if (!config.secure && url.port && Number(url.port) !== config.port) listen(Number(url.port), url.hostname.replace(/^\[|\]$/g, ""), `Study group: ${origin}`);
  }
  const failed = (error: unknown) => console.error(error);
  void Promise.all([service.refresh(true), service.tellBoard()]).catch(failed);
  // The board hears of a change within seconds, and one that does not answer is asked again.
  const telling = setInterval(() => void service.tellBoard().catch(failed), TELL_MS);
  const mailer = config.mail && new Mailer(service, config.mail), mailing = mailer && setInterval(() => void mailer.tick().catch(failed), MAIL_MS);
  let seeded = Date.now();
  app.run(async () => { await service.refresh(); await app.meetings.tick(); if (config.demo && Date.now() - seeded > SEED_MS) { seeded = Date.now(); await seed(app); } }, () => {
    clearInterval(telling); clearInterval(mailing);
    for (const server of servers) { server.close(); server.closeAllConnections(); }
    store.close?.();
  });
}
