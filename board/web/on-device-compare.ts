import { conditionName } from "../../shared/web/judgement.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { ANOTHER_AI, type ChatRequest } from "../../shared/web/assistant.ts";
import { lang, say } from "../../shared/web/common.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import { answered, call, plain, told, turn } from "../../shared/web/steps.ts";
import { read } from "./reading.ts";

interface Row { name: string; status: string; when?: string; link?: string; not_met?: string[]; not_known?: string[]; asked_on_page?: string }
const OTHER = say("This computer's AI can only compare these groups. You can change the subject, the language or the level. For other questions, use another AI, such as Otari.", "このパソコンのAIにできるのは、この勉強会を比べることだけです。分野、言語、レベルの条件は変えられます。ほかの質問には、Otariなど別のAIをお使いください。");

export function inWords(row: Row): string {
  const names = (keys: string[] = []) => keys.map((k) => conditionName(k as never)).join(say(", ", "、"));
  const status = row.status === "entailed" ? say("fits your conditions", "条件に合います") : row.status === "covered" ? say("has covered it", "扱ったことがあります") : row.status === "not_covered" ? say("has not covered it", "扱った回はありません")
    : row.status === "refuted" ? say(`does not fit (${names(row.not_met)})`, `条件に合いません（${names(row.not_met)}）`)
    : row.status === "unknown" ? (row.asked_on_page && row.not_known?.every((k) => k === "requires") ? say("depends on the things to bring. Answer in the table.", "持ち物しだいです。表の中で答えてください。") : say(`not decided yet (${names(row.not_known)})`, `まだ決められません（${names(row.not_known)}）`))
    : say("gave no facts", "事実を受け取れませんでした");
  return `- ${row.link ? `[${plain(row.name)}](${row.link})` : plain(row.name)}${row.when ? `${say(", ", "、")}${row.when}` : ""} — ${status}`;
}

/** The page's request to a group is one of three fixed sentences (compare.ts), so the group's side needs no model to read it. */
export function factsFor(request: string): { event_id?: string; topic?: string } {
  const event = /\bsession ([a-z0-9-]+), please/.exec(request)?.[1], topic = /\bcovered (.+?)\? Facts/.exec(request)?.[1];
  return event ? { event_id: event } : topic ? { topic } : {};
}

/** Takes the model's place in the comparison: the comparer, the askers and the groups' own agents, which all run on this page. */
export function onDeviceCompare(fill: Fill, vocabulary: Promise<Subjects>, compare: string, complete: () => boolean) {
  let changes: { subject?: string; language?: string; level?: string } = {};
  return async (request: ChatRequest) => {
    const now = turn(request), last = now.called.at(-1);
    if (now.offers("website_get_event_facts")) {
      if (!last) return call(["website_get_event_facts", factsFor(now.message)]);
      const given = now.result("website_get_event_facts");
      return told(given?.ok ? "The facts were handed over." : String(given?.reason || "No facts."));
    }
    if (!now.offers("website_get_comparison")) {
      const group = now.names.find((n) => !/^(website_|render_)/.test(n));
      if (!last && group) return call([group, { request: /"request":\s*"([^"]*)"/.exec(now.message)?.[1] || now.message }]);
      return told(/handed over/i.test(now.text(last || "")) ? "Handed over." : now.text(last || "").slice(0, 300) || "No answer.");
    }
    if (!last) {
      changes = {};
      if (now.message !== compare) {
        const reading = await read(now.message, undefined, await vocabulary, fill, lang, request.signal);
        if (reading.kind === "wrong") return answered(ANOTHER_AI);
        if (reading.kind === "search") { const { subject, language, level } = reading.wish; changes = JSON.parse(JSON.stringify({ subject, language, level })); }
        if (!Object.keys(changes).length && (complete() || reading.kind === "how")) return answered(OTHER);
      }
      return complete() ? call(["website_judge_candidates", changes]) : call(["website_get_comparison"]);
    }
    if (last === "website_get_comparison") {
      const groups = now.result(last)?.groups as { ask: string; request: string }[] | undefined;
      return groups?.length ? call(...groups.map((g): [string, object] => [g.ask, { request: g.request }])) : answered(OTHER);
    }
    if (last !== "website_judge_candidates") return call(["website_judge_candidates", changes]);
    const judged = now.result(last);
    if (!judged?.ok) return answered(judged?.choices?.length ? say(`Which subject do you mean? ${judged.choices.map((c: { name: string }) => plain(c.name)).join(", ")}`, `どの分野のことですか？ ${judged.choices.map((c: { name: string }) => plain(c.name)).join("、")}`) : say("The comparison did not work. Please try again.", "比べられませんでした。もう一度試してください。"));
    return answered(`${say("Here is how they compare. The table has the reasons.", "比べた結果です。理由は表にあります。")}\n\n${(judged.results as Row[]).map(inWords).join("\n")}`);
  };
}
