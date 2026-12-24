// The bridge of a site made of files alone. There is no server to ask, so the answers come from
// sessions.json, which `ontogather static` wrote. It reads and never applies: people apply where
// the organizer's link leads.
import type { Actions } from "../../../shared/web/assistant.ts";
import { DETAILS_KEY, MOST_SESSIONS } from "../../../shared/web/details.ts";
import { FACTS_INPUT, type FactsInput } from "./facts.ts";
import { answer, type Kept } from "./kept.ts";

export function register(actions: Actions, callerOrigins: string[]) {
  actions.register({
    name: "get_event_facts", effect: "read", availability: "bridge", callerOrigins, slyData: { writes: [DETAILS_KEY] },
    inputSchema: FACTS_INPUT,
    description: "Hand the registered facts of this gathering's sessions, their public summaries and the talks to the site that asks. They go privately, not in this result. Changes nothing.",
    execute: async (input: FactsInput) => {
      const file = await fetch(new URL("../sessions.json", location.href));
      if (!file.ok) return { ok: false, reason: "The sessions of this site could not be read." };
      const found = answer(await file.json() as Kept[], input, Date.now()).slice(0, MOST_SESSIONS);
      if (input.event_id && !found.length) return { ok: false, reason: "This gathering has no session with that id." };
      return { ok: true, note: "Facts handed over privately.", sly_data: { [DETAILS_KEY]: { asked: input, sessions: found.map((k) => k.facts), notes: Object.fromEntries(found.flatMap((k) => (k.notes ? [[k.facts.event_id, k.notes]] : []))) } } };
    },
  });
}
