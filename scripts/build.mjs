// Builds the browser files of the board and of the study group package, and the package's server.
//   node scripts/build.mjs [board] [ontoshelf] [stories]     without names: the board and the package
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

const wanted = process.argv.slice(2), pick = (name) => !wanted.length || wanted.includes(name);
const site = async (root, pages) => {
  await rm(`${root}/dist`, { recursive: true, force: true });
  await build({
    entryPoints: pages, outdir: `${root}/dist/assets`, entryNames: "[name]", bundle: true, splitting: true, format: "esm", target: "es2022", minify: true,
    // The agent runtime stays a separate, unchanged file tree.
    external: ["/runtime/*"], chunkNames: "chunks/[name]-[hash]", logLevel: "warning",
  });
  await cp("shared/web/static", `${root}/dist/assets`, { recursive: true });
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
if (pick("board")) await site("board", [shared, ...["top", "compare", "run", "admin"].map((n) => `board/web/${n}.ts`)]);
if (wanted.includes("stories")) await site("stories", ["stories/parts.ts"]);
if (pick("ontoshelf")) {
  const root = "packages/ontoshelf";
  await site(root, [shared, ...["group", "bridge", "manage", "meet"].map((n) => `${root}/web/${n}.ts`)]);
  // Node.js does not run TypeScript from node_modules, so the package carries one JavaScript file.
  await build({ entryPoints: [`${root}/server/cli.ts`], outfile: `${root}/dist/cli.js`, bundle: true, packages: "external", platform: "node", format: "esm", target: "node24", banner: { js: "#!/usr/bin/env node" }, logLevel: "warning" });
}
