import { readFacts } from "../../shared/facts.ts";
import { judgeApplication, judgeMatch, onlyFull, refusal } from "../../shared/judge.ts";
import { formatName, levelName } from "../../shared/lang.ts";
import { LEVELS, type Conditions, type EventFacts, type MatchRequest } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { ask, hasKey, mount, type Actions, type ActionContext } from "../../shared/web/assistant.ts";
import { el, lang, loadSubjects, page, say, when } from "../../shared/web/common.ts";
import { numbered } from "../../shared/web/steps.ts";
import { fillCard, type Verdict } from "./card.ts";
import { onDeviceCompare } from "./on-device-compare.ts";
import { visitLinks, visitPath } from "./visit.ts";
import { HANDOVER } from "./handover.ts";

interface Group { id: string; name: string; origin: string; key: string; ask: string }
const groups: Group[] = page.groups || [];
let conditions: Conditions = {};
let subjects: Subjects;
/** The facts each group handed over, kept on the page. They never enter the chat. */
const received = new Map<string, EventFacts[]>();
/** The board's own copy of the coming sessions, for a group that has handed over nothing (yet). */
const listed = new Map<string, EventFacts[]>();
let compared = false;
/** What the visitor said about things to bring, on this page. */
const has = new Set<string>(), lacks = new Set<string>();

function readHandover(): boolean {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HANDOVER) || "null");
    if (saved?.groups?.join() !== groups.map((g) => g.id).join()) return false;
    conditions = saved.conditions || {};
    sessionStorage.setItem(HANDOVER, JSON.stringify({ ...saved, groups: saved.groups, started: true }));
    return !saved.started;
  } catch { return false; }
}

function showConditions() {
  const rows: [string, string][] = [];
  const add = (label: string, value: string | undefined) => { if (value) rows.push([label, value]); };
  add(say("Already covered", "扱ったことがある話題"), conditions.covered && subjects.label(conditions.covered, lang));
  add(say("Subject", "分野"), conditions.subject && subjects.label(conditions.subject, lang));
  add(say("Language", "言語"), conditions.language && (new Intl.DisplayNames([lang], { type: "language" }).of(conditions.language) || conditions.language));
  add(say("Level", "対象レベル"), conditions.level && levelName(conditions.level, lang)); add(say("Format", "形式"), conditions.format && formatName(conditions.format, lang));
  add(say("From", "いつから"), conditions.from && when(conditions.from)); add(say("Until", "いつまで"), conditions.to && when(conditions.to));
  document.getElementById("conditions")!.replaceChildren(rows.length
    ? el("dl", { className: "facts" }, ...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]))
    : el("p", {}, say("None yet. You can name some in the chat.", "まだありません。チャットで伝えられます。")));
}

/** Under 140 characters, because the card shows only that much. */
function requestFor(group: Group): string {
  if (conditions.covered) return `Which sessions covered ${subjects.label(conditions.covered)}? Facts, please.`;
  const event = conditions.events?.[group.id];
  return event ? `Facts of session ${event}, please.` : "Facts of the coming sessions, please.";
}

const wish = (): MatchRequest => ({ ...(conditions.subject ? { subject: conditions.subject } : {}), ...(conditions.language ? { language: conditions.language } : {}), ...(conditions.level ? { level: conditions.level } : {}), has: [...has], lacks: [...lacks] });
function judge(group: Group, all = received.get(group.id)): Verdict | undefined {
  if (!all?.length) return undefined;
  if (conditions.covered) {
    const topic = conditions.covered, found = all.find((f) => f.covered_topics?.some((id) => subjects.covers(topic, id)));
    return found && { facts: found };
  }
  const next = all.filter(coming), list = next.length ? next : all;
  const order = { entailed: 0, unknown: 1, refuted: 2 };
  return list.map((facts) => ({ facts, judgement: judgeMatch(facts, wish(), subjects.data, { lang }) }))
    .sort((a, b) => order[a.judgement.status] - order[b.judgement.status] || (a.facts.starts_at || "").localeCompare(b.facts.starts_at || ""))[0];
}

function showResults(): object[] {
  return groups.map((group, i) => {
    const card = document.querySelector<HTMLElement>(`[data-group="${group.id}"]`)!, handed = received.has(group.id), verdict = judge(group), shown = verdict || (handed || conditions.covered ? undefined : judge(group, listed.get(group.id))), place = { place: i + 1, name: group.name };
    const notCovered = !!conditions.covered && received.has(group.id);
    // Nobody asked yet, and the board knows nothing: the card stays as the page came.
    if (!shown && !handed && !compared) return { ...place, status: "no_facts" };
    const open = fillCard(card, group, shown, {
      note: verdict ? undefined : compared ? say("The group itself handed over no facts. This is what the board lists.", "勉強会からは事実を受け取れませんでした。掲示板に載っている情報です。") : say("This is what the board lists. Compare asks the group itself.", "掲示板に載っている情報です。「比べる」を押すと、勉強会に直接確かめます。"),
      notCovered, label: (id) => subjects.label(id, lang), apply: shown?.judgement && coming(shown.facts) && !refused(shown.facts) ? () => applyButton(i + 1, group, shown.facts) : undefined,
      answer: (item, yes) => { has.delete(item); lacks.delete(item); (yes ? has : lacks).add(item); showResults(); },
    });
    if (!verdict) return { ...place, status: notCovered ? "not_covered" : "no_facts" };
    const { facts, judgement } = verdict;
    // The model gets the statuses, not what the group wrote.
    return {
      ...place, session: facts.event_id, when: when(facts.starts_at), link: location.origin + visitPath(group.id, facts.source),
      ...(judgement ? {
        status: judgement.status,
        not_met: judgement.conditions.filter((c) => c.status === "refuted").map((c) => c.key),
        not_known: judgement.conditions.filter((c) => c.status === "unknown").map((c) => c.key),
        ...(open.length ? { asked_on_page: `${open.length} thing(s) to bring` } : {}),
      } : { status: "covered" }),
    };
  });
}

const coming = (f: EventFacts) => Date.parse(f.starts_at || "") > Date.now();
/** Why nobody can apply. A full session has a waiting list, so it is no reason. */
const refused = (f: EventFacts) => { const judged = judgeApplication(f, undefined, { lang }); return onlyFull(judged) ? "" : refusal(judged, lang); };

/** What the buttons on the cards say in the chat, so that this computer's AI need not read it. */
const said = new Map<string, { place: number; session: string }>();
function applyButton(place: number, group: Group, facts: EventFacts) {
  const text = say(`Apply to session ${facts.event_id} of ${group.name} for me.`, `${group.name}の回（${facts.event_id}）に申し込みたい。`);
  said.set(text, { place, session: facts.event_id });
  ask(text);
}

/** Keeps what the groups handed over since. Each group's facts come under a name only its own asker can write, and must point to its own site. */
function take(context: ActionContext) {
  for (const group of groups) {
    const value = context.slyData[group.key];
    if (!Array.isArray(value)) continue;
    const fresh = value.slice(0, 10).map((v) => readFacts(v, group.origin)).filter((f) => f !== null);
    received.set(group.id, [...fresh, ...(received.get(group.id) || []).filter((old) => !fresh.some((f) => f.event_id === old.event_id))]);
  }
}

/**
 * Reads the board's own copy of a group's coming sessions. A message may ask each group only once, so
 * asking for the facts first would leave no way to send the application.
 */
async function readListed(group: Group): Promise<EventFacts[]> {
  try {
    const answer = await fetch(`/api/sessions?id=${encodeURIComponent(group.id)}`), { sessions } = await answer.json();
    listed.set(group.id, (sessions as unknown[]).map((f) => readFacts(f, group.origin)).filter((f) => f !== null).sort((a, b) => (a.starts_at || "").localeCompare(b.starts_at || "")));
  } catch { /* What was read before stays. */ }
  return (listed.get(group.id) || []).filter(coming);
}

/** Picks the session and words the request. The group itself takes the application, in its own window. */
async function prepareApplication({ place, session }: { place: number; session?: string }, context: ActionContext) {
  take(context);
  const group = groups[place - 1];
  if (!group) return { ok: false, reason: "There is no group in that place." };
  const number = /^\d{1,3}$/.test(session || "") ? Number(session) : 0, best = (judge(group) || judge(group, listed.get(group.id)))?.facts;
  const pick = (list: EventFacts[]) => (number ? numbered(list, number) : session ? list.find((f) => f.event_id === session) : best && coming(best) ? best : list[0]);
  let list = (received.get(group.id) || []).filter(coming), facts = pick(list);
  if (!facts) {
    const known = await readListed(group);
    if (known.length) list = known;
    facts = pick(list);
  }
  if (!facts) return { ok: false, reason: list.length ? say("No such coming session is known here.", "これから開く回の中に、その回は見つかりません。") : say("This group has no coming session listed here.", "この勉強会には、これから開く回が載っていません。"), sessions: list.map((f) => ({ session: f.event_id, when: when(f.starts_at) })) };
  showResults();
  const no = refused(facts);
  if (no) return { ok: false, reason: no };
  const verdict = judgeMatch(facts, wish(), subjects.data, { lang });
  return { ok: true, name: group.name, session: facts.event_id, when: when(facts.starts_at), link: location.origin + visitPath(group.id, facts.source), ask: group.ask, request: `Apply to session ${facts.event_id}, please.`, not_met: verdict.conditions.filter((c) => c.status === "refuted" && c.key !== "seats").map((c) => c.key), ...(verdict.conditions.some((c) => c.key === "seats" && c.status === "refuted") ? { full: "The visitor can join the waiting list. The window says so." } : {}) };
}

async function judgeCandidates(input: { subject?: string; language?: string; level?: Conditions["level"] }, context: ActionContext) {
  take(context);
  compared = true;
  if (input.subject) {
    const id = subjects.current(input.subject) || subjects.lookup(input.subject, lang).id;
    if (!id) return { ok: false, reason: "That is not one subject.", choices: subjects.lookup(input.subject, lang).candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name })) };
    const { covered: _, ...rest } = conditions;
    conditions = { ...rest, subject: id };
  }
  if (input.language) conditions = { ...conditions, language: input.language.toLowerCase() };
  if (input.level) conditions = { ...conditions, level: input.level };
  showConditions();
  return { ok: true, results: showResults(), note: "The page shows this with reasons and links." };
}

const ready = loadSubjects().then((data) => { subjects = new Subjects(data); });

export function registerActions(actions: Actions) {
  const keys = groups.map((g) => g.key);
  actions.register({
    name: "get_comparison", effect: "read", availability: "local-only",
    description: "Read the groups to compare, the visitor's conditions, and for each group the agent to ask with the exact request. Call it first.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: async () => {
      await ready;
      return { ok: true, conditions: { ...conditions, events: undefined }, groups: groups.map((g, i) => ({ place: i + 1, name: g.name, ask: g.ask, request: requestFor(g), site: `${g.origin}/` })) };
    },
  });
  actions.register({
    name: "judge_candidates", effect: "read", availability: "local-only", slyData: { reads: keys },
    description: "Check the facts the groups handed over against the visitor's conditions, and show the result in the page's table. Pass a field only when the visitor named or changed that condition in this chat.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        subject: { type: "string", maxLength: 80, description: "Subject in the visitor's words, or a subject id." },
        language: { type: "string", maxLength: 12, description: "Language code such as en or ja." },
        level: { type: "string", enum: [...LEVELS], description: "The visitor's level." },
      },
    },
    execute: async (input, context) => { await ready; return judgeCandidates(input, context); },
  });
  actions.register({
    name: "prepare_application", effect: "read", availability: "local-only", slyData: { reads: keys },
    description: "Get the agent and the exact request that apply for the visitor to one session. Nothing is applied yet. It needs no comparison first. Without a session it takes the one in the table, or else the next one.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["place"],
      properties: { place: { type: "integer", minimum: 1, maximum: groups.length || 1, description: "The group's place, from 1." }, session: { type: "string", maxLength: 64, description: "Only when the visitor named a session: its id, or its number, such as 3. \"The first one\" is a group's place, not a session." } },
    },
    execute: async (input, context) => { await ready; return prepareApplication(input, context); },
  });
}

const COMPARE = say("Compare these groups with my conditions.", "この勉強会を、私の条件で比べてください。");
async function start() {
  visitLinks();
  await ready;
  const fromSearch = readHandover();
  showConditions();
  void Promise.all(groups.map(readListed)).then(() => showResults());
  const button = document.getElementById("compare") as HTMLButtonElement;
  const compare = () => { button.disabled = ask(COMPARE); setTimeout(() => { button.disabled = false; }, 5000); };
  button.addEventListener("click", compare);
  await mount({ base: page.base, onDevice: { can: say("It can compare these groups by subject, language and level, and start an application.", "できるのは、分野、言語、レベルで勉強会を比べることと、申し込みを始めることです。"), chat: (fill) => onDeviceCompare(fill, ready.then(() => subjects), COMPARE, { names: groups.map((g) => g.name), complete: () => groups.every((g) => received.has(g.id)), button: (text) => said.get(text) }) }, greeting: say("I can ask each group's own assistant for the facts and compare them, and pass on your application. You allow each one first.", "それぞれの勉強会のアシスタントに事実を聞いて比べ、申し込みも取り次ぎます。聞く前に、1つずつ許可をお願いします。") });
  // Someone who opened a shared link starts it with the button, so their key is not used unasked.
  if (fromSearch && hasKey()) compare();
}
void start();
