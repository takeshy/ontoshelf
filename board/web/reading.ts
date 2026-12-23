// What this computer's AI does for the guide: it reads the visitor's words into a form. Which
// subject that is, what matches and what fits come from the vocabulary, the search and the rules.
import { pick, type Lang } from "../../shared/lang.ts";
import { judgeMatch } from "../../shared/judge.ts";
import { FORMATS, LEVELS, type Format, type Level } from "../../shared/types.ts";
import type { Subjects } from "../../shared/vocab.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import type { SearchResult } from "../server/search.ts";

export const SPOKEN = ["en", "ja", "de", "es", "fr", "it", "ko", "pt", "zh"] as const;
export const TIMES = ["this_week", "weekend", "next_week", "this_month", "next_month"] as const;
export type Time = (typeof TIMES)[number];
/** The conditions as the visitor sees and corrects them. */
export interface Wish { subject?: string; language?: string; level?: Level; format?: Format; time?: Time; covered?: boolean }
export type Reading = { kind: "search"; wish: Wish } | { kind: "how" } | { kind: "other" };

const or = (first: string, values: readonly string[]) => ({ type: "string", enum: [first, ...values] });
export const FORM = {
  type: "object", additionalProperties: false,
  required: ["wants", "adds_to_earlier", "subject", "held_in", "level", "format", "time", "already_covered"],
  properties: {
    wants: { type: "string", enum: ["find_groups", "how_this_site_works", "something_else"] },
    adds_to_earlier: { type: "boolean" }, subject: { type: "string" },
    held_in: or("not_said", SPOKEN), level: or("not_said", LEVELS), format: or("not_said", FORMATS), time: or("not_said", TIMES),
    already_covered: { type: "boolean" },
  },
};
const SYSTEM = `You read one message that a visitor sent to a board of study groups, and fill in a form. You never answer the message.
Fill a field only when the message says it. Otherwise use "not_said", or "" for the subject.
- wants: "find_groups" for any wish to learn, join or find something. "how_this_site_works" for questions about this service. "something_else" for the rest.
- adds_to_earlier: true only when the message names no new subject and just adds to or changes an earlier request.
- subject: what they want to learn, in their own words, without words for level, place, time or format.
- held_in: the language spoken in the group, not the language they want to learn.
- already_covered: true only when they ask who has covered the subject in the past.`;
const blank = { wants: "find_groups", adds_to_earlier: false, subject: "", held_in: "not_said", level: "not_said", format: "not_said", time: "not_said", already_covered: false };
const EXAMPLES = [
  { from: "Is there a beginner Python session in English next week?", to: { ...blank, subject: "Python", held_in: "en", level: "beginner", time: "next_week" } },
  { from: "フランス語を勉強したい", to: { ...blank, subject: "フランス語" } },
  { from: "日本語でやっているのがいい", to: { ...blank, adds_to_earlier: true, held_in: "ja" } },
  { from: "データベースの正規化を扱ったことがある会は？", to: { ...blank, subject: "データベースの正規化", already_covered: true } },
  { from: "今月、手を動かせる中級者向けのRustの会", to: { ...blank, subject: "Rust", level: "intermediate", format: "hands-on", time: "this_month" } },
  { from: "How do I apply here?", to: { ...blank, wants: "how_this_site_works" } },
  { from: "今日の天気は？", to: { ...blank, wants: "something_else" } },
];
const PICK = `A visitor of a board of study groups named a subject. Choose the listed subject that means the same, or the closest one that contains it. Answer "none" when no listed subject is about it.`;

const one = <T extends string>(value: unknown, of: readonly T[]) => (of.includes(value as T) ? value as T : undefined);

/** The vocabulary decides when it knows the words. The model only chooses among subjects that exist. */
async function subjectOf(words: string, subjects: Subjects, fill: Fill, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  // Never the whole message: "in Japanese" is a condition, and Japanese is a subject too.
  const named = subjects.mentionedIn(words);
  const found = subjects.lookup(words, lang);
  if (found.id) return found.id;
  if (named.length === 1) return named[0];
  // Nothing close gives back only the top of the vocabulary. Then the model may choose from all of it.
  const close = found.candidates.filter((c) => c.broader.length), from = close.length ? close.map((c) => c.id) : subjects.data.map((s) => s.id);
  const list = from.map((id) => `${id}: ${subjects.label(id, lang)}`).join("\n");
  const chosen = await fill({ system: PICK, text: `Subjects:\n${list}\n\nThe visitor said: ${words}`, signal, schema: { type: "object", additionalProperties: false, required: ["subject"], properties: { subject: { type: "string", enum: [...from, "none"] } } } }) as { subject?: string };
  return one(chosen?.subject, from) ?? words;
}

export async function read(message: string, earlier: Wish | undefined, subjects: Subjects, fill: Fill, lang: Lang, signal?: AbortSignal): Promise<Reading> {
  const form = await fill({ system: SYSTEM, examples: EXAMPLES, text: message.slice(0, 600), schema: FORM, signal }) as Record<string, unknown>;
  if (form.wants === "how_this_site_works") return { kind: "how" };
  const words = typeof form.subject === "string" ? form.subject.trim().slice(0, 80) : "";
  if (form.wants !== "find_groups" && !words) return { kind: "other" };
  const subject = words ? await subjectOf(words, subjects, fill, lang, signal) : undefined;
  const said: Wish = {
    ...(subject ? { subject } : {}), ...(form.already_covered === true ? { covered: true } : {}),
    ...Object.fromEntries(Object.entries({ language: one(form.held_in, SPOKEN), level: one(form.level, LEVELS), format: one(form.format, FORMATS), time: one(form.time, TIMES) }).filter(([, v]) => v)),
  };
  const wish = form.adds_to_earlier === true && earlier ? { ...earlier, ...said } : said;
  return Object.keys(wish).length ? { kind: "search", wish } : { kind: "other" };
}

/** The days a wish names, in the visitor's own time. A week starts on Monday. */
export function span(time: Time, now = new Date()): { from: string; to: string } {
  const day = (add: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + add), month = (add: number) => new Date(now.getFullYear(), now.getMonth() + add, 1);
  const monday = 7 - ((now.getDay() + 6) % 7);
  const [from, to] = {
    this_week: [now, day(monday)], weekend: [day(monday - 2), day(monday)], next_week: [day(monday), day(monday + 7)],
    this_month: [now, month(1)], next_month: [month(1), month(2)],
  }[time];
  return { from: new Date(Math.max(+from, +now)).toISOString(), to: new Date(+to - 1000).toISOString() };
}
export function toSearch({ time, ...rest }: Wish, now?: Date) { return { ...rest, ...(time ? span(time, now) : {}) }; }

/** A name someone else wrote, so that it stays a name in the chat's Markdown. */
const plain = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>#|!]/g, "\\$&");

/** The answer in fixed words. Whether a session fits is the ontology's result, never the model's. */
export function answer(result: SearchResult, wish: Wish, subjects: Subjects, words: { lang: Lang; when: (iso?: string) => string; link: (site: string) => string }): string {
  const { lang } = words, say = pick(lang), choices = result.choices?.slice(0, 6).map((c) => plain(c.name)).join(say(", ", "、"));
  if (result.status === "choose_subject") return say(`I could not tell which subject you mean. Try one of these: ${choices}.`, `どの分野か決められませんでした。次の中に近いものはありますか？ ${choices}`);
  if (!result.groups.length) return say("No group matches these conditions. Change or remove one below and search again.", "この条件に合う勉強会はありません。下の条件を変えるか外して、探し直してください。");
  const fits = (event: SearchResult["groups"][number]["event"]) => {
    if (wish.covered) return say("has covered it", "扱ったことがあります");
    const judged = judgeMatch(event, { ...(result.subject ? { subject: result.subject.id } : {}), ...(wish.language ? { language: wish.language } : {}), ...(wish.level ? { level: wish.level } : {}) }, subjects.data, { lang });
    if (judged.status === "entailed") return say("fits your conditions", "条件に合います");
    if (judged.status === "refuted") return judged.conditions.some((c) => c.key === "seats" && c.status === "refuted") ? say("full", "満席です") : say("does not fit", "条件に合いません");
    const items = [...new Set(judged.missing.flatMap((m) => m.item || []))].map(plain);
    return items.length ? say(`fits if you have: ${items.join(", ")}`, `「${items.join("」「")}」があれば合います`) : say("not decided yet, because the organizer has not registered everything", "主催が登録していない項目があり、まだ決められません");
  };
  const lines = result.groups.map((g) => `- [${plain(g.name)}](${words.link(g.site)}): ${[g.event.title && plain(g.event.title), words.when(g.event.starts_at)].filter(Boolean).join(say(", ", "、"))} — ${fits(g.event)}`);
  const n = result.groups.length, head = result.status === "widened" && result.subject && result.widenedFrom
    ? say(`Nothing for ${plain(result.widenedFrom.name)} itself, so I looked in ${plain(result.subject.name)}:`, `「${plain(result.widenedFrom.name)}」そのものはなかったので、広げて「${plain(result.subject.name)}」で探しました。`)
    : say(n === 1 ? "I found one group:" : `I found ${n} groups:`, `${n}件見つかりました。`);
  return `${head}\n\n${lines.join("\n")}`;
}
