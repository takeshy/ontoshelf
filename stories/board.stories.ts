import { compareFiles, topFiles } from "../board/server/agentic.ts";
import { comparePage, runPage, topPage } from "../board/server/pages.ts";
import { factsKey } from "../shared/server/agentic.ts";
import { messagePage, pick, simplePage, type Lang } from "../shared/server/pages.ts";
import { BOARD, circle, night, now, origin, rust, today } from "./data.ts";
import { page, Refusal, type Page } from "./frame.ts";

export default { title: "Board/Pages" };

const top = (key: boolean) => (lang: Lang): Page => {
  const files = topFiles(BOARD), { networks } = files.manifest as { networks: { sample_queries: string[] }[] };
  return { html: topPage(lang, networks[0].sample_queries, "/compare/ts-circle,type-night/"), files, key };
};
export const Start = page(top(true));
export const StartWithoutKey = page(top(false));

const compared = [{ ...circle, origin }, night, rust];
export const Compare = page((lang) => ({
  html: comparePage(lang, `${location.origin}/`, compared.map(({ id, name, origin }, i) => ({ id, name, origin, key: factsKey(i + 1), ask: `ask_${i + 1}` }))), files: compareFiles(compared), key: true,
}));

const run = (lang: Lang) => runPage(lang, BOARD, "https://groups.example.com");
export const RunAGroup = page((lang) => ({ html: run(lang), api: { "/open/sites": { name: circle.name, site: origin } } }));
export const RunAGroupNotAccepted = page((lang) => ({
  html: run(lang).replace('placeholder="https://"', 'value="https://blog.example.com"'), api: { "/open/sites": new Refusal(422, { error: "This is not a study group's site made with ontomeet." }) },
}), "#add button");

const admin = (sites: object[], wanted: object[]) => (lang: Lang): Page => ({
  html: simplePage({ lang, title: pick(lang)("Operator", "運営"), script: "admin", page: { lang }, body: `<div id="app"></div>` }),
  api: { "/api/me": { user: { name: "Opal Operator" }, admin: true }, "/api/admin": { sites, wanted } },
});
export const Operator = page(admin([
  { id: circle.id, origin, name: circle.name, hidden: false, sessions: 6, read_at: today },
  { ...night, hidden: true, sessions: 5, read_at: new Date(now - 86400_000).toISOString() },
  { ...rust, hidden: false, sessions: 0, read_at: null },
], [{ key: "ts-circle:voice", site: circle.name, name: "Template literal types", lang: "en", note: "Two sessions are planned." }]));
export const OperatorEmpty = page(admin([], []));

export const Message = page((lang) => ({ html: messagePage(lang, pick(lang)("There is no such page", "ページが見つかりません"), pick(lang)("The address may be mistyped.", "アドレスが違うかもしれません。")) }));
