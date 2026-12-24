import { api, el, lang, say, showAccount, when } from "../../shared/web/common.ts";
import { app, field, lines, message, run, subjectPicker, useSubjects } from "../../shared/web/form.ts";

interface Wanted { key: string; site: string; name: string; lang: string; note: string }
interface Listed { id: string; origin: string; name: string; hidden: boolean; sessions: number; read_at: string | null }

async function show() {
  const { wanted, sites } = await api<{ wanted: Wanted[]; sites: Listed[] }>("/api/admin");
  const id = el("input", { type: "text", required: true }), en = el("input", { type: "text", required: true }), ja = el("input", { type: "text" }), alt = el("input", { type: "text" });
  const broader = subjectPicker([]), related = subjectPicker([]);
  const fill = (w: Wanted) => { (w.lang === "ja" ? ja : en).value = w.name; id.value = w.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); id.focus(); };
  const small = (text: string, onclick: (event: Event) => void) => el("button", { type: "button", className: "secondary", onclick }, text);
  app.replaceChildren(el("h1", {}, say("Operator", "運営")), message,
    el("section", { className: "panel" }, el("h2", {}, say("Listed sites", "載っているサイト")), sites.length ? el("ul", {}, ...sites.map((s) => el("li", {}, el("a", { href: s.origin, rel: "noreferrer" }, s.name), ` ${s.origin} · ${s.hidden ? say("removed", "取り下げ済み") : s.read_at ? say(`${s.sessions} sessions, read ${when(s.read_at)}`, `${s.sessions}回、${when(s.read_at)}に読み取り`) : say("does not answer", "応答なし")} `,
      small(s.hidden ? say("List again", "また載せる") : say("Remove", "取り下げる"), run(async () => { await api("/api/admin/sites", { id: s.id, hidden: !s.hidden }); await show(); }))))) : el("p", {}, say("None", "ありません"))),
    el("section", { className: "panel" }, el("h2", {}, say("Subjects that gatherings ask for", "集まりからの分野の申請")), wanted.length ? el("ul", {}, ...wanted.map((w) => el("li", {}, `${w.name} (${w.site}) ${w.note} `, small(say("Fill the form", "フォームに入れる"), () => fill(w)), " ",
      small(say("Decline", "見送る"), run(async () => { await api("/api/admin/decline", { key: w.key }); await show(); }))))) : el("p", {}, say("None", "ありません"))),
    el("form", { className: "panel", onsubmit: run(async () => {
      await api("/api/admin/subjects", { id: id.value, names: { en: en.value, ...(ja.value ? { ja: ja.value } : {}) }, alt: { [lang]: lines(alt.value) }, broader: broader.get(), related: related.get() });
      await useSubjects(true); await show();
    }) }, el("h2", {}, say("Add or change a subject", "分野を追加・変更")), field("ID", id), field(say("English name", "英語名"), en), field(say("Japanese name", "日本語名"), ja), field(say("Other names, with commas", "別名（カンマ区切り）"), alt), field(say("Broader subjects", "上位の分野"), broader.box), field(say("Related subjects", "関連する分野"), related.box), el("button", {}, say("Save", "保存"))));
}
void showAccount();
useSubjects().then(show).catch((error) => app.replaceChildren(el("p", { role: "alert" }, (error as Error).message)));
