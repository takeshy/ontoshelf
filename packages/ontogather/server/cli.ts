import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.ts";
import { makeStatic } from "./static.ts";
import { start } from "./start.ts";

const PACKAGE = fileURLToPath(new URL("..", import.meta.url));
const HELP = `ontogather: a site for your gathering, with its own assistant

  npx ontogather demo      try it on this computer with a made-up gathering; keeps nothing
  npx ontogather init      write the settings file .env in this folder
  npx ontogather           run the site with the settings in .env
  npx ontogather static    write a site of plain files, for any static host, from gathering.json
  npx ontogather livekit   write the folder livekit/, to run your own meeting server
`;

const command = process.argv[2] ?? "start";
try {
  if (command === "demo") await start(loadConfig({ ORIGIN: process.env.ORIGIN || "http://localhost:3000", DEV_LOGIN: "true", DEMO_DATA: "true", DATA_FILE: ":memory:", ...(process.env.BOARD ? { BOARD: process.env.BOARD } : {}) }));
  else if (command === "start") { if (existsSync(".env")) process.loadEnvFile(".env"); await start(loadConfig()); }
  else if (command === "init") {
    if (existsSync(".env")) throw new Error(".env is already here. It was not changed.");
    await writeFile(".env", await readFile(path.join(PACKAGE, "env.example")), { mode: 0o600 });
    console.log("Wrote .env. Fill it in, then run: npx ontogather");
  } else if (command === "static") {
    const [file = "gathering.json", folder = "site"] = process.argv.slice(3);
    if (!existsSync(file)) {
      await writeFile(file, await readFile(path.join(PACKAGE, "static.example.json")), { flag: "wx" });
      console.log(`Wrote ${file} as an example. Fill it in, then run this again.`);
    } else await makeStatic(file, folder, path.join(PACKAGE, "dist"));
  } else if (command === "livekit") {
    if (existsSync("livekit")) throw new Error("The folder livekit is already here. It was not changed.");
    await cp(path.join(PACKAGE, "livekit"), "livekit", { recursive: true });
    const keys = `LIVEKIT_API_KEY=API${randomBytes(6).toString("hex")}\nLIVEKIT_API_SECRET=${randomBytes(32).toString("base64url")}\n`;
    await writeFile("livekit/.env", (await readFile("livekit/env.example", "utf8")).replace(/^LIVEKIT_API_KEY=\r?\nLIVEKIT_API_SECRET=\r?\n/m, () => keys), { mode: 0o600 });
    console.log("Wrote livekit/ with a new key in livekit/.env. Next: livekit/README.md");
  } else { console.log(HELP); if (!/^(-h|--help|help)$/.test(command)) process.exitCode = 1; }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
