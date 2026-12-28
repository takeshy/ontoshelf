// Builds the browser files of the board and of the gathering package, and the package's server.
//   node scripts/build.mjs [board] [ontogather] [stories]     without names: the board and the package
import { cp, readFile, rm } from "node:fs/promises";
import { build as bundle } from "esbuild";
import { readRules } from "../shared/rules.ts";

// Browser and npm builds carry the same rules as the Markdown documents.
const rules = async (file) => JSON.stringify(JSON.stringify(readRules(await readFile(file, "utf8"))));
const define = {
  SESSION_RULES: await rules("shared/rules/session.md"),
  ASSISTANT_RULES: await rules("shared/rules/assistant.md"),
};
const build = (options) => bundle({ define, ...options });
const wanted = process.argv.slice(2), pick = (name) => !wanted.length || wanted.includes(name);
const site = async (root, pages) => {
  await rm(`${root}/dist`, { recursive: true, force: true });
  await build({
    entryPoints: pages, outdir: `${root}/dist/assets`, entryNames: "[name]", bundle: true, splitting: true, format: "esm", target: "es2022", minify: true,
    // The agent runtime stays a separate, unchanged file tree.
    external: ["/runtime/*"], chunkNames: "chunks/[name]-[hash]", logLevel: "warning",
  });
  await cp("shared/web/static", `${root}/dist/assets`, { recursive: true });
  await cp("shared/rules/session.md", `${root}/dist/assets/session.md`);
  await cp("node_modules/pele/LICENSE", `${root}/dist/assets/pele.LICENSE.txt`);
  for (const font of ["gabarito", "hanken-grotesk"]) {
    const from = `node_modules/@fontsource-variable/${font}`, to = `${root}/dist/assets/fonts/${font}`;
    await cp(`${from}/files/${font}-latin-wght-normal.woff2`, `${to}.woff2`);
    await cp(`${from}/LICENSE`, `${to}.LICENSE.txt`);
  }
  await cp("vendor/agentic/runtime", `${root}/dist/runtime`, { recursive: true });
  await cp("vendor/agentic/LICENSE", `${root}/dist/runtime/LICENSE`);
  console.log(`${root}/dist written`);
};
const shared = "shared/web/plain.ts";
if (pick("board")) await site("board", [shared, ...["top", "ask", "visit", "run", "admin"].map((n) => `board/web/${n}.ts`)]);
if (pick("board")) await cp("board/web/static", "board/dist/assets", { recursive: true });
if (wanted.includes("stories")) await site("stories", ["stories/parts.ts"]);
if (pick("ontogather")) {
  const root = "packages/ontogather";
  await site(root, [shared, ...["group", "bridge", "manage", "meet"].map((n) => `${root}/web/${n}.ts`)]);
  // For `ontogather static`: two scripts without shared parts, and what its pages show.
  await build({ entryPoints: [`${root}/web/static-page.ts`, `${root}/web/static-bridge.ts`], outdir: `${root}/dist/static`, entryNames: "[name]", bundle: true, format: "esm", target: "es2022", minify: true, logLevel: "warning" });
  for (const name of ["styles.css", "icon.svg", "card-group.jpg", "fonts"]) await cp(`${root}/dist/assets/${name}`, `${root}/dist/static/${name}`, { recursive: true });
  // What changes a camera's background: Google's MediaPipe, served from here so that no visitor has to ask another company for it.
  const { version } = JSON.parse(await readFile("node_modules/@mediapipe/tasks-vision/package.json", "utf8")), vision = `${root}/dist/assets/vision/${version}`;
  if (!(await readFile(`${root}/web/devices.ts`, "utf8")).includes(`/assets/vision/${version}"`)) throw new Error(`web/devices.ts must name MediaPipe ${version}.`);
  await cp(`${root}/web/static/vision`, vision, { recursive: true });
  await cp(`${root}/web/static/covers`, `${root}/dist/assets/covers`, { recursive: true });
  await cp(`${root}/web/static/backgrounds`, `${root}/dist/assets/backgrounds`, { recursive: true });
  for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) await cp(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `${vision}/${file}`);
  // Node.js does not run TypeScript from node_modules, so the package carries one JavaScript file.
  await build({ entryPoints: [`${root}/server/cli.ts`], outfile: `${root}/dist/cli.js`, bundle: true, packages: "external", platform: "node", format: "esm", target: "node24", banner: { js: "#!/usr/bin/env node" }, logLevel: "warning" });
}
