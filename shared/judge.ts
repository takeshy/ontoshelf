import {
  allValuesFrom, dataSomeValuesFrom, define, hasValue, intersectionOf, someValuesFrom,
  type Schema, type Snapshot, type World,
} from "onto-ts-core";
import { compute, fold } from "./facts.ts";
import { LEVELS, type EventFacts, type MatchRequest, type Status } from "./types.ts";
import { addVocabulary, PREFIX, VOCABULARY, type SubjectData } from "./vocab.ts";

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

type Rule = ReturnType<typeof hasValue> | ReturnType<typeof allValuesFrom>;
const EVENT = "event", APPLICATION = "application";
const languageNode = (code: string) => `lang_${code.toLowerCase()}`;
const levelNode = (level: string) => `level_${level}`;
// Each condition also has a concept of its own, so a result can say which one decided it.
const PART: Record<ConditionKey, string> = {
  seats: "HasSeats", deadline: "BeforeDeadline", duplicate: "FirstApplication", subject: "SubjectFits",
  language: "LanguageFits", level: "LevelFits", requires: "RequirementsMet", schedule: "FitsSchedule",
};
const PROPERTY: Record<string, ConditionKey> = {
  seatsLeft: "seats", full: "seats", deadlinePassed: "deadline", duplicate: "duplicate", subject: "subject",
  language: "language", level: "level", requires: "requires", scheduleClash: "schedule",
};

/** The rules of the plan. An axis the visitor did not name is left out of MatchesRequest. `seen` is what is known of the seats: how many are left, only whether any are, or nothing, on a board. */
function buildSchema(request: MatchRequest, subjects: readonly SubjectData[], seen: Seats): { schema: Schema; matching: ConditionKey[] } {
  const matching: ConditionKey[] = seen === "elsewhere" ? ["deadline"] : ["seats", "deadline"];
  const schema = define({ prefix: PREFIX }, (s) => {
    if (request.subject) addVocabulary(s, subjects);
    s.concept("Event", (c) => {
      c.property("seatsLeft", { type: "integer", functional: true });
      c.property("full", { type: "boolean", functional: true });
      c.property("deadlinePassed", { type: "boolean", functional: true });
      if (request.subject) c.property("subject", { vocabulary: VOCABULARY, multiple: true });
      c.property("language", { multiple: true });
      c.property("level", { multiple: true });
      c.property("requires", { multiple: true });
      c.property("scheduleClash", { type: "boolean", functional: true });
    });
    s.concept("Application", (c) => {
      c.property("event", { multiple: true });
      c.property("duplicate", { type: "boolean", functional: true });
    });
    s.concept("OwnedItem", () => {});

    const seats = seen === "whether" ? hasValue("full", false) : dataSomeValuesFrom("seatsLeft", { gte: 1 });
    const deadline = hasValue("deadlinePassed", false);
    const first = hasValue("duplicate", false);
    s.concept("OpenEvent", (c) => c.equivalentTo(seen === "elsewhere" ? deadline : intersectionOf(seats, deadline)));
    s.concept("AcceptedApplication", (c) => c.equivalentTo(intersectionOf(someValuesFrom("event", { isA: "OpenEvent" }), first)));
    s.concept(PART.seats, (c) => c.equivalentTo(seats));
    s.concept(PART.deadline, (c) => c.equivalentTo(deadline));
    s.concept(PART.duplicate, (c) => c.equivalentTo(first));

    const parts: Rule[] = [];
    const add = (key: ConditionKey, rule: Rule) => {
      parts.push(rule); matching.push(key);
      s.concept(PART[key], (c) => c.equivalentTo(rule));
    };
    if (request.subject) add("subject", hasValue("subject", request.subject, { includeNarrower: true }));
    if (request.language) add("language", hasValue("language", languageNode(request.language)));
    if (request.level) add("level", hasValue("level", levelNode(request.level)));
    add("requires", allValuesFrom("requires", { isA: "OwnedItem" }));
    if (request.busy) add("schedule", hasValue("scheduleClash", false));
    s.concept("MatchesRequest", (c) => c.equivalentTo(intersectionOf("OpenEvent", ...parts)));
  });
  return { schema, matching };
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
