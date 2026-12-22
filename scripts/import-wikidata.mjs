// Builds shared/vocab/subjects.json from shared/vocab/subjects.tsv (hand-made classification) and Wikidata
// names (CC0) in other languages. Usage:
//   node scripts/import-wikidata.mjs            rebuild from the saved shared/vocab/wikidata.json
//   node scripts/import-wikidata.mjs --fetch    fetch the items again and print them for review
import { readFile, writeFile } from "node:fs/promises";

const LANGS = ["en", "ja", "zh", "ko", "es", "fr", "de", "pt"];
const API = "https://www.wikidata.org/w/api.php";
const file = (name) => new URL(`../shared/vocab/${name}`, import.meta.url);
const split = (text) => (text || "").split(";").map((s) => s.trim()).filter(Boolean);

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: "json", ...params })}`;
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, { headers: { "User-Agent": "subject-vocabulary-import/1.0" } });
    if (response.ok) return response.json();
    if (response.status !== 429 || attempt === 6) throw new Error(`Wikidata answered ${response.status}`);
    // Wait as long as the server asks, and a little more each time.
    await new Promise((done) => setTimeout(done, (Number(response.headers.get("retry-after")) || 10) * 1000 + attempt * 2000));
  }
}

const rows = (await readFile(file("subjects.tsv"), "utf8")).split(/\r?\n/)
  .filter((line) => line && !line.startsWith("#")).map((line) => {
    const [id, broader, related, en, ja, altEn, altJa, title] = line.split("\t");
    return { id, broader: split(broader), related: split(related), en, ja, altEn: split(altEn), altJa: split(altJa), title };
  });
const ids = new Set(rows.map((r) => r.id));
if (ids.size !== rows.length) throw new Error("Duplicate subject id");
for (const row of rows) for (const other of [...row.broader, ...row.related])
  if (!ids.has(other)) throw new Error(`${row.id} points to unknown subject ${other}`);

let wikidata = {};
try { wikidata = JSON.parse(await readFile(file("wikidata.json"), "utf8")); } catch { /* first run */ }

if (process.argv.includes("--fetch")) {
  // One request for up to 50 English Wikipedia titles, one at a time, so the API is not flooded.
  const found = {};
  const titled = rows.filter((row) => row.title);
  for (let i = 0; i < titled.length; i += 50) {
    const titles = titled.slice(i, i + 50).map((row) => row.title);
    const { entities } = await api({
      action: "wbgetentities", sites: "enwiki", titles: titles.join("|"),
      props: "labels|descriptions|sitelinks", sitefilter: "enwiki", languages: LANGS.join("|"),
    });
    for (const item of Object.values(entities)) {
      const title = item.sitelinks?.enwiki?.title;
      if (title) found[title] = item;
    }
    await new Promise((done) => setTimeout(done, 1500));
  }
  wikidata = {};
  for (const row of titled) {
    const item = found[row.title];
    if (!item) { console.log(`MISSING ${row.id}: ${row.title}`); continue; }
    wikidata[row.id] = {
      q: item.id, about: item.descriptions?.en?.value || "",
      names: Object.fromEntries(Object.values(item.labels || {}).map((l) => [l.language, l.value])),
    };
    console.log([row.id, item.id, wikidata[row.id].names.ja, wikidata[row.id].about].join(" | "));
  }
  await writeFile(file("wikidata.json"), JSON.stringify(wikidata, null, 1) + "\n");
}

const subjects = rows.map((row) => {
  const names = { ...(wikidata[row.id]?.names || {}), en: row.en, ja: row.ja };
  return {
    id: row.id, broader: row.broader, related: row.related,
    names: Object.fromEntries(LANGS.filter((l) => names[l]).map((l) => [l, names[l]])),
    alt: { ...(row.altEn.length ? { en: row.altEn } : {}), ...(row.altJa.length ? { ja: row.altJa } : {}) },
    ...(wikidata[row.id]?.q ? { wikidata: wikidata[row.id].q } : {}),
  };
});
await writeFile(file("subjects.json"), JSON.stringify(subjects, null, 1) + "\n");
console.log(`${subjects.length} subjects written`);
