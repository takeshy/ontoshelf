import { conditionName } from "../../shared/web/judgement.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { ANOTHER_AI, type ChatRequest } from "../../shared/web/assistant.ts";
import { lang, say } from "../../shared/web/common.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import { answered, call, one, or, plain, told, turn } from "../../shared/web/steps.ts";
import { read } from "./reading.ts";

interface Row { name: string; status: string; when?: string; link?: string; not_met?: string[]; not_known?: string[]; asked_on_page?: string }
const OTHER = say("This computer's AI can only compare these groups and start an application. You can change the subject, the language or the level. For other questions, use another AI, such as Otari.", "このパソコンのAIにできるのは、この勉強会を比べることと、申し込みを始めることだけです。分野、言語、レベルの条件は変えられます。ほかの質問には、Otariなど別のAIをお使いください。");

export function inWords(row: Row): string {
  const names = (keys: string[] = []) => keys.map((k) => conditionName(k as never)).join(say(", ", "、"));
  const status = row.status === "entailed" ? say("fits your conditions", "条件に合います") : row.status === "covered" ? say("has covered it", "扱ったことがあります") : row.status === "not_covered" ? say("has not covered it", "扱った回はありません")
    : row.status === "refuted" ? say(`does not fit (${names(row.not_met)})`, `条件に合いません（${names(row.not_met)}）`)
    : row.status === "unknown" ? (row.asked_on_page && row.not_known?.every((k) => k === "requires") ? say("depends on the things to bring. Answer in the table.", "持ち物しだいです。表の中で答えてください。") : say(`not decided yet (${names(row.not_known)})`, `まだ決められません（${names(row.not_known)}）`))
    : say("gave no facts", "事実を受け取れませんでした");
  return `- ${row.link ? `[${plain(row.name)}](${row.link})` : plain(row.name)}${row.when ? `${say(", ", "、")}${row.when}` : ""} — ${status}`;
}

const WANTS = ["compare_or_change_conditions", "apply", "answer_was_wrong", "something_else"] as const;
const SYSTEM = `You read one message that a visitor sent on a page that compares study groups, and fill in a form. You never answer the message.
- wants: "apply" only when they ask to be signed up. "compare_or_change_conditions" when they ask to compare, or name a subject, a language or a level. "answer_was_wrong" when they only say that the last answer was wrong or strange. "something_else" for the rest.
- group: the listed group they name. "not_said" when they name none.
- place: 1 for "the first one", 2 for the second. 0 when they do not say so.
- number: the number of the session they name, such as 3 for "session 3" or 第3回. Otherwise 0.`;
const NOT_APPLIED = say("Nothing was applied.", "申し込んでいません。");
const outcome = (text: string, link: string) => /\bApplied\./.test(text) ? say(`You have applied. When it starts, open [the session's page](${link}).`, `申し込みました。時間になったら、[回のページ](${link})を開いてください。`)
  : /On the waiting list\./.test(text) ? say(`The session is full, so you are on the waiting list. When a seat becomes free, the first in line gets it at once. Your place in line is on [the session's page](${link}).`, `満席なので、キャンセル待ちに入りました。席が空くと、先に並んだ人から自動で確定します。いまの順番は、[回のページ](${link})で確かめられます。`)
  : /Not applied:/.test(text) ? `${NOT_APPLIED}${lang === "ja" ? "" : " "}${plain(/Not applied:\s*([^"\\]{0,200})/.exec(text)![1])}`
  : /Unknown:/.test(text) ? say("I do not know whether it went through. Please check the session's page.", "申し込めたかどうか分かりません。回のページで確かめてください。") : NOT_APPLIED;

/** The page's request to a group is one of a few fixed sentences (compare.ts), so the group's side needs no model to read it. */
export function factsFor(request: string): { event_id?: string; topic?: string } {
  const event = /\bsession ([a-z0-9-]+), please/.exec(request)?.[1], topic = /\bcovered (.+?)\? Facts/.exec(request)?.[1];
  return event ? { event_id: event } : topic ? { topic } : {};
}

/** Takes the model's place in the comparison: the comparer, the askers and the groups' own agents, which all run on this page. */
export function onDeviceCompare(fill: Fill, vocabulary: Promise<Subjects>, compare: string, page: { names: string[]; complete(): boolean; button(text: string): { place: number; session: string } | undefined }) {
  const { names, complete } = page;
  const choose = async (text: string, signal?: AbortSignal) => {
    const form = await fill({ system: SYSTEM, text: `Groups:\n${names.join("\n")}\n\nThe visitor said: ${text.slice(0, 600)}`, signal, schema: { type: "object", additionalProperties: false, required: ["wants", "group", "place", "number"], properties: { wants: { type: "string", enum: WANTS }, group: or("not_said", names), place: { type: "integer" }, number: { type: "integer" } } } }) as Record<string, unknown>;
    const whole = (v: unknown, most: number) => (Number.isInteger(v) && (v as number) > 0 && (v as number) <= most ? v as number : 0);
    return { wants: one(form.wants, WANTS), place: names.length === 1 ? 1 : names.indexOf(one(form.group, names) || "") + 1 || whole(form.place, names.length), number: whole(form.number, 999) };
  };
  let applying: { place: number; session?: string } | undefined;
  let changes: { subject?: string; language?: string; level?: string } = {};
  return async (request: ChatRequest) => {
    const now = turn(request), last = now.called.at(-1);
    if (now.offers("website_get_event_facts")) {
      const wanted = /\bApply to session ([a-z0-9-]+), please/.exec(now.message)?.[1];
      if (wanted) {
        if (!last) return call(["website_apply_to_event", { event_id: wanted }]);
        const done = now.result(last), text = now.text(last);
        return told(done?.ok ? (done.waiting_list ? "On the waiting list." : "Applied.") : done?.reason ? `Not applied: ${done.reason}` : /cancel/i.test(text) ? "Not applied:" : "Unknown: check the session's page.");
      }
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
      changes = {}; applying = page.button(now.message);
      if (applying) return call(["website_prepare_application", applying]);
      if (now.message !== compare) {
        const { wants, place, number } = await choose(now.message, request.signal);
        if (wants === "answer_was_wrong") return answered(ANOTHER_AI);
        if (wants === "apply" && !place) return answered(say(`Which group? ${names.map(plain).join(", ")}`, `どの勉強会ですか？ ${names.map(plain).join("、")}`));
        if (wants === "apply") return call(["website_prepare_application", applying = { place, ...(number ? { session: String(number) } : {}) }]);
        const reading = await read(now.message, undefined, await vocabulary, fill, lang, request.signal);
        if (reading.kind === "wrong") return answered(ANOTHER_AI);
        if (reading.kind === "search") { const { subject, language, level } = reading.wish; changes = JSON.parse(JSON.stringify({ subject, language, level })); }
        if (!Object.keys(changes).length && (complete() || reading.kind === "how")) return answered(OTHER);
      }
      return complete() ? call(["website_judge_candidates", changes]) : call(["website_get_comparison"]);
    }
    if (applying) {
      const plan = now.result("website_prepare_application"), tries = now.called.filter((n) => n === "website_prepare_application").length;
      if (last === "website_prepare_application") return plan?.ask && (plan.ok || tries === 1) ? call([plan.ask, { request: plan.request }]) : answered(`${NOT_APPLIED}${lang === "ja" ? "" : " "}${plain(String(plan?.reason || ""))}`);
      return plan?.ok ? answered(outcome(now.text(last), String(plan.link))) : call(["website_prepare_application", applying]);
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
