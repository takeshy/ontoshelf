import { isMoment } from "../../../shared/facts.ts";
import { judgeApplication, judgeMatch, onlyFull, refusal, type Judgement } from "../../../shared/judge.ts";
import { LEVELS, type EventFacts, type Level, type MatchRequest } from "../../../shared/types.ts";
import { Subjects } from "../../../shared/vocab.ts";
import { confirmDialog, mount, whenAnswered, type Actions, type Review } from "../../../shared/web/assistant.ts";
import { ApiError, api, el, lang, loadSubjects, framed, localTimes, me, page, say, showAccount, signInFramed, signInLink, signInUrl, when, type Me } from "../../../shared/web/common.ts";
import { applicationOptions, compareApplications } from "./application-options.ts";
import { onDeviceGroup } from "./on-device-group.ts";
import { FACTS_INPUT, getFacts, type FactsInput } from "./facts.ts";
import { conditionName, diagramButton } from "../../../shared/web/judgement.ts";

const vocabulary = loadSubjects().then((data) => new Subjects(data));
let who: Promise<Me> = me();

const RECORDED = page.recorded ? say("The meeting is recorded, sound only, and the recording becomes the minutes.", "この会議は録音（音声のみ）され、議事録になります。") : "";

/** Facts read on this page before, so the confirmation can open at once. The server decides in the end. */
const seen = new Map<string, EventFacts>(page.event ? [[page.event.event_id, page.event]] : []);
async function read(input: FactsInput) {
  const answer = await getFacts(input);
  for (const facts of answer.sessions || []) seen.set(facts.event_id, facts);
  return answer;
}
async function one(id: string): Promise<EventFacts | string> {
  const answer = await read({ event_id: id });
  return answer.sessions?.[0] || answer.reason || "There is no such session.";
}
/** Nobody knows whether a visitor who is not signed in applied before. */
const duplicateOf = async (id: string) => { const m = await who; return m.user ? !!m.applied?.includes(id) : undefined; };

const forModel = ({ cover_url: _, ...facts }: EventFacts, subjects: Subjects) => ({
  ...facts, when: when(facts.starts_at, facts.ends_at), ...(facts.deadline ? { apply_by: when(facts.deadline) } : {}),
  ...(facts.capacity === undefined ? {} : { seats_left: Math.max(0, facts.capacity - (facts.registered || 0)) }),
  subjects: facts.subjects?.map((s) => subjects.label(s, lang)), covered_topics: facts.covered_topics?.map((s) => subjects.label(s, lang)),
});
const verdict = (judgement: Judgement, facts: EventFacts) => ({
  ok: true, status: judgement.status, session: facts.title, source: facts.source,
  not_met: judgement.conditions.filter((c) => c.status === "refuted").map((c) => ({ condition: c.key, items: c.items })),
  missing: judgement.missing.map((m) => (m.condition === "duplicate" ? { condition: "duplicate", message: "Sign in on this site to know whether you applied before." } : { condition: m.condition, item: m.item })),
  explanation: judgement.explanation.slice(0, 1500), session_explanation: judgement.eventExplanation?.slice(0, 1000),
});

interface People { open_members: boolean; presenters: number; open_places: number; talks: { talk: string; name?: string; comment?: string }[]; members: { name: string; comment?: string }[]; mine?: { talk?: string; comment?: string; invited: boolean; removed: boolean } }
/** Whether the visitor was told that the list of people is public, by session. */
const told = new Map<string, boolean>();
async function peopleOf(id: string): Promise<People> {
  const people = await api(`/api/events/${encodeURIComponent(id)}/people`) as People;
  told.set(id, people.open_members);
  return people;
}

async function reviewApplication(action: string, args: Record<string, unknown>): Promise<Review> {
  if (action !== "apply_to_event") throw new Error("This action cannot be confirmed here.");
  const id = String(args.event_id), facts = seen.get(id) || (await one(id));
  if (typeof facts === "string") throw new Error(facts);
  const m = await who, judgement = judgeApplication(facts, m.user ? !!m.applied?.includes(id) : undefined, { lang });
  const wait = onlyFull(judgement);
  if (judgement.status === "refuted" && !wait) throw new Error(`Not possible: ${judgement.conditions.filter((c) => c.status === "refuted").map((c) => conditionName(c.key)).join(", ")}. ${judgement.explanation.slice(0, 600)}`);
  const { open_members } = await peopleOf(id), review = applyReview(facts, m.user?.name, wait, m.mail);
  return open_members ? { ...review, sentence: `${review.sentence} ${say("The list of people is public: your name appears on the session's page.", "参加者の一覧は公開です。あなたの名前が回のページに載ります。")}` } : review;
}
const applyReview = (facts: EventFacts, name?: string, wait = false, mail = false): Review => ({
  title: wait ? say("Join the waiting list?", "キャンセル待ちに申し込みますか？") : say("Apply to this session?", "この回に申し込みますか？"),
  sentence: `${wait ? say("The session is full. When a seat becomes free, the first in line gets it at once.", "満席です。席が空くと、先に並んだ人から自動で申し込みが確定します。") + (mail ? say(" We tell you by mail when you get a seat.", "席が取れたら、メールでお知らせします。") : say(" We send no message.", "お知らせは送りません。")) : ""} ${say("You can cancel it here until the session starts.", "開始までは、ここで取り消せます。")} ${RECORDED}`.trim(),
  confirm: name ? (wait ? say("Join the waiting list", "キャンセル待ちに申し込む") : say("Apply", "申し込む")) : say("Sign in to apply", "ログインして申し込む"),
  details: [[say("Session", "回"), `${facts.title || ""} (${facts.event_id})`.trim()], [say("When", "日時"), when(facts.starts_at, facts.ends_at)], [say("Applying as", "申し込む人"), name || say("You sign in on this site first", "先にこのサイトでログインします")]],
});

async function reviewCancelling(id: string): Promise<Review> {
  const facts = seen.get(id) || (await one(id)), m = await who;
  if (typeof facts === "string") throw new Error(facts);
  if (m.user && !m.applied?.includes(id)) throw new Error(`Not possible: ${say("You have not applied to this session.", "この回には申し込んでいません。")}`);
  if (Date.parse(facts.starts_at!) <= Date.now()) throw new Error(`Not possible: ${say("This session has started.", "この回は、もう始まっています。")}`);
  if (m.waiting?.[id]) return {
    title: say("Leave the waiting list?", "キャンセル待ちをやめますか？"), sentence: say("You lose your place in line.", "いまの順番はなくなります。"), confirm: say("Leave the waiting list", "キャンセル待ちをやめる"), decline: say("Stay", "やめない"),
    details: [[say("Session", "回"), facts.title || id], [say("When", "日時"), when(facts.starts_at, facts.ends_at)]],
  };
  const again = refusal(judgeApplication(facts, false, { lang }), lang), closed = !!facts.deadline && Date.parse(facts.deadline) <= Date.now();
  return {
    title: say("Cancel this application?", "この申し込みを取り消しますか？"),
    sentence: [say("Your seat goes to the next person.", "あなたの席は、ほかの人のものになります。"),
      closed ? say("The deadline has passed, so you cannot apply again.", "締め切りを過ぎているので、申し込み直せません。") : again ? say("You may not get a seat again.", "申し込み直しても、席が取れないことがあります。") : "",
      m.applied?.length === 1 && !m.organizer ? say("It is your only application here, so you can no longer read minutes that are for members.", "このコミュニティで申し込んだ回はこれだけなので、会員だけの議事録も読めなくなります。") : ""].filter(Boolean).join(lang === "ja" ? "" : " "),
    confirm: m.user ? say("Cancel the application", "申し込みを取り消す") : say("Sign in to cancel", "ログインして取り消す"), decline: say("Keep it", "取り消さない"),
    details: [[say("Session", "回"), facts.title || id], [say("When", "日時"), when(facts.starts_at, facts.ends_at)], ...(m.user ? [[say("Applied as", "申し込んだ人"), m.user.name] as [string, string]] : [])],
  };
}

function goSignIn(id: string) {
  whenAnswered(() => setTimeout(() => (framed ? signInFramed(`/events/${id}`) : location.assign(signInUrl(`/events/${encodeURIComponent(id)}`))), 1500));
}
async function cancel(id: string) {
  if (!(await who).user) { goSignIn(id); return { ok: false, sign_in: true, reason: "Nothing was cancelled yet. The sign-in page opens now. After that, the visitor can cancel on the session's page." }; }
  try { await api(`/api/events/${encodeURIComponent(id)}/cancel`, {}); }
  catch (error) { if (error instanceof ApiError && error.status < 500) return { ok: false, reason: error.message }; throw error; }
  seen.delete(id); who = me();
  void showApply();
  return { ok: true, note: say("The application is cancelled.", "申し込みを取り消しました。"), event_id: id };
}

/** The visitor's own words, and the choice between presenting and just taking part. */
function joinForm(people: People, wait: boolean, canPresent: boolean, only?: "presenter") {
  const start = !!only || !!people.mine?.invited;
  const role = (value: string, text: string, checked: boolean) => el("label", {}, el("input", { type: "radio", name: "role", value, checked, onchange: () => show() }), ` ${text}`);
  const roles = el("div", { className: "field roles" }, role("presenter", people.mine?.invited ? say("As a presenter (the organizer named you)", "発表者として参加（主催から指定されています）") : say(`As a presenter (${people.open_places} open)`, `発表者として参加（空き${people.open_places}）`), start),
    role("attend", wait ? say("Just take part (full: waiting list)", "通常参加（満席のため、キャンセル待ち）") : say("Just take part", "通常参加"), !start));
  const talk = el("textarea", { rows: 4, maxLength: 1000 }), comment = el("input", { type: "text", maxLength: 140 });
  const talkField = el("label", { className: "field" }, el("span", {}, say("What you will talk about", "発表の内容")), talk, el("small", {}, people.open_members ? say("Required. Everyone can read it on this page, with your name.", "必須です。あなたの名前と一緒に、このページで公開されます。") : say("Required. Everyone can read it on this page, without your name.", "必須です。このページで公開されます。名前は出ません。")));
  const presenting = () => canPresent && (!!only || roles.querySelector<HTMLInputElement>("input")!.checked);
  const show = () => { talkField.hidden = !presenting(); talk.required = presenting(); };
  show();
  return { box: el("div", {}, canPresent && !only ? roles : "", talkField, el("label", { className: "field" }, el("span", {}, say("A few words (optional)", "ひとこと（任意）")), comment,
    el("small", {}, people.open_members ? say("The list of people is public: your name and these words appear on this page.", "参加者の一覧は公開です。名前とひとことが、このページに載ります。") : say("Only the organizer sees your name and these words.", "名前とひとことは、主催だけに見えます。")))),
    canPresent, read: () => ({ comment: comment.value, ...(presenting() ? { presenter: true, talk: talk.value } : {}) }) };
}

async function apply(id: string, given: object = {}) {
  if (!(await who).user) {
    goSignIn(id);
    return { ok: false, sign_in: true, reason: "Nothing was applied yet. The sign-in page opens now. After that, the visitor can apply on the session's page." };
  }
  const known = seen.get(id), wait = !!known && onlyFull(judgeApplication(known, false, { lang }));
  let place: number | undefined;
  try {
    place = (await api(`/api/events/${encodeURIComponent(id)}/apply`, { wait, shown: told.get(id) === true, ...given })).waiting;
  } catch (error) {
    // Any answer from the server is a refusal. No answer means nobody knows, so that is thrown.
    if (error instanceof ApiError && error.status < 500) { if (error.code === "full") await one(id); return { ok: false, reason: error.message, explanation: error.body.explanation }; }
    throw error;
  }
  who = me();
  void showApply();
  return place ? { ok: true, waiting_list: true, place_in_line: place, note: say("The session is full. The visitor is on the waiting list, and has no seat yet.", "満席なので、キャンセル待ちに入りました。席はまだありません。"), event_id: id }
    : { ok: true, note: say("The application is done.", "申し込みが完了しました。"), event_id: id };
}

export function registerActions(actions: Actions) {
  const id = { type: "string", maxLength: 64, description: "The session's id from website_get_event_facts." };
  actions.register({
    name: "get_event_facts", effect: "read", availability: "local-only", inputSchema: FACTS_INPUT,
    description: "Read the registered facts of this gathering's sessions: id, title, time, seats (or only whether it is full), deadline, level, things to bring, subjects, language, format, covered topics and source link. A missing field was not registered. Changes nothing.",
    execute: async (input: FactsInput) => {
      // A bare lookup is about this page. Explicit searches still span the gathering.
      const query = page.event && !input.event_id && !input.topic && input.past === undefined ? { event_id: page.event.event_id } : input;
      const [answer, subjects] = await Promise.all([read(query), vocabulary]);
      return { ...answer, sessions: answer.sessions?.map((f) => forModel(f, subjects)) };
    },
  });
  actions.register({
    name: "check_application", effect: "read", availability: "local-only",
    description: "Check this visitor’s options for a regular seat and any waiting list or presenter places the session offers. The top-level status refers to a regular seat. Changes nothing.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: async ({ event_id }: { event_id: string }) => {
      const facts = await one(event_id);
      if (typeof facts === "string") return { ok: false, reason: facts };
      const [applied, people] = await Promise.all([duplicateOf(event_id), peopleOf(event_id)]);
      const { judgement, options } = applicationOptions(facts, applied, people);
      return { ...verdict(judgement, facts), options, ...(judgement.waiting === "entailed" ? { waiting_list: true } : {}) };
    },
  });
  actions.register({
    name: "check_match", effect: "read", availability: "local-only",
    description: "Check by the site's rules whether a session suits what the visitor said. Pass only what they said. Things to bring count as had or not had only when they said so. Changes nothing.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["event_id"],
      properties: {
        event_id: id,
        subject: { type: "string", maxLength: 80, description: "Subject they want." }, language: { type: "string", maxLength: 12, description: "Language code they want." },
        level: { type: "string", enum: [...LEVELS], description: "Their level." },
        has: { type: "array", maxItems: 20, items: { type: "string", maxLength: 60 }, description: "Things to bring that they said they have, named as in the facts." },
        lacks: { type: "array", maxItems: 20, items: { type: "string", maxLength: 60 }, description: "Things to bring that they said they do not have." },
        busy: { type: "array", maxItems: 20, items: { type: "object", additionalProperties: false, required: ["start", "end"], properties: { start: { type: "string", maxLength: 32 }, end: { type: "string", maxLength: 32 } } }, description: "Their own plans, ISO 8601 with an offset. [] when they said they are free." },
      },
    },
    execute: async (input: { event_id: string; subject?: string; language?: string; level?: Level; has?: string[]; lacks?: string[]; busy?: { start: string; end: string }[] }) => {
      const [facts, subjects] = await Promise.all([one(input.event_id), vocabulary]);
      if (typeof facts === "string") return { ok: false, reason: facts };
      const { event_id: _, subject, ...rest } = input;
      const request: MatchRequest = rest;
      if (request.busy?.some((b) => !isMoment(b.start) || !isMoment(b.end))) return { ok: false, reason: "Give plans as ISO 8601 with an offset." };
      if (request.language) request.language = request.language.toLowerCase();
      if (subject) {
        request.subject = subjects.current(subject) || subjects.lookup(subject, lang).id;
        if (!request.subject) return { ok: false, reason: "That is not one subject.", choices: subjects.lookup(subject, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name })) };
      }
      return verdict(judgeMatch(facts, request, subjects.data, { lang }), facts);
    },
  });
  actions.register({
    name: "get_minutes", effect: "read", availability: "local-only",
    description: "Read the minutes of one past session: summary, topics with the words that show them, and the start of the transcript. Others get the summary alone, and only if the organizer opened it to everyone. Changes nothing.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: async ({ event_id }: { event_id: string }) => {
      try {
        const answer = await api(`/api/events/${encodeURIComponent(event_id)}/minutes`);
        if (!answer.minutes) return { ok: false, reason: say("The organizer has not published minutes for this session.", "この回の議事録は、まだ公開されていません。") };
        return { ok: true, session: answer.title, source: answer.source, summary: answer.minutes.summary, topics: answer.minutes.topics, ...(answer.minutes.summary_only ? { note: "This visitor may read the summary only." } : { transcript: answer.minutes.transcript.slice(0, 120) }) };
      } catch (error) { if (error instanceof ApiError) return { ok: false, reason: error.message }; throw error; }
    },
  });
  actions.register({
    name: "get_participation", effect: "read", availability: "local-only",
    description: "Read who takes part. With event_id: how many have applied to that session, its presenters' talks and open places, and whether this visitor applied or waits, with their place in line. Without it: every session of this gathering that this visitor applied to. It names nobody else. Changes nothing.",
    inputSchema: { type: "object", additionalProperties: false, properties: { event_id: id } },
    execute: ({ event_id }: { event_id?: string }) => participation(event_id),
  });
  actions.register({
    name: "apply_to_event", effect: "irreversible", availability: "local-only",
    description: "Apply for the signed-in visitor to one session. The browser asks them to confirm first. For a full session with a waiting list it joins the list instead, and the result says waiting_list. Returns ok true once it is done, or the site's reason.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: ({ event_id }: { event_id: string }) => apply(event_id),
  });
}

/** What the page knows about taking part. Other people's names stay on the page: they agreed to that, not to being sent to someone's AI. */
async function participation(id?: string) {
  const m = await who, mine = (event: string) => (!m.user ? "unknown until they sign in" : m.waiting?.[event] ? "waiting" : m.applied?.includes(event) ? "applied" : "not_applied");
  const about = (facts: EventFacts) => ({ event_id: facts.event_id, session: facts.title, when: when(facts.starts_at, facts.ends_at), over: Date.parse(facts.ends_at || "") <= Date.now(), source: facts.source, visitor: mine(facts.event_id), ...(m.waiting?.[facts.event_id] ? { place_in_line: m.waiting[facts.event_id] } : {}) });
  if (!id) {
    if (!m.user) return { ok: false, reason: say("Sign in on this site to see the sessions you applied to.", "申し込んだ回は、このサイトにログインすると分かります。") };
    const all = (await Promise.all((m.applied || []).slice(-20).map(one))).filter((f) => typeof f !== "string");
    return { ok: true, sessions: all.sort((a, b) => (b.starts_at || "").localeCompare(a.starts_at || "")).map(about) };
  }
  const facts = await one(id);
  if (typeof facts === "string") return { ok: false, reason: facts };
  const people = await peopleOf(id);
  return {
    ok: true, ...about(facts), ...(facts.capacity === undefined ? { ...(facts.full === undefined ? {} : { full: facts.full }), count: "The organizer does not share the number." } : { applied: facts.registered || 0, seats: facts.capacity }),
    ...(people.presenters ? { presenter_places_open: people.open_places, talks: people.talks.map((t) => t.talk.slice(0, 300)) } : {}),
    list_of_people: people.open_members ? "On the session's page, for those who agreed to it." : "Not public.",
  };
}

function cancelButton(facts: EventFacts, text = say("Cancel the application", "申し込みを取り消す")) {
  const message = el("p", { role: "alert" });
  return el("div", {}, el("button", { type: "button", className: "secondary", onclick: async () => {
    message.textContent = "";
    try {
      if (!(await confirmDialog(await reviewCancelling(facts.event_id)))) return;
      const result = await cancel(facts.event_id); if (!result.ok) message.textContent = String(result.reason);
    } catch { message.textContent = say("We do not know whether it was cancelled. Reload the page to see.", "取り消せたかどうか分かりません。ページを読み込み直して確かめてください。"); }
  } }, text), message);
}

/** The page's own way to apply, for visitors who use no assistant. */
async function showApply() {
  const box = document.getElementById("apply");
  if (!box || !page.event) return;
  const [facts, m, people] = await Promise.all([one(page.event.event_id), who, peopleOf(page.event.event_id)]);
  if (typeof facts === "string") return;
  showPeople(people);
  const applied = !!m.applied?.includes(facts.event_id), start = Date.parse(facts.starts_at!), end = Date.parse(facts.ends_at!), now = Date.now();
  const join = el("a", { className: "button", href: `/meet/${facts.event_id}`, ...(framed ? { target: "_blank" } : {}) }, say("Join the meeting", "会議に入る"));
  if (page.over) { box.replaceChildren(el("p", {}, say("This session is over.", "この回は終わりました。"))); return; }
  const comparison = applicationOptions(facts, m.user ? applied : undefined, people, now, true);
  const { judgement } = comparison, canPresent = judgement.presenter === "entailed";
  const choices = compareApplications(comparison);
  /** Opens the form and applies. */
  const joining = (wait: boolean, only?: "presenter") => async () => {
    const form = joinForm(people, wait, canPresent, only), review = applyReview(facts, m.user!.name, wait && !form.canPresent);
    if (!(await confirmDialog({ ...review, ...(only ? { title: say("Take part as a presenter?", "発表者として参加しますか？") } : {}), fields: form.box }))) return;
    let problem = "";
    try { const result = await apply(facts.event_id, form.read()); if (!result.ok) problem = String(result.reason); }
    catch { problem = say("We do not know whether it went through. Reload the page to see.", "申し込めたかどうか分かりません。ページを読み込み直して確かめてください。"); }
    if (problem) { await showApply().catch(() => {}); box.append(el("p", { role: "alert" }, problem)); }
  };
  const present = canPresent && m.user ? el("p", {}, people.mine?.invited ? say("The organizer named you as a presenter. Write what you will talk about to confirm. ", "主催から発表者に指定されています。発表の内容を書いて確定してください。") : say("There is an open place for a presenter. ", "発表者の枠が空いています。"), el("button", { type: "button", className: "secondary", onclick: joining(false, "presenter") }, say("Take part as a presenter", "発表者として参加する"))) : "";
  const place = m.waiting?.[facts.event_id];
  if (place) {
    box.replaceChildren(el("p", { className: "verdict" }, say("You are on the waiting list", "キャンセル待ちです")),
      ...(now < start ? [el("p", {}, say(`You are number ${place} in line. When a seat becomes free, the first in line gets it at once.`, `いま${place}番目です。席が空くと、先に並んだ人から自動で申し込みが確定します。`)),
        el("p", { className: "note" }, m.mailed?.includes(facts.event_id) ? say("We tell you by mail when you get a seat.", "席が取れたら、メールでお知らせします。") : say("We send no message, so please look here again before the session starts.", "お知らせは送らないので、始まる前にもう一度このページを確かめてください。")), present, cancelButton(facts, say("Leave the waiting list", "キャンセル待ちをやめる"))]
        : [el("p", {}, say("No seat became free.", "席は空きませんでした。"))]));
    box.append(choices);
    return;
  }
  if (applied || m.organizer) {
    const open = now >= start && now < end;
    box.replaceChildren(el("p", { className: "verdict" }, people.mine?.talk ? say("You take part as a presenter", "発表者として申し込み済みです") : applied ? say("You have applied", "申し込み済みです") : say("You run this gathering", "あなたが主催のコミュニティです")),
      el("p", {}, open ? say("The meeting is open.", "会議が開いています。") : say(`Open this page again at ${when(facts.starts_at)}. The button to join appears here.`, `${when(facts.starts_at)}になったら、このページを開いてください。ここに「会議に入る」ボタンが出ます。`), !open && applied ? (m.mailed?.includes(facts.event_id) ? say(" We tell you by mail if the time changes. We send no reminder, so please note the time.", "日時が変わったときは、メールでお知らせします。開始前のお知らせは送らないので、日時を控えておいてください。") : say(" We send no reminder, so please note the time.", "お知らせのメールは送らないので、日時を控えておいてください。")) : ""), open ? join : "", applied ? present : "", applied && now < start ? cancelButton(facts) : "");
    if (applied) box.append(choices);
    // Someone who waits on this page sees the button when it is time.
    if (now < start && start - now < 12 * 3600_000) setTimeout(() => void showApply(), start - now + 1000);
    return;
  }
  const wait = onlyFull(judgement), blocked = wait ? "" : refusal(judgement, lang);
  const signIn = () => el("div", {}, signInLink(say("Sign in to apply", "ログインして申し込む"), "button"),
    el("p", { className: "note" }, say("You sign in with a Google account, and come back to this page.", "Googleアカウントでログインすると、このページに戻ります。")));
  const places = !people.mine?.invited && people.open_places && judgement.presenter !== "refuted" && judgement.conditions.some(c => c.key === "deadline" && c.status === "entailed")
    ? el("p", {}, say(`Presenters wanted: ${people.open_places} open.`, `発表者を募集しています（空き${people.open_places}）。`)) : "";
  box.replaceChildren(
    people.mine?.removed ? el("p", { role: "status" }, say("The organizer cancelled your application.", "主催が、あなたの申し込みを取り消しました。")) : "",
    wait ? el("p", {}, say("This session is full. The waiting list is open.", "満席です。キャンセル待ちを受け付けています。")) : "",
    places,
    canPresent && people.mine?.invited && !blocked ? el("p", {}, say("The organizer named you as a presenter. Apply here and write what you will talk about.", "主催から発表者に指定されています。下のボタンから、発表の内容を書いて申し込んでください。")) : "",
    blocked ? el("div", {}, el("p", {}, blocked), !m.user && judgement.presenter === "unknown" ? signIn() : present)
      : !m.user ? signIn()
      : el("button", { type: "button", onclick: joining(wait) }, wait && !canPresent ? say("Join the waiting list", "キャンセル待ちに申し込む") : say("Apply", "申し込む")),
    RECORDED && (!blocked || canPresent) ? el("p", { className: "note" }, RECORDED) : "", choices);
  box.append(diagramButton(judgement, facts.title || facts.event_id, m.user || blocked ? undefined : () => signInLink(say("Sign in to apply", "ログインして申し込む"), "button")));
}

/** The presentations, and the people who take part if the list is public. */
function showPeople({ open_members, talks, members }: People) {
  const fill = (id: string, items: HTMLElement[]) => { const section = document.getElementById(id); if (!section) return; section.hidden = !items.length; section.querySelector("div")!.replaceChildren(el("ul", {}, ...items)); };
  fill("talks", talks.map((t) => el("li", {}, t.name ? el("strong", {}, t.name) : "", el("p", { className: "summary" }, t.talk), t.comment ? el("p", { className: "note" }, t.comment) : "")));
  fill("members", open_members ? members.map((m) => el("li", {}, m.name, m.comment ? el("span", { className: "note" }, ` ${m.comment}`) : "")) : []);
}

async function showMinutes() {
  const section = document.getElementById("minutes");
  if (!section || Date.parse(page.event.starts_at) > Date.now() || !(await who).member) return;
  const { minutes } = await api(`/api/events/${page.event.event_id}/minutes`);
  if (!minutes) return;
  section.hidden = false;
  section.querySelector("div")!.replaceChildren(minutes.summary ? el("p", { className: "summary" }, minutes.summary) : "",
    el("ul", {}, ...minutes.topics.map((t: { name: string; quote?: string }) => el("li", {}, el("strong", {}, t.name), t.quote ? ` “${t.quote}”` : ""))),
    minutes.transcript.length ? el("details", {}, el("summary", {}, say("Full minutes", "議事録の全文")), ...minutes.transcript.map((l: { at?: string; speaker?: string; text: string }) => el("p", {}, el("small", {}, [l.at, l.speaker].filter(Boolean).join(" ")), " ", l.text))) : "");
}

if (typeof document !== "undefined") {
  localTimes();
  if (framed) {
    document.body.classList.add("framed");
    // The assistant uses the board's AI here already.
    document.getElementById("ask-board")?.remove();
    const away = document.querySelector(".ask-away");
    away?.parentElement!.classList.add("one"); away?.remove();
    for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href^='/manage']")) link.target = "_blank";
  }
  void showAccount(); void showApply(); void showMinutes();
  if (document.getElementById("assistant")) void mount({
    base: `${location.origin}/`, review: reviewApplication,
    greeting: page.event ? say("What would you like to know about this session?", "この回について、何を知りたいですか？")
      : say(`Ask me about the sessions of ${page.group.name}.`, `${page.group.name}の回について聞いてください。`),
    context: page.event && `The visitor is viewing event_id "${page.event.event_id}". Use this id for questions and applications unless they specify another session. On this page website_get_event_facts with no fields reads this session. Use past=false to list all coming sessions.`,
    onDevice: {
      can: say("It can look up sessions, check whether you can join, and start an application.", "できるのは、回を調べること、参加できるか確かめること、申し込みを始めることです。"),
      chat: (fill) => onDeviceGroup(fill, vocabulary, getFacts, async () => (await who).applied || [], page.event),
    },
  });
}
