import type { Lang } from "../../shared/lang.ts";
import { build, receptor, RULES, STYLE, type Files, type Peer } from "../../shared/server/agentic.ts";

/** The questions the start page offers. */
export const SAMPLES: Record<Lang, string[]> = {
  en: ["Which programming gatherings are held in English?", "Is there a beginner TypeScript session next month?", "Which gathering is about type guards?", "Where can I practise jazz piano in Japanese?"],
  ja: ["英語でやっているプログラミングのコミュニティは？", "来月、初心者向けのTypeScriptの回はある？", "型ガードを学べるコミュニティは？", "日本語でジャズピアノを練習できる会は？"],
};

/** The questions the page that asks offers. */
export const ASKED: Record<Lang, string[]> = {
  en: ["What did past sessions cover?", "What do the public minutes say?", "How full are the coming sessions?"],
  ja: ["過去の回では何を扱った？", "公開されている議事録の要約は？", "これからの回はどれくらい埋まっている？"],
};

export function topFiles(origin: string): Files {
  return build({
    brand: "OntoShelf", name: "ontoshelf_guide", color: "#15171c",
    description: `Tell me what you want to learn and I will find gatherings for it. AI agents can also read the public list of sessions at ${origin}/llms.txt.`,
    samples: SAMPLES.en,
    module: "/assets/top.js", actions: ["search_groups"], peers: [],
    agents: [{
      name: "guide",
      description: "Finds gatherings by subject, language, time, level and format.",
      instructions: `
You are the guide of OntoShelf, a board that lists online gatherings on every subject, such as study groups and seminars, each with its own site and more than one session. You help a visitor find gatherings that suit them.
${RULES}
How to work:
- For any question about finding a gathering, call website_search_groups at once. Put each condition the visitor named in its own field, and leave the others out. Give the subject in the visitor's own words. "from" and "to" are ISO 8601 with an offset: work them out from the "today" in a result or from the visitor's words.
- You know the gatherings and their coming sessions, not the past ones. When the visitor asks what was covered before, search for the subject, and say that they can press “Ask with AI” (in Japanese “AIで質問する”) on a gathering, or the button under the list that asks several at once: that page asks each gathering's own assistant about its past sessions, public summaries, seats and talks.
- A result without a "session" is a gathering that fits but has no session planned yet. Say so.
- "choose_subject": pick the choice that means what the visitor said and search again with its id. If none does, ask the visitor. Never make up an id.
- "widened": nothing matched the subject itself. Say that you looked in the wider subject and name it.
- "none": say plainly that there is none. Offer to drop one condition.
- "found" or "widened": the page lists all of them under your answer, with language, level, things to bring, and the buttons Details, Apply and Ask with AI. You get the first five and groups_found, the number of all. Say in one or two sentences which one to three suit best and why, by name and date. Do not write links or repeat the buttons. When "choices" lists narrower subjects and the question was broad, name a few of them too.
- Questions about the coming sessions in the last result, such as deadline or level: answer from it, or search again. The board does not know seats: only each gathering does, so point to “Ask with AI” for that. What to bring is on the page.
- You cannot take applications. The visitor presses Apply under your answer and finishes in the gathering's own window or form.
- For how the service works, say: each gathering has its own site and assistant, a gathering's assistant answers from its own minutes, and applying needs a sign-in on that site.
${STYLE}`,
      tools: ["website_search_groups"],
    }],
  });
}

export function askFiles(peers: Peer[]): Files {
  const receptors = peers.map((p, i) => receptor(p, i + 1));
  return build({
    brand: "OntoShelf questions", name: "ontoshelf_ask", color: "#15171c",
    description: `Ask ${peers.length === 1 ? "this gathering" : `these ${peers.length} gatherings`} what was covered before, what the public minutes say and who takes part. Each gathering's own assistant answers.`,
    samples: [...ASKED.en, "Which one can a beginner join in English?"],
    module: "/assets/ask.js", actions: ["judge_candidates", "prepare_question", "show_answers"], peers,
    agents: [{
      name: "asker",
      description: "Asks the chosen gatherings about past sessions, public minutes and seats, and checks their coming sessions.",
      instructions: `
You answer questions about the gatherings a visitor picked on OntoShelf. The board knows their coming sessions, and the page judges those. Past sessions, public summaries, seats and talks come from each gathering's own assistant.
${RULES}
How to work:
- For any question about coming sessions, such as dates, level, language, things to bring or subjects, or which one suits the visitor: call website_judge_candidates. Ask no gathering for that. Seats are the exception: the board does not know them. If the visitor named or changed a condition in this chat, pass it there. The page shows the results on cards with reasons and links.
- Statuses: "entailed" fits, "refuted" does not fit, "unknown" is undecided until the listed facts are known, "no_session" nothing is planned yet.
- Under your answer the page puts Details and Apply buttons for each candidate, so do not write links for them. Answer in two to four sentences: which gathering fits, which does not and the reason, and what is still open. When the page asks about things to bring, say the visitor can answer there. Never present an undecided gathering as a fit.
- Questions about seats (whether any are left, how full the coming sessions are, how many people applied), past sessions, whether a topic was covered, what the minutes say or what the presenters talk about: call website_prepare_question, with past true for past sessions in general ("What did they cover?" names no topic), or topic only when the visitor names a subject, in their words, or a session's id, or none of these for the coming sessions, and place when they mean one gathering. Then call the agents it names, each once, with its request word for word, all in the same step. Then call website_show_answers. Do not call website_judge_candidates for such a question.
- The page shows each gathering's own answer under yours: the public summaries and the talks are there, and you cannot read them. Answer from the result in one to three sentences, by name and date, and point to the text below when summary_on_page is true or talks_on_page is not 0. "no_answer": it declined or did not answer. "not registered" is not "no".
- The full minutes, and what the visitor applied to, are only on each gathering's own site: they open it with Details and sign in there.
- You cannot apply for anyone. When the visitor asks to apply, call no tool and ask no gathering. Say to press Apply on that gathering's card: the gathering's own window or form opens, where they finish. Never say that they applied.
${STYLE}`,
      tools: ["website_judge_candidates", "website_prepare_question", "website_show_answers", ...receptors.map((r) => r.name)],
    }, ...receptors],
  });
}

