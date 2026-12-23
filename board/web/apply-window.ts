import { plainLine } from "../../shared/facts.ts";
import { say } from "../../shared/web/common.ts";

/** Said by the other site's protocol (vendor/agentic/runtime/action-transport.js). */
const PROTOCOL = "nsdeploy-actions-v1";
export type Outcome = { kind: "applied" | "waiting"; reason?: undefined } | { kind: "not_applied" | "unknown"; reason: string };

/**
 * Opens the same window of the group's own site that its agent opens, where the visitor signs in and
 * confirms. A visitor who presses Apply has already chosen the session, so no AI is needed. Call it
 * in the click, or the browser blocks the window.
 */
export function applyInWindow(origin: string, session: string): Promise<Outcome> {
  const popup = window.open(`${origin}/bridge/action-bridge.html`, "_blank", "popup,width=700,height=650");
  if (!popup) return Promise.resolve({ kind: "not_applied", reason: say("Your browser blocked the window. Allow pop-ups for this page, then press Apply again.", "ブラウザが窓を止めました。このページのポップアップを許可して、もう一度押してください。") });
  return new Promise((resolve) => {
    let port: MessagePort | undefined;
    const end = (outcome: Outcome) => { clearInterval(watch); clearTimeout(late); window.removeEventListener("message", hear); port?.close(); popup.close(); resolve(outcome); };
    const unknown = say("No answer came back. Check the session's page before you try again.", "結果が返りませんでした。もう一度申し込む前に、回のページで確かめてください。");
    // Before the group's page answers, nothing can have happened. After that, only it knows.
    const lost = () => end(port ? { kind: "unknown", reason: unknown } : { kind: "not_applied", reason: say("The window was closed. Nothing was sent.", "窓が閉じられました。申し込みは送られていません。") });
    // A window that closes still sends its last words, so give them a moment.
    let gone = 0;
    const watch = setInterval(() => { if (popup.closed && (gone += 1) > 2) lost(); }, 300), late = setTimeout(lost, 300_000);
    const hear = (event: MessageEvent) => {
      if (port || event.source !== popup || event.origin !== origin || event.data?.protocol !== PROTOCOL || event.data?.type !== "ready") return;
      const channel = new MessageChannel(); port = channel.port1;
      port.onmessage = ({ data }) => {
        if (data?.id !== 1) return;
        const result = data.ok ? data.value : undefined, reason = plainLine(result?.reason ?? data.error, 300) || unknown;
        end(result?.ok === true ? { kind: result.waiting_list ? "waiting" : "applied" } : { kind: result?.ok === false ? "not_applied" : "unknown", reason });
      };
      popup.postMessage({ protocol: PROTOCOL, type: "connect" }, origin, [channel.port2]);
      port.postMessage({ id: 1, type: "execute", name: "apply_to_event", args: { event_id: session }, requestId: crypto.randomUUID(), slyData: {} });
    };
    window.addEventListener("message", hear);
  });
}
