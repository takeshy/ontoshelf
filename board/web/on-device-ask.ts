import { conditionName } from "../../shared/web/judgement.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { ANOTHER_AI, type ChatRequest } from "../../shared/web/assistant.ts";
import { lang, say } from "../../shared/web/common.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import { answered, call, one, plain, subjectOf, told, turn } from "../../shared/web/steps.ts";
import { questionIn } from "../../shared/web/details.ts";
import { read } from "./reading.ts";

interface Row { name: string; status: string; when?: string; link?: string; not_met?: string[]; not_known?: string[]; asked_on_page?: string }
const OTHER = say("This computer's AI can only ask these gatherings what they covered and how full they are, and check their coming sessions against a subject, a language or a level. For other questions, use another AI, such as Otari.", "このパソコンのAIにできるのは、過去の回や参加の状況をたずねることと、これからの回が分野、言語、レベルの条件に合うかを確かめることだけです。ほかの質問には、Otariなど別のAIをお使いください。");

export function inWords(row: Row): string {
  const names = (keys: string[] = []) => keys.map((k) => conditionName(k as never)).join(say(", ", "、"));
  const status = row.status === "entailed" ? say("fits your conditions", "条件に合います")
    : row.status === "refuted" ? say(`does not fit (${names(row.not_met)})`, `条件に合いません（${names(row.not_met)}）`)
    : row.status === "unknown" ? (row.asked_on_page && row.not_known?.every((k) => k === "requires") ? say("depends on the things to bring. Answer on the card.", "持ち物しだいです。カードの中で答えてください。") : say(`not decided yet (${names(row.not_known)})`, `まだ決められません（${names(row.not_known)}）`))
    : say("no session is planned yet", "次の回は、まだ決まっていません");
  return `- ${row.link ? `[${plain(row.name)}](${row.link})` : plain(row.name)}${row.when ? `${say(", ", "、")}${row.when}` : ""} — ${status}`;
}

const WANTS = ["compare_or_change_conditions", "apply", "ask_about_sessions", "answer_was_wrong", "something_else"] as const;
const SYSTEM = `You read one message that a visitor sent on a page that compares study groups, and fill in a form. You never answer the message.
- wants: "apply" only when they ask to be signed up. "compare_or_change_conditions" when they ask to compare, or name a subject, a language or a level. "ask_about_sessions" when they ask what past sessions covered, whether a topic came up, what the minutes say, how many people applied or what the talks are about. "answer_was_wrong" when they only say that the last answer was wrong or strange. "something_else" for the rest.
- topic: with "ask_about_sessions", the topic they name, in their own words. Otherwise "".
- coming: true only when they ask about sessions that are still to come.`;
const PRESS = say("I cannot apply for you. Press Apply on that gathering's card. Its own window opens, where you sign in and confirm.", "申し込みは、そのコミュニティのカードにある「申し込む」を押してください。コミュニティの小窓が開くので、ログインして確定します。");

/** Takes the model's place on the page that asks: the asker, the askers and the groups' own agents, which all run on this page. */
export function onDeviceAsk(fill: Fill, vocabulary: Promise<Subjects>, names: string[]) {
  const choose = async (text: string, signal?: AbortSignal) => {
    const form = await fill({ system: SYSTEM, text: `Gatherings:\n${names.join("\n")}\n\nThe visitor said: ${text.slice(0, 600)}`, signal, schema: { type: "object", additionalProperties: false, required: ["wants", "topic", "coming"], properties: { wants: { type: "string", enum: WANTS }, topic: { type: "string" }, coming: { type: "boolean" } } } }) as Record<string, unknown>;
    return { wants: one(form.wants, WANTS), topic: typeof form.topic === "string" ? form.topic.trim().slice(0, 80) : "", coming: form.coming === true };
  };
  let asking = false;
  let changes: { subject?: string; language?: string; level?: string } = {};
  return async (request: ChatRequest) => {
    const now = turn(request), last = now.called.at(-1);
    if (now.offers("website_get_event_facts")) {
      const details = questionIn(now.message);
      if (!last) return call(["website_get_event_facts", details || {}]);
      const given = now.result("website_get_event_facts");
      return told(given?.ok ? "The facts were handed over." : String(given?.reason || "No facts."));
    }
    if (!now.offers("website_judge_candidates")) {
      const group = now.names.find((n) => !/^(website_|render_)/.test(n));
      if (!last && group) return call([group, { request: /"request":\s*"([^"]*)"/.exec(now.message)?.[1] || now.message }]);
      return told(/handed over/i.test(now.text(last || "")) ? "Handed over." : now.text(last || "").slice(0, 300) || "No answer.");
    }
    if (!last) {
      changes = {}; asking = false;
      const { wants, topic, coming } = await choose(now.message, request.signal);
      if (wants === "answer_was_wrong") return answered(ANOTHER_AI);
      if (wants === "apply") return answered(PRESS);
      if (wants === "ask_about_sessions") {
        asking = true;
        return call(["website_prepare_question", topic ? { topic: await subjectOf(topic, await vocabulary, fill, lang, request.signal) } : coming ? {} : { past: true }]);
      }
      const reading = await read(now.message, undefined, await vocabulary, fill, lang, request.signal);
      if (reading.kind === "wrong") return answered(ANOTHER_AI);
      if (reading.kind === "search") { const { subject, language, level } = reading.wish; changes = JSON.parse(JSON.stringify({ subject, language, level })); }
      if (!Object.keys(changes).length && (wants === "something_else" || reading.kind === "how")) return answered(OTHER);
      return call(["website_judge_candidates", changes]);
    }
    if (asking) {
      const plan = now.result("website_prepare_question");
      if (last === "website_prepare_question") return plan?.ok ? call(...(plan.groups as { ask: string; request: string }[]).map((g): [string, object] => [g.ask, { request: g.request }]))
        : answered(plan?.choices?.length ? say(`Which topic do you mean? ${plan.choices.map((c: { name: string }) => plain(c.name)).join(", ")}`, `どの話題のことですか？ ${plan.choices.map((c: { name: string }) => plain(c.name)).join("、")}`) : OTHER);
      if (last !== "website_show_answers") return call(["website_show_answers"]);
      return answered(((now.result(last)?.answers || []) as { name: string; status: string; sessions?: unknown[] }[]).map((a) => `- ${plain(a.name)}: ${a.status === "answered" ? say(`${a.sessions!.length} ${a.sessions!.length === 1 ? "session" : "sessions"}, below`, `${a.sessions!.length}回分を下に示します`) : a.status === "no_such_session" ? say("no such session", "当てはまる回はありません") : say("no answer, or no such session", "答えがないか、当てはまる回がありません")}`).join("\n"));
    }
    const judged = now.result(last);
    if (!judged?.ok) return answered(judged?.choices?.length ? say(`Which subject do you mean? ${judged.choices.map((c: { name: string }) => plain(c.name)).join(", ")}`, `どの分野のことですか？ ${judged.choices.map((c: { name: string }) => plain(c.name)).join("、")}`) : say("That did not work. Please try again.", "確かめられませんでした。もう一度試してください。"));
    return answered(`${say("These are their next sessions. The cards have the reasons.", "次の回が条件に合うかを確かめました。理由はカードにあります。")}\n\n${(judged.results as Row[]).map(inWords).join("\n")}`);
  };
}
