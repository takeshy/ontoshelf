import { schemaFromJSON } from "onto-ts-core";
import { readRules } from "./rules.ts";

declare const ASSISTANT_RULES: string;
const rules = schemaFromJSON(typeof ASSISTANT_RULES === "string" ? JSON.parse(ASSISTANT_RULES)
  : readRules(process.getBuiltinModule("node:fs").readFileSync(new URL("./rules/assistant.md", import.meta.url), "utf8")));

// The bindings this application implements. Never run a tool name supplied by a model.
const actions = [
  "website_search_groups", "website_judge_candidates", "website_prepare_question", "ask_gatherings",
  "forward_request", "website_show_answers", "website_get_event_facts", "website_get_participation",
  "website_get_minutes", "website_check_application", "website_check_match", "website_apply_to_event",
] as const;

type Role = "Guide" | "Asker" | "Relay" | "Provider" | "Gathering";
interface Turn { called: string[]; offers: (name: string) => boolean }
interface Observations {
  intent?: string;
  conditions?: boolean;
  fixedRequest?: boolean;
  /** The complete, validated list from this turn's successful preparation. */
  recipients?: string[];
}

/** Derive the next step afresh, including when only some of the peers have returned. */
export function route(role: Role, now: Turn, facts: Observations, schema = rules) {
  const world = schema.newWorld(), turn = world.individual("turn", { type: role });
  turn.set("initial", !now.called.length).set("displayed", now.called.includes("website_show_answers"));
  if (facts.intent !== undefined) turn.set("intent", facts.intent);
  if (facts.conditions !== undefined) turn.set("conditions", facts.conditions);
  if (facts.fixedRequest !== undefined) turn.set("fixedRequest", facts.fixedRequest);

  const peers = (facts.recipients || []).map((name, i) => {
    const id = `recipient_${i}`;
    world.individual(id, { type: "Recipient" }).set("finished", now.called.includes(name));
    return { name, id };
  });
  if (peers.length) turn.set("recipients", peers.map((p) => p.id)).closeProperty("recipients");

  const snapshot = world.reason();
  const candidates = actions.filter((name) => snapshot.status("turn", name) === "entailed");
  const pending = peers.filter(({ id }) => snapshot.status(id, "Pending") === "entailed").map((p) => p.name);
  const action = candidates.length === 1 ? candidates[0] : undefined;
  if (!action) return;
  if (action === "ask_gatherings") {
    if (!pending.length || !pending.every(now.offers)) return;
  } else if (action !== "forward_request" && (!now.offers(action) || now.called.includes(action))) return;
  // A change to the rules must never turn an inquiry into an application.
  if (action === "website_apply_to_event" && (role !== "Gathering" || facts.intent !== "apply")) return;
  return { action, pending };
}
