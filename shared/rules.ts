import { extractOntologyJSON, schemaFromJSONLD, schemaToJSON, type SchemaJSON } from "onto-ts-core";

/** Set by scripts/build.mjs, as a browser cannot read the file. */
declare const SESSION_RULES: string;

/** The rules in a Markdown file such as rules/session.md, as data. */
export function readRules(markdown: string): SchemaJSON {
  const rules = extractOntologyJSON(markdown);
  if (!rules) throw new Error("The file has no jsonld block.");
  return schemaToJSON(schemaFromJSONLD(JSON.parse(rules)));
}

export const RULES: SchemaJSON = typeof SESSION_RULES === "string" ? JSON.parse(SESSION_RULES)
  : readRules(process.getBuiltinModule("node:fs").readFileSync(new URL("./rules/session.md", import.meta.url), "utf8"));
