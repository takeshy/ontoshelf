import type { EventRecord, Group } from "../../../shared/server/records.ts";
import { dayParts, formatName, inLang, levelName } from "../../../shared/lang.ts";
import { assistant, data, escape, langLink, pick, shell, type Lang } from "../../../shared/server/pages.ts";
import { toneOf } from "../../../shared/tone.ts";
import type { EventFacts } from "../../../shared/types.ts";
import type { Subjects } from "../../../shared/vocab.ts";

// The browser writes these again in the visitor's own zone.
const time = (iso: string, end?: string) => `<time datetime="${escape(iso)}"${end ? ` data-end="${escape(end)}"` : ""}>${escape(iso.replace("T", " "))}${end ? ` – ${escape(end.replace("T", " "))}` : ""}</time>`;
const clock = (iso: string, end: string) => `<time class="clock" datetime="${escape(iso)}" data-end="${escape(end)}">${escape(iso.slice(11, 16))} – ${escape(end.slice(11, 16))}</time>`;
const day = (iso: string, lang: Lang, zone: string) => { const [number, month, weekday] = dayParts(iso, lang, zone); return `<time class="day" datetime="${escape(iso)}"><span>${month}</span><b>${number}</b><span>${weekday}</span></time>`; };
const languageName = (code: string, lang: Lang) => { try { return new Intl.DisplayNames([lang], { type: "language" }).of(code) || code; } catch { return code; } };

function factRows(facts: EventFacts, subjects: Subjects, lang: Lang): [string, string][] {
  const say = pick(lang), unset = `<span class="unset">${say("Not registered", "未登録")}</span>`;
  const list = (items: string[] | undefined) => (items?.length ? items.map(escape).join(say(", ", "、")) : unset);
  const seats = facts.capacity === undefined ? unset : say(`${Math.max(0, facts.capacity - (facts.registered || 0))} of ${facts.capacity} left`, `${facts.capacity}席中 残り${Math.max(0, facts.capacity - (facts.registered || 0))}席`);
  return [
    [say("When", "日時"), time(facts.starts_at!, facts.ends_at!)],
    [say("Seats", "残席"), seats],
    [say("Apply by", "締め切り"), facts.deadline ? time(facts.deadline) : unset],
    [say("Level", "対象レベル"), list(facts.level?.map((l) => levelName(l, lang)))],
    [say("Language", "言語"), list(facts.languages?.map((l) => languageName(l, lang)))],
    [say("Subjects", "分野"), list(facts.subjects?.map((s) => subjects.label(s, lang)))],
    [say("Format", "形式"), facts.format ? escape(formatName(facts.format, lang)) : unset],
    [say("Bring", "持ち物・環境"), facts.requires ? (facts.requires.length ? list(facts.requires) : say("Nothing", "なし")) : unset],
    ...(facts.covered_topics ? [[say("Covered", "扱った話題"), list(facts.covered_topics.map((s) => subjects.label(s, lang)))] as [string, string]] : []),
  ];
}

const groupBar = (group: Group, lang: Lang) => `<header class="bar"><a class="brand" href="/">${escape(group.name)}</a><nav><a href="/manage" id="manage-link" hidden>${pick(lang)("Manage", "管理")}</a>${langLink(lang)}<span id="account"></span></nav></header>`;
const prose = (text: string) => text.split(/\n{2,}/).map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");

function eventRow(facts: EventFacts, { subjects, lang, group }: GroupView, over = false) {
  const say = pick(lang), left = over || facts.capacity === undefined ? undefined : Math.max(0, facts.capacity - (facts.registered || 0));
  const more = facts.covered_topics ? `${say("Covered", "扱った話題")}: ${facts.covered_topics.map((t) => escape(subjects.label(t, lang))).join(say(", ", "、"))}` : over ? "" : facts.level?.map((l) => levelName(l, lang)).join(say(", ", "、"));
  return `<li>${day(facts.starts_at!, lang, group.timeZone)}<div><h3><a href="/events/${escape(facts.event_id)}">${escape(facts.title)}</a></h3><p>${clock(facts.starts_at!, facts.ends_at!)}${more ? ` · ${more}` : ""}</p></div>${left === undefined ? "" : left ? `<span class="seats">${say(`${left} seats left`, `残り${left}席`)}</span>` : `<span class="seats full">${say("Full", "満席")}</span>`}</li>`;
}

export interface GroupView { group: Group; linked: { name: string; origin: string }[]; board?: string; recorded: boolean; origin: string; subjects: Subjects; lang: Lang }
function footer({ linked, board, lang }: GroupView) {
  const say = pick(lang);
  return `<footer>${linked.length ? `<p>${say("Partner groups", "つながっている勉強会")}: ${linked.map((l) => `<a href="${escape(inLang(`${l.origin}/`, lang))}">${escape(l.name)}</a>`).join(", ")}</p>` : ""}${board ? `<p><a href="${escape(inLang(`${board}/`, lang))}">${say("Find another study group", "ほかの勉強会を探す")}</a></p>` : ""}</footer>`;
}

export function groupPage(view: GroupView, coming: EventFacts[], past: EventFacts[]) {
  const { group, lang, origin } = view, say = pick(lang);
  return shell({
    lang, kind: "group", tone: toneOf(group.id), script: "group", title: group.name, description: group.description, canonical: `${origin}/`, page: { lang, group: { id: group.id, name: group.name }, partners: view.linked, recorded: view.recorded },
    body: `${groupBar(group, lang)}
<main class="wide"><div class="hero"><h1>${escape(group.name)}</h1>${group.demo ? `<p>${say("A fictional group for this demo.", "デモ用の架空の勉強会です。")}</p>` : ""}</div>
<div class="split"><div>
<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2>${prose(group.description)}</section>
<section><h2>${say("Coming sessions", "これからの回")}</h2>${coming.length ? `<ul class="sessions">${coming.map((e) => eventRow(e, view)).join("")}</ul>` : `<p>${say("No session is planned yet.", "予定されている回はありません。")}</p>`}</section>
${past.length ? `<section><h2>${say("Past sessions", "これまでの回")}</h2><ul class="sessions past">${past.map((e) => eventRow(e, view, true)).join("")}</ul></section>` : ""}</div>
${assistant(lang, say(`Ask ${group.name}`, `${group.name}に聞く`), say("Dates, seats, what each session covered, and applying.", "日時、残席、各回で扱った話題、申し込みについて答えます。"))}
</div></main>${footer(view)}`,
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
    lang, kind: "group", tone: toneOf(group.id), script: "group", title: `${event.title} · ${group.name}`, description: event.description, canonical: url,
    page: { lang, group: { id: group.id, name: group.name }, partners: view.linked, recorded: view.recorded, event: facts, over: event.ends_ms <= now },
    head: `<script type="application/ld+json">${data(ld)}</script>`,
    body: `${groupBar(group, lang)}
<main class="wide"><div class="hero session-head"><p><a href="/">${say("All sessions", "回の一覧")}</a></p>${day(event.starts_at, lang, group.timeZone)}<h1>${escape(event.title)}</h1></div>
<div class="split"><div>
<div id="apply"></div>
${event.description ? `<section class="organizer"><h2>${say("From the organizer", "主催の説明")}</h2>${prose(event.description)}</section>` : ""}
<section id="minutes" hidden><h2>${say("Minutes", "議事録")}</h2><div></div></section>
<section><h2>${say("Details", "詳細")}</h2><dl class="facts">${factRows(facts, subjects, lang).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section></div>
${assistant(lang, say(`Ask ${group.name}`, `${group.name}に聞く`), say("Dates, seats, what each session covered, and applying.", "日時、残席、各回で扱った話題、申し込みについて答えます。"))}
</div></main>${footer(view)}`,
  });
}

