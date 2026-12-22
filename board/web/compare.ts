import { readFacts } from "../../shared/facts.ts";
import { judgeMatch, type Judgement } from "../../shared/judge.ts";
import { LEVELS, type Conditions, type EventFacts, type MatchRequest } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { ask, hasKey, mount, type Actions, type ActionContext } from "../../shared/web/assistant.ts";
import { el, lang, loadSubjects, page, say, when } from "../../shared/web/common.ts";
import { conditionList, proof, statusText } from "../../shared/web/judgement.ts";
import { HANDOVER } from "./handover.ts";

interface Group { id: string; name: string; origin: string; key: string; ask: string }
const groups: Group[] = page.groups || [];
let conditions: Conditions = {};
let subjects: Subjects;
/** The facts each group handed over, kept on the page. They never enter the chat. */
const received = new Map<string, EventFacts[]>();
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
  add(say("Level", "対象レベル"), conditions.level); add(say("Format", "形式"), conditions.format);
  add(say("From", "いつから"), conditions.from && when(conditions.from)); add(say("Until", "いつまで"), conditions.to && when(conditions.to));
  document.getElementById("conditions")!.replaceChildren(rows.length
    ? el("dl", { className: "facts" }, ...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]))
    : el("p", {}, say("None yet. You can name some in the chat below.", "まだありません。下のチャットで伝えられます。")));
}

/** Under 140 characters, because the card shows only that much. */
function requestFor(group: Group): string {
  if (conditions.covered) return `Which sessions covered ${subjects.label(conditions.covered)}? Facts, please.`;
  const event = conditions.events?.[group.id];
  return event ? `Facts of session ${event}, please.` : "Facts of the coming sessions, please.";
}

interface Verdict { facts: EventFacts; judgement?: Judgement }
function judge(group: Group): Verdict | undefined {
  const list = received.get(group.id);
  if (!list?.length) return undefined;
  if (conditions.covered) {
    const topic = conditions.covered, found = list.find((f) => f.covered_topics?.some((id) => subjects.covers(topic, id)));
    return found && { facts: found };
  }
  const request: MatchRequest = { ...(conditions.subject ? { subject: conditions.subject } : {}), ...(conditions.language ? { language: conditions.language } : {}), ...(conditions.level ? { level: conditions.level } : {}), has: [...has], lacks: [...lacks] };
  const order = { entailed: 0, unknown: 1, refuted: 2 };
  return list.map((facts) => ({ facts, judgement: judgeMatch(facts, request, subjects.data, { lang }) }))
    .sort((a, b) => order[a.judgement.status] - order[b.judgement.status] || (a.facts.starts_at || "").localeCompare(b.facts.starts_at || ""))[0];
}

function showResults(): object[] {
  return groups.map((group, i) => {
    const card = document.querySelector(`[data-group="${group.id}"]`)!, verdict = judge(group), place = { place: i + 1, name: group.name };
    const site = el("p", {}, el("a", { href: `${group.origin}/` }, say("Open this group's site", "この勉強会のサイトを開く")));
    card.className = "card";
    if (!verdict) {
      const text = received.has(group.id) && conditions.covered ? say("No past session covered it.", "扱った回はありません。") : say("This group handed over no facts.", "事実を受け取れませんでした。");
      card.replaceChildren(el("h3", {}, group.name), el("p", { className: "verdict" }, text), site);
      return { ...place, status: received.has(group.id) && conditions.covered ? "not_covered" : "no_facts" };
    }
    const { facts, judgement } = verdict, link = facts.source || `${group.origin}/`;
    card.replaceChildren(el("h3", {}, group.name));
    if (judgement) { card.classList.add(judgement.status); card.append(el("p", { className: "verdict" }, statusText(judgement.status))); }
    else card.append(el("p", { className: "verdict" }, say("Covered it", "扱いました")));
    card.append(el("p", {}, el("a", { href: link }, facts.title || facts.event_id), el("br"), when(facts.starts_at, facts.ends_at)));
    if (facts.covered_topics && conditions.covered) card.append(el("p", {}, say("Covered: ", "扱った話題："), facts.covered_topics.map((t) => subjects.label(t, lang)).join(", ")));
    const open = judgement?.conditions.find((c) => c.key === "requires" && c.status === "unknown")?.items || [];
    if (judgement) {
      card.append(conditionList(judgement));
      for (const item of open) {
        const answer = (set: Set<string>) => () => { has.delete(item); lacks.delete(item); set.add(item); showResults(); };
        card.append(el("p", { className: "question" }, say(`Do you have: ${item}? `, `「${item}」はありますか？ `),
          el("button", { type: "button", className: "secondary", onclick: answer(has) }, say("Yes", "はい")), " ", el("button", { type: "button", className: "secondary", onclick: answer(lacks) }, say("No", "いいえ"))));
      }
      card.append(proof(judgement));
    }
    card.append(site);
    // The model gets the statuses, not what the group wrote.
    return {
      ...place, session: facts.event_id, when: when(facts.starts_at), link,
      ...(judgement ? {
        status: judgement.status,
        not_met: judgement.conditions.filter((c) => c.status === "refuted").map((c) => c.key),
        not_known: judgement.conditions.filter((c) => c.status === "unknown").map((c) => c.key),
        ...(open.length ? { asked_on_page: `${open.length} thing(s) to bring` } : {}),
      } : { status: "covered" }),
    };
  });
}

async function judgeCandidates(input: { subject?: string; language?: string; level?: Conditions["level"] }, context: ActionContext) {
  for (const group of groups) {
    const value = context.slyData[group.key];
    // Each group's facts come under a name only its own asker can write, and must point to its own site.
    if (Array.isArray(value)) received.set(group.id, value.slice(0, 10).map((v) => readFacts(v, group.origin)).filter((f) => f !== null));
  }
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
}

async function start() {
  await ready;
  const fromSearch = readHandover();
  showConditions();
  const button = document.getElementById("compare") as HTMLButtonElement;
  const compare = () => { button.disabled = ask(say("Compare these groups with my conditions.", "この勉強会を、私の条件で比べてください。")); setTimeout(() => { button.disabled = false; }, 5000); };
  button.addEventListener("click", compare);
  await mount({ base: page.base, greeting: say("I can ask each group's own assistant for the facts and compare them. You allow each one first.", "それぞれの勉強会のアシスタントに事実を聞いて比べます。聞く前に、1つずつ許可をお願いします。") });
  // Someone who opened a shared link starts it with the button, so their key is not used unasked.
  if (fromSearch && hasKey()) compare();
}
void start();
