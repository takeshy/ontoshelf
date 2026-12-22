// Runs the challenge's own check on the start page, a comparison page and two group sites, side by side.
//   npm run check:site -- <path to a clone of the agentic-web repository> [path to Chrome]
// The check sends a stand-in key and answers the model requests itself, so it costs nothing.
import { spawn } from "node:child_process";
import path from "node:path";

const [clone, chrome] = process.argv.slice(2);
if (!clone) { console.error("Give the path to a clone of the agentic-web repository."); process.exit(2); }
const groups = { "ts-circle": "http://127.0.0.1:3101", "type-night": "http://127.0.0.1:3102" }, top = "http://localhost:3100";
const env = { ...process.env, NODE_ENV: "", GOOGLE_CLOUD_PROJECT: "", LIVEKIT_URL: "", GEMINI_API_KEY: "", APP_ORIGIN: top, PORT: "3100", DEMO_DATA: "true", DEV_LOGIN: "true", GROUP_ORIGINS: Object.entries(groups).map((g) => g.join("=")).join(",") };
const server = spawn(process.execPath, ["server/index.ts"], { env, stdio: ["ignore", "ignore", "inherit"] });
const check = (url) => new Promise((done) => {
  const run = spawn(process.execPath, [path.join(clone, "conformance/check_site.mjs"), url, "--local-site", "--scripted-only", ...(chrome ? ["--chrome", chrome] : [])], { stdio: ["ignore", "pipe", "pipe"], timeout: 170_000 });
  let out = "";
  run.stdout.on("data", (d) => { out += d; }); run.stderr.on("data", (d) => { out += d; });
  run.on("close", (code) => {
    const lines = out.split("\n");
    console.log(`\n${code === 0 ? "PASS" : "FAIL"} ${url}`);
    for (const line of lines) if (/^(FAIL|WARN|Result)/.test(line)) console.log(`  ${line}`);
    if (code !== 0) console.log(lines.slice(-25).join("\n"));
    done(code === 0);
  });
});
try {
  for (let i = 0; ; i++) {
    try { await fetch(`${top}/healthz`); break; } catch { if (i > 40) throw new Error("The server did not start."); await new Promise((r) => setTimeout(r, 250)); }
  }
  const results = await Promise.all([`${top}/`, `${top}/compare/ts-circle,type-night/`, ...Object.values(groups).map((g) => `${g}/`)].map(check));
  process.exitCode = results.every(Boolean) ? 0 : 1;
} finally { server.kill(); }
