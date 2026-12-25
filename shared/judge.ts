import { define, schemaFromJSON, schemaToJSON, type ConceptJSON, type FillerJSON, type Schema, type Snapshot, type World } from "onto-ts-core";
import { compute, fold } from "./facts.ts";
import { RULES } from "./rules.ts";
import { LEVELS, type EventFacts, type MatchRequest, type Status } from "./types.ts";
import { addVocabulary, PREFIX, type SubjectData } from "./vocab.ts";

export type ConditionKey = "seats" | "deadline" | "duplicate" | "subject" | "language" | "level" | "requires" | "schedule";
export interface Condition {
  key: ConditionKey;
  status: Status;
  /** For "requires": the items that decide it, or that nobody answered yet. */
  items?: string[];
}
export interface Judgement {
  status: Status;
  /** One row per condition of the rule, in rule order. */
  conditions: Condition[];
  /** onto-ts's own proof, counterexample or list of open points. */
  explanation: string;
  /** Why the session itself is closed, when that is the reason. */
  eventExplanation?: string;
  /** The facts that would settle an undecided result. */
  missing: { condition: ConditionKey; item?: string; message: string }[];
  /** The pages the facts came from. */
  sources: string[];
  /** The organizer takes no waiting list. */
  noWaiting?: true;
}
/** `onBoard`: a board has no seats, so without them nothing is said about them. On the gathering's own site they are a fact the organizer has not given. */
export interface JudgeOptions { now?: number; lang?: "en" | "ja"; onBoard?: boolean }

const EVENT = "event", APPLICATION = "application";
const languageNode = (code: string) => `lang_${code.toLowerCase()}`;
const levelNode = (level: string) => `level_${level}`;
// The concept of each condition in rules/session.md, so a result can say which one decided it.
const PART: Record<ConditionKey, string> = {
  seats: "HasSeats", deadline: "BeforeDeadline", duplicate: "FirstApplication", subject: "SubjectFits",
  language: "LanguageFits", level: "LevelFits", requires: "RequirementsMet", schedule: "FitsSchedule",
};
const PROPERTY: Record<string, ConditionKey> = {
  seatsLeft: "seats", full: "seats", deadlinePassed: "deadline", duplicate: "duplicate", subject: "subject",
  language: "language", level: "level", requires: "requires", scheduleClash: "schedule",
};

/** The rules of rules/session.md for this visitor. An axis they did not name is left out of MatchesRequest. `seen` is what is known of the seats: how many are left, only whether any are, or nothing, on a board. */
function buildSchema(request: MatchRequest, subjects: readonly SubjectData[], seen: Seats): { schema: Schema; matching: ConditionKey[] } {
  const wanted: Partial<Record<ConditionKey, string>> = {
    subject: request.subject, language: request.language && languageNode(request.language), level: request.level && levelNode(request.level),
  };
  const unused = new Set<ConditionKey>((["subject", "language", "level"] as const).filter((key) => !wanted[key]));
  if (!request.busy) unused.add("schedule");
  if (seen === "elsewhere") unused.add("seats");

  const concepts: Record<string, ConceptJSON> = { ...RULES.concepts }, properties = { ...RULES.properties };
  // The conditions of a concept, which all have to hold.
  const parts = (name: string) => {
    const rules = concepts[name]?.equivalentTo;
    if (!rules?.length) throw new Error(`rules/session.md does not define ${name}.`);
    return rules;
  };
  for (const key of ["subject", "language", "level"] as const) {
    const [rule, ...more] = parts(PART[key]), value = wanted[key];
    if (typeof rule === "string" || rule.op !== "hasValue" || more.length) throw new Error(`${PART[key]} in rules/session.md must ask for one value.`);
    if (value) concepts[PART[key]] = { ...concepts[PART[key]], equivalentTo: [{ ...rule, value }] };
  }
  if (seen === "whether") concepts[PART.seats] = concepts.NotFull;
  // Each condition is written out where it is used: onto-ts then names the missing fact itself, not only the condition.
  const left = new Set<FillerJSON>([...unused].map((key) => PART[key])), named = new Set<FillerJSON>(Object.values(PART));
  for (const name of ["OpenEvent", "AcceptedApplication", "MatchesRequest"]) {
    const rules = parts(name).filter((part) => !left.has(part)).flatMap((part) => (typeof part === "string" && named.has(part) ? parts(part) : part));
    concepts[name] = { ...concepts[name], equivalentTo: rules };
  }
  for (const key of unused) delete concepts[PART[key]];
  // The file has a few subjects as an example. The real ones take their place, or none when nobody asked for a subject.
  if (!wanted.subject) {
    delete properties.subject;
    concepts.Event = { ...concepts.Event, properties: concepts.Event.properties?.filter((name) => name !== "subject") };
  }
  const vocabularies = wanted.subject ? schemaToJSON(define({ prefix: PREFIX }, (s) => addVocabulary(s, subjects))).vocabularies : {};
  const matching = (["seats", "deadline", "subject", "language", "level", "requires", "schedule"] as const).filter((key) => !unused.has(key));
  return { schema: schemaFromJSON({ ...RULES, vocabularies, properties, concepts }), matching };
}

type Seats = "count" | "whether" | "elsewhere";
const seatsSeen = (facts: EventFacts, onBoard: boolean): Seats => { const { full, seatsLeft } = compute(facts, 0); return full !== undefined ? "whether" : onBoard && seatsLeft === undefined ? "elsewhere" : "count"; };

function setEvent(world: World, facts: EventFacts, request: MatchRequest, now: number, known: (id: string) => boolean) {
  const source = facts.source ? { source: "page" } : {};
  if (facts.source) world.source("page", { name: facts.event_id, url: facts.source });
  const event = world.individual(EVENT, { type: "Event", ...source });
  const values = compute(facts, now, request.busy);
  if (values.seatsLeft !== undefined) event.set("seatsLeft", values.seatsLeft, source);
  if (values.full !== undefined) event.set("full", values.full, source);
  if (values.deadlinePassed !== undefined) event.set("deadlinePassed", values.deadlinePassed, source);
  if (values.scheduleClash !== undefined) event.set("scheduleClash", values.scheduleClash);
  if (request.subject && facts.subjects) {
    const ids = facts.subjects.filter(known);
    if (ids.length) event.set("subject", ids, source);
  }

  // Different codes are different languages, and so with levels. Without this, onto-ts would
  // allow "English" and "Japanese" to be two names for one thing.
  const node = (ids: string[]) => {
    for (const id of new Set(ids)) if (!world.has(id)) world.individual(id);
    const all = [...new Set(ids)];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => world.assertDifferent(a, b)));
  };
  node([...(facts.languages || []), ...(request.language ? [request.language] : [])].map(languageNode));
  node(LEVELS.map(levelNode));
  // A registered list is complete, so the session can be ruled out. A list nobody registered stays open.
  if (facts.languages) event.set("language", facts.languages.map(languageNode), source).closeProperty("language", source);
  if (facts.level) event.set("level", facts.level.map(levelNode), source).closeProperty("level", source);

  const items = new Map<string, string>();
  if (facts.requires) {
    const has = new Set((request.has || []).map(fold)), lacks = new Set((request.lacks || []).map(fold));
    facts.requires.forEach((name, i) => {
      const id = `item_${i}`;
      items.set(id, name);
      world.individual(id);
      if (lacks.has(fold(name))) world.assertNotType(id, "OwnedItem");
      else if (has.has(fold(name))) world.get(id).assertType("OwnedItem");
    });
    if (items.size) event.set("requires", [...items.keys()], source);
    event.closeProperty("requires", source);
  }
  return items;
}

function report(snapshot: Snapshot, target: string, concept: string, keys: ConditionKey[], items: Map<string, string>, lang: "en" | "ja"): Judgement {
  const status = snapshot.status(target, concept);
  const owner = (key: ConditionKey) => (key === "duplicate" ? APPLICATION : EVENT);
  const needs = status === "unknown" ? snapshot.missingFacts(target, concept, { recursive: true, lang }) : [];
  const name = (text: string) => [...items].reduce((out, [id, label]) => out.replaceAll(`:${id}`, label), text);

  const conditions = keys.map((key): Condition => {
    const part = snapshot.status(owner(key), PART[key]);
    if (key !== "requires" || part === "entailed") return { key, status: part };
    const deciding = [...items].filter(([id]) => snapshot.status(id, "OwnedItem") === part).map(([, label]) => label);
    return { key, status: part, ...(deciding.length ? { items: deciding } : {}) };
  });
  const missing = needs.flatMap((need) => {
    const item = need.individual ? items.get(need.individual) : undefined;
    const condition = item !== undefined ? "requires" : PROPERTY[need.property || need.path?.at(-1) || ""];
    return condition ? [{ condition, ...(item === undefined ? {} : { item }), message: name(need.message) }] : [];
  });
  const explanation = status === "entailed"
    ? snapshot.explain(target, concept, { lang }) : snapshot.explainNot(target, concept, { lang });
  const closed = status === "refuted" && snapshot.status(EVENT, "OpenEvent") === "refuted";
  const sources = snapshot.report(target, { concepts: [concept], lang }).concepts[0]?.factSources || [];
  return {
    status, conditions, missing, explanation: name(explanation),
    ...(closed ? { eventExplanation: name(snapshot.explainNot(EVENT, "OpenEvent", { lang })) } : {}),
    sources: sources.map((s) => s.url).filter((url): url is string => !!url),
  };
}

/** 申し込めるか. `duplicate` is left out when nobody knows whether the visitor applied before. */
export function judgeApplication(facts: EventFacts, duplicate: boolean | undefined, { now = Date.now(), lang = "en", onBoard = false }: JudgeOptions = {}): Judgement {
  const { schema, matching } = buildSchema({}, [], seatsSeen(facts, onBoard));
  const world = schema.newWorld();
  const items = setEvent(world, facts, {}, now, () => false);
  const application = world.individual(APPLICATION, { type: "Application" });
  application.set("event", [EVENT]).closeProperty("event");
  if (duplicate !== undefined) application.set("duplicate", duplicate);
  return { ...report(world.reason(), APPLICATION, "AcceptedApplication", [...matching.filter((k) => k !== "requires"), "duplicate"], items, lang), ...(facts.no_waiting ? { noWaiting: true as const } : {}) };
}

/** 条件に合うか. */
export function judgeMatch(facts: EventFacts, request: MatchRequest, subjects: readonly SubjectData[], { now = Date.now(), lang = "en", onBoard = false }: JudgeOptions = {}): Judgement {
  const ids = new Set(subjects.map((s) => s.id));
  if (request.subject && !ids.has(request.subject)) throw new Error(`Unknown subject: ${request.subject}`);
  const { schema, matching } = buildSchema(request, subjects, seatsSeen(facts, onBoard));
  const world = schema.newWorld();
  const items = setEvent(world, facts, request, now, (id) => ids.has(id));
  return report(world.reason(), EVENT, "MatchesRequest", matching, items, lang);
}

/** Whether a full session is all that stands in the way, so the visitor can join its waiting list, if it has one. */
export const onlyFull = ({ conditions, noWaiting }: Judgement) => !noWaiting && conditions.some((c) => c.key === "seats" && c.status === "refuted")
  && conditions.every((c) => c.key === "seats" || (c.key === "deadline" ? c.status === "entailed" : c.status !== "refuted"));

/** Why a session does not accept an application, in words for people. Empty when nothing stands in the way. */
export function refusal(judgement: Judgement, lang: "en" | "ja"): string {
  const say = (en: string, ja: string) => (lang === "ja" ? ja : en);
  const reasons = judgement.conditions.filter((c) => c.status === "refuted").map((c) =>
    c.key === "seats" ? say("No seats are left.", "満席です。")
    : c.key === "deadline" ? say("The deadline has passed.", "締め切りを過ぎています。")
    : say("You have already applied to this session.", "この回には申し込み済みです。"));
  if (reasons.length) return reasons.join(" ");
  const missing = judgement.conditions.filter((c) => c.status === "unknown" && c.key !== "duplicate").map((c) => (c.key === "seats" ? say("the capacity", "定員") : say("the deadline", "締め切り")));
  return !missing.length ? "" : say(`The organizer has not registered ${missing.join(" or ")} yet, so applications are not open.`, `主催が${missing.join("と")}をまだ登録していないので、申し込めません。`);
}
