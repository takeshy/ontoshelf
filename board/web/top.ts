import { FORMATS, LEVELS, type Conditions } from "../../shared/types.ts";
import type { SearchResult } from "../server/search.ts";
import { ask, mount, whenAnswered, type Actions } from "../../shared/web/assistant.ts";
import { api, el, lang, localTimes, say, when } from "../../shared/web/common.ts";
import { open, visitLinks, visitPath } from "./visit.ts";
import { HANDOVER } from "./handover.ts";
import { onDeviceGuide } from "./on-device-guide.ts";

type Result = SearchResult & { today: string };
/** What the last search returned, for this computer's AI. */
let shown: Result | undefined;
let last: { conditions: Conditions; sites: Map<string, { site: string; name: string }> } | undefined;

interface Search { subject?: string; language?: string; from?: string; to?: string; level?: Conditions["level"]; format?: Conditions["format"]; covered?: boolean }
async function searchGroups(input: Search) {
  const params = new URLSearchParams({ lang });
  for (const [key, value] of Object.entries(input)) if (value !== undefined && value !== "" && value !== false) params.set(key, String(value));
  let result: Result;
  shown = undefined;
  try { result = await api(`/api/search?${params}`); } catch (error) { return { ok: false, reason: (error as Error).message }; }
  shown = result;
  const { subject: _, covered, ...rest } = input;
  last = {
    conditions: { ...rest, ...(result.subject ? (covered ? { covered: result.subject.id } : { subject: result.subject.id }) : {}), ...(covered ? {} : { events: Object.fromEntries(result.groups.map((g) => [g.group, g.event.event_id])) }) },
    sites: new Map(result.groups.map((g) => [g.group, { site: g.site, name: g.name }])),
  };
  // Only typed facts and short names reach the model. The organizer's prose never does.
  return {
    ok: true, today: result.today, status: result.status, subject: result.subject, widened_from: result.widenedFrom, groups_found: result.total,
    groups: result.groups.map((g) => ({ id: g.group, name: g.name, session: { title: g.event.title, when: when(g.event.starts_at), languages: g.event.languages, level: g.event.level, format: g.event.format } })),
    choices: result.choices?.map((c) => ({ id: c.id, name: c.name })),
  };
}

/** Leaves the visitor's conditions for the comparison page, and gives its address. */
function handOver(ids: string[]) {
  sessionStorage.setItem(HANDOVER, JSON.stringify({ groups: ids, conditions: last?.conditions }));
  return `/compare/${ids.join(",")}/`;
}

function openGroups({ groups }: { groups: string[] }) {
  const ids = [...new Set(groups)];
  if (!last || !ids.every((id) => last!.sites.has(id))) return { ok: false, reason: "Use ids from the last website_search_groups result." };
  const one = ids.length === 1 ? last.sites.get(ids[0])! : undefined;
  const url = one ? visitPath(ids[0]) : handOver(ids);
  whenAnswered(() => {
    const note = el("p", { className: "next", role: "status" }, one ? say(`Next: ${one.name}'s site. `, `次は${one.name}のサイトです。`) : say("Next: the comparison page. ", "次は比較ページです。"), el("a", { href: url }, say("Go now", "今すぐ移る")));
    document.getElementById("assistant")!.append(note);
    setTimeout(() => { note.remove(); if (one) void open(url); else location.assign(url); }, 3500);
  });
  return { ok: true, opens: one ? "the group's own site" : "the comparison page", note: "It opens after your answer." };
}

export function registerActions(actions: Actions) {
  const text = (description: string, maxLength = 80) => ({ type: "string", maxLength, description });
  actions.register({
    name: "search_groups", effect: "read", availability: "local-only",
    description: "Search the study groups on this service. Returns the best matches only, three at most, with the soonest fitting session of each. Leave out any field the visitor did not name. Changes nothing.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        subject: text("The subject in the visitor's own words, such as TypeScript or 語学, or an id from an earlier result's choices."),
        language: text("Language the session is held in, as a code: en, ja, de.", 12),
        from: text("Earliest start, ISO 8601 with an offset.", 32), to: text("Latest start, ISO 8601 with an offset.", 32),
        level: { type: "string", enum: [...LEVELS], description: "Who the session is for." },
        format: { type: "string", enum: [...FORMATS], description: "How the session is run." },
        covered: { type: "boolean", description: "true to find groups that already covered the subject in a past session." },
      },
    },
    execute: searchGroups,
  });
  actions.register({
    name: "open_groups", effect: "write", availability: "local-only",
    description: "After a search, open the comparison page for two or three groups, or one group's own site. It opens once your answer is finished. Call it once.",
    inputSchema: { type: "object", additionalProperties: false, required: ["groups"], properties: { groups: { type: "array", minItems: 1, maxItems: 3, items: text("A group id from the last search.", 64), description: "Group ids from the last search." } } },
    execute: openGroups,
  });
}

if (typeof document !== "undefined") {
  localTimes(); visitLinks();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) button.addEventListener("click", () => ask(button.dataset.ask!));
  void mount({ base: `${location.origin}/`, onDevice: { can: say("It can search for study groups.", "できるのは勉強会を探すことです。"), chat: (fill) => onDeviceGuide(fill, () => shown, (ids) => location.assign(handOver(ids))) }, greeting: say("Hi. Tell me what you want to learn, and the language, level or time that suits you.", "こんにちは。学びたいことと、言語やレベル、時期の希望を教えてください。") });
}
