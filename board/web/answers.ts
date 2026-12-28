import type { Details } from "../../shared/web/details.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { whenAnswered } from "../../shared/web/assistant.ts";
import { coverImage, el, lang, say, when } from "../../shared/web/common.ts";
import { visitPath } from "./visit.ts";

export interface Answered { group: { id: string; name: string }; details?: Details }
const over = (f: { ends_at?: string }) => Date.parse(f.ends_at || "") <= Date.now();

/** For the comparer's model: ids, dates, counts and subjects of the shared vocabulary. What people wrote is only on the page. */
export function forModel({ group, details }: Answered, place: number, subjects: Subjects) {
  if (!details) return { place, name: group.name, status: "no_answer" };
  return {
    place, name: group.name, status: details.sessions.length ? "answered" : "no_such_session",
    sessions: details.sessions.map((f) => ({
      session: f.event_id, when: when(f.starts_at, f.ends_at), over: over(f), covered: f.covered_topics?.map((id) => subjects.label(id, lang)) || "not registered",
      ...(f.capacity === undefined || over(f) ? {} : { applied: f.registered || 0, seats: f.capacity }), summary_on_page: !!details.notes[f.event_id]?.summary, talks_on_page: details.notes[f.event_id]?.talks?.length || 0,
    })),
  };
}

/** Shows what each gathering answered under the AI's own words, as that gathering's words. */
export function showInChat(answers: Answered[], subjects: Subjects) {
  whenAnswered(() => {
    const messages = document.querySelector("#ns-msgs"), given = answers.some((a) => a.details?.sessions.length);
    if (!messages || !given) return;
    const answer = messages.lastElementChild;
    messages.append(el("div", { className: "ns-msg bot answers" }, ...answers.map(({ group, details }) => el("section", {},
      el("p", {}, el("strong", {}, say(`From ${group.name}`, `${group.name}からの答え`))),
      details?.sessions.length ? "" : el("p", {}, details ? say("No such session.", "当てはまる回はありません。") : say("No answer. You can open its site.", "答えはありませんでした。サイトを開いて見られます。")),
      ...(details?.sessions || []).map((f) => {
        const { summary, talks } = details!.notes[f.event_id] || {};
        return el("div", { className: "answer" }, coverImage(f.cover_url),
          el("p", {}, el("a", { href: visitPath(group.id, f.source) }, f.title || f.event_id), ` · ${when(f.starts_at)}`),
          f.covered_topics?.length ? el("p", {}, `${say("Covered: ", "扱った話題: ")}${f.covered_topics.map((id) => subjects.label(id, lang)).join(say(", ", "、"))}`) : "",
          f.capacity === undefined || over(f) ? "" : el("p", {}, say(`${f.registered || 0} of ${f.capacity} seats taken`, `${f.capacity}席のうち${f.registered || 0}席が申し込み済み`)),
          ...(talks || []).map((t) => el("p", {}, `${say("Talk: ", "発表: ")}${t}`)),
          summary ? el("blockquote", {}, summary) : "");
      })))));
    if (answer) messages.scrollTop += answer.getBoundingClientRect().top - messages.getBoundingClientRect().top - 10;
  });
}
