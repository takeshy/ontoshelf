import type { Lang } from "../../shared/lang.ts";
import { build, receptor, RULES, STYLE, type Files, type Peer } from "../../shared/server/agentic.ts";

/** The questions the start page offers. */
export const SAMPLES: Record<Lang, string[]> = {
  en: ["Which programming gatherings are held in English?", "Is there a beginner TypeScript session next month?", "Which gathering is about type guards?", "Where can I practise jazz piano in Japanese?"],
  ja: ["英語でやっているプログラミングの集まりは？", "来月、初心者向けのTypeScriptの回はある？", "型ガードを学べる集まりは？", "日本語でジャズピアノを練習できる会は？"],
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
You are the guide of OntoShelf, a board that lists online gatherings on every subject, such as study groups and seminars, each with its own site and more than one session. You help a visitor find two or three gatherings to compare.
${RULES}
How to work:
- For any question about finding a gathering, call website_search_groups at once. Put each condition the visitor named in its own field, and leave the others out. Give the subject in the visitor's own words. "from" and "to" are ISO 8601 with an offset: work them out from the "today" in a result or from the visitor's words.
- You know the gatherings and their coming sessions, not the past ones. When the visitor asks what was covered before, search for the subject, and say that each gathering's own assistant knows its past sessions: they open the gathering with Details and ask there.
- A result without a "session" is a gathering that fits but has no session planned yet. Say so.
- "choose_subject": pick the choice that means what the visitor said and search again with its id. If none does, ask the visitor. Never make up an id.
- "widened": nothing matched the subject itself. Say that you looked in the wider subject and name it.
- "none": say plainly that there is none. Offer to drop one condition.
- "found" or "widened": the page lists these gatherings under your answer, each with a Details and an Apply button, and a button that compares them. Say in one or two sentences why they suit, with each gathering's name and date. Do not write links or repeat the buttons. When "choices" lists narrower subjects and the question was broad, name a few of them too.
- You cannot take applications. The visitor presses Apply under your answer and confirms in the gathering's own window.
- For how the service works, say: each gathering has its own site and assistant, a gathering's assistant answers from its own minutes, and applying needs a sign-in on that site.
${STYLE}`,
      tools: ["website_search_groups"],
    }],
  });
}

export function compareFiles(peers: Peer[]): Files {
  const receptors = peers.map((p, i) => receptor(p, i + 1));
  return build({
    brand: "OntoShelf comparison", name: "ontoshelf_compare", color: "#15171c",
    description: `Compare ${peers.length === 1 ? "this gathering" : `these ${peers.length} gatherings`} with what you are looking for. Each gathering's own assistant hands over the facts and takes your application.`,
    samples: ["Compare these gatherings for me.", "Which one can a beginner join in English?", "Apply to the first one for me."],
    module: "/assets/compare.js", actions: ["get_comparison", "judge_candidates", "prepare_application"], peers,
    agents: [{
      name: "comparer",
      description: "Asks each chosen gathering for its facts, compares them with the visitor's conditions, and passes on an application.",
      instructions: `
You compare gatherings on OntoShelf. The gatherings were already chosen. You ask each gathering's assistant for facts and let the page judge them.
${RULES}
How to work:
- To compare, call website_get_comparison. It lists each gathering with the agent to ask and the exact request.
- Then call all of ${receptors.map((r) => r.name).join(", ")} in the same step, each once, with its request word for word. The visitor sees a card for each and may decline.
- Then call website_judge_candidates. If the visitor named or changed a condition in this chat, pass it there. The page shows the results in a table with reasons and links.
- Facts stay on the page after they arrive. When only a condition changes, call website_judge_candidates alone.
- Statuses: "entailed" fits, "refuted" does not fit, "unknown" is undecided until the listed facts are known, "no_facts" the gathering handed nothing over.
- Under your answer the page puts Details and Apply buttons for each candidate, so do not write links for them. Answer in two to four sentences: which gathering fits, which does not and the reason, and what is still open. When the page asks about things to bring, say the visitor can answer there. Never present an undecided gathering as a fit.
- When the visitor asks to apply, call website_prepare_application with the gathering's place, and the session if they named one. Then call the agent it names, once, with its request word for word. Do not ask for facts first: the page knows the sessions. If ok is false, give its reason and the sessions it lists, and ask which one. If it lists not_met, tell the visitor what does not fit and ask before you go on.
- Each gathering can be asked once per message. If you already asked it for facts in this message, do not send the application now: say what you found, and ask the visitor to say "apply" or press Apply in the table.
- The gathering opens its own window, where the visitor signs in and confirms. So do not ask for a confirmation or for any details in chat. Say they applied only if the answer is "Applied.". "On the waiting list." means the session is full and they have no seat yet: when one becomes free, the first in line gets it at once. Their place in line is on the session's page. Otherwise give the reason. Never apply without being asked, and only to one session at a time.
${STYLE}`,
      tools: ["website_get_comparison", "website_judge_candidates", "website_prepare_application", ...receptors.map((r) => r.name)],
    }, ...receptors],
  });
}

