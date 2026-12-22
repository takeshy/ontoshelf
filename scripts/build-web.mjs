import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: ["top", "compare", "group", "bridge", "manage", "meet", "plain"].map((name) => `web/${name}.ts`),
  outdir: "dist", bundle: true, splitting: true, format: "esm", target: "es2022", minify: true, sourcemap: true,
  // The agent runtime stays a separate, unchanged file tree.
  external: ["/runtime/*"], chunkNames: "chunks/[name]-[hash]", logLevel: "warning",
});
await cp("web/static", "dist", { recursive: true });
console.log("dist/ written");
