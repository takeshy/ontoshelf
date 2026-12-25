import { conditionName } from "../../shared/web/judgement.ts";
import { LEVELS, type Level } from "../../shared/types.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { ANOTHER_AI, type ChatRequest } from "../../shared/web/assistant.ts";
import { lang, say } from "../../shared/web/common.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import { answered, call, one, or, plain, SPOKEN, subjectOf, told, turn } from "../../shared/web/steps.ts";
import { questionIn } from "../../shared/web/details.ts";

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

const ABOUT = ["which_one_suits", "things_to_bring", "past_sessions", "one_topic", "seats_or_applicants", "sign_me_up", "answer_was_wrong", "something_else"] as const;
const SYSTEM = `You read one message that a visitor sent on a page that compares study groups, and fill in a form. You never answer the message.
- about: what the message is about.
  "which_one_suits": whether a session suits the visitor or people like them, or its language, level or subject.
  "things_to_bring": what to bring, own or prepare.
  "past_sessions": what earlier sessions covered, their minutes or summaries, with no topic named.
  "one_topic": whether or when one named topic was or will be covered.
  "seats_or_applicants": numbers of people only: whether seats are left, how full a session is, how many people applied or take part.
  "sign_me_up": the visitor tells you to apply for them.
  "answer_was_wrong": the visitor only says that the last answer was wrong or strange.
  "something_else": nothing to do with these study groups.
- topic: a subject of study that the message names, in the visitor's own words, such as a programming language. Otherwise "". Never the name of a group, a level or the language spoken.
- level: only when the message says who it must suit. Otherwise "not_said".
- held_in: only when the message says which language is spoken there. Otherwise "not_said".`;
const EXAMPLES = ([
  ["Does either of them suit an advanced learner?", "which_one_suits", { level: "advanced" }], ["経験がなくても参加して大丈夫？", "which_one_suits", { level: "beginner" }], ["ドイツ語で話せるのはどれ？", "which_one_suits", { held_in: "de" }],
  ["Can I join one in French at an intermediate level?", "which_one_suits", { level: "intermediate", held_in: "fr" }], ["Goの勉強になるのはどっち？", "which_one_suits", { topic: "Go" }],
  ["Will I need an instrument?", "things_to_bring"], ["何か用意するものはある？", "things_to_bring"],
  ["What did they do last time?", "past_sessions"], ["前回の議事録を見せて", "past_sessions"], ["これまでの回のまとめは？", "past_sessions"],
  ["Did they ever talk about closures?", "one_topic", { topic: "closures" }], ["CSSを扱う予定はある？", "one_topic", { topic: "CSS" }],
  ["How many people have signed up for the next one?", "seats_or_applicants"], ["次の回は満席？", "seats_or_applicants"], ["まだ席は取れる？", "seats_or_applicants"],
  ["Book me a seat", "sign_me_up"], ["次の回に申し込んでおいて", "sign_me_up"],
  ["答えがおかしい", "answer_was_wrong"], ["今日の天気は？", "something_else"],
] as [string, typeof ABOUT[number], object?][]).map(([from, about, more]) => ({ from, to: { about, topic: "", level: "not_said", held_in: "not_said", ...more } }));
const FORM = {
  type: "object", additionalProperties: false, required: ["about", "topic", "level", "held_in"],
  properties: { about: { type: "string", enum: ABOUT }, topic: { type: "string" }, level: or("not_said", LEVELS), held_in: or("not_said", SPOKEN) },
};
/** Words that name a level by themselves. They win over the model, which may take "beginner" for another level. */
const NAMED: Record<Level, RegExp> = { beginner: /beginner|初心者|初級|未経験/i, intermediate: /intermediate|中級/i, advanced: /advanced|上級/i };
const levelIn = (text: string) => { const found = LEVELS.filter((l) => NAMED[l].test(text)); return found.length === 1 ? found[0] : undefined; };
const PRESS = say("I cannot apply for you. Press Apply on that gathering's card. Its own window or form opens, where you finish.", "申し込みは、そのコミュニティのカードにある「申し込む」を押してください。コミュニティの小窓かフォームが開くので、そこで申し込みます。");

/** Takes the model's place on the page that asks: the asker, the askers and the groups' own agents, which all run on this page. */
export function onDeviceAsk(fill: Fill, vocabulary: Promise<Subjects>) {
  const choose = async (text: string, signal?: AbortSignal) => {
    const form = await fill({ system: SYSTEM, examples: EXAMPLES, text: text.slice(0, 600), signal, schema: FORM }) as Record<string, unknown>;
    const words = typeof form.topic === "string" ? form.topic.trim().slice(0, 80) : "", subjects = await vocabulary, id = words && subjects.lookup(words, lang).id;
    // The model may make a topic up. It counts only when the visitor named it, in these words or in another language.
    const topic = words && (text.toLowerCase().includes(words.toLowerCase()) || (id && subjects.mentionedIn(text).includes(id))) ? words : "", about = one(form.about, ABOUT);
    return { about: about === "one_topic" && !topic ? "past_sessions" as const : about, topic, level: levelIn(text) || one(form.level, LEVELS), language: one(form.held_in, SPOKEN) };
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
      const { about, topic, level, language } = await choose(now.message, request.signal), subject = async () => (topic ? subjectOf(topic, await vocabulary, fill, lang, request.signal) : undefined);
      if (about === "answer_was_wrong") return answered(ANOTHER_AI);
      if (about === "sign_me_up") return answered(PRESS);
      if (about === "one_topic" || about === "past_sessions" || about === "seats_or_applicants") {
        asking = true;
        return call(["website_prepare_question", about === "one_topic" ? { topic: await subject() } : about === "past_sessions" ? { past: true } : {}]);
      }
      if (about === "which_one_suits") changes = JSON.parse(JSON.stringify({ subject: await subject(), language, level }));
      else if (about !== "things_to_bring") return answered(OTHER);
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
