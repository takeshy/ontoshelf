import { isFull } from "../../shared/facts.ts";
import { inLang, languageName, levelName } from "../../shared/lang.ts";
import type { SearchResult } from "./search.ts";
import { ASKED, SAMPLES } from "./agentic.ts";
import { toneOf } from "../../shared/tone.ts";
import { assistant, BRAND, clock, day, escape, langLink, pick, shell, simplePage, type Lang } from "../../shared/server/pages.ts";

export interface Finder { words: string; language?: string; held: string[]; result: SearchResult }

/** The sessions to come, one for each group. It works without an AI, an account or JavaScript. */
function finder(lang: Lang, { words, language, held, result }: Finder) {
  const say = pick(lang), { groups, status } = result;
  const again = (q: string) => `/?${new URLSearchParams({ q, ...(language ? { in: language } : {}) })}`;
  const row = ({ group, name, event }: SearchResult["groups"][number]) => {
    if (!event) return `<li data-group="${escape(group)}" data-name="${escape(name)}" style="--tone:${toneOf(group)}"><span></span><div><h3><a href="${escape(visitPath(group))}">${escape(name)}</a></h3><p>${say("The next session is not planned yet.", "次の回は、まだ決まっていません。")}</p></div></li>`;
    const left = event.capacity === undefined ? undefined : Math.max(0, event.capacity - (event.registered || 0));
    const more = [event.languages?.map((l) => languageName(l, lang)).join(say(", ", "、")), event.level?.map((l) => levelName(l, lang)).join(say(", ", "、"))].filter(Boolean).map((t) => escape(t!)).join(" · ");
    return `<li data-group="${escape(group)}" data-name="${escape(name)}" style="--tone:${toneOf(group)}">${day(event.starts_at!, lang, "UTC")}<div><h3><a href="${escape(visitPath(group, event.event_id))}">${escape(event.title || name)}</a></h3><p>${escape(name)}</p><p>${clock(event.starts_at!, event.ends_at!)}${more ? ` · ${more}` : ""}</p></div>${left === undefined && !isFull(event) ? "" : left ? `<span class="seats">${say(`${left} ${left === 1 ? "seat" : "seats"} left`, `残り${left}席`)}</span>` : `<span class="seats full">${say("Full", "満席")}</span>`}</li>`;
  };
  const heading = !words ? say("Sessions you can join", "参加できるコミュニティ") : say(`Results for “${words}”`, `「${words}」の検索結果`);
  const note = status === "widened" ? say(`Nothing on ${result.widenedFrom!.name} right now. These are on ${result.subject!.name}, which is close.`, `「${result.widenedFrom!.name}」の回は今ありません。近い分野の「${result.subject!.name}」を表示しています。`)
    : !groups.length ? (words ? say("Nothing found. Try a shorter word, such as TypeScript or piano.", "見つかりませんでした。「TypeScript」「ピアノ」のような短い言葉で試してください。") : say("No session is planned yet.", "予定されている回はまだありません。")) : "";
  const choices = !groups.length ? result.choices?.slice(0, 8) || [] : [];
  return `<form class="search" method="get" action="/" role="search"><input type="text" name="q" value="${escape(words)}" maxlength="80" placeholder="${say("e.g. TypeScript", "例: TypeScript")}" aria-label="${say("What to learn", "学びたいこと")}">
<select name="in" aria-label="${say("Language", "言語")}"><option value="">${say("Any language", "すべての言語")}</option>${held.map((l) => `<option value="${escape(l)}"${l === language ? " selected" : ""}>${escape(languageName(l, lang))}</option>`).join("")}</select><button>${say("Search", "探す")}</button></form>
<section id="found"><h2>${escape(heading)}</h2>${note ? `<p>${escape(note)}</p>` : ""}${choices.length ? `<p>${say("Browse by subject", "分野から探す")}: ${choices.map((c) => `<a href="${escape(again(c.name))}">${escape(c.name)}</a>`).join(say(", ", "、"))}</p>` : ""}
${groups.length ? `<ul class="sessions">${groups.map(row).join("")}</ul>` : ""}${words || language ? `<p><a href="/">${say("Show all", "すべて表示")}</a></p>` : ""}</section>`;
}

export function topPage(lang: Lang, found: Finder, example?: string, origin?: string) {
  const say = pick(lang), samples = SAMPLES[lang];
  return shell({
    lang, kind: "service", script: "top", title: say("OntoShelf: find a gathering", "OntoShelf：コミュニティを探す"),
    description: say("Online study groups, seminars and other gatherings that meet more than once. Find one, apply, and join from your browser. Each has its own site and assistant.", "勉強会やセミナーなど、くり返し開くオンラインのコミュニティを探して、申し込み、ブラウザから参加できます。コミュニティごとに、専用のサイトとアシスタントがあります。"), origin,
    page: { lang },
    body: `<header class="bar">${BRAND}<nav><a href="/join">${say("How it works", "使い方")}</a><a href="/host">${say("Run a gathering", "コミュニティを開く")}</a>${langLink(lang)}</nav></header>
<main class="wide top"><div class="split"><div>
<h1>${say("What do you want to <mark>learn</mark>?", "何を<mark>学び</mark>たいですか？")}</h1>
<p class="lead">${say("Online study groups, seminars and other gatherings that meet more than once. Find one, apply, and join from your browser.", "勉強会やセミナーなど、くり返し開くオンラインのコミュニティを探せます。申し込みも参加も、ブラウザからできます。")}</p>
${finder(lang, found)}</div>
<div>${assistant(lang, say("Not sure? Ask the AI guide", "迷ったら、AIの案内役に相談"), say("Tell it what you want. It lists the gatherings that match. Apply, or pick some and ask them.", "希望を伝えると、合うコミュニティを並べます。申し込んだり、気になるものを選んで質問したりできます。"))}
<section class="samples" aria-label="${say("Sample questions", "質問の例")}"><h2>${say("For example", "たとえば")}</h2>
<ul>${samples.map((s) => `<li><button type="button" data-ask="${escape(s)}">${escape(s)}</button></li>`).join("")}</ul>
${example ? `<p><a href="${escape(example)}">${say("See an example: ask two gatherings", "例を見る：2つのコミュニティに質問する")}</a></p>` : ""}</section></div>
</div></main>`,
  });
}

const visitPath = (id: string, event?: string) => `/visit/${id}/${event ? `?at=${encodeURIComponent(`/events/${event}`)}` : ""}`;
/** A group's own site under a thin bar. The script draws both. */
export const visitPage = (lang: Lang, site: { name: string }, origin?: string) => shell({
  lang, kind: "service", script: "visit", title: `${site.name} · OntoShelf`, origin,
  description: pick(lang)(`See the sessions of ${site.name}, ask its assistant, and apply.`, `${site.name}の回を見て、アシスタントに質問したり、申し込んだりできます。`), page: { lang, visit: site },
  body: `<noscript>${pick(lang)("This page needs JavaScript.", "このページにはJavaScriptが必要です。")}</noscript>`,
});

export interface AskedGroup { id: string; name: string; origin: string; details: string; ask: string }
export function askPage(lang: Lang, base: string, groups: AskedGroup[]) {
  const say = pick(lang), names = groups.map((g) => g.name).join(say(" and ", "と"));
  return shell({
    lang, kind: "service", script: "ask", title: say(`Ask ${names}`, `${names}に質問する`), origin: new URL(base).origin,
    description: say("Ask what they covered before and who takes part, see whether the next session suits you, and apply.", "過去に扱った内容や参加の状況を質問し、次の回が合うかを確かめて、申し込めます。"), page: { lang, base, groups },
    body: `<header class="bar">${BRAND}<nav><a href="/">${say("New search", "探し直す")}</a>${langLink(lang)}</nav></header>
<main class="wide"><div class="split"><div>
<h1>${say("Ask the gatherings", "コミュニティに質問する")}</h1>
<section class="samples" aria-label="${say("Sample questions", "質問の例")}"><ul>${ASKED[lang].map((s) => `<li><button type="button" data-ask="${escape(s)}">${escape(s)}</button></li>`).join("")}</ul></section>
<section id="results" aria-live="polite"><h2>${say("Next sessions", "次の回")}</h2><div id="conditions"></div><div class="cards asked">${groups.map((g) => `<article class="card" data-group="${escape(g.id)}" style="--tone:${toneOf(g.id)}"><h3>${escape(g.name)}</h3><p class="verdict">${say("Checking…", "確かめています…")}</p><p><a href="${escape(visitPath(g.id))}">${say("Open this gathering's site", "このコミュニティのサイトを開く")}</a></p></article>`).join("")}</div></section></div>
${assistant(lang, say("Your question", "質問する"), say("The AI asks these gatherings' own assistants, with your permission.", "あなたの許可を得て、AIがそれぞれのコミュニティのアシスタントに聞きます。"))}
</div></main>`,
  });
}

/** How to have a group on this board: on one's own server, or hosted by the operator. */
export function runPage(lang: Lang, origin: string, hosted: string | undefined) {
  const say = pick(lang);
  return simplePage({
    lang, title: say("Run a gathering", "コミュニティを開く"), script: "run", page: { lang }, origin,
    description: say("You get a site for your gathering. It takes applications, holds the online meeting, and keeps the minutes.", "コミュニティごとに専用のサイトができます。申し込みの受付、オンライン会議、議事録まで、そのサイトでできます。"),
    body: `<h1>${say("Run a gathering", "コミュニティを開く")}</h1>
<p>${say("You get a site for your gathering. It takes applications, holds the online meeting, and keeps the minutes.", "コミュニティごとに専用のサイトができます。申し込みの受付、オンライン会議、議事録まで、そのサイトでできます。")}</p>
${hosted ? `<section class="panel"><h2>${say("Start in a few minutes", "数分で始める")}</h2><ol><li>${say("Sign in with Google.", "Googleでログインします。")}</li><li>${say("Give the gathering a name and a subject.", "コミュニティの名前と分野を決めます。")}</li><li>${say("Add the first session, and send its link to people.", "第1回の日時を入れて、リンクを参加者に送ります。")}</li></ol><p><a class="button" href="${escape(inLang(`${hosted}/new`, lang))}">${say("Start a gathering", "コミュニティを作る")}</a></p></section>` : ""}
<details><summary>${say("For engineers: use your own server", "エンジニア向け: 自分のサーバーで動かす")}</summary>
<section class="panel"><h2>${say("Host it yourself", "自分のサーバーに置く")}</h2>
<ol><li>${say("Install Node.js 24 or later, and make a folder for the site.", "Node.js 24以降を入れて、サイト用のフォルダーを作ります。")}</li>
<li><code>npx ontogather init</code></li>
<li>${say("In .env, set your address and", ".envに、サイトのアドレスと次の行を書きます：")} <code>BOARD=${escape(origin)}</code></li>
<li><code>npx ontogather</code></li></ol></section>
<section class="panel"><h2>${say("Add a site that is already running", "動いているサイトを載せる")}</h2>
<p>${say("Sites normally add themselves. Use this when one is missing. We read the site and list it only if its organizer chose this board.", "ふつうはサイトが自分で登録します。載っていないときに使ってください。サイトを読み、主催がこの掲示板を選んでいる場合だけ載せます。")}</p>
<form id="add"><label class="field"><span>${say("The site's address", "サイトのアドレス")}</span><input type="url" name="site" required placeholder="https://"></label><button>${say("Read this site", "このサイトを読む")}</button><p id="added" role="status"></p></form></section></details>`,
  });
}
