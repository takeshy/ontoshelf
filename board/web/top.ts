import { FORMATS, LEVELS, type Conditions } from "../../shared/types.ts";
import type { SearchResult } from "../server/search.ts";
import { ask, mount, type Actions } from "../../shared/web/assistant.ts";
import { api, el, lang, localTimes, page, say, when } from "../../shared/web/common.ts";
import { conditionList, diagramButton, statusText } from "../../shared/web/judgement.ts";
import { judgeSample } from "./sample.ts";
import { offerInChat, remover } from "./candidates.ts";
import { visitLinks } from "./visit.ts";
import { askTogether, HANDOVER, MOST_ASKED } from "./handover.ts";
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
  offerInChat(result.groups.map((g) => ({ group: { id: g.group, name: g.name, origin: new URL(g.site).origin }, facts: g.event })), (ids) => location.assign(askAbout(ids)));
  // Only typed facts and short names reach the model. The organizer's prose never does.
  return {
    ok: true, today: result.today, status: result.status, subject: result.subject, widened_from: result.widenedFrom, groups_found: result.total,
    // The visitor sees them all. The first ones suit best, and are enough to speak about.
    groups: result.groups.slice(0, 5).map((g) => ({ id: g.group, name: g.name, ...(g.event ? { session: { title: g.event.title, when: when(g.event.starts_at), languages: g.event.languages, level: g.event.level, format: g.event.format, deadline: when(g.event.deadline), things_to_bring_on_page: g.event.requires?.length || 0 } } : {}) })),
    choices: result.choices?.map((c) => ({ id: c.id, name: c.name })),
  };
}

/** Leaves the visitor's conditions for the page that asks. */
function handOver(groups: string[], conditions: Conditions | undefined) {
  try { sessionStorage.setItem(HANDOVER, JSON.stringify({ groups, conditions })); } catch { /* storage is off */ }
}
function askAbout(ids: string[]) {
  handOver(ids, last);
  return `/ask/${ids}/`;
}

/** The list's own links hand over what the list was searched for, or nothing, so that an earlier search does not stay. */
function askLinks() {
  document.getElementById("found")?.addEventListener("click", (event) => {
    const ids = /^\/ask\/([a-z0-9,-]+)\/$/.exec((event.target as Element).closest<HTMLAnchorElement>("a[href]")?.pathname || "")?.[1];
    if (ids) handOver(ids.split(","), page.searched);
  });
}

/** Shows on the start page how a session is judged, before the visitor has searched for anything. */
function showSample() {
  const box = document.getElementById("sample");
  if (!box) return;
  const judgement = judgeSample(lang);
  box.append(el("div", { className: judgement.status }, el("p", { className: "verdict" }, statusText(judgement.status)), conditionList(judgement)),
    diagramButton(judgement, say("Sample: a TypeScript session for beginners", "見本：初級のTypeScriptの回")));
  box.hidden = false;
}

/** Lets the visitor take gatherings off the results, down to the ones to ask at once. */
function narrowList() {
  const link = document.querySelector<HTMLAnchorElement>("#together a"), rows = () => [...document.querySelectorAll<HTMLElement>("#found [data-group]")];
  if (!link) return;
  const draw = () => {
    const kept = rows(), some = kept.slice(0, MOST_ASKED).map((r) => r.dataset.group!);
    link.href = `/ask/${some}/`; link.textContent = askTogether(some.length, kept.length, lang);
    link.parentElement!.hidden = some.length < 2;
    if (kept.length < 2) for (const button of document.querySelectorAll("#found .remove")) button.remove();
  };
  for (const row of rows()) row.append(remover(row.dataset.name!, () => { row.remove(); draw(); }));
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
        language: text("Only if the visitor explicitly asks for sessions held in a particular language. Use a code such as en, ja or de.", 12),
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
  narrowList(); askLinks(); showSample();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ask]")) button.addEventListener("click", () => ask(button.dataset.ask!));
  void mount({ base: `${location.origin}/`, onDevice: { can: say("It can search for gatherings.", "できるのはコミュニティを探すことです。"), chat: (fill) => onDeviceGuide(fill, () => shown) }, greeting: say("Hi. Tell me what you want to learn, and the language, level or time that suits you.", "こんにちは。学びたいことと、言語やレベル、時期の希望を教えてください。") });
}
