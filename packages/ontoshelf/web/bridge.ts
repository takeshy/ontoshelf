import { judgeApplication } from "../../../shared/judge.ts";
import type { EventFacts } from "../../../shared/types.ts";
import type { ActionContext, Actions } from "../../../shared/web/assistant.ts";
import { ApiError, api, el, lang, me, page, say, signInUrl, when } from "../../../shared/web/common.ts";
import { conditionList, proof } from "../../../shared/web/judgement.ts";
import { FACTS_INPUT, getFacts, type FactsInput } from "./facts.ts";

/**
 * What this group's site shares with other sites. A read runs in a hidden frame, and its facts
 * go from code to code: the result's text says only that they were handed over. Applying runs in
 * a window here, where the visitor signs in and confirms.
 */
export function register(actions: Actions, callerOrigins: string[]) {
  actions.register({
    name: "get_event_facts", effect: "read", availability: "bridge", callerOrigins, inputSchema: FACTS_INPUT, slyData: { writes: ["event_facts"] },
    description: "Hand the registered facts of this group's sessions to the site that asks. They go privately, not in this result. Changes nothing.",
    execute: async (input: FactsInput) => {
      const answer = await getFacts(input);
      if (!answer.ok) return { ok: false, reason: answer.reason };
      if (!answer.sessions?.length) return { ok: false, reason: "This group has no such session." };
      return { ok: true, note: "Facts handed over privately.", sly_data: { event_facts: answer.sessions } };
    },
  });
  actions.register({
    name: "apply_to_event", effect: "irreversible", availability: "bridge", confirmsInWindow: true, callerOrigins,
    description: "Apply for the visitor to one session. A window opens on this site, where the visitor signs in and confirms, so never ask for their details. Returns only once they confirmed or cancelled.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: { type: "string", maxLength: 64, description: "The session's id." } } },
    execute: applyHere,
  });
}

async function applyHere({ event_id }: { event_id: string }, context: ActionContext) {
  const answer = await getFacts({ event_id }), facts = answer.sessions?.[0];
  if (!facts) return { ok: false, reason: answer.reason || "There is no such session." };
  document.head.append(el("link", { rel: "stylesheet", href: "/assets/styles.css" }));
  document.title = say("Apply", "申し込み");
  document.body.className = "group";
  if (page.tone) document.body.style.setProperty("--tone", page.tone);
  const caller = context.callerOrigin ? new URL(context.callerOrigin).host : say("another site", "ほかのサイト");
  return new Promise((resolve) => {
    const box = el("main", {}); document.body.append(el("header", { className: "bar" }, el("span", { className: "brand" }, page.name)), box);
    let done = false;
    const end = (result: object, text: string) => { done = true; box.replaceChildren(el("p", {}, text)); setTimeout(() => resolve(result), 900); };
    const cancel = el("button", { type: "button", className: "secondary", onclick: () => end({ ok: false, reason: "The visitor cancelled. Nothing was done." }, say("Cancelled. This window closes now.", "取り消しました。この窓は閉じます。")) }, say("Cancel", "やめる"));
    const draw = async () => {
      const who = await me(), judgement = judgeApplication(facts as EventFacts, who.user ? !!who.applied?.includes(event_id) : undefined, { lang });
      if (done) return;
      const no = judgement.conditions.filter((c) => c.status === "refuted");
      const problem = el("p", { role: "alert" });
      box.replaceChildren(el("h1", {}, say("Apply to this session?", "この回に申し込みますか？")),
        el("p", {}, say(`The assistant on ${caller} asked for this. It learns only whether you applied.`, `${caller}のアシスタントからの依頼です。相手に伝わるのは、申し込んだかどうかだけです。`)),
        el("section", { className: "panel" }, el("h2", {}, facts.title || event_id), el("p", {}, `${when(facts.starts_at, facts.ends_at)} (${event_id})`),
          el("p", {}, say("You cannot cancel it on this site.", "このサイトでは取り消せません。"), who.recorded ? say(" The meeting is recorded, sound only, and the recording becomes the minutes.", "会議は録音（音声のみ）され、議事録になります。") : "")), problem,
        el("div", { className: "actions" }, !who.user ? el("button", { type: "button", onclick: signIn }, say("Sign in", "ログイン"))
          : el("button", { type: "button", onclick: async (event: Event) => {
            (event.target as HTMLButtonElement).disabled = true;
            try { await api(`/api/events/${encodeURIComponent(event_id)}/apply`, {}); end({ ok: true, event_id, note: "The visitor applied." }, say("Done. This window closes now.", "申し込みました。この窓は閉じます。")); }
            catch (error) {
              if (error instanceof ApiError && error.status < 500) end({ ok: false, reason: error.message }, error.message);
              else problem.textContent = say("We do not know whether it went through. Check the session's page.", "申し込めたかどうか分かりません。回のページで確かめてください。");
            }
          }, disabled: no.length > 0 }, say(`Apply as ${who.user.name}`, `${who.user.name}として申し込む`)), cancel));
      if (no.length) { problem.textContent = say("This session does not accept your application.", "この回には申し込めません。"); problem.after(conditionList(judgement), proof(judgement)); }
    };
    // Signing in leaves this page, so it happens in a second window while this one waits.
    const signIn = () => {
      window.open(signInUrl("/auth/done"), "_blank", "popup,width=520,height=650");
      const timer = setInterval(async () => { if (done) clearInterval(timer); else if ((await me()).user) { clearInterval(timer); void draw(); } }, 1500);
    };
    void draw();
  });
}
