import { isId, readFacts } from "../../shared/facts.ts";
import { judgeMatch } from "../../shared/judge.ts";
import { formatName, levelName } from "../../shared/lang.ts";
import { LEVELS, type Conditions, type EventFacts, type MatchRequest } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { ask, mount, type Actions, type ActionContext } from "../../shared/web/assistant.ts";
import { el, lang, loadSubjects, page, say, when } from "../../shared/web/common.ts";
import { choices, coming, type Group, offerInChat, onOutcome } from "./candidates.ts";
import { fillCard, type Verdict } from "./card.ts";
import { forModel, showInChat } from "./answers.ts";
import { onDeviceAsk } from "./on-device-ask.ts";
import { askFor, type Question, readDetails } from "../../shared/web/details.ts";
import { visitLinks, visitPath } from "./visit.ts";
import { HANDOVER } from "./handover.ts";

/** The gathering this page asks. */
const group: Group = page.group;
/** The agent that asks it, and the name of its answer: see `receptor` on the server. */
const ASK = "ask_gathering", ANSWER = "gathering_answer";
let conditions: Conditions = {};
let subjects: Subjects;
/** The board's own copy of the coming sessions. What the group hands over later replaces its older facts. */
let listed: EventFacts[] = [];
/** What the visitor said about things to bring, on this page. */
const has = new Set<string>(), lacks = new Set<string>();

function readHandover() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HANDOVER) || "null");
    if (saved?.group === group.id) conditions = saved.conditions || {};
  } catch { /* No conditions then. */ }
}

function showConditions() {
  const rows: [string, string][] = [];
  const add = (label: string, value: string | undefined) => { if (value) rows.push([label, value]); };
  add(say("Subject", "分野"), conditions.subject && subjects.label(conditions.subject, lang));
  add(say("Language", "言語"), conditions.language && (new Intl.DisplayNames([lang], { type: "language" }).of(conditions.language) || conditions.language));
  add(say("Level", "対象レベル"), conditions.level && levelName(conditions.level, lang)); add(say("Format", "形式"), conditions.format && formatName(conditions.format, lang));
  add(say("From", "いつから"), conditions.from && when(conditions.from)); add(say("Until", "いつまで"), conditions.to && when(conditions.to));
  document.getElementById("conditions")!.replaceChildren(...(rows.length ? [el("p", {}, el("strong", {}, say("Your conditions: ", "あなたの条件：")), rows.map(([k, v]) => `${k} ${v}`).join(say(", ", "、")))] : []));
}

const wish = (): MatchRequest => ({ ...(conditions.subject ? { subject: conditions.subject } : {}), ...(conditions.language ? { language: conditions.language } : {}), ...(conditions.level ? { level: conditions.level } : {}), has: [...has], lacks: [...lacks] });
function judge(): Verdict | undefined {
  const next = listed.filter(coming), chosen = next.filter((f) => f.event_id === conditions.events?.[group.id]), list = chosen.length ? chosen : next;
  const order = { entailed: 0, unknown: 1, refuted: 2 };
  return list.map((facts) => ({ facts, judgement: judgeMatch(facts, wish(), subjects.data, { lang }) }))
    .sort((a, b) => order[a.judgement.status] - order[b.judgement.status] || (a.facts.starts_at || "").localeCompare(b.facts.starts_at || ""))[0];
}

function showResult(): object {
  const verdict = judge(), open = fillCard(document.getElementById("group")!, group, verdict, {
    choices: verdict && choices({ group, facts: verdict.facts }),
    answer: (item, yes) => { has.delete(item); lacks.delete(item); (yes ? has : lacks).add(item); showResult(); },
  });
  if (!verdict) return { name: group.name, status: "no_session" };
  const { facts, judgement } = verdict;
  // The model gets the statuses, not what the group wrote.
  return {
    name: group.name, session: facts.event_id, when: when(facts.starts_at), link: location.origin + visitPath(group.id, facts.source),
    status: judgement.status,
    not_met: judgement.conditions.filter((c) => c.status === "refuted").map((c) => c.key),
    not_known: judgement.conditions.filter((c) => c.status === "unknown").map((c) => c.key),
    ...(open.length ? { asked_on_page: `${open.length} thing(s) to bring` } : {}),
  };
}

let reading: Promise<unknown> | undefined;
/** Reads the board's own copy of the coming sessions. */
async function readListed() {
  try {
    const answer = await fetch(`/api/sessions?id=${encodeURIComponent(group.id)}`), { sessions } = await answer.json();
    listed = (sessions as unknown[]).map((f) => readFacts(f, group.origin)).filter((f) => f !== null);
  } catch { /* The card says that nothing is known. */ }
}

/** What the gathering is asked now. */
let question: Question | undefined;
function prepareQuestion({ topic, past, session }: { topic?: string; past?: boolean; session?: string }) {
  if (session && !isId(session)) return { ok: false, reason: "That is not a session's id." };
  question = session ? { event_id: session } : past ? { past: true } : {};
  if (topic) {
    const id = subjects.current(topic) || subjects.lookup(topic, lang).id;
    if (!id) return { ok: false, reason: "That is not one subject.", choices: subjects.lookup(topic, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name })) };
    question = { topic: id };
  }
  return { ok: true, ask: ASK, request: askFor(question) };
}
function showAnswer(context: ActionContext) {
  if (!question) return { ok: false, reason: "Call website_prepare_question first." };
  const details = readDetails(context.slyData[ANSWER], question, group.origin);
  // The gathering itself knows its seats best.
  for (const f of details?.sessions || []) if (coming(f)) listed = [...listed.filter((old) => old.event_id !== f.event_id), f];
  showResult();
  if (details) showInChat(group, details, subjects);
  return { ok: true, ...(question.topic ? { topic: subjects.label(question.topic, lang) } : {}), ...forModel(details, subjects), note: "The page shows the gathering's own answer under yours." };
}

async function judgeSessions(input: { subject?: string; language?: string; level?: Conditions["level"] }) {
  await reading;
  if (input.subject) {
    const id = subjects.current(input.subject) || subjects.lookup(input.subject, lang).id;
    if (!id) return { ok: false, reason: "That is not one subject.", choices: subjects.lookup(input.subject, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name })) };
    conditions = { ...conditions, subject: id };
  }
  if (input.language) conditions = { ...conditions, language: input.language.toLowerCase() };
  if (input.level) conditions = { ...conditions, level: input.level };
  showConditions();
  const result = showResult(), verdict = judge(), against = verdict?.judgement.conditions.some((c) => c.status === "refuted" && c.key !== "seats");
  // One that does not fit is on the card, with the reason. A full session still has a waiting list.
  offerInChat(verdict && !against ? [{ group, facts: verdict.facts }] : []);
  return { ok: true, result, note: "The page shows this with reasons and links, and puts Details and Apply buttons under your answer unless it does not fit." };
}

const ready = loadSubjects().then((data) => { subjects = new Subjects(data); });

export function registerActions(actions: Actions) {
  actions.register({
    name: "judge_sessions", effect: "read", availability: "local-only",
    description: "Check the coming sessions, as the gathering publishes them, against the visitor's conditions, and show the best one on the page's card. Pass a field only when the visitor named or changed that condition in this chat.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        subject: { type: "string", maxLength: 80, description: "Subject in the visitor's words, or a subject id." },
        language: { type: "string", maxLength: 12, description: "Language code such as en or ja." },
        level: { type: "string", enum: [...LEVELS], description: "The visitor's level." },
      },
    },
    execute: async (input) => { await ready; return judgeSessions(input); },
  });
  actions.register({
    name: "prepare_question", effect: "read", availability: "local-only",
    description: "Get the agent and the exact request that ask the gathering about past sessions, a topic, public minutes, seats or talks. Give one of topic, past and session, or none for the coming sessions.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        topic: { type: "string", maxLength: 80, description: "Whether and when this topic was or will be covered. In the visitor's words, or a subject id." },
        past: { type: "boolean", description: "true for the past sessions and their public summaries." },
        session: { type: "string", maxLength: 64, description: "One session's id, as an earlier result gave it." },
      },
    },
    execute: async (input) => { await ready; return prepareQuestion(input); },
  });
  actions.register({
    name: "show_answer", effect: "read", availability: "local-only", slyData: { reads: [ANSWER] },
    description: "Show what the gathering answered to the question, and get its dates, topics and counts. Call it after the agent of website_prepare_question.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: async (_, context) => { await ready; return showAnswer(context); },
  });
}

async function start() {
  visitLinks();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) button.addEventListener("click", () => ask(button.dataset.ask!));
  await ready;
  readHandover();
  showConditions();
  onOutcome(showResult);
  reading = readListed().then(showResult);
  await mount({
    base: page.base,
    onDevice: { can: say("It can ask this gathering about past sessions and seats, and check its coming sessions against your conditions.", "できるのは、過去の回や参加の状況をたずねることと、これからの回が条件に合うかを確かめることです。"), chat: (fill) => onDeviceAsk(fill, ready.then(() => subjects), group.name) },
    greeting: say("Ask me about this gathering. For past sessions, public summaries and seats, I ask its own assistant, once you allow it.", "このコミュニティについて聞いてください。過去の回、公開されている要約、参加の状況は、あなたの許可を得て、コミュニティのアシスタントに聞きます。"),
  });
}
void start();
