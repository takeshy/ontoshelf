import { formatName, languageName, levelName } from "../../shared/lang.ts";
import { FORMATS, LEVELS } from "../../shared/types.ts";
import { Subjects } from "../../shared/vocab.ts";
import { ANOTHER_AI, ask, type ChatRequest } from "../../shared/web/assistant.ts";
import { el, lang, loadSubjects, say, when } from "../../shared/web/common.ts";
import type { Fill } from "../../shared/web/on-device.ts";
import type { SearchResult } from "../server/search.ts";
import { answered, call, SPOKEN } from "../../shared/web/steps.ts";
import { visitPath } from "./visit.ts";
import { answer, read, TIMES, toSearch, type Time, type Wish } from "./reading.ts";

const TIME: Record<Time, string> = {
  this_week: say("This week", "今週"), weekend: say("This weekend", "今度の週末"), next_week: say("Next week", "来週"), this_month: say("This month", "今月"), next_month: say("Next month", "来月"),
};
const HOW = say("Each study group has its own site and its own assistant. Open a group from the list, and apply on its site after you sign in there.", "勉強会ごとに、自分のサイトとアシスタントがあります。一覧から勉強会を開き、そのサイトでログインすると申し込めます。");
const OTHER = say("This computer's AI can only search for study groups. Tell me what you want to learn. For other questions, connect an AI such as Otari in the settings below.", "このパソコンのAIにできるのは、勉強会を探すことだけです。学びたいことを教えてください。ほかの質問には、下の設定でOtariなどのAIをつないでください。");

/** Takes the model's place in the guide: one form to read, one search, one answer in fixed words. */
export function onDeviceGuide(fill: Fill, found: () => SearchResult | undefined, compare: (groups: string[]) => void) {
  const vocabulary = loadSubjects().then((data) => new Subjects(data));
  let wish: Wish | undefined, corrected: { text: string; wish: Wish } | undefined;

  function show(subjects: Subjects) {
    const groups = found()?.groups.map((g) => g.group) || [], now = wish!, select = (name: string, label: string, values: readonly string[], text: (v: string) => string, value?: string) =>
      el("label", {}, label, el("select", { name }, new Option(say("Any", "指定なし"), ""), ...values.map((v) => new Option(text(v), v, false, v === value))));
    const form = el("form", { id: "reading", className: "reading" },
      el("p", {}, el("strong", {}, say("What I understood", "読み取った条件")), " ", say("Wrong? Change it and search again.", "違うところは直して、探し直せます。")),
      el("div", { className: "fields" },
        el("label", {}, say("Subject", "分野"), el("input", { name: "subject", maxLength: 80, value: now.subject ? subjects.label(now.subject, lang) || now.subject : "", list: "reading-subjects" })),
        select("language", say("Held in", "開催の言語"), SPOKEN, (v) => languageName(v, lang), now.language),
        select("level", say("Level", "対象レベル"), LEVELS, (v) => levelName(v as never, lang), now.level),
        select("format", say("Format", "形式"), FORMATS, (v) => formatName(v as never, lang), now.format),
        select("time", say("When", "時期"), TIMES, (v) => TIME[v as Time], now.time),
        el("label", { className: "check" }, el("input", { type: "checkbox", name: "covered", checked: !!now.covered }), say("Already covered it", "扱ったことがある"))),
      el("datalist", { id: "reading-subjects" }, ...subjects.data.map((s) => el("option", { value: subjects.label(s.id, lang) }))),
      el("div", { className: "actions" }, el("button", { className: "secondary" }, say("Search again", "この条件で探し直す")),
        groups.length > 1 ? el("button", { type: "button", onclick: () => compare(groups) }, say(`Compare these ${groups.length}`, `この${groups.length}件を比べる`)) : null));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form), get = (name: string) => String(data.get(name) || "").trim() || undefined, words = get("subject");
      const next = Object.fromEntries(Object.entries({ subject: words && (subjects.lookup(words, lang).id || words), language: get("language"), level: get("level"), format: get("format"), time: get("time"), covered: data.has("covered") || undefined }).filter(([, v]) => v)) as Wish;
      const said = [words, next.language && languageName(next.language, lang), next.level && levelName(next.level, lang), next.format && formatName(next.format, lang), next.time && TIME[next.time], next.covered && say("already covered", "扱ったことがある")].filter(Boolean).join(say(", ", "、"));
      corrected = { text: say(`Search again: ${said || "any subject"}`, `探し直す: ${said || "条件なし"}`), wish: next };
      ask(corrected.text);
    });
    document.getElementById("reading")?.remove();
    document.querySelector("#agent-app .assistant-panels")!.after(form);
  }

  return async ({ messages, signal }: ChatRequest) => {
    const subjects = await vocabulary, last = messages.at(-1);
    if (last?.role === "tool") {
      show(subjects);
      const result = found();
      return answered(result ? answer(result, wish!, subjects, { lang, when, link: (id) => location.origin + visitPath(id) }) : say("The search did not work. Please try again.", "検索できませんでした。もう一度試してください。"));
    }
    const message = String(messages.findLast((m) => m.role === "user")?.content || "");
    if (corrected?.text === message) wish = corrected.wish;
    else {
      const reading = await read(message, wish, subjects, fill, lang, signal);
      if (reading.kind !== "search") return answered(reading.kind === "how" ? HOW : reading.kind === "wrong" ? ANOTHER_AI : OTHER);
      wish = reading.wish;
    }
    corrected = undefined;
    return call(["website_search_groups", toSearch(wish)]);
  };
}
