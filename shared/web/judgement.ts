import type { Condition, Judgement } from "../judge.ts";
import type { Status } from "../types.ts";
import { el, say } from "./common.ts";

export const statusText = (status: Status) => ({
  entailed: say("Fits", "合う"), refuted: say("Does not fit", "合わない"), unknown: say("Undecided", "未確定"),
})[status];
export const conditionName = (key: Condition["key"]) => ({
  seats: say("Seats left", "残席"), deadline: say("Before the deadline", "締め切り前"), duplicate: say("First application", "初めての申し込み"),
  subject: say("Subject", "分野"), language: say("Language", "言語"), level: say("Level", "対象レベル"), requires: say("Things to bring", "持ち物・環境"), schedule: say("Your plans", "予定の重なり"),
})[key];
const mark: Record<Status, string> = { entailed: "✓", refuted: "✕", unknown: "?" };

/** One row per condition: which are met, which are not, and which fact is still missing. */
export function conditionList(judgement: Judgement) {
  return el("ul", { className: "conditions" }, ...judgement.conditions.map((c) =>
    el("li", { className: c.status }, el("span", { ariaHidden: "true" }, mark[c.status]), " ", conditionName(c.key), ": ",
      c.status === "entailed" ? say("yes", "満たす") : c.status === "refuted" ? say("no", "満たさない") : say("not known", "分からない"),
      c.items?.length ? ` (${c.items.join(", ")})` : "")));
}

/** The diagram is a record of the displayed decision, even if a deadline has since passed. */
export function diagramButton(judgement: Judgement, title: string) {
  const { diagram, conditions } = judgement;
  if (!diagram) return "";
  const application = conditions.some((c) => c.key === "duplicate");
  const heading = application ? say("Applying for a regular seat", "一般枠の申し込み条件") : say("How this session matches", "この回と希望条件の照合");
  const show = async () => {
    const area = el("div", { className: "diagram-view", role: "status" }, say("Drawing…", "図を作成中…"));
    const downloads = el("div", { className: "actions" }, say("Download", "保存"),
      el("a", { href: "/assets/session.md", download: "session.md" }, say("Rules and tests (Markdown)", "規則とテスト（Markdown）")));
    const box = el("dialog", { className: "decision", "aria-labelledby": "decision-title" },
      el("header", {}, el("h2", { id: "decision-title" }, heading),
        el("button", { type: "button", className: "secondary", onclick: () => box.close() }, say("Close", "閉じる"))),
      el("p", {}, title), conditionList(judgement),
      !conditions.some((c) => c.key === "seats") && el("p", { className: "note" }, say("Seats are not checked until the gathering reports availability.", "コミュニティから回答が届くまで、残席は判定に含めません。")),
      conditions.some((c) => c.key === "duplicate" && c.status === "unknown") && el("p", { className: "note" }, say("Sign in to check whether you have already applied.", "申し込み済みかどうかはログインすると分かります。")),
      area, downloads);
    box.addEventListener("close", () => box.remove());
    document.body.append(box);
    box.showModal();
    try {
      const source = diagram();
      const name = application ? "application" : "match";
      downloads.append(el("a", { href: "data:text/plain;charset=utf-8," + encodeURIComponent(source), download: name + ".mmd" }, "Mermaid"));
      const { renderDiagram } = await import("./flowchart.ts");
      if (!box.open) return;
      const { svg, width } = renderDiagram(source);
      const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      const image = el("img", { src, alt: heading });
      const expand = say("Actual size", "原寸で見る"), fit = say("Fit to width", "幅に合わせる");
      const zoom = el("button", { type: "button", className: "link", onclick: () => {
        zoom.textContent = image.classList.toggle("actual") ? fit : expand;
      } }, expand);
      area.replaceChildren(el("div", { tabIndex: 0 }, image));
      if (width > area.clientWidth) area.after(zoom);
      downloads.append(el("a", { href: src, download: name + ".svg" }, "SVG"));
    } catch {
      area.replaceChildren(say("Could not draw the diagram. See the checks above.", "図を表示できませんでした。上の一覧で判定を確認できます。"));
    }
  };
  return el("p", { className: "note" }, el("button", { type: "button", className: "link", onclick: show },
    application ? say("See the rules for a regular seat", "一般枠の申し込み条件を図で見る") : say("See the decision diagram", "判定の根拠を図で見る")));
}
