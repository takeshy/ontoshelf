import { isMoment, readFacts } from "../../../shared/facts.ts";
import { inLang } from "../../../shared/lang.ts";
import { judgeApplication, judgeMatch, type Judgement } from "../../../shared/judge.ts";
import { LEVELS, type EventFacts, type Level, type MatchRequest } from "../../../shared/types.ts";
import { Subjects } from "../../../shared/vocab.ts";
import { confirmDialog, mount, whenAnswered, type ActionContext, type Actions, type Review } from "../../../shared/web/assistant.ts";
import { ApiError, api, el, lang, loadSubjects, localTimes, me, page, say, showAccount, signInUrl, when, type Me } from "../../../shared/web/common.ts";
import { FACTS_INPUT, getFacts, type FactsInput } from "./facts.ts";
import { conditionList, conditionName, proof } from "../../../shared/web/judgement.ts";

const partners: { name: string; origin: string }[] = page.partners || [];
const partnerKey = (i: number) => `facts_${i + 1}`;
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

const forModel = (facts: EventFacts, subjects: Subjects) => ({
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

async function reviewApplication(action: string, args: Record<string, unknown>): Promise<Review> {
  if (action !== "apply_to_event") throw new Error("This action cannot be confirmed here.");
  const id = String(args.event_id), facts = seen.get(id) || (await one(id));
  if (typeof facts === "string") throw new Error(facts);
  const m = await who, judgement = judgeApplication(facts, m.user ? !!m.applied?.includes(id) : undefined, { lang });
  if (judgement.status === "refuted") throw new Error(`Not possible: ${judgement.conditions.filter((c) => c.status === "refuted").map((c) => conditionName(c.key)).join(", ")}. ${judgement.explanation.slice(0, 600)}`);
  return applyReview(facts, m.user?.name);
}
const applyReview = (facts: EventFacts, name?: string): Review => ({
  title: say("Apply to this session?", "この回に申し込みますか？"),
  sentence: `${say("You cannot cancel it on this site.", "このサイトでは取り消せません。")} ${RECORDED}`.trim(),
  confirm: name ? say("Apply", "申し込む") : say("Sign in to apply", "ログインして申し込む"),
  details: [[say("Session", "回"), `${facts.title || ""} (${facts.event_id})`.trim()], [say("When", "日時"), when(facts.starts_at, facts.ends_at)], [say("Applying as", "申し込む人"), name || say("You sign in on this site first", "先にこのサイトでログインします")]],
});

async function apply(id: string) {
  if (!(await who).user) {
    whenAnswered(() => setTimeout(() => location.assign(signInUrl(`/events/${encodeURIComponent(id)}`)), 1500));
    return { ok: false, reason: "Nothing was applied yet. The sign-in page opens now. After that, the visitor can apply on the session's page." };
  }
  try {
    await api(`/api/events/${encodeURIComponent(id)}/apply`, {});
  } catch (error) {
    // Any answer from the server is a refusal. No answer means nobody knows, so that is thrown.
    if (error instanceof ApiError && error.status < 500) return { ok: false, reason: error.message, explanation: error.body.explanation };
    throw error;
  }
  who = me();
  void showApply();
  return { ok: true, note: say("The application is done.", "申し込みが完了しました。"), event_id: id };
}

export function registerActions(actions: Actions) {
  const id = { type: "string", maxLength: 64, description: "The session's id from website_get_event_facts." };
  actions.register({
    name: "get_event_facts", effect: "read", availability: "local-only", inputSchema: FACTS_INPUT,
    description: "Read the registered facts of this group's sessions: id, title, time, seats, deadline, level, things to bring, subjects, language, format, covered topics and source link. A missing field was not registered. Changes nothing.",
    execute: async (input: FactsInput) => {
      const [answer, subjects] = await Promise.all([read(input), vocabulary]);
      return { ...answer, sessions: answer.sessions?.map((f) => forModel(f, subjects)) };
    },
  });
  actions.register({
    name: "check_application", effect: "read", availability: "local-only",
    description: "Check by the site's rules whether this visitor can apply to a session: seats, deadline, and an earlier application. Changes nothing.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: async ({ event_id }: { event_id: string }) => {
      const facts = await one(event_id);
      return typeof facts === "string" ? { ok: false, reason: facts } : verdict(judgeApplication(facts, await duplicateOf(event_id), { lang }), facts);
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
    description: "Read the minutes of one past session: summary, topics with the words that show them, and the start of the transcript. Members only: refuses others. Changes nothing.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: async ({ event_id }: { event_id: string }) => {
      try {
        const answer = await api(`/api/events/${encodeURIComponent(event_id)}/minutes`);
        if (!answer.minutes) return { ok: false, reason: "The organizer has not published minutes for this session." };
        return { ok: true, session: answer.title, source: answer.source, summary: answer.minutes.summary, topics: answer.minutes.topics, transcript: answer.minutes.transcript.slice(0, 120) };
      } catch (error) { if (error instanceof ApiError) return { ok: false, reason: error.message }; throw error; }
    },
  });
  actions.register({
    name: "apply_to_event", effect: "irreversible", availability: "local-only",
    description: "Apply for the signed-in visitor to one session. The browser asks them to confirm first. It cannot be cancelled. Returns ok true once it is done, or the site's reason.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: id } },
    execute: ({ event_id }: { event_id: string }) => apply(event_id),
  });
  if (partners.length) actions.register({
    name: "show_partner_facts", effect: "read", availability: "local-only", slyData: { reads: partners.map((_, i) => partnerKey(i)) },
    description: "Read the facts a partner group handed over after you asked it, and show them on the page. Call it after an ask_ agent said they were handed over.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: async (_input: object, context: ActionContext) => {
      const subjects = await vocabulary;
      const found = partners.map((partner, i) => {
        const value = context.slyData[partnerKey(i)];
        return { partner, facts: Array.isArray(value) ? value.slice(0, 10).map((v) => readFacts(v, partner.origin)).filter((f) => f !== null) : [] };
      }).filter((p) => p.facts.length);
      if (!found.length) return { ok: false, reason: "No partner has handed over facts yet." };
      let box = document.getElementById("partner-facts");
      if (!box) { box = el("section", { id: "partner-facts", className: "panel" }); document.getElementById("assistant")!.append(box); }
      box.replaceChildren(el("h3", {}, say("Facts from partner groups", "つながっている勉強会からの事実")), ...found.map(({ partner, facts }) => el("div", {}, el("h4", {}, partner.name),
        el("ul", {}, ...facts.map((f) => el("li", {}, el("a", { href: inLang(f.source || partner.origin, lang) }, f.title || f.event_id), ` · ${when(f.starts_at)}`, f.covered_topics ? ` · ${say("covered", "扱った話題")}: ${f.covered_topics.map((t) => subjects.label(t, lang)).join(", ")}` : ""))))));
      // Another site's titles stay on the page. The model gets ids, times and our own subject names.
      return { ok: true, groups: found.map(({ partner, facts }) => ({ group: partner.name, sessions: facts.map((f) => { const { title: _, requires: __, ...rest } = forModel(f, subjects); return rest; }) })) };
    },
  });
}

/** The page's own way to apply, for visitors who use no assistant. */
async function showApply() {
  const box = document.getElementById("apply");
  if (!box || !page.event) return;
  const facts = await one(page.event.event_id), m = await who;
  if (typeof facts === "string") return;
  const applied = !!m.applied?.includes(facts.event_id), start = Date.parse(facts.starts_at!), end = Date.parse(facts.ends_at!), now = Date.now();
  const join = el("a", { className: "button", href: `/meet/${facts.event_id}` }, say("Join the meeting", "会議に入る"));
  if (page.over) { box.replaceChildren(el("p", {}, say("This session is over.", "この回は終わりました。"))); return; }
  if (applied || m.organizer) {
    box.replaceChildren(el("p", {}, applied ? say("You have applied. ", "申し込み済みです。") : say("You run this group. ", "あなたが主催の勉強会です。"), now < start ? say(`The meeting opens at ${when(facts.starts_at)}.`, `会議は${when(facts.starts_at)}に開きます。`) : ""), now >= start && now < end ? join : "");
    return;
  }
  const judgement = judgeApplication(facts, m.user ? false : undefined, { lang });
  const message = el("p", { role: "alert" });
  const blocked = judgement.conditions.some((c) => c.key !== "duplicate" && c.status !== "entailed");
  box.replaceChildren(conditionList(judgement), blocked ? el("p", {}, say("You cannot apply right now.", "今は申し込めません。"))
    : !m.user ? el("a", { className: "button", href: signInUrl() }, say("Sign in to apply", "ログインして申し込む"))
    : el("button", { type: "button", onclick: async () => {
      if (!(await confirmDialog(applyReview(facts, m.user!.name)))) return;
      try { const result = await apply(facts.event_id); if (!result.ok) message.textContent = String(result.reason); }
      catch { message.textContent = say("We do not know whether it went through. Reload the page to see.", "申し込めたかどうか分かりません。ページを読み込み直して確かめてください。"); }
    } }, say("Apply", "申し込む")), message, RECORDED ? el("p", { className: "note" }, RECORDED) : "", proof(judgement));
}

async function showMinutes() {
  const section = document.getElementById("minutes");
  if (!section || !page.over || !(await who).member) return;
  const { minutes } = await api(`/api/events/${page.event.event_id}/minutes`);
  if (!minutes) return;
  section.hidden = false;
  section.querySelector("div")!.replaceChildren(el("p", { className: "summary" }, minutes.summary),
    el("ul", {}, ...minutes.topics.map((t: { name: string; quote?: string }) => el("li", {}, el("strong", {}, t.name), t.quote ? ` “${t.quote}”` : ""))),
    minutes.transcript.length ? el("details", {}, el("summary", {}, say("Transcript", "文字起こし")), ...minutes.transcript.map((l: { at?: string; speaker?: string; text: string }) => el("p", {}, el("small", {}, [l.at, l.speaker].filter(Boolean).join(" ")), " ", l.text))) : "");
}

if (typeof document !== "undefined") {
  localTimes();
  void showAccount(); void showApply(); void showMinutes();
  void mount({ base: `${location.origin}/`, review: reviewApplication, greeting: say(`Ask me about the sessions of ${page.group.name}.`, `${page.group.name}の回について聞いてください。`) });
}
