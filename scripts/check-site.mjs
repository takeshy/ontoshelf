// Runs the challenge's own check on the board's start page, a page that asks and two group sites, side by side.
//   npm run check:site -- <path to a clone of the agentic-web repository> [path to Chrome]
// The check sends a stand-in key and answers the model requests itself, so it costs nothing.
import { spawn } from "node:child_process";
import path from "node:path";
import { runDemo } from "./demo.mjs";

const [clone, chrome] = process.argv.slice(2);
if (!clone) { console.error("Give the path to a clone of the agentic-web repository."); process.exit(2); }
const { board: top, groups, stop } = runDemo(3100, { LIVEKIT_URL: "", OPENAI_API_KEY: "" }, ["ignore", "ignore", "inherit"]);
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
    // Ready once the board has read both groups.
    try { if ((await fetch(`${top}/ask/ts-circle/`)).ok) break; } catch { /* not up yet */ }
    if (i > 80) throw new Error("The servers did not start.");
    await new Promise((r) => setTimeout(r, 250));
  }
  const results = await Promise.all([`${top}/`, `${top}/ask/ts-circle/`, `${top}/ask/ts-circle,type-night/`, ...Object.values(groups).map((g) => `${g}/`)].map(check));
  process.exitCode = results.every(Boolean) ? 0 : 1;
} finally { stop(); }
