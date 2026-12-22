import type { EventRecord, Group } from "../../../shared/server/records.ts";
import { assistant, data, escape, pick, shell, type Lang } from "../../../shared/server/pages.ts";
import type { EventFacts } from "../../../shared/types.ts";
import type { Subjects } from "../../../shared/vocab.ts";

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

export interface GroupView { group: Group; linked: { name: string; origin: string }[]; board?: string; recorded: boolean; origin: string; subjects: Subjects; lang: Lang }
function footer({ linked, board, lang }: GroupView) {
  const say = pick(lang);
  return `<footer>${linked.length ? `<p>${say("Partner groups", "つながっている勉強会")}: ${linked.map((l) => `<a href="${escape(l.origin)}/">${escape(l.name)}</a>`).join(", ")}</p>` : ""}${board ? `<p><a href="${escape(board)}/">${say("Find another study group", "ほかの勉強会を探す")}</a></p>` : ""}</footer>`;
}

export function groupPage(view: GroupView, coming: EventFacts[], past: EventFacts[]) {
  const { group, subjects, lang, origin } = view, say = pick(lang);
  return shell({
    lang, kind: "group", script: "group", title: group.name, description: group.description, canonical: `${origin}/`, page: { lang, group: { id: group.id, name: group.name }, partners: view.linked, recorded: view.recorded },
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
    page: { lang, group: { id: group.id, name: group.name }, partners: view.linked, recorded: view.recorded, event: facts, over: event.ends_ms <= now },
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

