import { pick, type Lang, type Words, dayParts } from "../lang.ts";

export { pick, type Lang };
export interface Person { email: string; name: string; role: Words }
/** Switches this page to the other language. The server remembers the choice in a cookie. */
export const langLink = (lang: Lang) => (lang === "ja" ? `<a href="?lang=en" lang="en">English</a>` : `<a href="?lang=ja" lang="ja">日本語</a>`);
/** The board's name, half of it highlighted. */
export const BRAND = `<a class="brand" href="/">Onto<mark>Shelf</mark></a>`;
export const escape = (text: unknown) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const data = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** Covers are decorative. The adjacent title stays the accessible link. */
export const sessionImage = (url?: string, href?: string) => {
  if (!url) return "";
  const image = `<img class="session-cover" src="${escape(url)}" alt="" crossorigin="anonymous" referrerpolicy="no-referrer"${href ? ' loading="lazy"' : ""}>`;
  return href ? `<a class="session-thumb" href="${escape(href)}" tabindex="-1" aria-hidden="true">${image}</a>` : image;
};

interface Shell { image?: string; lang: Lang; title: string; description?: string; script: string; page?: unknown; body: string; kind: "service" | "group"; tone?: string; head?: string; canonical?: string; origin?: string }
/** What other services show when someone shares the link. Without `origin` the page has no card, since the picture needs a full address. */
function card({ lang, title, description, kind, canonical, origin, image }: Shell) {
  if (!origin) return "";
  const say = pick(lang), meta = (name: string, text: string | undefined) => (text ? `<meta property="og:${name}" content="${escape(text)}">\n` : "");
  return `${meta("type", "website")}${meta("title", title)}${meta("description", description?.slice(0, 200))}${meta("url", canonical)}${kind === "service" ? meta("site_name", "OntoShelf") : ""}${meta("image", image || `${origin}/assets/card-${kind}.jpg`)}${image ? "" : meta("image:width", "1200") + meta("image:height", "630")}${meta("image:alt", image ? title : say("Find an online gathering, apply, and join from your browser.", "オンラインのコミュニティを探して、申し込み、ブラウザから参加できます。"))}<meta name="twitter:card" content="summary_large_image">`;
}
export function shell(options: Shell): string {
  const { lang, title, description, script, page, body, kind, tone, head, canonical } = options;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${description ? `<meta name="description" content="${escape(description.slice(0, 200))}">` : ""}
${canonical ? `<link rel="canonical" href="${escape(canonical)}">` : ""}
${card(options)}
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/styles.css">
<script type="application/json" id="page-data"${process.env.NODE_ENV === "development" ? ' data-development="true"' : ""}>${data(page ?? {})}</script>
${head || ""}
<script type="module" src="/assets/${script}.js"></script>
</head>
<body class="${kind}"${tone ? ` style="--tone:${tone}"` : ""}>
${body}
</body>
</html>
`;
}

/** `more` is markup, placed under the introduction. */
export function assistant(lang: Lang, heading: string, intro: string, more = "") {
  const say = pick(lang);
  return `<section id="assistant" class="assistant" aria-labelledby="assistant-heading">
<div class="assistant-head"><h2 id="assistant-heading">${escape(heading)}</h2><p>${escape(intro)}</p></div>
<p id="assistant-status" role="status">${say("Connecting the assistant…", "アシスタントに接続しています…")}</p>
${more}
<div id="agent-app">
<div data-ns-slot="header"></div>
<div class="assistant-panels"><div data-ns-slot="chat"></div><div data-ns-slot="agents"></div></div>
<div data-ns-slot="settings"></div>
</div>
<p class="note">${say("Your messages and what the assistant reads here go to the AI provider you choose in AI model settings, straight from this browser. Our server never receives your key.", "あなたの発言と、アシスタントがここで読んだ内容は、AIモデル設定で選んだ提供元へ、このブラウザから直接送られます。キーが当サービスのサーバーに届くことはありません。")}</p>
</section>`;
}

// The browser writes these again in the visitor's own zone.
export const clock = (iso: string, end: string) => `<time class="clock" datetime="${escape(iso)}" data-end="${escape(end)}">${escape(iso.slice(11, 16))} – ${escape(end.slice(11, 16))}</time>`;
export const day = (iso: string, lang: Lang, zone: string) => { const [number, month, weekday] = dayParts(iso, lang, zone); return `<time class="day" datetime="${escape(iso)}"><span>${month}</span><b>${number}</b><span>${weekday}</span></time>`; };

/** `away` keeps the page someone is working on, and opens the manual beside it. */
export const manualLink = (lang: Lang, path: string, away = false) => `<a href="${path}"${away ? ` target="_blank"` : ""}>${pick(lang)("Manual", "マニュアル")}</a>`;

/** `fixed` leaves out the language switch, for a page whose address cannot be opened again. */
export function simplePage(options: { lang: Lang; title: string; description?: string; origin?: string; script: string; page?: unknown; body: string; kind?: "service" | "group"; brand?: string; tone?: string; fixed?: boolean; manual?: string }) {
  return shell({ kind: "service", ...options, body: `<header class="bar">${options.brand ? `<a class="brand" href="/">${escape(options.brand)}</a>` : BRAND}<nav>${options.manual ? manualLink(options.lang, options.manual, true) : ""}${options.fixed ? "" : langLink(options.lang)}<span id="account"></span></nav></header><main>${options.body}</main>` });
}
export const messagePage = (lang: Lang, title: string, text: string) =>
  simplePage({ lang, title, script: "plain", body: `<h1>${escape(title)}</h1><p>${escape(text)}</p><p><a href="/">${pick(lang)("Go to the start page", "最初のページへ")}</a></p>` });
export function devLoginPage(lang: Lang, people: Person[], back: Record<string, string>) {
  const say = pick(lang), title = say("Sign in (local demo)", "ログイン（手元のデモ用）");
  return simplePage({
    lang, title, script: "plain", fixed: true,
    body: `<h1>${title}</h1><p>${say("These people are fictional. This page exists only on a local machine.", "ここに出る人物は架空です。このページは手元で動かしたときだけ出ます。")}</p>
<form method="post" action="/auth/dev">${Object.entries(back).map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join("")}
<ul class="signin">${people.map((p) => `<li><button name="email" value="${escape(p.email)}">${escape(p.name)}</button> ${escape(p.role[lang])}</li>`).join("")}</ul></form>`,
  });
}
