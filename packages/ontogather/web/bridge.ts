import { judgeApplication, onlyFull, refusal } from "../../../shared/judge.ts";
import type { EventFacts } from "../../../shared/types.ts";
import type { ActionContext, Actions } from "../../../shared/web/assistant.ts";
import { ApiError, api, el, lang, me, page, say, signInUrl, when } from "../../../shared/web/common.ts";
import { DETAILS_KEY, MOST_SESSIONS, type Notes } from "../../../shared/web/details.ts";
import { FACTS_INPUT, getFacts, type FactsInput } from "./facts.ts";

/** Reads as someone who is not signed in, so that nothing meant for members leaves this site. */
async function publicly(path: string) {
  try { const answer = await fetch(path, { credentials: "omit" }); return answer.ok ? await answer.json() : undefined; } catch { return undefined; }
}
/** The summary the organizer opened to everyone, and what the presenters will talk about. Nobody's name. */
async function notesOf(facts: EventFacts): Promise<Notes> {
  const at = `/api/events/${encodeURIComponent(facts.event_id)}`, over = Date.parse(facts.ends_at || "") <= Date.now();
  const [minutes, people] = await Promise.all([over ? publicly(`${at}/minutes?lang=${lang}`) : undefined, publicly(`${at}/people`)]);
  return { summary: minutes?.minutes?.summary, talks: people?.talks?.map((t: { talk: string }) => t.talk) };
}

/**
 * What this group's site shares with other sites. A read runs in a hidden frame, and its facts
 * go from code to code: the result's text says only that they were handed over. Applying runs in
 * a window here, where the visitor signs in and confirms.
 */
export function register(actions: Actions, callerOrigins: string[]) {
  actions.register({
    name: "get_event_facts", effect: "read", availability: "bridge", callerOrigins, slyData: { writes: [DETAILS_KEY] },
    inputSchema: FACTS_INPUT,
    description: "Hand the registered facts of this gathering's sessions, their public summaries and the talks to the site that asks. They go privately, not in this result. Changes nothing.",
    execute: async (input: FactsInput) => {
      const answer = await getFacts(input);
      if (!answer.ok) return { ok: false, reason: answer.reason };
      const sessions = (answer.sessions || []).slice(0, MOST_SESSIONS), notes = await Promise.all(sessions.map(notesOf));
      return { ok: true, note: "Facts handed over privately.", sly_data: { [DETAILS_KEY]: { asked: input, sessions, notes: Object.fromEntries(sessions.map((s, i) => [s.event_id, notes[i]])) } } };
    },
  });
  actions.register({
    name: "apply_to_event", effect: "irreversible", availability: "bridge", confirmsInWindow: true, callerOrigins, timeoutMs: 300_000, // Signing in takes a while.
    description: "Apply for the visitor to one session. A window opens on this site, where the visitor signs in and confirms, so never ask for their details. Returns only once they confirmed or cancelled.",
    inputSchema: { type: "object", additionalProperties: false, required: ["event_id"], properties: { event_id: { type: "string", maxLength: 64, description: "The session's id." } } },
    execute: applyHere,
  });
}

/** The other site stops waiting after three minutes, and could not tell then what happened. */
const LONGEST_MS = 170_000;

async function applyHere({ event_id }: { event_id: string }, context: ActionContext) {
  const answer = await getFacts({ event_id }), facts = answer.sessions?.[0];
  if (!facts) return { ok: false, reason: answer.reason || "There is no such session." };
  const { open_members: shown } = await api(`/api/events/${encodeURIComponent(event_id)}/people`);
  document.head.append(el("link", { rel: "stylesheet", href: "/assets/styles.css" }));
  document.title = say("Apply", "申し込み");
  document.body.className = "group";
  if (page.tone) document.body.style.setProperty("--tone", page.tone);
  const caller = context.callerOrigin ? new URL(context.callerOrigin).host : say("another site", "ほかのサイト");
  return new Promise((resolve) => {
    const box = el("main", {}); document.body.append(el("header", { className: "bar" }, el("span", { className: "brand" }, page.name)), box);
    let done = false, sending = false, no = "";
    const end = (result: object, text: string) => { done = true; box.replaceChildren(el("p", {}, text)); setTimeout(() => resolve(result), 900); };
    // Without these the other site only knows that no answer came, and has to say that it may have happened.
    addEventListener("pagehide", () => { if (!done && !sending) resolve({ ok: false, reason: say("The window was closed before the visitor confirmed. Nothing was sent.", "確定する前に窓が閉じられました。申し込みは送られていません。") }); });
    setTimeout(() => { if (!done && !sending) end({ ok: false, reason: say("The visitor did not confirm in time. Nothing was sent.", "時間内に確定されませんでした。申し込みは送られていません。") }, say("This took too long, so nothing was sent. Please ask the assistant again.", "時間がかかりすぎたので、申し込みは送られていません。もう一度アシスタントに頼んでください。")); }, LONGEST_MS);
    const cancel = el("button", { type: "button", className: "secondary", onclick: () => end({ ok: false, reason: no || say("The visitor cancelled. Nothing was done.", "窓で取り消されました。") }, say("Cancelled. This window closes now.", "取り消しました。この窓は閉じます。")) }, say("Cancel", "やめる"));
    const draw = async () => {
      const who = await me(), judgement = judgeApplication(facts as EventFacts, who.user ? !!who.applied?.includes(event_id) : undefined, { lang });
      if (done) return;
      const wait = onlyFull(judgement);
      no = wait ? "" : refusal(judgement, lang);
      const problem = el("p", { role: "alert" });
      box.replaceChildren(el("h1", {}, wait ? say("Join the waiting list?", "キャンセル待ちに申し込みますか？") : say("Apply to this session?", "この回に申し込みますか？")),
        wait ? el("p", {}, say("The session is full. When a seat becomes free, the first in line gets it at once. ", "満席です。席が空くと、先に並んだ人から自動で申し込みが確定します。"), who.mail ? say("We tell you by mail when you get a seat.", "席が取れたら、メールでお知らせします。") : say("We send no message, so look at the session's page before it starts.", "お知らせは送らないので、始まる前に回のページを確かめてください。")) : "",
        el("p", {}, say(`You came here from ${caller}. It learns only whether you applied.`, `${caller}から開きました。相手に伝わるのは、申し込んだかどうかだけです。`)),
        el("section", { className: "panel" }, el("h2", {}, facts.title || event_id), el("p", {}, `${when(facts.starts_at, facts.ends_at)} (${event_id})`),
          el("p", {}, say("You can cancel it on this site until the session starts.", "開始までは、このサイトで取り消せます。"), who.recorded ? say(" The meeting is recorded, sound only, and the recording becomes the minutes.", "会議は録音（音声のみ）され、議事録になります。") : "", shown ? say(" The list of people is public: your name appears on the session's page.", "参加者の一覧は公開です。あなたの名前が回のページに載ります。") : "")), problem,
        el("div", { className: "actions" }, !who.user ? el("button", { type: "button", onclick: signIn }, say("Sign in", "ログイン"))
          : el("button", { type: "button", onclick: async (event: Event) => {
            (event.target as HTMLButtonElement).disabled = true;
            sending = true;
            try {
              const { waiting } = await api(`/api/events/${encodeURIComponent(event_id)}/apply`, { wait, shown });
              if (waiting) end({ ok: true, event_id, waiting_list: true, note: "The visitor is on the waiting list, and has no seat yet." }, say("You are on the waiting list. This window closes now.", "キャンセル待ちに入りました。この窓は閉じます。"));
              else end({ ok: true, event_id, note: "The visitor applied." }, say("Done. This window closes now.", "申し込みました。この窓は閉じます。"));
            }
            catch (error) {
              if (error instanceof ApiError && error.status < 500) end({ ok: false, reason: error.message }, error.message);
              else problem.textContent = say("We do not know whether it went through. Check the session's page.", "申し込めたかどうか分かりません。回のページで確かめてください。");
            }
          }, disabled: !!no }, wait ? say(`Join the waiting list as ${who.user.name}`, `${who.user.name}としてキャンセル待ちに申し込む`) : say(`Apply as ${who.user.name}`, `${who.user.name}として申し込む`)), cancel));
      if (no) problem.textContent = no;
    };
    // Signing in leaves this page, so it happens in a second window while this one waits.
    const signIn = () => {
      window.open(signInUrl("/auth/done"), "_blank", "popup,width=520,height=650");
      const timer = setInterval(async () => { if (done) clearInterval(timer); else if ((await me()).user) { clearInterval(timer); void draw(); } }, 1500);
    };
    void draw();
  });
}
