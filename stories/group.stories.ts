import { eventPage, groupPage } from "../packages/ontogather/server/pages.ts";
import { toneOf } from "../shared/tone.ts";
import { devLoginPage, pick, simplePage, type Lang } from "../shared/server/pages.ts";
import type { EventRecord } from "../shared/server/records.ts";
import { BOARD, circle, coming, draft, facts, max, now, past, running, site, today, view, vocabulary } from "./data.ts";
import { page, Refusal, type Page } from "./frame.ts";

export default { title: "Gathering/Pages" };

export const Home = page((lang) => ({ html: groupPage(view(lang, { ask: `${BOARD}/ask/${circle.id}/` }), coming.map(facts), past.map(facts)), ...site(), key: true }));
export const HomeWithoutChat = page((lang) => ({ html: groupPage(view(lang, { group: { ...circle, noChat: true }, ask: `${BOARD}/ask/${circle.id}/` }), coming.map(facts), past.map(facts)), ...site() }));
export const HomeWithoutSessions = page((lang) => ({ html: groupPage(view(lang, { board: undefined }), [], []), ...site({ user: { name: "Olivia Organizer" }, organizer: true }) }));

const nobody = { open_members: false, presenters: 0, open_places: 0, talks: [], members: [] };
const session = (event: EventRecord, me?: object, api: (lang: Lang) => object = () => ({})) => (lang: Lang): Page => {
  const { api: common, files } = site(me);
  return { html: eventPage(view(lang), event, facts(event), now), files, key: true, api: { ...common, [`/api/events/${event.id}/people`]: nobody, "/api/facts": { ok: true, today, total: 1, sessions: [facts(event)] }, ...api(lang) } };
};
export const Session = page(session(coming[0]));
export const SessionSignedIn = page(session(coming[0], { user: max, applied: [] }));
export const SessionConfirming = page(session(coming[0], { user: max, applied: [] }), "#apply button");
export const SessionApplied = page(session(coming[0], { user: max, applied: [coming[0].id], member: true }));
const talks = (lang: Lang) => ({ [`/api/events/${coming[0].id}/people`]: { ...nobody, open_members: true, presenters: 2, open_places: 1, talks: [{ name: "Nina Newcomer", talk: lang === "ja" ? "型推論の小さな例を3つ" : "Three small examples of inference" }], members: [{ name: max.name, comment: lang === "ja" ? "楽しみにしています" : "Looking forward to it" }], mine: { invited: false, removed: false } } });
export const SessionWithPresenters = page(session(coming[0], { user: max, applied: [] }, talks));
export const SessionChoosingRole = page(session(coming[0], { user: max, applied: [] }, talks), "#apply button");
export const SessionWaiting = page(session(coming[1], { user: max, applied: [coming[1].id], waiting: { [coming[1].id]: 2 } }));
export const SessionFull = page(session(coming[1], { user: max, applied: [] }));
export const SessionRunning = page(session(running, { user: max, applied: [running.id], member: true }));
const { deadline: _, capacity: __, level: ___, requires: ____, ...bare } = coming[0];
export const SessionWithGaps = page(session(bare, { user: max, applied: [] }));
export const SessionWithMinutes = page(session(past[1], { user: max, applied: [past[1].id], member: true }, (lang) => ({
  [`/api/events/${past[1].id}/minutes`]: { title: past[1].title, minutes: { ...draft, topics: draft.topics.flatMap((t) => (t.subject ? [{ id: t.subject, name: vocabulary.label(t.subject, lang), quote: t.quote }] : [])) } },
})));

const manage = (more: (lang: Lang) => object = () => ({})) => (lang: Lang): Page => {
  const events = [...coming].reverse().concat(past);
  return {
    html: simplePage({ lang, kind: "group", brand: circle.name, tone: toneOf(circle.id), title: pick(lang)("Manage", "管理"), script: "manage", page: { lang, view: "group", recorded: true, board: BOARD }, body: `<div id="app"></div>` }),
    api: {
      "/api/me": { user: { name: "Olivia Organizer" }, organizer: true },
      "/api/manage": { group: circle, listing: { ok: true, text: "" }, ask: `${BOARD}/ask/${circle.id}/`, events, minutes: [draft, { ...draft, event: past[0].id, status: "confirmed", topics: [{ words: "Generics", subject: "generics" }] }], notices: [], requests: [], applications: [{ event: coming[0].id, name: max.name, at: today }], now, summarize: true, ...more(lang) },
      "/api/manage/suggest": { subjects: ["typescript", "type-guards"].map((id) => vocabulary.view(id, lang)) },
    },
  };
};
export const Manage = page(manage());
export const ManageWithNotices = page(manage((lang) => ({
  listing: { ok: false, text: pick(lang)("The site answered 502.", "サイトの応答は 502 でした。") }, notices: [{ id: "n1", group: circle.id, event: coming[0].id, text: pick(lang)("The meeting server does not answer, so nobody can join yet.", "会議サーバーが応答しないので、まだ誰も入れません。"), at: today }],
  requests: [{ id: "r1", name: "Template literal types", added: false }, { id: "r2", name: "Decorators", added: true }],
})));
export const ManageDeletingASession = page(manage(), "article details:last-of-type > summary");
export const ManageDeleting = page(manage(), "details:last-of-type > summary");
export const ManageChangingASession = page(manage(), "article button.secondary");

const create = (base?: string) => (lang: Lang): Page => ({
  html: simplePage({ lang, title: pick(lang)("Run a gathering", "コミュニティを開く"), script: "manage", page: { lang, view: "new", board: BOARD, ...(base ? { base, offers: { ai: true, rooms: true } } : { offers: { ai: false, rooms: false } }) }, body: `<div id="app"></div>` }),
  api: { "/api/me": { user: { name: "Olivia Organizer" }, groups: base ? [{ name: circle.name, url: "#" }] : [] }, "/api/groups": { url: "#" }, "/api/suggest": { subjects: [vocabulary.view("typescript", lang)] },
    "/api/draft": { name: "Zig Mornings", address: "zig-mornings", description: "We read Zig code together.", languages: ["en"], subjects: ["programming"], proposals: [{ names: { en: "Zig", ja: "Zig言語" }, alt: { en: ["ziglang"], ja: ["ジグ"] }, broader: ["programming"] }] } },
});
export const SetUp = page(create());
export const SetUpAmongMany = page(create("groups.example.com"));
export const SetUpDraftedByAI = page(create("groups.example.com"), ".draft button");
export const SetUpWithoutAI = page(create("groups.example.com"), ".ways label:last-of-type input");

/** A refusal here carries only its code: the page has its own words for each. */
const meet = (answer?: unknown, recorded = true) => (lang: Lang): Page => ({
  html: simplePage({ lang, kind: "group", brand: circle.name, tone: toneOf(circle.id), title: running.title, script: "meet", page: { lang, recorded, event: running }, body: `<p><a href="/events/${running.id}">${pick(lang)("Back to the session", "回のページへ")}</a></p><div id="app"></div>` }),
  api: { "/api/me": { user: max }, [`/api/events/${running.id}/meeting`]: answer },
});
export const MeetingLobby = page(meet());
export const MeetingLobbyNotRecorded = page(meet(undefined, false));
export const MeetingServerStarting = page(meet({ state: "preparing" }), "#join");
export const MeetingElsewhere = page(meet({ state: "elsewhere", url: "https://meet.example.com/ts-circle" }, false), "#join");
export const MeetingStandIn = page(meet({ state: "ready", demo: true }), "#join");
export const MeetingNotApplied = page(meet(new Refusal(403, { code: "not_applied" })), "#join");
export const MeetingNotSignedIn = page(meet(new Refusal(401, { code: "sign_in" })), "#join");

export const DemoSignIn = page((lang) => ({ html: devLoginPage(lang, [{ email: "max@example.com", name: max.name, role: { en: "has applied before", ja: "申し込んだことがある人" } }, { email: "nina@example.com", name: "Nina Newcomer", role: { en: "has not applied yet", ja: "まだ申し込んでいない人" } }], { next: "/" }) }));
