import { pick, shell, type Lang } from "../shared/server/pages.ts";
import { toneOf } from "../shared/tone.ts";
import { BOARD, circle, coming, facts, max, night, origin, past, today } from "./data.ts";
import { page, type Page } from "./frame.ts";
import type { Parts } from "./parts.ts";

export default { title: "Parts" };

const part = <K extends keyof Parts>(name: K, args: Parts[K] | ((lang: Lang) => Parts[K]), api: Record<string, unknown> = {}, kind: "service" | "group" = "service") => (lang: Lang): Page => ({
  html: shell({ lang, kind, ...(kind === "group" ? { tone: toneOf(circle.id) } : {}), title: name, script: "parts", page: { lang, name: circle.name, part: name, args: typeof args === "function" ? args(lang) : args }, body: `<main><div id="app"></div></main>` }), api,
});
const event = facts(coming[0]), wish = { subject: "typescript", language: "en" };

export const JudgementFits = page(part("judgement", { facts: event, request: { ...wish, level: "beginner", has: ["Laptop", "Node.js 24"], busy: [] } }));
export const JudgementDoesNotFit = page(part("judgement", { facts: event, request: { ...wish, language: "ja", level: "advanced" } }));
export const JudgementUndecided = page(part("judgement", { facts: event, request: wish }));
export const JudgementOfAnApplication = page(part("judgement", { facts: event, applied: false }));

export const ComparedFits = page(part("card", { group: { name: circle.name, origin }, facts: { ...event, requires: [] }, request: wish }));
export const ComparedUndecided = page(part("card", { group: { name: circle.name, origin }, facts: event, request: wish }));
export const ComparedDoesNotFit = page(part("card", { group: { name: circle.name, origin }, facts: facts(coming[1]), request: wish }));
export const ComparedCovered = page(part("card", { group: { name: circle.name, origin }, facts: facts(past[1]) }));
export const ComparedNotCovered = page(part("card", { group: night, notCovered: true }));
export const ComparedNoFacts = page(part("card", { group: night }));

export const SubjectPicker = page(part("picker", { chosen: ["typescript", "type-guards"] }));

export const Confirmation = page(part("confirmation", (lang) => ({
  title: pick(lang)("Apply to this session?", "この回に申し込みますか？"), sentence: pick(lang)("You can cancel it here until the session starts.", "開始までは、ここで取り消せます。"), confirm: pick(lang)("Apply", "申し込む"),
  details: [[pick(lang)("Session", "回"), `${event.title} (${event.event_id})`], [pick(lang)("Applying as", "申し込む人"), max.name]],
}), {}, "group"));

/** The small window that opens when another site's assistant asks to apply. */
const application = (me: object, asked = event) => part("application", { event: asked.event_id, from: BOARD }, { "/api/me": me, [`/api/events/${asked.event_id}/people`]: { open_members: false }, "/api/facts": { ok: true, today, total: 1, sessions: [asked] } }, "group");
export const ApplicationWindow = page(application({ user: max, applied: [], recorded: true }));
export const ApplicationWindowNotSignedIn = page(application({ user: null, recorded: true }));
export const ApplicationWindowFull = page(application({ user: max, applied: [] }, facts(coming[1])));

const styles = (kind: "service" | "group") => (lang: Lang): Page => {
  const say = pick(lang);
  return { html: shell({ lang, kind, ...(kind === "group" ? { tone: toneOf(circle.id) } : {}), title: "Styles", script: "plain", body: `<main>
<h1>${say("What do you want to learn?", "何を学びたいですか？")}</h1><p class="lead">${say("A lead under the title.", "見出しの下の説明文です。")}</p>
<h2>${say("Buttons", "ボタン")}</h2><div class="actions"><button>${say("Save", "保存")}</button><button class="secondary">${say("Cancel", "やめる")}</button><button disabled>${say("Save", "保存")}</button><a class="button" href="/">${say("Join", "入る")}</a><button class="link">${say("Sign out", "ログアウト")}</button></div>
<h2>${say("Fields", "入力欄")}</h2><div class="panel"><label class="field"><span>${say("Name", "名前")}</span><input type="text" value="TypeScript Circle"><small>${say("A hint", "補足")}</small></label><label class="field"><span>${say("Capacity", "定員")}</span><input type="number" value="20"></label><label class="field"><span>${say("Site", "サイト")}</span><input type="url" placeholder="https://"></label><label class="field"><span>${say("Format", "形式")}</span><select><option>hands-on</option></select></label><label class="field"><span>${say("Description", "説明")}</span><textarea rows="3"></textarea></label><p role="alert">${say("Give the gathering a name.", "名前を入れてください。")}</p></div>
<h2>${say("Cards", "カード")}</h2><ul class="cards">${["", " entailed", " refuted", " unknown"].map((c) => `<li class="card${c}"><h3>Type Night</h3><p class="verdict">${c.trim() || "card"}</p><p class="note">${say("A note", "注記")}</p></li>`).join("")}</ul>
<h2>${say("From the organizer", "主催の説明")}</h2><section class="organizer"><p>${say("The organizer's own words are larger than the site's.", "主催が書いた文章は、サイトの文より大きく出ます。")}</p></section>
</main>` }) };
};
export const StylesOfTheBoard = page(styles("service"));
export const StylesOfAGroup = page(styles("group"));
