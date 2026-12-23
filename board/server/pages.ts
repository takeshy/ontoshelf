import { inLang } from "../../shared/lang.ts";
import { SAMPLES } from "./agentic.ts";
import { toneOf } from "../../shared/tone.ts";
import { assistant, BRAND, escape, KEY_STEPS, langLink, pick, shell, simplePage, type Lang } from "../../shared/server/pages.ts";

export function topPage(lang: Lang, example?: string) {
  const say = pick(lang), samples = SAMPLES[lang];
  return shell({
    lang, kind: "service", script: "top", title: say("OntoShelf: find a study group", "OntoShelf：勉強会を探す"),
    description: "Study groups on every subject, found by asking. Each group has its own site and assistant.",
    page: { lang },
    body: `<header class="bar">${BRAND}<nav><a href="/run">${say("Run a group", "勉強会を開く")}</a>${langLink(lang)}</nav></header>
<main class="wide top"><div class="split"><div>
<h1>${say("What do you want to <mark>learn</mark>?", "何を<mark>学び</mark>たいですか？")}</h1>
<p class="lead">${say("Ask in any language. The guide finds two or three study groups, then each group's own assistant answers and a rule check compares them.", "どの言語でも聞けます。案内役が2〜3の勉強会に絞り、それぞれの勉強会のアシスタントが答え、規則による判定で比べます。")}</p>
${KEY_STEPS(lang)}
<section class="samples" aria-label="${say("Sample questions", "質問の例")}"><h2>${say("Try asking", "質問の例")}</h2>
<ul>${samples.map((s) => `<li><button type="button" data-ask="${escape(s)}">${escape(s)}</button></li>`).join("")}</ul>
${example ? `<p>${say("Or see how groups are compared:", "比べ方を先に見る：")} <a href="${escape(example)}">${say("an example comparison", "比較ページの例")}</a></p>` : ""}</section></div>
${assistant(lang, say("Ask the guide", "案内役に聞く"), say("It searches the sessions listed here and nothing else.", "ここに登録された回だけを検索します。"))}
</div></main>`,
  });
}

export interface CompareGroup { id: string; name: string; origin: string; key: string; ask: string }
export function comparePage(lang: Lang, base: string, groups: CompareGroup[]) {
  const say = pick(lang), names = groups.map((g) => g.name).join(say(" and ", "と"));
  return shell({
    lang, kind: "service", script: "compare", title: say(`Compare ${names}`, `${names}を比べる`), page: { lang, base, groups },
    body: `<header class="bar">${BRAND}<nav><a href="/">${say("New search", "探し直す")}</a>${langLink(lang)}</nav></header>
<main class="wide"><div class="split"><div>
<h1>${say("Compare study groups", "勉強会を比べる")}</h1>
${KEY_STEPS(lang)}
<section class="panel"><h2>${say("Your conditions", "あなたの条件")}</h2><div id="conditions"></div>
<button type="button" id="compare">${say("Compare", "比べる")}</button>
<p class="note">${say("Each group is asked on its own site, after you allow it. The answer is typed facts, and fixed rules decide what fits.", "許可したあとで、それぞれのサイトに聞きます。届くのは型の決まった事実で、合うかどうかは決まった規則で判定します。")}</p></section>
<section id="results" aria-live="polite"><h2>${say("Results", "結果")}</h2><div class="cards compared">${groups.map((g) => `<article class="card" data-group="${escape(g.id)}" style="--tone:${toneOf(g.id)}"><h3>${escape(g.name)}</h3><p class="verdict">${say("Not asked yet", "まだ聞いていません")}</p><p><a href="${escape(inLang(`${g.origin}/`, lang))}">${say("Open this group's site", "この勉強会のサイトを開く")}</a></p></article>`).join("")}</div></section></div>
${assistant(lang, say("Ask about these groups", "この勉強会について聞く"), say("It asks only the groups on this page.", "このページの勉強会だけに聞きます。"))}
</div></main>`,
  });
}

/** How to have a group on this board: on one's own server, or hosted by the operator. */
export function runPage(lang: Lang, origin: string, hosted: string | undefined) {
  const say = pick(lang);
  return simplePage({
    lang, title: say("Run a study group", "勉強会を開く"), script: "run", page: { lang },
    body: `<h1>${say("Run a study group", "勉強会を開く")}</h1>
<p>${say("Each group has a site of its own, with its own assistant. The board lists it and never holds its members or minutes.", "勉強会ごとに、専用のアシスタントを持つサイトがあります。掲示板は載せるだけで、会員や議事録は預かりません。")}</p>
${hosted ? `<section class="panel"><h2>${say("Let us host the site", "ここに置いて始める")}</h2><p>${say("Sign in, describe the group, and it is on the board.", "ログインして勉強会を説明すると、掲示板に載ります。")}</p><p><a class="button" href="${escape(inLang(`${hosted}/new`, lang))}">${say("Start a group", "勉強会を作る")}</a></p></section>` : ""}
<section class="panel"><h2>${say("Host it yourself", "自分のサーバーに置く")}</h2>
<ol><li>${say("Install Node.js 24 or later, and make a folder for the site.", "Node.js 24以降を入れて、サイト用のフォルダーを作ります。")}</li>
<li><code>npx ontoshelf init</code></li>
<li>${say("In .env, set your address and", ".envに、サイトのアドレスと次の行を書きます：")} <code>BOARD=${escape(origin)}</code></li>
<li><code>npx ontoshelf</code></li></ol></section>
<section class="panel"><h2>${say("Add a site that is already running", "動いているサイトを載せる")}</h2>
<p>${say("Sites normally add themselves. Use this when one is missing. We read the site and list it only if its organizer chose this board.", "ふつうはサイトが自分で登録します。載っていないときに使ってください。サイトを読み、主催がこの掲示板を選んでいる場合だけ載せます。")}</p>
<form id="add"><label class="field"><span>${say("The site's address", "サイトのアドレス")}</span><input type="url" name="site" required placeholder="https://"></label><button>${say("Read this site", "このサイトを読む")}</button><p id="added" role="status"></p></form></section>`,
  });
}
