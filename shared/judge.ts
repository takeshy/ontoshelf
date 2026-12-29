import { define, schemaFromJSON, schemaToJSON, type ConceptJSON, type Schema, type Snapshot, type World } from "onto-ts-core";
import { sessionDiagram } from "./diagram.ts";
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
  /** Only the interactive page retains a snapshot, until the card is replaced. */
  diagram?: () => string;
}
/** `onBoard`: a board has no seats, so without them nothing is said about them. On the gathering's own site they are a fact the organizer has not given. */
export interface JudgeOptions { now?: number; lang?: "en" | "ja"; onBoard?: boolean; withDiagram?: boolean }

const EVENT = "event", APPLICATION = "application";
const languageNode = (code: string) => `lang_${code.toLowerCase()}`;
const levelNode = (level: string) => `level_${level}`;
// The concept of each condition in rules/session.md, so a result can say which one decided it.
const PART: Record<ConditionKey, string> = {
  seats: "HasSeats", deadline: "BeforeDeadline", duplicate: "FirstApplication", subject: "SubjectFits",
  language: "LanguageFits", level: "LevelFits", requires: "RequirementsMet", schedule: "FitsSchedule",
};

/** The rules of rules/session.md for this visitor. An axis they did not name is left out of MatchesRequest. `seen` is what is known of the seats: how many are left, only whether any are, or nothing, on a board. */
function buildSchema(request: MatchRequest, subjects: readonly SubjectData[], seen: Seats): { schema: Schema; matching: ConditionKey[] } {
  const unused = new Set<ConditionKey>((["subject", "language", "level"] as const).filter((key) => !request[key]));
  if (!request.busy) unused.add("schedule");
  if (seen === "elsewhere") unused.add("seats");

  const concepts: Record<string, ConceptJSON> = { ...RULES.concepts }, properties = { ...RULES.properties };
  // The conditions of a concept, which all have to hold.
  const parts = (name: string) => {
    const rules = concepts[name]?.equivalentTo;
    if (!rules?.length) throw new Error(`rules/session.md does not define ${name}.`);
    return rules;
  };
  // A subject has broader and narrower ones, so onto-ts can match it only in the rule. The other wishes are facts, in setEvent.
  const [rule, ...more] = parts(PART.subject);
  if (typeof rule === "string" || rule.op !== "hasValue" || more.length) throw new Error(`${PART.subject} in rules/session.md must ask for one value.`);
  if (request.subject) concepts[PART.subject] = { ...concepts[PART.subject], equivalentTo: [{ ...rule, value: request.subject }] };
  if (seen === "whether") concepts[PART.seats] = concepts.NotFull;
  // Keep the named conditions in the graph so the diagram and the report use the same classifications.
  const left = new Set([...unused].map((key) => PART[key]));
  for (const name of ["OpenEvent", "MatchesRequest"]) {
    concepts[name] = { ...concepts[name], equivalentTo: parts(name).filter((part) => typeof part !== "string" || !left.has(part)) };
  }
  // WaitingOpen still needs HasSeats. Without any seat facts it stays undecided.
  for (const key of unused) if (key !== "seats") delete concepts[PART[key]];
  // The file has a few subjects as an example. The real ones take their place, or none when nobody asked for a subject.
  if (!request.subject) {
    delete properties.subject;
    concepts.Event = { ...concepts.Event, properties: concepts.Event.properties?.filter((name) => name !== "subject") };
  }
  const vocabularies = request.subject ? schemaToJSON(define({ prefix: PREFIX }, (s) => addVocabulary(s, subjects))).vocabularies : {};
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

  // What the visitor wants is a fact about each language and level, as what they have is about each item.
  const want = (ids: string[], wanted: string, concept: string) => {
    for (const id of new Set([...ids, wanted])) if (id === wanted) world.individual(id).assertType(concept); else world.individual(id).assertNotType(concept);
  };
  if (request.language) want((facts.languages || []).map(languageNode), languageNode(request.language), "WantedLanguage");
  if (request.level) want(LEVELS.map(levelNode), levelNode(request.level), "WantedLevel");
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

function report(snapshot: Snapshot, target: string, concept: string, keys: ConditionKey[], items: Map<string, string>, { lang = "en", withDiagram }: JudgeOptions, request?: MatchRequest): Judgement {
  const status = snapshot.status(target, concept);
  const { language, level } = request ?? {};
  const owner = (key: ConditionKey) => (key === "duplicate" ? APPLICATION : EVENT);
  const name = (text: string) => [...items].reduce((out, [id, label]) => out.replaceAll(`:${id}`, label), text);

  const conditions = keys.map((key): Condition => {
    const part = snapshot.status(owner(key), PART[key]);
    if (key !== "requires" || part === "entailed") return { key, status: part };
    const deciding = [...items].filter(([id]) => snapshot.status(id, "OwnedItem") === part).map(([, label]) => label);
    return { key, status: part, ...(deciding.length ? { items: deciding } : {}) };
  });
  // Ask each undecided condition for the underlying fact, including items on the related event.
  const missing = status !== "unknown" ? [] : conditions.flatMap(({ key, status: part }) => {
    if (part !== "unknown") return [];
    return snapshot.missingFacts(owner(key), PART[key], { recursive: true, lang }).map((need) => {
      const item = need.individual ? items.get(need.individual) : undefined;
      return { condition: key, ...(item === undefined ? {} : { item }), message: name(need.message) };
    });
  });
  const explanation = status === "entailed"
    ? snapshot.explain(target, concept, { lang }) : snapshot.explainNot(target, concept, { lang });
  const closed = status === "refuted" && snapshot.status(EVENT, "OpenEvent") === "refuted";
  const sources = snapshot.report(target, { concepts: [concept], lang }).concepts[0]?.factSources || [];
  return {
    status, conditions, missing, explanation: name(explanation),
    ...(withDiagram ? { diagram: () => sessionDiagram(snapshot, target, concept, lang, { language, level }) } : {}),
    ...(closed ? { eventExplanation: name(snapshot.explainNot(EVENT, "OpenEvent", { lang })) } : {}),
    sources: sources.map((s) => s.url).filter((url): url is string => !!url),
  };
}

/** Only the gathering knows about invitations. Keep them out of the public feed. */
export interface PresenterFacts { available: boolean; invited?: boolean; presenting?: boolean }
export interface ApplicationJudgement extends Judgement {
  waiting: Status;
  waitingOpen: Status;
  presenter: Status;
}

/** All three options use one snapshot. Without a sign-in we don't know who applied. */
export function judgeApplication(facts: EventFacts, duplicate: boolean | undefined, options: JudgeOptions & { presenter?: PresenterFacts } = {}): ApplicationJudgement {
  const { now = Date.now(), onBoard = false, presenter } = options;
  const { schema, matching } = buildSchema({}, [], seatsSeen(facts, onBoard));
  const world = schema.newWorld();
  const items = setEvent(world, facts, {}, now, () => false);
  const event = world.get(EVENT);
  event.set("waitingEnabled", !facts.no_waiting);
  if (facts.starts_at) event.set("started", now >= Date.parse(facts.starts_at));
  if (presenter) event.set("presenterAvailable", presenter.available);
  const application = world.individual(APPLICATION, { type: "Application" });
  application.set("event", [EVENT]).closeProperty("event");
  if (duplicate !== undefined) application.set("duplicate", duplicate);
  if (presenter?.invited !== undefined) application.set("invited", presenter.invited);
  if (presenter?.presenting !== undefined) application.set("presenting", presenter.presenting);
  const snapshot = world.reason();
  return {
    ...report(snapshot, APPLICATION, "AcceptedApplication", [...matching.filter((k) => k !== "requires"), "duplicate"], items, options),
    waiting: snapshot.status(APPLICATION, "WaitlistApplication"),
    waitingOpen: snapshot.status(EVENT, "WaitingOpen"),
    presenter: snapshot.status(APPLICATION, "PresenterApplication"),
  };
}

/** 条件に合うか. */
export function judgeMatch(facts: EventFacts, request: MatchRequest, subjects: readonly SubjectData[], options: JudgeOptions = {}): Judgement {
  const { now = Date.now(), onBoard = false } = options;
  const ids = new Set(subjects.map((s) => s.id));
  if (request.subject && !ids.has(request.subject)) throw new Error(`Unknown subject: ${request.subject}`);
  const { schema, matching } = buildSchema(request, subjects, seatsSeen(facts, onBoard));
  const world = schema.newWorld();
  const items = setEvent(world, facts, request, now, (id) => ids.has(id));
  return report(world.reason(), EVENT, "MatchesRequest", matching, items, options, request);
}

/** A signed-out visitor may still sign in. The server requires a definite yes before writing. */
export const onlyFull = (judgement: Judgement) => "waitingOpen" in judgement && judgement.waitingOpen === "entailed"
  && "waiting" in judgement && judgement.waiting !== "refuted";

/** What the result comes to, in one or two sentences. An undecided one says what is settled, so that it does not read as a refusal. */
export function conclusion(judgement: Judgement, lang: "en" | "ja"): string {
  const say = (en: string, ja: string) => (lang === "ja" ? ja : en), { status, conditions } = judgement;
  if (!conditions.some((c) => c.key === "duplicate")) {
    return status === "entailed" ? say("This session fits. Every condition below is met.", "この回は合います。下の条件をすべて満たしています。")
      : status === "refuted" ? say("This session does not fit. A condition below is not met.", "この回は合いません。下に、満たさない条件があります。")
      : say("Nothing rules this session out, but a condition below is not known yet.", "合わない条件はありません。ただし、まだ分からない条件が下にあります。");
  }
  const refused = refusal(judgement, lang);
  if (refused) return onlyFull(judgement) ? refused + say(" You can join the waiting list.", "キャンセル待ちに申し込めます。") : refused;
  const open = say("Seats are left, and the deadline has not passed.", "席は空いていて、締め切り前です。");
  return open + (status === "entailed" ? say(" You can apply.", "申し込めます。") : say(" Sign in to check whether you have already applied.", "申し込み済みかどうかは、ログインすると確かめられます。"));
}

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
