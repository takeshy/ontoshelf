import { compareFiles, topFiles } from "../board/server/agentic.ts";
import { hostPage, joinPage } from "../board/server/lp.ts";
import { comparePage, runPage, topPage } from "../board/server/pages.ts";
import { factsKey } from "../shared/server/agentic.ts";
import { manualPage } from "../shared/server/manual.ts";
import { toneOf } from "../shared/tone.ts";
import { messagePage, pick, simplePage, type Lang } from "../shared/server/pages.ts";
import { BOARD, circle, coming, facts, night, now, origin, rust, today, vocabulary } from "./data.ts";
import { page, Refusal, type Page } from "./frame.ts";

export default { title: "Board/Pages" };

const top = (key: boolean) => (lang: Lang): Page => {
  return { html: topPage(lang, { words: "", held: ["en", "ja"], result: { status: "found", total: 1, groups: [{ group: circle.id, name: circle.name, site: `${origin}/`, event: facts(coming[0]) }] } }, "/compare/ts-circle,type-night/"), files: topFiles(BOARD), key };
};
export const Start = page(top(true));
export const StartWithoutKey = page(top(false));
export const StartNothingFound = page((lang) => ({ html: topPage(lang, { words: "guard", held: ["en"], result: { status: "choose_subject", total: 0, groups: [], choices: [vocabulary.view("type-guards", lang)] } }), files: topFiles(BOARD) }));

const compared = [{ ...circle, origin }, night, rust];
export const Compare = page((lang) => ({
  html: comparePage(lang, `${location.origin}/`, compared.map(({ id, name, origin }, i) => ({ id, name, origin, key: factsKey(i + 1), ask: `ask_${i + 1}` }))), files: compareFiles(compared), key: true,
}));

export const ForPeopleWhoJoin = page((lang) => ({ html: joinPage(lang) }));
export const Manual = page((lang) => ({ html: manualPage(lang, "/manual", { brand: circle.name, tone: toneOf(circle.id) })! }));
export const ManualForOrganizers = page((lang) => ({ html: manualPage(lang, "/manual/host")! }));
export const ForPeopleWhoRunAGroup = page((lang) => ({ html: hostPage(lang, "https://groups.example.com") }));

const run = (lang: Lang) => runPage(lang, BOARD, "https://groups.example.com");
export const RunAGroup = page((lang) => ({ html: run(lang), api: { "/open/sites": { name: circle.name, site: origin } } }));
export const RunAGroupNotAccepted = page((lang) => ({
  html: run(lang).replace('placeholder="https://"', 'value="https://blog.example.com"'), api: { "/open/sites": new Refusal(422, { error: pick(lang)("This is not a gathering's site made with ontogather.", "ontogatherで作った集まりのサイトではありません。") }) },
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
