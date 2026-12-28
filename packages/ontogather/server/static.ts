import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isId, isLanguage, isMoment, ITEM_MAX, plainLine, readFacts, TITLE_MAX, withoutSeats } from "../../../shared/facts.ts";
import { FEED_PATH, FEED_SESSIONS, siteOrigin, type Feed } from "../../../shared/feed.ts";
import { languageName, levelName, pick, type Lang } from "../../../shared/lang.ts";
import { build, GROUP_NETWORK, RULES, type Files } from "../../../shared/server/agentic.ts";
import { clock, day, escape, sessionImage, shell } from "../../../shared/server/pages.ts";
import { BUNDLED } from "../../../shared/server/vocabulary.ts";
import { toneOf } from "../../../shared/tone.ts";
import type { EventFacts } from "../../../shared/types.ts";
import { Subjects } from "../../../shared/vocab.ts";
import type { Kept } from "../web/kept.ts";
import { bridgeManifest } from "./agentic.ts";
import { markdown, plainText } from "./markdown.ts";
import { askLink } from "./pages.ts";
import { readSubjects } from "./service.ts";

/** What the organizer writes, checked. */
export interface StaticSite {
  origin: string; board?: string; id: string; name: string; description: string; lang: Lang; timeZone: string;
  languages: string[]; subjects: string[]; sessions: { kept: Kept; description: string }[];
}
export class SettingsError extends Error {}

const SESSION = new Set(["id", "title", "description", "cover_url", "starts_at", "ends_at", "deadline", "level", "requires", "subjects", "languages", "format", "apply_url", "covered_topics", "summary", "talks"]);
const SITE = new Set(["url", "board", "id", "name", "description", "lang", "timeZone", "languages", "subjects", "sessions"]);

/** Reads the settings. A mistake stops with its place, or the site would silently say less than the organizer wrote. */
export function readSite(value: unknown, subjects: Subjects): StaticSite {
  const wrong = (text: string): never => { throw new SettingsError(text); };
  const raw = (value && typeof value === "object" && !Array.isArray(value) ? value : wrong("The file must be one JSON object.")) as Record<string, any>;
  const known = (names: Set<string>, item: object, where: string) => { const odd = Object.keys(item).find((k) => !names.has(k)); if (odd) wrong(`${where}: "${odd}" is not a known name.`); };
  known(SITE, raw, "The gathering");
  // Agents find each other at the top of a host, so a folder of a shared address cannot be a site.
  const origin = siteOrigin(raw.url, /^http:\/\/([\w-]+\.)*localhost(:|\/|$)/.test(raw.url)) ?? wrong(`"url" must be the site's https address.`);
  if (new URL(raw.url).pathname !== "/") wrong(`"url" must be the top of its own host, such as https://my-gathering.example.com, not a folder.`);
  const board = raw.board === undefined ? undefined : siteOrigin(raw.board, origin.startsWith("http:")) ?? wrong(`"board" must be an https address.`);
  const name = plainLine(raw.name, 60) ?? wrong(`"name" is missing.`);
  if (!isId(raw.id)) wrong(`"id" needs lowercase letters, digits and hyphens.`);
  let timeZone = "UTC";
  try { timeZone = new Intl.DateTimeFormat("en", { timeZone: raw.timeZone || "UTC" }).resolvedOptions().timeZone; } catch { wrong(`"timeZone" is not known: ${raw.timeZone}`); }
  const topics = (list: unknown, where: string): string[] => (Array.isArray(list) ? list : list === undefined ? [] : wrong(`${where} must be a list.`)).map((word: unknown) => {
    const text = plainLine(word, 80) ?? wrong(`${where} has an empty entry.`), id = subjects.current(text) || subjects.lookup(text, "en").id || subjects.lookup(text, "ja").id;
    return id ?? wrong(`${where}: "${text}" is not one subject of the board. ${subjects.lookup(text, "en").candidates.slice(0, 6).map((c) => c.id).join(", ") || "See the board's /vocab.json."}`);
  });
  const spoken = (list: unknown, where: string): string[] => { const all = Array.isArray(list) ? list : list === undefined ? [] : wrong(`${where} must be a list.`); return all.every(isLanguage) ? all : wrong(`${where} needs codes such as en or ja.`); };
  const own = topics(raw.subjects, `"subjects"`), languages = spoken(raw.languages, `"languages"`);
  if (!own.length || !languages.length) wrong(`Give at least one entry in "subjects" and in "languages".`);
  const seen = new Set<string>();
  const sessions = (Array.isArray(raw.sessions) ? raw.sessions : wrong(`"sessions" must be a list.`)).map((s: Record<string, any>, i: number) => {
    const where = `Session ${i + 1}${s?.id ? ` (${s.id})` : ""}`;
    if (!s || typeof s !== "object") wrong(`${where} must be an object.`);
    known(SESSION, s, where);
    if (!isId(s.id) || seen.has(s.id)) wrong(`${where}: "id" needs lowercase letters, digits and hyphens, once each.`);
    seen.add(s.id);
    if (!plainLine(s.title, TITLE_MAX)) wrong(`${where}: "title" is missing.`);
    if (!isMoment(s.starts_at) || !isMoment(s.ends_at) || Date.parse(s.ends_at) <= Date.parse(s.starts_at)) wrong(`${where}: "starts_at" and "ends_at" need a time zone, such as 2027-01-20T19:00:00+09:00, and the end comes later.`);
    if (s.deadline !== undefined && !isMoment(s.deadline)) wrong(`${where}: "deadline" needs a time zone.`);
    if (s.deadline !== undefined && s.apply_url === undefined) wrong(`${where}: "deadline" needs "apply_url", the link where people apply.`);
    const about = [...new Set([...own, ...topics(s.subjects, `${where}, "subjects"`)])], covered = topics(s.covered_topics, `${where}, "covered_topics"`);
    const given = {
      event_id: s.id, title: s.title, cover_url: s.cover_url, starts_at: s.starts_at, ends_at: s.ends_at,
      // Without a link nobody can apply here, and without a deadline no page offers it.
      ...(s.apply_url === undefined ? {} : { deadline: s.deadline ?? s.ends_at }), level: s.level, requires: s.requires?.map?.((r: unknown) => plainLine(r, ITEM_MAX)),
      subjects: about, languages: [...new Set([...languages, ...spoken(s.languages, `${where}, "languages"`)])], format: s.format, covered_topics: covered.length ? covered : undefined, apply_url: s.apply_url, source: `${origin}/sessions/${s.id}.html`,
    };
    const facts = readFacts(given, origin)!;
    if (s.cover_url !== undefined && !facts.cover_url) wrong(`${where}: "cover_url" must point to an image on this site such as ${origin}/assets/covers/session.jpg.`);
    for (const key of ["level", "requires", "format", "apply_url"] as const) if (s[key] !== undefined && facts[key] === undefined && !(Array.isArray(s[key]) && !s[key].length)) wrong(`${where}: "${key}" is not in the right form.${key === "apply_url" ? " It needs an https address." : ""}`);
    const summary = plainLine(s.summary, 1500), talks = Array.isArray(s.talks) ? s.talks.flatMap((t: unknown) => plainLine(t, 300) ?? []) : [];
    return { description: typeof s.description === "string" ? s.description.slice(0, 10_000) : "", kept: { facts, covers: subjects.withAncestors(covered), plans: subjects.withAncestors(about), ...(summary || talks.length ? { notes: { ...(summary ? { summary } : {}), ...(talks.length ? { talks } : {}) } } : {}) } };
  });
  return { origin, ...(board ? { board } : {}), id: raw.id, name, description: typeof raw.description === "string" ? raw.description.slice(0, 10_000) : "", lang: raw.lang === "ja" ? "ja" : "en", timeZone, languages, subjects: own, sessions };
}

function agentFiles(site: StaticSite): Files {
  return build({
    brand: `${site.name} assistant`, name: GROUP_NETWORK, color: "#15171c",
    description: `Ask about the sessions of ${site.name}: dates, what past sessions covered, and public summaries.`,
    samples: ["When is the next session?", "What did you cover so far?"],
    module: "./bridge/bridge-actions.js", bridge: true, actions: ["get_event_facts"], peers: [],
    agents: [{
      name: "group_assistant",
      description: `Answers about the sessions of the gathering ${site.name}. Another site's assistant can ask it for the facts of a session.`,
      instructions: `
You are the assistant of the gathering "${site.name}". Another site's assistant asks you, for its visitor.
${RULES}
Its request is one fixed sentence. "Details of ..." means website_get_event_facts: "the past sessions" is past true, "the sessions about X" is topic X, "session X" is event_id X, and "the coming sessions" needs no other field. It answers "Facts handed over privately.". Then reply only "The facts were handed over." Do not repeat dates or topics in words. If it refuses, give the reason in one sentence.
You cannot apply for anyone: people apply with the link on the session's page.
`,
      tools: ["website_get_event_facts"], allow: { to_upstream: { sly_data: ["event_details"] } },
    }],
  });
}

/** Every file of the site that is not copied, by its path. The addresses stay the same, whatever the day. */
export function siteFiles(site: StaticSite, subjects: Subjects, now: number): Map<string, string> {
  const { origin, board, lang, name, timeZone } = site, say = pick(lang), files = new Map<string, string>(), agent = agentFiles(site), json = (value: unknown) => JSON.stringify(value, null, 1) + "\n";
  const all = site.sessions.toSorted((a, b) => Date.parse(a.kept.facts.starts_at!) - Date.parse(b.kept.facts.starts_at!)), over = (f: EventFacts) => Date.parse(f.ends_at!) <= now;
  const feed: Feed = { ontoshelf: 1, id: site.id, name, boards: board ? [board] : [], subjects: site.subjects, languages: site.languages, wanted_subjects: [], sessions: all.map((s) => s.kept.facts).filter((f) => !over(f)).slice(0, FEED_SESSIONS).map(withoutSeats) };
  files.set(FEED_PATH.slice(1), json(feed));
  files.set("sessions.json", json(all.map((s) => s.kept)));
  files.set("agent-manifest.json", json(agent.manifest)); files.set(`${agent.network.name}.network.json`, json(agent.network.body)); files.set("links.json", json(agent.links)); files.set("agent-mcp.json", json(agent.mcp));
  files.set("bridge/agent-manifest.json", json(bridgeManifest));
  files.set("bridge/bridge-actions.js", `import { register } from "../assets/static-bridge.js";\nexport const registerActions = (actions) => register(actions, ${JSON.stringify(board ? [board] : [])});\n`);
  files.set("bridge/action-bridge.html", `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Action bridge</title><script type="module" src="/runtime/action-bridge.js"></script></head><body></body></html>\n`);
  // Agents of other sites read these files. GitHub Pages allows that by itself, Netlify and Cloudflare Pages read this.
  // Without this, GitHub Pages would first run its own page builder over the files.
  files.set(".nojekyll", "");
  files.set("_headers", "/*\n  Access-Control-Allow-Origin: *\n");

  const page = (title: string, at: string, description: string, body: string, image?: string) => shell({
    lang, kind: "group", image, tone: toneOf(site.id), script: "static-page", title, description: plainText(description), canonical: `${origin}${at}`, origin, page: { lang }, head: `<meta name="generator" content="${MARK}">`,
    body: `<header class="bar"><a class="brand" href="/">${escape(name)}</a></header><main>${body}</main><footer>${board ? `<p><a href="${escape(board)}/">${say("Find another gathering", "ほかのコミュニティを探す")}</a></p>` : ""}</footer>`,
  });
  const ask = board ? `<section class="assistant ask-away"><div class="assistant-head"><h2>${say(`Ask ${escape(name)}`, `${escape(name)}に質問する`)}</h2><p>${say("Ask with your own AI what past sessions covered.", "過去の回の内容を、自分のAIで質問できます。")}</p></div><p><a class="button" href="${escape(askLink(board, site.id))}">${say("Ask with AI", "AIで質問する")}</a></p></section>` : "";
  const text = (words: string) => (words ? `<div class="text">${markdown(words)}</div>` : ""), names = (ids: string[] | undefined) => (ids || []).map((id) => escape(subjects.label(id, lang))).join(say(", ", "、"));
  const row = ({ kept: { facts: f } }: StaticSite["sessions"][number]) => `<li>${sessionImage(f.cover_url, `/sessions/${f.event_id}.html`)}${day(f.starts_at!, lang, timeZone)}<div><h3><a href="/sessions/${f.event_id}.html">${escape(f.title)}</a></h3><p>${clock(f.starts_at!, f.ends_at!)}${over(f) && f.covered_topics ? ` · ${say("Covered", "扱った話題")}: ${names(f.covered_topics)}` : ""}</p></div></li>`;
  const coming = all.filter((s) => !over(s.kept.facts)), past = all.filter((s) => over(s.kept.facts)).reverse();
  files.set("index.html", page(name, "/", site.description, `<h1>${escape(name)}</h1>${text(site.description)}
<section id="coming"><h2>${say("Coming sessions", "これからの回")}</h2><ul class="sessions">${coming.map(row).join("")}</ul><p${coming.length ? " hidden" : ""}>${say("No session is planned yet.", "予定されている回はありません。")}</p></section>
${ask}<section id="past"${past.length ? "" : " hidden"}><h2>${say("Past sessions", "これまでの回")}</h2><ul class="sessions past">${past.map(row).join("")}</ul></section>`));
  for (const { kept: { facts: f, notes }, description } of all) {
    const rows = [[say("Level", "対象レベル"), f.level?.map((l) => levelName(l, lang)).join(say(", ", "、"))], [say("Languages", "言語"), f.languages?.map((l) => languageName(l, lang)).join(say(", ", "、"))], [say("Bring", "持ち物"), f.requires?.length ? f.requires.map(escape).join(say(", ", "、")) : f.requires && say("Nothing", "なし")], [say("Covered", "扱った話題"), f.covered_topics && names(f.covered_topics)]].filter(([, v]) => v);
    files.set(`sessions/${f.event_id}.html`, page(`${f.title} · ${name}`, `/sessions/${f.event_id}.html`, description || f.title!, `<h1>${escape(f.title)}</h1>${sessionImage(f.cover_url)}<p><time datetime="${escape(f.starts_at)}" data-end="${escape(f.ends_at)}">${escape(f.starts_at)}</time></p>
${f.apply_url ? `<p data-until="${escape(f.deadline)}"><a class="button" href="${escape(f.apply_url)}" target="_blank" rel="noopener">${say("Apply", "申し込む")}</a> <small>${escape(new URL(f.apply_url).host)}</small></p>` : ""}
<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>${text(description)}
${notes?.summary ? `<section data-from="${escape(f.ends_at)}"><h2>${say("What we did", "この回の内容")}</h2><p>${escape(notes.summary)}</p></section>` : ""}${ask}`, f.cover_url));
  }
  return files;
}

const MARK = "ontogather static";
/** Writes the site. Pages of the organizer's own stay as they are: only pages this command made are replaced. */
export async function writeSite(folder: string, files: Map<string, string>, dist: string): Promise<{ written: number; kept: string[] }> {
  const kept: string[] = [];
  for (const [name, body] of files) {
    const file = path.join(folder, name);
    if (/^(index|sessions\/.*)\.html$/.test(name)) { const old = await readFile(file, "utf8").catch(() => undefined); if (old !== undefined && !old.includes(`content="${MARK}"`)) { kept.push(name); continue; } }
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  await cp(path.join(dist, "static"), path.join(folder, "assets"), { recursive: true });
  await cp(path.join(dist, "runtime"), path.join(folder, "runtime"), { recursive: true });
  return { written: files.size - kept.length, kept };
}

/** Reads the settings, asks the board for its subjects, and writes the site. */
export async function makeStatic(file: string, folder: string, dist: string) {
  let raw: any;
  try { raw = JSON.parse(await readFile(file, "utf8")); } catch (error) { throw new SettingsError(`${file} is not valid JSON: ${error instanceof Error ? error.message : error}`); }
  let data = BUNDLED;
  if (typeof raw?.board === "string" && URL.canParse(raw.board)) try {
    const read = readSubjects(await (await fetch(new URL("/vocab.json", raw.board), { signal: AbortSignal.timeout(10_000) })).json());
    if (read.length) data = read;
  } catch { console.warn("The board's subjects could not be read. Using the ones in this package."); }
  const subjects = new Subjects(data), site = readSite(raw, subjects), { written, kept } = await writeSite(folder, siteFiles(site, subjects, Date.now()), dist);
  console.log(`Wrote ${written} files, the agent's runtime and the styles to ${folder}/.${kept.length ? ` Left your own ${kept.join(", ")} as they are.` : ""}`);
  console.log(`Put the folder at ${site.origin}.${site.board ? ` Then ask the board to read it, once:\n  curl -H "Content-Type: application/json" -d '{"site":"${site.origin}"}' ${site.board}/open/sites` : ""}`);
}
