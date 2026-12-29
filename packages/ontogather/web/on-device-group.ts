import { levelName } from "../../../shared/lang.ts";
import { route } from "../../../shared/routing.ts";
import { LEVELS, type EventFacts, type Level } from "../../../shared/types.ts";
import type { Subjects } from "../../../shared/vocab.ts";
import { ANOTHER_AI, type ChatRequest } from "../../../shared/web/assistant.ts";
import { lang, say } from "../../../shared/web/common.ts";
import { conditionName } from "../../../shared/web/judgement.ts";
import type { Fill } from "../../../shared/web/on-device.ts";
import { answered, call, numbered, one, or, plain, SPOKEN, subjectOf, turn } from "../../../shared/web/steps.ts";
import type { FactsAnswer, FactsInput } from "./facts.ts";

const WANTS = ["dates_or_details", "which_session_covered_a_topic", "can_i_join", "apply", "cancel_application", "who_takes_part", "what_happened_in_it", "answer_was_wrong", "something_else"] as const;
const WHICH = ["next", "last", "same_as_before"] as const, words = { type: "array", maxItems: 5, items: { type: "string" } };
export const FORM = {
  type: "object", additionalProperties: false, required: ["wants", "session", "number", "topic", "level", "held_in", "has", "lacks"],
  properties: { wants: { type: "string", enum: WANTS }, session: or("not_said", WHICH), number: { type: "integer" }, topic: { type: "string" }, level: or("not_said", LEVELS), held_in: or("not_said", SPOKEN), has: words, lacks: words },
};
const SYSTEM = `You read one message that a visitor sent on the site of a study group, and fill in a form. You never answer the message.
Fill a field only when the message says it. Otherwise use "not_said", 0, "" or [].
- wants: "dates_or_details" for when a session is, seats left, things to bring or topics planned. "which_session_covered_a_topic" when they look for the session about something. "can_i_join" when they ask whether they can apply, wait, present, or whether a session suits them. Choose this for requests to present too, since only the session page accepts talks. "apply" only when they ask to attend or join the waiting list. "cancel_application" when they want to take back their application, or can no longer come. "who_takes_part" when they ask whether they already applied, which sessions they applied to, their place in line, how many people come, or what the presenters talk about. "what_happened_in_it" for the minutes, the contents or a summary of a past session. "answer_was_wrong" when they only say that the last answer was wrong or strange. "something_else" for the rest.
- session: "next" for the coming one, "last" for the most recent past one, "same_as_before" for "it" or "that one".
- number: the number of the session, such as 3 for "session 3" or 第3回. 0 when none is named.
- topic: the subject they name, in their own words.
- has, lacks: things to bring that they say they have, or do not have.`;
const blank = { wants: "dates_or_details", session: "not_said", number: 0, topic: "", level: "not_said", held_in: "not_said", has: [], lacks: [] };
const EXAMPLES = [
  { from: "When is the next session, and are there seats left?", to: { ...blank, session: "next" } },
  { from: "第2回はどんな内容だった？", to: { ...blank, wants: "what_happened_in_it", number: 2 } },
  { from: "再帰を扱った回は？", to: { ...blank, wants: "which_session_covered_a_topic", topic: "再帰" } },
  { from: "初心者でノートPCがないけど参加できる？", to: { ...blank, wants: "can_i_join", level: "beginner", lacks: ["ノートPC"] } },
  { from: "第5回は発表者として参加できる？", to: { ...blank, wants: "can_i_join", number: 5 } },
  { from: "Sign me up for session 4.", to: { ...blank, wants: "apply", number: 4 } },
  { from: "それに申し込みたい", to: { ...blank, wants: "apply", session: "same_as_before" } },
  { from: "第4回の申し込みを取り消したい", to: { ...blank, wants: "cancel_application", number: 4 } },
  { from: "I can't make it, please cancel.", to: { ...blank, wants: "cancel_application" } },
  { from: "私はどの回に申し込んだ？", to: { ...blank, wants: "who_takes_part" } },
  { from: "How many people have applied to session 3?", to: { ...blank, wants: "who_takes_part", number: 3 } },
  { from: "答えがおかしい", to: { ...blank, wants: "answer_was_wrong" } },
  { from: "What's the weather?", to: { ...blank, wants: "something_else" } },
];
const OTHER = say("In this mode I can tell when sessions are, find the one that covered a topic, check whether you can join, show a summary, tell which sessions you applied to and how many people come, and start an application. For other questions, use another AI, such as Otari.", "この設定でできるのは、回の日時や空きを調べる、話題を扱った回を探す、参加できるか確かめる、要約を見せる、自分の申し込みや参加の人数を調べる、申し込みを始める、の6つです。ほかの質問には、Otariなど別のAIをお使いください。");
const NONE = say("There is no such session.", "その回は見つかりません。");

type Shown = Omit<EventFacts, "subjects"> & { when: string; apply_by?: string; seats_left?: number };
const link = (f: { title?: string; source?: string; event_id?: string }) => (f.source ? `[${plain(f.title || f.event_id || "")}](${f.source})` : plain(f.title || ""));
function line(f: Shown): string {
  const over = !!f.ends_at && Date.parse(f.ends_at) <= Date.now();
  return `- ${[`${link(f)}: ${f.when}`, over ? (f.covered_topics?.length ? say(`covered ${f.covered_topics.map(plain).join(", ")}`, `扱った話題は${f.covered_topics.map(plain).join("、")}`) : "") : f.seats_left === undefined ? (f.full === undefined ? say("not open for applications", "申し込みは受け付けていません") : f.full ? say("full", "満席") : say("seats available", "空きあり")) : f.seats_left ? say(`${f.seats_left} ${f.seats_left === 1 ? "seat" : "seats"} left`, `残り${f.seats_left}席`) : say("full", "満席"),
    !over && f.level?.length ? f.level.map((l) => levelName(l, lang)).join(say(" or ", "・")) : "", !over && f.requires?.length ? say(`bring ${f.requires.map(plain).join(", ")}`, `持ち物は${f.requires.map(plain).join("、")}`) : ""].filter(Boolean).join(say(", ", "、"))}`;
}
interface Taking { event_id: string; session?: string; when: string; source?: string; over: boolean; visitor: string; place_in_line?: number; applied?: number; seats?: number; full?: boolean; presenter_places_open?: number; talks?: string[] }
const mine = (t: Taking) => (t.visitor === "applied" ? say("you have applied", "申し込み済み") : t.visitor === "waiting" ? say(`you are number ${t.place_in_line} on the waiting list`, `キャンセル待ちの${t.place_in_line}番目`) : t.visitor === "not_applied" ? say("you have not applied", "申し込んでいません") : say("sign in to see whether you applied", "申し込んだかどうかは、ログインすると分かります"));
const taking = (t: Taking) => `- ${link({ title: t.session, source: t.source, event_id: t.event_id })}: ${t.when}${say(", ", "、")}${mine(t)}`;
const takingOne = (t: Taking) => [taking(t), t.seats === undefined ? (t.full ? say("- Full.", "- 満席です。") : say("- The number of people is not public.", "- 人数は公開されていません。")) : say(`- ${t.applied} of ${t.seats} seats are taken.`, `- ${t.seats}席のうち${t.applied}席が埋まっています。`),
  ...(t.talks?.length ? [say(`- Talks: ${t.talks.map(plain).join(" / ")}`, `- 発表: ${t.talks.map(plain).join("／")}`)] : []), ...(t.presenter_places_open && !t.over ? [say(`- ${t.presenter_places_open} ${t.presenter_places_open === 1 ? "place" : "places"} open for presenters.`, `- 発表者の空きは${t.presenter_places_open}人分です。`)] : [])].join("\n");
const WHY: Record<string, string> = { seats: say("it is full", "満席"), deadline: say("applications are closed", "締め切り済み"), duplicate: say("you applied before", "申し込み済み") };
interface Verdict { options?: { name: string; status: string; reason: string }[]; ok: boolean; reason?: string; status: string; waiting_list?: boolean; session?: string; source?: string; not_met: { condition: string; items?: string[] }[]; missing: { condition: string; item?: string }[] }
function verdict(v: Verdict): string {
  const name = link({ title: v.session, source: v.source });
  if (v.options) {
    const lines = v.options.map(o => {
      const status = o.status === "entailed" ? say("available", "申し込み可") : o.status === "refuted" ? say("unavailable", "申し込み不可") : say("undecided", "未確定");
      return `- ${plain(o.name)}: ${status} (${plain(o.reason)})`;
    });
    return [name, ...lines, say("See the session page for details and to apply.", "詳細の確認と申し込みは回のページからできます。")].join("\n");
  }
  if (v.status === "entailed") return say(`Yes, ${name} fits. To apply, say so here or use the button on its page.`, `${name}に参加できます。申し込むには、ここで「申し込みたい」と書くか、回のページのボタンを押してください。`);
  if (v.status === "refuted") return say(`No, ${name} does not fit: `, `${name}には参加できません。理由: `) + v.not_met.map((c) => (WHY[c.condition] || conditionName(c.condition as never)) + (c.items?.length ? ` (${c.items.map(plain).join(", ")})` : "")).join(say(", ", "、")) + (v.waiting_list ? say(". You can join the waiting list: say that you want to apply.", "。キャンセル待ちには申し込めます。「申し込みたい」と書いてください。") : "");
  const items = [...new Set(v.missing.flatMap((m) => m.item || []))].map(plain);
  if (items.length && v.missing.every((m) => m.item || m.condition === "duplicate")) return say(`${name} fits if you have: ${items.join(", ")}.`, `${name}は、「${items.join("」「")}」があれば参加できます。`);
  if (v.missing.every((m) => m.condition === "duplicate")) return say(`${name} is open. Sign in to see whether you applied before.`, `${name}は申し込みを受け付けています。すでに申し込んだかどうかは、ログインすると分かります。`);
  return say(`I cannot tell for ${name} yet. Not registered: `, `${name}は、まだ決められません。登録されていない項目: `) + [...new Set(v.missing.map((m) => conditionName(m.condition as never)))].join(say(", ", "、"));
}

/** The page's own reason, when it refused before it asked for a confirmation. */
const refused = (text: string) => { const why = /Not possible: ([^"\\]+)/.exec(text)?.[1]; return why && plain(why.trim()); };

/** Takes the model's place on a group's site: one form to read, one of the page's actions, one answer in fixed words. */
export function onDeviceGroup(fill: Fill, vocabulary: Promise<Subjects>, facts: (input: FactsInput) => Promise<FactsAnswer>, applied: () => Promise<string[]> = async () => [], viewed?: EventFacts) {
  /** The session the talk is about. */
  let current: string | undefined;
  return async (request: ChatRequest) => {
    const now = turn(request), last = now.called.at(-1), result = last ? now.result(last) : undefined;
    if (last === "website_get_event_facts") {
      const sessions = (result?.sessions || []) as Shown[];
      if (sessions.length) current = sessions[0].event_id;
      if (result?.choices?.length) return answered(say(`Which topic do you mean? ${result.choices.map((c: { name: string }) => plain(c.name)).join(", ")}`, `どの話題のことですか？ ${result.choices.map((c: { name: string }) => plain(c.name)).join("、")}`));
      const head = !result?.topic ? "" : result.topic.covered ? say(`Sessions that covered ${plain(result.topic.name)}:`, `「${plain(result.topic.name)}」を扱った回です。`) : sessions.length ? say(`No past session covered ${plain(result.topic.name)}. These will:`, `「${plain(result.topic.name)}」を扱った回はまだありません。これから扱う回です。`) : "";
      return answered(sessions.length ? `${head}\n\n${sessions.slice(0, 5).map(line).join("\n")}`.trim() : result?.topic ? say(`No session covers ${plain(result.topic.name)}.`, `「${plain(result.topic.name)}」を扱う回はありません。`) : NONE);
    }
    if (last === "website_check_application" || last === "website_check_match") return answered(result?.ok ? verdict(result) : plain(String(result?.reason || NONE)));
    if (last === "website_get_minutes") return answered(result?.ok ? `**${plain(result.session)}**\n\n${result.summary ? String(result.summary).split("\n").map(plain).join("\n") : say("There is no summary. The full minutes are on the session's page.", "要約はありません。議事録の全文は、回のページにあります。")}\n\n[${say("Open the session's page", "回のページを開く")}](${result.source})` : plain(String(result?.reason || NONE)));
    if (last === "website_get_participation") return answered(!result?.ok ? plain(String(result?.reason || NONE)) : result.sessions ? (result.sessions.length ? (result.sessions as Taking[]).slice(0, 10).map(taking).join("\n") : say("You have not applied to any session here.", "このコミュニティで申し込んだ回はありません。")) : takingOne(result as Taking));
    if (last === "website_apply_to_event") {
      if (result?.ok && result.waiting_list) return answered(say("The session is full, so you are on the waiting list. When a seat becomes free, the first in line gets it at once. Your place in line is on the session's page.", "満席なので、キャンセル待ちに入りました。席が空くと、先に並んだ人から自動で確定します。いまの順番は、回のページで確かめられます。"));
      if (result?.ok) return answered(say("You have applied. Open the session's page when it starts.", "申し込みました。時間になったら、回のページを開いてください。"));
      if (result?.sign_in) return answered(say("Please sign in first. The sign-in page opens now, and then you can apply on the session's page.", "先にログインが必要です。これからログイン画面が開きます。そのあと、回のページで申し込めます。"));
      if (result?.reason) return answered(plain(String(result.reason)));
      return answered(refused(now.text(last)) || (/cancelled/i.test(now.text(last)) ? say("Nothing was applied.", "申し込みませんでした。") : say("I do not know whether it went through. Please check the session's page.", "申し込めたかどうか分かりません。回のページで確かめてください。")));
    }

    if (last) return answered(OTHER);
    const form = await fill({ system: SYSTEM, examples: EXAMPLES, text: now.message.slice(0, 600), schema: FORM, signal: request.signal }) as Record<string, any>;
    const wants = one(form.wants, WANTS), which = one(form.session, WHICH), number = Number.isInteger(form.number) && form.number > 0 ? form.number as number : 0;
    if (wants === "answer_was_wrong") return answered(ANOTHER_AI);
    if (!wants || wants === "something_else") return answered(OTHER);
    const send = (args: object, conditions?: boolean) => {
      const step = route("Gathering", now, { intent: wants, conditions });
      return step ? call([step.action, args]) : answered(OTHER);
    };
    const subjects = await vocabulary, said = typeof form.topic === "string" ? form.topic.trim().slice(0, 80) : "";
    const topic = said ? await subjectOf(said, subjects, fill, lang, request.signal) : undefined;
    if (wants === "which_session_covered_a_topic" && topic) return send({ topic });
    // The open session can fall outside both short lists. Only an explicit reference overrides it.
    let session = !number && (!which || (which === "same_as_before" && (!current || current === viewed?.event_id))) ? viewed : undefined;
    if (wants === "dates_or_details" && !number && (topic || (!session && !which))) return send(topic ? { topic } : {});
    if (wants === "cancel_application") {
      // Each one is read on its own: the list of coming sessions stops after a few.
      const ids = (await applied()).filter((id) => !session || id === session.event_id);
      const mine = (await Promise.all(ids.slice(-20).map((event_id) => facts({ event_id })))).flatMap((a) => a.sessions || []), open = mine.filter((s) => Date.parse(s.starts_at || "") > Date.now());
      return answered(open.length ? say(`You can cancel with the button on the session's page: ${open.map(link).join(", ")}`, `取り消しは、回のページのボタンからできます。申し込み済みの回: ${open.map(link).join("、")}`)
        : say("I see no application you can cancel. If you are not signed in, sign in and open the session's page.", "取り消せる申し込みが見つかりません。ログインしていないときは、ログインして回のページを開いてください。"));
    }
    if (wants === "who_takes_part" && !session && !number && !which) return send({});
    if (!session) {
      const past = wants === "what_happened_in_it" || which === "last";
      const [coming, over] = await Promise.all([facts({}), facts({ past: true })]), sessions = [...(coming.sessions || []), ...(over.sessions || [])];
      // The list also contains sessions in progress. "Next" means one that has yet to start.
      const first = !past && which === "next" ? coming.sessions?.find((s) => Date.parse(s.starts_at || "") > Date.parse(coming.today)) : (past ? over : coming).sessions?.[0];
      const previous = which === "same_as_before" || !which ? sessions.find((s) => s.event_id === current) : undefined;
      session = number ? numbered(sessions, number) : previous ?? first;
    }
    if (!session) return answered(NONE);
    const id = session.event_id;
    current = id;
    if (wants !== "can_i_join") return send({ event_id: id });
    const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && !!v.trim()).slice(0, 5).map((v) => v.trim().slice(0, 60)) : []);
    // The rules know a thing to bring by its registered name.
    const bring = session.requires || [], fold = (t: string) => t.normalize("NFKC").toLowerCase().replace(/\s+/g, ""), things = (value: unknown) => bring.filter((item) => list(value).some((t) => fold(item).includes(fold(t)) || fold(t).includes(fold(item))));
    const wish = { ...(topic && subjects.current(topic) ? { subject: topic } : {}), ...(one(form.level, LEVELS) ? { level: form.level as Level } : {}), ...(one(form.held_in, SPOKEN) ? { language: form.held_in as string } : {}), ...(things(form.has).length ? { has: things(form.has) } : {}), ...(things(form.lacks).length ? { lacks: things(form.lacks) } : {}) };
    return send({ event_id: id, ...wish }, Object.keys(wish).length > 0);
  };
}
