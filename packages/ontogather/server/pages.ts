import { markdown, plainText } from "./markdown.ts";
import type { EventRecord, Group } from "../../../shared/server/records.ts";
import { isFull } from "../../../shared/facts.ts";
import { formatName, inLang, languageName, levelName } from "../../../shared/lang.ts";
import { assistant, clock, data, day, escape, langLink, manualLink, pick, sessionImage, shell, type Lang } from "../../../shared/server/pages.ts";
import { toneOf } from "../../../shared/tone.ts";
import type { EventFacts } from "../../../shared/types.ts";
import type { Subjects } from "../../../shared/vocab.ts";

// The browser writes these again in the visitor's own zone.
const time = (iso: string, end?: string) => `<time datetime="${escape(iso)}"${end ? ` data-end="${escape(end)}"` : ""}>${escape(iso.replace("T", " "))}${end ? ` – ${escape(end.replace("T", " "))}` : ""}</time>`;
/** What is known about a session. A line nobody filled in is left out, and seats and closing time once it is over. */
function factRows(facts: EventFacts, subjects: Subjects, lang: Lang, over: boolean): [string, string][] {
  const say = pick(lang), unset = "";
  const list = (items: string[] | undefined) => (items?.length ? items.map(escape).join(say(", ", "、")) : unset);
  const seats = facts.capacity === undefined ? (facts.full === undefined ? unset : facts.full ? say("Full", "満席") : say("Available", "空きあり")) : say(`${Math.max(0, facts.capacity - (facts.registered || 0))} of ${facts.capacity} left`, `${facts.capacity}席中 残り${Math.max(0, facts.capacity - (facts.registered || 0))}席`);
  const rows: [string, string][] = [
    [say("When", "日時"), time(facts.starts_at!, facts.ends_at!)],
    [say("Seats", "残席"), over ? unset : seats],
    [say("Apply by", "締め切り"), facts.deadline && !over ? time(facts.deadline) : unset],
    [say("Level", "対象レベル"), list(facts.level?.map((l) => levelName(l, lang)))],
    [say("Language", "言語"), list(facts.languages?.map((l) => languageName(l, lang)))],
    [say("Subjects", "分野"), list(facts.subjects?.map((s) => subjects.label(s, lang)))],
    [say("Format", "形式"), facts.format ? escape(formatName(facts.format, lang)) : unset],
    [say("Bring", "持ち物・環境"), facts.requires ? (facts.requires.length ? list(facts.requires) : say("Nothing", "なし")) : unset],
    ...(facts.covered_topics ? [[say("Covered", "扱った話題"), list(facts.covered_topics.map((s) => subjects.label(s, lang)))] as [string, string]] : []),
  ];
  return rows.filter(([, value]) => value);
}

const groupBar = (group: Group, lang: Lang) => `<header class="bar"><a class="brand" href="/">${escape(group.name)}</a><nav><a href="/manage" id="manage-link" hidden>${pick(lang)("Manage", "管理")}</a>${manualLink(lang, "/manual")}${langLink(lang)}<span id="account"></span></nav></header>`;
const prose = (text: string) => text.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");

function eventRow(facts: EventFacts, { subjects, lang, group }: GroupView, over = false) {
  const say = pick(lang), left = over || facts.capacity === undefined ? undefined : Math.max(0, facts.capacity - (facts.registered || 0));
  const more = facts.covered_topics ? `${say("Covered", "扱った話題")}: ${facts.covered_topics.map((t) => escape(subjects.label(t, lang))).join(say(", ", "、"))}` : over ? "" : facts.level?.map((l) => levelName(l, lang)).join(say(", ", "、"));
  return `<li>${sessionImage(facts.cover_url, `/events/${facts.event_id}`)}${day(facts.starts_at!, lang, group.timeZone)}<div><h3><a href="/events/${escape(facts.event_id)}">${escape(facts.title)}</a></h3><p>${clock(facts.starts_at!, facts.ends_at!)}${more ? ` · ${more}` : ""}</p></div>${left === undefined && (over || !isFull(facts)) ? "" : left ? `<span class="seats">${say(`${left} ${left === 1 ? "seat" : "seats"} left`, `残り${left}席`)}</span>` : `<span class="seats full">${say("Full", "満席")}</span>`}</li>`;
}

/** `ask`: the page of the board where anyone can ask this gathering, once the board lists it. */
export interface GroupView { group: Group; board?: string; ask?: string; recorded: boolean; origin: string; subjects: Subjects; lang: Lang }
function footer({ board, lang }: GroupView) {
  const say = pick(lang);
  return `<footer>${board ? `<p><a href="${escape(inLang(`${board}/`, lang))}">${say("Find another gathering", "ほかのコミュニティを探す")}</a></p>` : ""}</footer>`;
}

/** Where the board lets people ask this one gathering, with the AI they connected there. */
export const askLink = (board: string, id: string) => `${board}/ask/${id}/`;

/** What stands in the chat's place when the organizer wants none on the site. */
function askElsewhere({ group, ask, lang }: GroupView) {
  const say = pick(lang);
  return ask ? `<section class="assistant ask-away"><div class="assistant-head"><h2>${say(`Ask ${escape(group.name)}`, `${escape(group.name)}に質問する`)}</h2><p>${say("Ask with your own AI: what past sessions covered, public minutes and seats.", "過去の回の内容、公開されている議事録、参加の状況を、自分のAIで質問できます。")}</p></div><p><a class="button" href="${escape(inLang(ask, lang))}">${say("Ask with AI", "AIで質問する")}</a> <small>${say(`Opens ${escape(new URL(ask).host)}`, `${escape(new URL(ask).host)}が開きます`)}</small></p></section>` : "";
}

export function groupPage(view: GroupView, coming: EventFacts[], past: EventFacts[]) {
  const { group, lang, origin } = view, say = pick(lang), aside = group.noChat ? askElsewhere(view) : undefined;
  return shell({
    lang, kind: "group", tone: toneOf(group.id), script: "group", title: group.name, description: plainText(group.description), canonical: `${origin}/`, origin, page: { lang, group: { id: group.id, name: group.name }, recorded: view.recorded, board: view.board },
    body: `${groupBar(group, lang)}
<main class="wide"><div class="hero"><h1>${escape(group.name)}</h1>${group.demo ? `<p>${say("A fictional gathering for this demo.", "デモ用の架空のコミュニティです。")}</p>` : ""}</div>
<div class="split${aside === "" ? " one" : ""}"><div>
${group.description ? `<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2><div class="text">${markdown(group.description)}</div></section>` : ""}
<section><h2>${say("Coming sessions", "これからの回")}</h2>${coming.length ? `<p>${say("Choose a session to see it and apply.", "回を選ぶと、内容を見て申し込めます。")}</p><ul class="sessions">${coming.map((e) => eventRow(e, view)).join("")}</ul>` : `<p>${say("No session is planned yet.", "予定されている回はありません。")}</p>`}</section>
${past.length ? `<section><h2>${say("Past sessions", "これまでの回")}</h2><ul class="sessions past">${past.map((e) => eventRow(e, view, true)).join("")}</ul></section>` : ""}</div>
${aside ?? assistant(lang, say(`Ask ${group.name}`, `${group.name}に聞く`), say("Dates, seats, what each session covered, and applying.", "日時、残席、各回で扱った話題、申し込みについて答えます。"), view.ask ? `<p class="note" id="ask-board"><a href="${escape(inLang(view.ask, lang))}">${say(`Ask on ${escape(new URL(view.ask).host)} instead`, `${escape(new URL(view.ask).host)}で質問する`)}</a> ${say("One AI connection there works for every gathering on the board. Minutes for members are only here.", "そこでAIを一度つなげば、掲示板のどのコミュニティにも質問できます。会員向けの議事録は、このサイトだけで見られます。")}</p>` : "")}
</div></main>${footer(view)}`,
  });
}

export function eventPage(view: GroupView, event: EventRecord, facts: EventFacts, now: number, summary?: string) {
  const { group, subjects, lang, origin } = view, say = pick(lang), url = `${origin}/events/${event.id}`;
  const over = event.ends_ms <= now;
  const chat = group.noChat ? "" : assistant(lang, say("Ask about this session", "この回について聞く"), over
    ? say("Ask what was covered or whether minutes are available.", "扱った話題や、読める議事録があるかを質問できます。")
    : say("Ask about seats, what to bring, or how to apply.", "残席や持ち物、申し込み方法を質問できます。"));
  const left = facts.capacity === undefined ? undefined : Math.max(0, facts.capacity - (facts.registered || 0));
  const ld = {
    "@context": "https://schema.org", "@type": "Event", name: event.title, url, startDate: event.starts_at, endDate: event.ends_at,
    image: facts.cover_url, eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode", eventStatus: "https://schema.org/EventScheduled",
    location: { "@type": "VirtualLocation", url }, organizer: { "@type": "Organization", name: group.name, url: `${origin}/` },
    ...(facts.languages ? { inLanguage: facts.languages } : {}),
    ...(facts.subjects ? { about: facts.subjects.map((s) => ({ "@type": "Thing", name: subjects.label(s) })) } : {}),
    ...(facts.capacity === undefined ? {} : { maximumAttendeeCapacity: facts.capacity, remainingAttendeeCapacity: left }),
    isAccessibleForFree: true,
  };
  return shell({
    lang, kind: "group", tone: toneOf(group.id), script: "group", title: `${event.title} · ${group.name}`, description: plainText(event.description), canonical: url, origin, image: facts.cover_url,
    page: { lang, group: { id: group.id, name: group.name }, recorded: view.recorded, board: view.board, event: facts, over },
    head: `<script type="application/ld+json">${data(ld)}</script>`,
    body: `${groupBar(group, lang)}
<main class="wide"><div class="hero session-head"><p><a href="/">${say("All sessions", "回の一覧")}</a>${chat ? `<a class="jump-chat" href="#assistant">${say("Ask with AI", "AIで質問する")} ↓</a>` : ""}</p>${day(event.starts_at, lang, group.timeZone)}<h1>${escape(event.title)}</h1>${sessionImage(facts.cover_url)}</div>
<div class="split${chat ? "" : " one"}"><div>
<div id="apply"></div>
${event.description ? `<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2><div class="text">${markdown(event.description)}</div></section>` : ""}
<section id="minutes"${summary ? "" : " hidden"}><h2>${say("Minutes", "議事録")}</h2><div>${summary ? prose(summary) : ""}</div></section>
<section id="talks" hidden><h2>${say("Presentations", "発表")}</h2><div></div></section>
<section id="members" hidden><h2>${say("Who takes part", "参加者")}</h2><div></div></section>
<section><h2>${say("Details", "詳細")}</h2><dl class="facts">${factRows(facts, subjects, lang, over).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section></div>
${chat}
</div></main>${footer(view)}`,
  });
}

