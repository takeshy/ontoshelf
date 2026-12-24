import type { Details } from "../../shared/web/details.ts";
import type { Subjects } from "../../shared/vocab.ts";
import { whenAnswered } from "../../shared/web/assistant.ts";
import { el, lang, say, when } from "../../shared/web/common.ts";
import { visitPath } from "./visit.ts";

const over = (f: { ends_at?: string }) => Date.parse(f.ends_at || "") <= Date.now();

/** For the asker's model: ids, dates, counts and subjects of the shared vocabulary. What people wrote is only on the page. */
export function forModel(details: Details | undefined, subjects: Subjects) {
  if (!details) return { status: "no_answer" };
  return {
    status: details.sessions.length ? "answered" : "no_such_session",
    sessions: details.sessions.map((f) => ({
      session: f.event_id, when: when(f.starts_at, f.ends_at), over: over(f), covered: f.covered_topics?.map((id) => subjects.label(id, lang)) || "not registered",
      ...(f.capacity === undefined || over(f) ? {} : { applied: f.registered || 0, seats: f.capacity }), summary_on_page: !!details.notes[f.event_id]?.summary, talks_on_page: details.notes[f.event_id]?.talks?.length || 0,
    })),
  };
}

/** Shows what the gathering answered under the AI's own words, as the gathering's words. */
export function showInChat(group: { id: string; name: string }, { sessions, notes }: Details, subjects: Subjects) {
  whenAnswered(() => {
    const messages = document.querySelector("#ns-msgs");
    if (!messages || !sessions.length) return;
    const answer = messages.lastElementChild;
    messages.append(el("div", { className: "ns-msg bot answers" },
      el("p", {}, el("strong", {}, say(`From ${group.name}`, `${group.name}からの答え`))),
      ...sessions.map((f) => {
        const { summary, talks } = notes[f.event_id] || {};
        return el("div", { className: "answer" },
          el("p", {}, el("a", { href: visitPath(group.id, f.source) }, f.title || f.event_id), ` · ${when(f.starts_at)}`),
          f.covered_topics?.length ? el("p", {}, `${say("Covered: ", "扱った話題: ")}${f.covered_topics.map((id) => subjects.label(id, lang)).join(say(", ", "、"))}`) : "",
          f.capacity === undefined || over(f) ? "" : el("p", {}, say(`${f.registered || 0} of ${f.capacity} seats taken`, `${f.capacity}席のうち${f.registered || 0}席が申し込み済み`)),
          ...(talks || []).map((t) => el("p", {}, `${say("Talk: ", "発表: ")}${t}`)),
          summary ? el("blockquote", {}, summary) : "");
      })));
    if (answer) messages.scrollTop += answer.getBoundingClientRect().top - messages.getBoundingClientRect().top - 10;
  });
}
