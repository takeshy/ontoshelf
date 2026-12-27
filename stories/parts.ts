// Parts of the pages, one at a time. A story names one in its page data.
import { fillCard } from "../board/web/card.ts";
import { register } from "../packages/ontogather/web/bridge.ts";
import { judgeApplication, judgeMatch } from "../shared/judge.ts";
import { toneOf } from "../shared/tone.ts";
import type { EventFacts, MatchRequest } from "../shared/types.ts";
import { confirmDialog, type ActionDefinition, type Review } from "../shared/web/assistant.ts";
import { el, lang, page } from "../shared/web/common.ts";
import { subjectPicker, subjects, useSubjects } from "../shared/web/form.ts";
import { conditionList, diagramButton, statusText } from "../shared/web/judgement.ts";

export interface Parts {
  judgement: { facts: EventFacts; request?: MatchRequest; applied?: boolean };
  card: { group: { name: string; origin: string }; facts?: EventFacts; request?: MatchRequest };
  picker: { chosen: string[] };
  confirmation: Review;
  application: { event: string; from: string };
}
const app = document.getElementById("app")!;
const draw: { [K in keyof Parts]: (args: Parts[K]) => void } = {
  judgement({ facts, request, applied }) {
    const result = request ? judgeMatch(facts, request, subjects.data, { lang, withDiagram: true }) : judgeApplication(facts, applied, { lang, withDiagram: true });
    app.replaceChildren(el("div", { className: `card ${result.status}` }, el("p", { className: "verdict" }, statusText(result.status)), conditionList(result), diagramButton(result, facts.title || facts.event_id)));
  },
  card({ group, facts, request = {} }) {
    const card = el("article", {}), has: string[] = [], lacks: string[] = [];
    const show = () => fillCard(card, { id: new URL(group.origin).host.split(".")[0], ...group }, facts && { facts, judgement: judgeMatch(facts, { ...request, has, lacks }, subjects.data, { lang, withDiagram: true }) }, {
      answer: (item, yes) => { (yes ? has : lacks).push(item); show(); },
    });
    show();
    app.replaceChildren(el("div", { className: "cards asked", style: `max-width:340px;--tone:${toneOf(new URL(group.origin).host.split(".")[0])}` }, card));
  },
  picker({ chosen }) { app.replaceChildren(subjectPicker(chosen).box); },
  confirmation(review) { void confirmDialog(review); },
  application({ event, from }) {
    app.parentElement!.remove();
    register({ register: (action: ActionDefinition) => { if (action.name === "apply_to_event") void action.execute({ event_id: event }, { requestId: "story", callerOrigin: from, slyData: {} }); } }, [from]);
  },
};
await useSubjects();
draw[page.part as keyof Parts](page.args as never);
