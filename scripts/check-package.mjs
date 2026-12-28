// Packs the gathering package, installs it in an empty folder as a user would, and tries it there.
import { spawn, execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = await mkdtemp(path.join(tmpdir(), "ontogather-package-")), port = 3190, origin = `http://localhost:${port}`;
const run = (command, cwd = folder) => execSync(command, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const must = (ok, text) => { if (!ok) throw new Error(text); console.log(`ok  ${text}`); };
let server;
const serve = async (args, env = {}) => {
  server = spawn(process.execPath, [path.join(folder, "node_modules/ontogather/dist/cli.js"), ...args], { cwd: folder, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; ; i++) { try { return await fetch(`${origin}/healthz`); } catch { if (i > 60) throw new Error("The server did not start."); await new Promise((r) => setTimeout(r, 250)); } }
};
const stop = () => new Promise((done) => { server.once("exit", done); server.kill(); });
try {
  const [pack] = Object.values(JSON.parse(run(`npm pack --json --pack-destination "${folder}"`, "packages/ontogather").replace(/^[^[{]*/s, "")));
  const files = pack.files.map((f) => f.path);
  must(!files.some((f) => /(^|\/)\.env$|\.db|recorder\.json|livekit\/(keys|recordings)\/|\.ts$|test/.test(f)), `${files.length} files, ${Math.round(pack.size / 1024)} KB packed, none private`);
  await writeFile(path.join(folder, "package.json"), "{}");
  run(`npm install --no-audit --no-fund ./${pack.filename}`);
  must(!existsSync(path.join(folder, "node_modules/@google-cloud/firestore")), "installs without the Firestore library");
  await serve(["demo"], { ORIGIN: origin });
  const page = await (await fetch(`${origin}/`)).text(), feed = await (await fetch(`${origin}/ontoshelf.json`)).json();
  must(page.includes("TypeScript Circle") && feed.sessions.length, "npx ontogather demo shows the made-up gathering");
  for (const file of ["/assets/group.js", "/assets/styles.css", "/runtime/action-bridge.js", "/agent-manifest.json", "/bridge/bridge-actions.js", "/assets/vision/0.10.14/vision_wasm_internal.wasm", "/assets/vision/0.10.14/selfie_segmenter.tflite", "/assets/backgrounds/shelf.jpg", "/assets/covers/ts-circle-4.webp"]) must((await fetch(origin + file)).ok, file);
  await stop();
  run("npx --no-install ontogather init"); run("npx --no-install ontogather livekit");
  const env = await readFile(path.join(folder, "livekit/.env"), "utf8");
  must(existsSync(path.join(folder, ".env")) && /^LIVEKIT_API_SECRET=\S{40,}$/m.test(env) && ["compose.yaml", "compose.certbot.yaml", "Caddyfile", "livekit.service", "start.sh"].every((f) => existsSync(path.join(folder, "livekit", f))), "init and livekit write their files");
  run("npx --no-install ontogather static"); run("npx --no-install ontogather static");
  must(["index.html", "ontoshelf.json", "agent-manifest.json", "bridge/action-bridge.html", "assets/static-bridge.js", "assets/static-page.js", "assets/styles.css", "runtime/action-bridge.js", "runtime/LICENSE", ".nojekyll"].every((f) => existsSync(path.join(folder, "site", f))), "ontogather static writes an example, then a site of plain files");
  let again = 0; for (const command of ["init", "livekit"]) try { run(`npx --no-install ontogather ${command}`); } catch { again += 1; }
  must(again === 2, "they never overwrite files");
  // The settings file is for https, which this check does not have.
  await writeFile(path.join(folder, ".env"), `ORIGIN=${origin}\nDEV_LOGIN=true\n`);
  await serve([]);
  const jar = (await fetch(`${origin}/auth/dev`, { method: "POST", redirect: "manual", headers: { Origin: origin }, body: new URLSearchParams({ email: "olivia@example.com", next: "/" }) })).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const made = await fetch(`${origin}/api/groups`, { method: "POST", headers: { Origin: origin, Cookie: jar, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Kept", description: "", languages: ["en"], subjects: ["css"] }) });
  must(made.ok, "the organizer sets up the site");
  await stop(); await serve([]);
  must((await (await fetch(`${origin}/ontoshelf.json`)).json()).name === "Kept", "the gathering is still there after a restart");
  await stop();
} finally { server?.kill(); await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
