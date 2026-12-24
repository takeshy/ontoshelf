import { FORMATS, LEVELS, type Conditions } from "../../shared/types.ts";
import type { SearchResult } from "../server/search.ts";
import { ask, mount, type Actions } from "../../shared/web/assistant.ts";
import { api, lang, localTimes, say, when } from "../../shared/web/common.ts";
import { offerInChat } from "./candidates.ts";
import { visitLinks } from "./visit.ts";
import { HANDOVER } from "./handover.ts";
import { pickBox, pickToAsk } from "./pick.ts";
import { onDeviceGuide } from "./on-device-guide.ts";

type Result = SearchResult & { today: string };
/** What the last search returned, for this computer's AI. */
let shown: Result | undefined;
let last: Conditions | undefined;

interface Search { subject?: string; language?: string; from?: string; to?: string; level?: Conditions["level"]; format?: Conditions["format"] }
async function searchGroups(input: Search) {
  const params = new URLSearchParams({ lang });
  for (const [key, value] of Object.entries(input)) if (value !== undefined && value !== "") params.set(key, String(value));
  let result: Result;
  shown = undefined;
  try { result = await api(`/api/search?${params}`); } catch (error) { return { ok: false, reason: (error as Error).message }; }
  shown = result;
  const { subject: _, ...rest } = input;
  last = { ...rest, ...(result.subject ? { subject: result.subject.id } : {}), events: Object.fromEntries(result.groups.flatMap((g) => (g.event ? [[g.group, g.event.event_id]] : []))) };
  offerInChat(result.groups.map((g) => ({ group: { id: g.group, name: g.name, origin: new URL(g.site).origin }, facts: g.event })), pickBox);
  // Only typed facts and short names reach the model. The organizer's prose never does.
  return {
    ok: true, today: result.today, status: result.status, subject: result.subject, widened_from: result.widenedFrom, groups_found: result.total,
    // The visitor sees them all. The first ones suit best, and are enough to speak about.
    groups: result.groups.slice(0, 5).map((g) => ({ id: g.group, name: g.name, ...(g.event ? { session: { title: g.event.title, when: when(g.event.starts_at), languages: g.event.languages, level: g.event.level, format: g.event.format, ...(g.event.capacity === undefined ? {} : { seats_left: Math.max(0, g.event.capacity - (g.event.registered || 0)) }), deadline: when(g.event.deadline), things_to_bring_on_page: g.event.requires?.length || 0 } } : {}) })),
    choices: result.choices?.map((c) => ({ id: c.id, name: c.name })),
  };
}

/** Leaves the visitor's conditions for the page that asks, and gives its address. */
function handOver(ids: string[]) {
  if (last) sessionStorage.setItem(HANDOVER, JSON.stringify({ groups: ids, conditions: last }));
  return `/ask/${ids.join(",")}/`;
}

export function registerActions(actions: Actions) {
  const text = (description: string, maxLength = 80) => ({ type: "string", maxLength, description });
  actions.register({
    name: "search_groups", effect: "read", availability: "local-only",
    description: "Search the gatherings on this service. Returns the first matches, with the soonest fitting session of each, if one is planned. Leave out any field the visitor did not name. Changes nothing.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        subject: text("The subject in the visitor's own words, such as TypeScript or 語学, or an id from an earlier result's choices."),
        language: text("Language the session is held in, as a code: en, ja, de.", 12),
        from: text("Earliest start, ISO 8601 with an offset.", 32), to: text("Latest start, ISO 8601 with an offset.", 32),
        level: { type: "string", enum: [...LEVELS], description: "Who the session is for." },
        format: { type: "string", enum: [...FORMATS], description: "How the session is run." },
      },
    },
    execute: searchGroups,
  });
}

if (typeof document !== "undefined") {
  localTimes(); visitLinks();
  for (const row of document.querySelectorAll<HTMLElement>("#found [data-group]")) row.querySelector("div")!.append(pickBox(row.dataset.group!, row.dataset.name!));
  pickToAsk((ids) => location.assign(handOver(ids)));
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) button.addEventListener("click", () => ask(button.dataset.ask!));
  void mount({ base: `${location.origin}/`, onDevice: { can: say("It can search for gatherings.", "できるのはコミュニティを探すことです。"), chat: (fill) => onDeviceGuide(fill, () => shown) }, greeting: say("Hi. Tell me what you want to learn, and the language, level or time that suits you.", "こんにちは。学びたいことと、言語やレベル、時期の希望を教えてください。") });
}
