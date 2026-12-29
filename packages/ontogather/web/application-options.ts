import { judgeApplication, refusal } from "../../../shared/judge.ts";
import type { EventFacts, Status } from "../../../shared/types.ts";
import { el, lang, say } from "../../../shared/web/common.ts";

interface Places {
  presenters: number;
  open_places: number;
  mine?: { invited: boolean; talk?: string };
}

/** Only public-facing outcomes go to the assistant. No identities or talk text. */
export function applicationOptions(facts: EventFacts, applied: boolean | undefined, people: Places, now = Date.now(), withDiagram = false) {
  const presenter = {
    available: people.open_places > 0,
    invited: people.presenters ? people.mine?.invited : false,
    presenting: people.presenters && people.mine === undefined ? undefined : !!people.mine?.talk,
  };
  const judgement = judgeApplication(facts, applied, { lang, now, presenter, withDiagram });
  const deadlineStatus = judgement.conditions.find(c => c.key === "deadline")?.status;
  const started = facts.starts_at ? now >= Date.parse(facts.starts_at) : undefined;
  const signIn = say("Sign in to check", "ログインして確認");
  const deadline = say("Applications closed", "締め切り済み");
  const missing = say("Deadline not set", "締め切り未設定");
  const regular = refusal(judgement, lang) || (judgement.status === "entailed" ? say("Seat available", "空席あり") : signIn);
  const options = [{ name: say("Regular seat", "一般枠"), status: judgement.status, reason: regular }];
  if (!facts.no_waiting) {
    const waiting = judgement.waiting === "entailed" ? say("Join the queue", "受付中")
      : applied ? say("Already applied", "申し込み済み")
      : deadlineStatus === "refuted" ? deadline
      : judgement.conditions.some(c => c.key === "seats" && c.status === "entailed") ? say("Only when full", "満席時のみ")
      : deadlineStatus === "unknown" ? missing
      : judgement.waitingOpen === "entailed" ? signIn : say("Availability unknown", "空席状況が未確定");
    options.push({ name: say("Waiting list", "キャンセル待ち"), status: judgement.waiting, reason: waiting });
  }
  if (people.presenters > 0) {
    const speaking = presenter.presenting ? say("Already presenting", "発表者として申し込み済み")
      : started ? say("Session started", "開始済み")
      : judgement.presenter === "entailed" ? (presenter.invited ? say("Reserved for you", "指名枠あり") : say("Open for talks", "公募中"))
      : judgement.presenter === "unknown" && !people.mine ? signIn
      : !presenter.available ? say("No places left", "空きなし")
      : deadlineStatus === "unknown" ? missing : deadline;
    options.push({ name: say("Presenter", "発表者枠"), status: judgement.presenter, reason: speaking });
  }
  return { judgement, options };
}

type Comparison = ReturnType<typeof applicationOptions>;
const state: Record<Status, string> = {
  entailed: say("Available", "申し込み可"),
  refuted: say("Unavailable", "申し込み不可"),
  unknown: say("Undecided", "未確定"),
};

export function compareApplications({ options }: Comparison) {
  const rows = options.map(({ name, status, reason }) => el("li", { className: status },
    el("strong", {}, name), el("span", {}, state[status]), el("small", {}, reason)));
  return el("section", { className: "apply-options", ariaLabel: say("Application options", "申し込み方法") },
    el("ul", {}, ...rows));
}
