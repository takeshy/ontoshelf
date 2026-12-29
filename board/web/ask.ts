import { isId, readFacts } from "../../shared/facts.ts";
import { judgeMatch } from "../../shared/judge.ts";
import { formatName, levelName } from "../../shared/lang.ts";
import { LEVELS, type Conditions, type EventFacts, type MatchRequest } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { ask, mount, type Actions, type ActionContext } from "../../shared/web/assistant.ts";
import { el, lang, loadSubjects, page, say, when } from "../../shared/web/common.ts";
import { type Candidate, choices, coming, offerInChat, onOutcome } from "./candidates.ts";
import { fillCard, type Verdict } from "./card.ts";
import { type Answered, forModel, showInChat } from "./answers.ts";
import { onDeviceAsk } from "./on-device-ask.ts";
import { askFor, type Question, readDetails } from "../../shared/web/details.ts";
import { visitLinks, visitPath } from "./visit.ts";
import { HANDOVER } from "./handover.ts";

interface Group { id: string; name: string; origin: string; details: string; ask: string }
const groups: Group[] = page.groups || [];
let conditions: Conditions = {};
let subjects: Subjects;
/** The board's own copy of the coming sessions. What a group hands over later replaces its older facts. */
const listed = new Map<string, EventFacts[]>();
/** What the visitor said about things to bring, on this page. */
const has = new Set<string>(), lacks = new Set<string>();

function readHandover() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HANDOVER) || "null");
    if (saved?.groups?.join() === groups.map((g) => g.id).join()) conditions = saved.conditions || {};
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
function judge(group: Group): Verdict | undefined {
  const next = (listed.get(group.id) || []).filter(coming), chosen = next.filter((f) => f.event_id === conditions.events?.[group.id]), list = chosen.length ? chosen : next;
  const order = { entailed: 0, unknown: 1, refuted: 2 }, request = wish(), now = Date.now();
  // Keep only the best snapshot. Once a session fits, no later one can beat it.
  let best: Verdict | undefined;
  for (const facts of list.sort((a, b) => (a.starts_at || "").localeCompare(b.starts_at || ""))) {
    const judgement = judgeMatch(facts, request, subjects.data, { now, lang, onBoard: true, withDiagram: true });
    if (!best || order[judgement.status] < order[best.judgement.status]) best = { facts, judgement };
    if (judgement.status === "entailed") break;
  }
  return best;
}

function showResults() {
  const candidates: Candidate[] = [];
  const results = groups.map((group, i) => {
    const card = document.querySelector<HTMLElement>(`[data-group="${group.id}"]`)!, verdict = judge(group), place = { place: i + 1, name: group.name };
    const open = fillCard(card, group, verdict, {
      choices: verdict && choices({ group, facts: verdict.facts }),
      answer: (item, yes) => { has.delete(item); lacks.delete(item); (yes ? has : lacks).add(item); showResults(); },
    });
    if (!verdict) return { ...place, status: "no_session" };
    const { facts, judgement } = verdict;
    // A full session may have a waiting list. Keep other mismatches on the cards.
    if (!judgement.conditions.some((c) => c.status === "refuted" && c.key !== "seats")) candidates.push({ group, facts });
    // The model gets the statuses, not what the group wrote.
    return {
      ...place, session: facts.event_id, when: when(facts.starts_at), link: location.origin + visitPath(group.id, facts.source),
      status: judgement.status,
      not_met: judgement.conditions.filter((c) => c.status === "refuted").map((c) => c.key),
      not_known: judgement.conditions.filter((c) => c.status === "unknown").map((c) => c.key),
      ...(open.length ? { asked_on_page: `${open.length} thing(s) to bring` } : {}),
    };
  });
  return { results, candidates };
}

let reading: Promise<unknown> | undefined;
/** Reads the board's own copy of a group's coming sessions. */
async function readListed(group: Group): Promise<EventFacts[]> {
  try {
    const answer = await fetch(`/api/sessions?id=${encodeURIComponent(group.id)}`), { sessions } = await answer.json();
    listed.set(group.id, (sessions as unknown[]).map((f) => readFacts(f, group.origin)).filter((f) => f !== null).sort((a, b) => (a.starts_at || "").localeCompare(b.starts_at || "")));
  } catch { /* What was read before stays. */ }
  return (listed.get(group.id) || []).filter(coming);
}

/** The question the gatherings are asked now, and which of them. */
let question: { about: Question; groups: Group[] } | undefined;
function prepareQuestion({ topic, past, session, place }: { topic?: string; past?: boolean; session?: string; place?: number }) {
  const chosen = place ? groups.slice(place - 1, place) : groups;
  if (!chosen.length) return { ok: false, reason: "There is no gathering in that place." };
  if (session && !isId(session)) return { ok: false, reason: "That is not a session's id." };
  let about: Question = session ? { event_id: session } : past ? { past: true } : {};
  if (topic) {
    const id = subjects.current(topic) || subjects.lookup(topic, lang).id;
    const choices = subjects.lookup(topic, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name }));
    // A model may take "what did they cover" for a topic. The past sessions answer that.
    if (id) about = { topic: id };
    else if (!past && !session) return { ok: false, reason: "That is not one subject. If the visitor named no subject, call this again without topic, and with past true for past sessions.", choices };
  }
  question = { about, groups: chosen };
  return { ok: true, groups: chosen.map((g) => ({ place: groups.indexOf(g) + 1, name: g.name, ask: g.ask, request: askFor(about) })) };
}
function showAnswers(context: ActionContext) {
  if (!question) return { ok: false, reason: "Call website_prepare_question first." };
  const { about } = question, answers: Answered[] = question.groups.map((group) => ({ group, details: readDetails(context.slyData[group.details], about, group.origin) }));
  // The gathering itself knows its seats best.
  for (const { group, details } of answers) for (const f of details?.sessions || []) if (coming(f)) listed.set(group.id, [...(listed.get(group.id) || []).filter((old) => old.event_id !== f.event_id), f]);
  showResults();
  showInChat(answers, subjects);
  return { ok: true, ...(about.topic ? { topic: subjects.label(about.topic, lang) } : {}), answers: answers.map((a, i) => forModel(a, groups.indexOf(question!.groups[i]) + 1, subjects)), note: "The page shows each gathering's own answer under yours." };
}

async function judgeCandidates(input: { subject?: string; language?: string; level?: Conditions["level"] }) {
  await reading;
  if (input.subject) {
    const id = subjects.current(input.subject) || subjects.lookup(input.subject, lang).id;
    if (!id) return { ok: false, reason: "That is not one subject.", choices: subjects.lookup(input.subject, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name })) };
    conditions = { ...conditions, subject: id };
  }
  if (input.language) conditions = { ...conditions, language: input.language.toLowerCase() };
  if (input.level) conditions = { ...conditions, level: input.level };
  showConditions();
  const { results, candidates } = showResults();
  offerInChat(candidates);
  return { ok: true, results, seats: "The board does not know them. If the visitor asked about seats or how full a session is, do not answer yet: call website_prepare_question without fields, then the agents it names.", note: "The page shows this with reasons and links, and puts Details and Apply buttons for each candidate under your answer." };
}

const ready = loadSubjects().then((data) => { subjects = new Subjects(data); });

export function registerActions(actions: Actions) {
  actions.register({
    name: "judge_candidates", effect: "read", availability: "local-only",
    description: "Check the coming sessions, as the gatherings publish them, against the visitor's conditions, and show the result on the page's cards. It does not know seats or how full a session is: website_prepare_question does. Pass a field only when the visitor named or changed that condition in this chat.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        subject: { type: "string", maxLength: 80, description: "Subject in the visitor's words, or a subject id." },
        language: { type: "string", maxLength: 12, description: "Language code such as en or ja." },
        level: { type: "string", enum: [...LEVELS], description: "The visitor's level." },
      },
    },
    execute: async (input) => { await ready; return judgeCandidates(input); },
  });
  actions.register({
    name: "prepare_question", effect: "read", availability: "local-only",
    description: "Get the agents and the exact request that ask the gatherings about past sessions, a topic, public minutes, seats or talks. Give one of topic, past and session, or none for the coming sessions, such as whether they still have seats.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        topic: { type: "string", maxLength: 80, description: "Whether and when this topic was or will be covered. In the visitor's words, or a subject id." },
        past: { type: "boolean", description: "true for the past sessions and their public summaries." },
        session: { type: "string", maxLength: 64, description: "One session's id, as an earlier result gave it. Then give its place too." },
        place: { type: "integer", minimum: 1, maximum: groups.length || 1, description: "Only one gathering, by its place from 1. Leave out to ask all." },
      },
    },
    execute: async (input) => { await ready; return prepareQuestion(input); },
  });
  actions.register({
    name: "show_answers", effect: "read", availability: "local-only", slyData: { reads: groups.map((g) => g.details) },
    description: "Show what the gatherings answered to the question, and get its dates, topics and counts. Call it after the agents of website_prepare_question.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: async (_, context) => { await ready; return showAnswers(context); },
  });
}

async function start() {
  visitLinks();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) button.addEventListener("click", () => ask(button.dataset.ask!));
  await ready;
  readHandover();
  showConditions();
  onOutcome(showResults);
  reading = Promise.all(groups.map(readListed));
  void reading.then(() => {
    showResults();
    // The browser followed the return anchor while the preceding cards were still placeholders.
    document.querySelector(".asked .card:target")?.scrollIntoView({ block: "start" });
  });
  await mount({
    base: page.base,
    onDevice: { can: say("It can ask these gatherings about past sessions and seats, and check their coming sessions against your conditions.", "できるのは、過去の回や参加の状況をたずねることと、これからの回が条件に合うかを確かめることです。"), chat: (fill) => onDeviceAsk(fill, ready.then(() => subjects)) },
    greeting: say("Ask me about past sessions, public summaries, seats and talks: I ask each gathering's own assistant, once you allow it.", "このコミュニティについて聞いてください。過去の回、公開されている要約、参加の状況は、あなたの許可を得て、それぞれのアシスタントに聞きます。"),
  });
}
void start();
