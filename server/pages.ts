import type { Subjects } from "../shared/vocab.ts";
import type { EventFacts } from "../shared/types.ts";
import type { EventRecord, Group } from "./records.ts";

export type Lang = "en" | "ja";
export const langOf = (header: string | undefined): Lang => (/^\s*ja\b/i.test(header || "") ? "ja" : "en");
export const escape = (text: unknown) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const data = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const pick = (lang: Lang) => (en: string, ja: string) => (lang === "ja" ? ja : en);

interface Shell { lang: Lang; title: string; description?: string; script: string; page?: unknown; body: string; kind: "service" | "group"; head?: string; canonical?: string }
export function shell({ lang, title, description, script, page, body, kind, head, canonical }: Shell): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${description ? `<meta name="description" content="${escape(description.slice(0, 200))}">` : ""}
${canonical ? `<link rel="canonical" href="${escape(canonical)}">` : ""}
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/styles.css">
<script type="application/json" id="page-data">${data(page ?? {})}</script>
${head || ""}
<script type="module" src="/assets/${script}.js"></script>
</head>
<body class="${kind}">
${body}
</body>
</html>
`;
}

function assistant(lang: Lang, heading: string, intro: string) {
  const say = pick(lang);
  return `<section id="assistant" class="assistant" aria-labelledby="assistant-heading">
<h2 id="assistant-heading">${escape(heading)}</h2>
<p>${escape(intro)}</p>
<p id="assistant-status" role="status">${say("Connecting the assistant…", "アシスタントに接続しています…")}</p>
<div id="agent-app">
<div data-ns-slot="header"></div>
<div class="assistant-panels"><div data-ns-slot="chat"></div><div data-ns-slot="agents"></div></div>
<div data-ns-slot="settings"></div>
</div>
<p class="note">${say("Your messages and what the assistant reads here go to the AI provider you choose in AI model settings, straight from this browser. Our server never receives your key.", "あなたの発言と、アシスタントがここで読んだ内容は、AIモデル設定で選んだ提供元へ、このブラウザから直接送られます。キーが当サービスのサーバーに届くことはありません。")}</p>
</section>`;
}

const KEY_STEPS = (lang: Lang) => {
  const say = pick(lang);
  return `<section id="key-guide" class="panel" hidden>
<h2>${say("Add your AI key to start", "はじめに、AIのキーを設定してください")}</h2>
<ol>
<li>${say("Open <strong>AI model settings</strong> below the chat.", "チャットの下の<strong>AI model settings</strong>を開きます。")}</li>
<li>${say("Connect Otari or OpenRouter, or paste a key from another provider.", "OtariかOpenRouterに接続するか、ほかの提供元のキーを貼り付けます。")}</li>
<li>${say("Choose a model, then ask your question.", "モデルを選んで、質問します。")}</li>
</ol>
<p>${say("The key stays in this browser. Requests go straight to the provider.", "キーはこのブラウザの中にだけ保存され、依頼は提供元へ直接送られます。")}</p>
</section>`;
};

export function topPage(lang: Lang, samples: string[], example?: string) {
  const say = pick(lang);
  return shell({
    lang, kind: "service", script: "top", title: say("Ontomeet: find a study group", "Ontomeet：勉強会を探す"),
    description: "Study groups on every subject, found by asking. Each group has its own site and assistant.",
    page: { lang },
    body: `<header class="bar"><a class="brand" href="/">Ontomeet</a><nav><a href="/new">${say("Run a group", "勉強会を開く")}</a></nav></header>
<main class="top">
<h1>${say("What do you want to learn?", "何を学びたいですか？")}</h1>
<p class="lead">${say("Ask in any language. The guide finds two or three study groups, then each group's own assistant answers and a rule check compares them.", "どの言語でも聞けます。案内役が2〜3の勉強会に絞り、それぞれの勉強会のアシスタントが答え、規則による判定で比べます。")}</p>
${KEY_STEPS(lang)}
<section class="samples" aria-label="${say("Sample questions", "質問の例")}"><h2>${say("Try asking", "質問の例")}</h2>
<ul>${samples.map((s) => `<li><button type="button" data-ask="${escape(s)}">${escape(s)}</button></li>`).join("")}</ul>
${example ? `<p>${say("Or see how groups are compared:", "比べ方を先に見る：")} <a href="${escape(example)}">${say("an example comparison", "比較ページの例")}</a></p>` : ""}</section>
${assistant(lang, say("Ask the guide", "案内役に聞く"), say("It searches the sessions registered here and nothing else.", "ここに登録された回だけを検索します。"))}
</main>`,
  });
}

export interface CompareGroup { id: string; name: string; origin: string; key: string; ask: string }
export function comparePage(lang: Lang, base: string, groups: CompareGroup[]) {
  const say = pick(lang), names = groups.map((g) => g.name).join(say(" and ", "と"));
  return shell({
    lang, kind: "service", script: "compare", title: say(`Compare ${names}`, `${names}を比べる`), page: { lang, base, groups },
    body: `<header class="bar"><a class="brand" href="/">Ontomeet</a><nav><a href="/">${say("New search", "探し直す")}</a></nav></header>
<main>
<h1>${say("Compare study groups", "勉強会を比べる")}</h1>
<section class="panel"><h2>${say("Your conditions", "あなたの条件")}</h2><div id="conditions"></div>
<button type="button" id="compare">${say("Compare", "比べる")}</button>
<p class="note">${say("Each group is asked on its own site, after you allow it. The answer is typed facts, and fixed rules decide what fits.", "許可したあとで、それぞれのサイトに聞きます。届くのは型の決まった事実で、合うかどうかは決まった規則で判定します。")}</p></section>
<section id="results" aria-live="polite"><h2>${say("Results", "結果")}</h2><div class="cards">${groups.map((g) => `<article class="card" data-group="${escape(g.id)}"><h3>${escape(g.name)}</h3><p class="verdict">${say("Not asked yet", "まだ聞いていません")}</p><p><a href="${escape(g.origin)}/">${say("Open this group's site", "この勉強会のサイトを開く")}</a></p></article>`).join("")}</div></section>
${KEY_STEPS(lang)}
${assistant(lang, say("Ask about these groups", "この勉強会について聞く"), say("It asks only the groups on this page.", "このページの勉強会だけに聞きます。"))}
</main>`,
  });
}

const time = (iso: string) => `<time datetime="${escape(iso)}">${escape(iso.replace("T", " "))}</time>`;
const words = (lang: Lang) => ({
  beginner: pick(lang)("Beginner", "初級"), intermediate: pick(lang)("Intermediate", "中級"), advanced: pick(lang)("Advanced", "上級"),
  talk: pick(lang)("Talks", "発表"), "hands-on": pick(lang)("Hands-on", "ハンズオン"), reading: pick(lang)("Reading", "輪読"), "co-working": pick(lang)("Co-working", "もくもく会"), discussion: pick(lang)("Discussion", "ディスカッション"),
});
const languageName = (code: string, lang: Lang) => { try { return new Intl.DisplayNames([lang], { type: "language" }).of(code) || code; } catch { return code; } };

function factRows(facts: EventFacts, subjects: Subjects, lang: Lang): [string, string][] {
  const say = pick(lang), w = words(lang), unset = `<span class="unset">${say("Not registered", "未登録")}</span>`;
  const list = (items: string[] | undefined) => (items?.length ? items.map(escape).join(say(", ", "、")) : unset);
  const seats = facts.capacity === undefined ? unset : say(`${Math.max(0, facts.capacity - (facts.registered || 0))} of ${facts.capacity} left`, `${facts.capacity}席中 残り${Math.max(0, facts.capacity - (facts.registered || 0))}席`);
  return [
    [say("When", "日時"), `${time(facts.starts_at!)} – ${time(facts.ends_at!)}`],
    [say("Seats", "残席"), seats],
    [say("Apply by", "締め切り"), facts.deadline ? time(facts.deadline) : unset],
    [say("Level", "対象レベル"), list(facts.level?.map((l) => w[l]))],
    [say("Language", "言語"), list(facts.languages?.map((l) => languageName(l, lang)))],
    [say("Subjects", "分野"), list(facts.subjects?.map((s) => subjects.label(s, lang)))],
    [say("Format", "形式"), facts.format ? escape(w[facts.format]) : unset],
    [say("Bring", "持ち物・環境"), facts.requires ? (facts.requires.length ? list(facts.requires) : say("Nothing", "なし")) : unset],
    ...(facts.covered_topics ? [[say("Covered", "扱った話題"), list(facts.covered_topics.map((s) => subjects.label(s, lang)))] as [string, string]] : []),
  ];
}

const groupBar = (group: Group, lang: Lang) => `<header class="bar"><a class="brand" href="/">${escape(group.name)}</a><nav><a href="/manage" id="manage-link" hidden>${pick(lang)("Manage", "管理")}</a><span id="account"></span></nav></header>`;
const prose = (text: string) => text.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");

function eventCard(facts: EventFacts, subjects: Subjects, lang: Lang) {
  const say = pick(lang), full = facts.capacity !== undefined && (facts.registered || 0) >= facts.capacity;
  return `<li class="card"><h3><a href="/events/${escape(facts.event_id)}">${escape(facts.title)}</a></h3><p>${time(facts.starts_at!)}${full ? ` <strong>${say("Full", "満席")}</strong>` : ""}</p>${facts.covered_topics ? `<p>${say("Covered", "扱った話題")}: ${facts.covered_topics.map((t) => escape(subjects.label(t, lang))).join(say(", ", "、"))}</p>` : ""}</li>`;
}

export interface GroupView { group: Group; linked: { name: string; origin: string }[]; app: string; origin: string; subjects: Subjects; lang: Lang }
function footer({ linked, app, lang }: GroupView) {
  const say = pick(lang);
  return `<footer>${linked.length ? `<p>${say("Partner groups", "つながっている勉強会")}: ${linked.map((l) => `<a href="${escape(l.origin)}/">${escape(l.name)}</a>`).join(", ")}</p>` : ""}<p><a href="${escape(app)}/">${say("Find another group on Ontomeet", "Ontomeetでほかの勉強会を探す")}</a></p></footer>`;
}

export function groupPage(view: GroupView, coming: EventFacts[], past: EventFacts[]) {
  const { group, subjects, lang, origin } = view, say = pick(lang);
  return shell({
    lang, kind: "group", script: "group", title: group.name, description: group.description, canonical: `${origin}/`, page: { lang, group: { id: group.id, name: group.name }, partners: view.linked },
    body: `${groupBar(group, lang)}
<main>
<h1>${escape(group.name)}</h1>
${group.demo ? `<p class="note">${say("A fictional group for this demo.", "デモ用の架空の勉強会です。")}</p>` : ""}
<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2>${prose(group.description)}</section>
<section><h2>${say("Coming sessions", "これからの回")}</h2>${coming.length ? `<ul class="cards">${coming.map((e) => eventCard(e, subjects, lang)).join("")}</ul>` : `<p>${say("No session is planned yet.", "予定されている回はありません。")}</p>`}</section>
${past.length ? `<section><h2>${say("Past sessions", "これまでの回")}</h2><ul class="cards">${past.map((e) => eventCard(e, subjects, lang)).join("")}</ul></section>` : ""}
${assistant(lang, say(`Ask ${group.name}`, `${group.name}に聞く`), say("Dates, seats, what each session covered, and applying.", "日時、残席、各回で扱った話題、申し込みについて答えます。"))}
</main>${footer(view)}`,
  });
}

export function eventPage(view: GroupView, event: EventRecord, facts: EventFacts, now: number) {
  const { group, subjects, lang, origin } = view, say = pick(lang), url = `${origin}/events/${event.id}`;
  const left = facts.capacity === undefined ? undefined : Math.max(0, facts.capacity - (facts.registered || 0));
  const ld = {
    "@context": "https://schema.org", "@type": "Event", name: event.title, url, startDate: event.starts_at, endDate: event.ends_at,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode", eventStatus: "https://schema.org/EventScheduled",
    location: { "@type": "VirtualLocation", url }, organizer: { "@type": "Organization", name: group.name, url: `${origin}/` },
    ...(facts.languages ? { inLanguage: facts.languages } : {}),
    ...(facts.subjects ? { about: facts.subjects.map((s) => ({ "@type": "Thing", name: subjects.label(s) })) } : {}),
    ...(facts.capacity === undefined ? {} : { maximumAttendeeCapacity: facts.capacity, remainingAttendeeCapacity: left }),
    isAccessibleForFree: true,
  };
  return shell({
    lang, kind: "group", script: "group", title: `${event.title} · ${group.name}`, description: event.description, canonical: url,
    page: { lang, group: { id: group.id, name: group.name }, partners: view.linked, event: facts, over: event.ends_ms <= now },
    head: `<script type="application/ld+json">${data(ld)}</script>`,
    body: `${groupBar(group, lang)}
<main>
<p><a href="/">${escape(group.name)}</a></p>
<h1>${escape(event.title)}</h1>
<section class="panel"><dl class="facts">${factRows(facts, subjects, lang).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
<div id="apply" class="actions"></div></section>
${event.description ? `<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2>${prose(event.description)}</section>` : ""}
<section id="minutes" hidden><h2>${say("Minutes", "議事録")}</h2><div></div></section>
${assistant(lang, say(`Ask ${group.name}`, `${group.name}に聞く`), say("Dates, seats, what each session covered, and applying.", "日時、残席、各回で扱った話題、申し込みについて答えます。"))}
</main>${footer(view)}`,
  });
}

export function simplePage(options: { lang: Lang; title: string; script: string; page?: unknown; body: string; kind?: "service" | "group"; brand?: string }) {
  return shell({ kind: "service", ...options, body: `<header class="bar"><a class="brand" href="/">${escape(options.brand || "Ontomeet")}</a><nav><span id="account"></span></nav></header><main>${options.body}</main>` });
}
export const messagePage = (lang: Lang, title: string, text: string) =>
  simplePage({ lang, title, script: "plain", body: `<h1>${escape(title)}</h1><p>${escape(text)}</p><p><a href="/">${pick(lang)("Go to the start page", "最初のページへ")}</a></p>` });
export function devLoginPage(lang: Lang, people: { email: string; name: string; role: string }[], back: Record<string, string>) {
  return simplePage({
    lang, title: "Sign in (local demo)", script: "plain",
    body: `<h1>Sign in (local demo)</h1><p>These people are fictional. This page exists only on a local machine.</p>
<form method="post" action="/auth/dev">${Object.entries(back).map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join("")}
${people.map((p) => `<p><button name="email" value="${escape(p.email)}">${escape(p.name)}</button> ${escape(p.role)}</p>`).join("")}</form>`,
  });
}
