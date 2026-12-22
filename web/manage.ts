import { FORMATS, LEVELS } from "../shared/types.ts";
import { onClock, withOffset } from "../shared/time.ts";
import { Subjects } from "../shared/vocab.ts";
import { api, el, lang, loadSubjects, page, say, showAccount, when } from "./common.ts";

const app = document.getElementById("app")!;
let subjects: Subjects;
const message = el("p", { role: "alert" });
const run = (work: () => Promise<unknown>) => async (event: Event) => {
  event.preventDefault();
  message.textContent = "";
  try { await work(); } catch (error) { message.textContent = (error as Error).message; message.scrollIntoView({ block: "center" }); }
};
// A label around several buttons would press the first one, so those get a plain box.
const field = (label: string, input: HTMLElement, hint?: string) => el(input.tagName === "SPAN" ? "div" : "label", { className: "field" }, el("span", {}, label), input, hint ? el("small", {}, hint) : null);
const lines = (text: string) => text.split(/[\n,、]/).map((s) => s.trim()).filter(Boolean);

/** Subjects are picked from the vocabulary, by typing a name in any language. */
function subjectPicker(chosen: string[]) {
  const picked = new Set(chosen), list = el("span", { className: "chips" }), options = el("div", { className: "options" });
  const input = el("input", { type: "text", placeholder: say("Type a subject", "分野の名前を入力") });
  const draw = () => list.replaceChildren(...[...picked].map((id) => el("button", { type: "button", className: "chip", title: say("Remove", "外す"), onclick: () => { picked.delete(id); draw(); } }, `${subjects.label(id, lang)} ×`)));
  const add = (id: string) => { picked.add(id); input.value = ""; options.replaceChildren(); draw(); };
  input.addEventListener("input", () => {
    if (!input.value.trim()) return options.replaceChildren();
    const found = subjects.lookup(input.value, lang), views = found.id ? [subjects.view(found.id, lang)] : found.candidates;
    options.replaceChildren(...views.slice(0, 12).map((v) => el("button", { type: "button", className: "secondary", onclick: () => add(v.id) }, v.name)));
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const { id } = subjects.lookup(input.value, lang); if (id) add(id); } });
  draw();
  return { box: el("span", { className: "picker" }, list, input, options), get: () => [...picked], add };
}
const checks = <T extends string>(values: readonly T[], chosen: readonly string[] = []) => {
  const boxes = values.map((value) => el("input", { type: "checkbox", value, checked: chosen.includes(value) }));
  return { box: el("span", { className: "checks" }, ...boxes.map((b, i) => el("label", {}, b, ` ${values[i]}`))), get: () => boxes.filter((b) => b.checked).map((b) => b.value) };
};

function groupForm(group: any, base?: string) {
  const id = el("input", { type: "text", required: true, pattern: "[a-z0-9][a-z0-9\\-]{2,39}" }), name = el("input", { type: "text", required: true, maxLength: 60, value: group.name || "" });
  const text = el("textarea", { rows: 5, maxLength: 4000, value: group.description || "" }), languages = el("input", { type: "text", required: true, value: (group.languages || [lang]).join(", ") });
  const zone = el("input", { type: "text", value: group.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone }), links = el("input", { type: "text", value: (group.links || []).join(", ") });
  const picker = subjectPicker(group.subjects || []);
  const read = () => ({ ...(base ? { id: id.value } : { links: lines(links.value) }), name: name.value, description: text.value, languages: lines(languages.value), timeZone: zone.value, subjects: picker.get() });
  const suggest = el("button", { type: "button", className: "secondary", onclick: run(async () => {
    const found = (await api(base ? "/api/suggest" : "/api/manage/suggest", { text: `${name.value}\n${text.value}` })).subjects as { id: string; name: string }[];
    suggestions.replaceChildren(...(found.length ? found.map((s) => el("button", { type: "button", className: "secondary", onclick: () => picker.add(s.id) }, `+ ${s.name}`)) : [say("Nothing found. Type a subject instead.", "見つかりません。名前を入力してください。")]));
  }) }, say("Suggest from the description", "説明文から提案")), suggestions = el("div", { className: "options" });
  return { read, fields: [
    base ? field(say("Address", "アドレス"), id, `https://<address>.${base}`) : null, field(say("Name", "名前"), name), field(say("Description, shown as your own words", "説明（主催の言葉として表示されます）"), text),
    field(say("Languages", "言語"), languages, say("Codes such as en, ja", "en、ja などのコード")), field(say("Subjects", "分野"), picker.box), suggest, suggestions, field(say("Time zone", "タイムゾーン"), zone),
    base ? null : field(say("Partner groups", "つながる勉強会"), links, say("Their addresses. It works once both groups list each other.", "相手のアドレス。両方が登録すると、つながります。")),
  ] };
}

function eventForm(group: any, event: any, done: () => void) {
  const zone = group.timeZone, local = (iso?: string) => (iso ? onClock(iso, zone) : "");
  const title = el("input", { type: "text", required: true, maxLength: 80, value: event?.title || "" }), text = el("textarea", { rows: 3, value: event?.description || "" });
  const start = el("input", { type: "datetime-local", required: true, value: local(event?.starts_at) }), end = el("input", { type: "datetime-local", required: true, value: local(event?.ends_at) }), deadline = el("input", { type: "datetime-local", value: local(event?.deadline) });
  const capacity = el("input", { type: "number", min: "1", value: event?.capacity ? String(event.capacity) : "" }), level = checks(LEVELS, event?.level), bring = el("textarea", { rows: 2, value: (event?.requires || []).join("\n") });
  const nothing = el("input", { type: "checkbox", checked: event?.requires?.length === 0 }), picker = subjectPicker(event?.subjects || []), languages = el("input", { type: "text", value: (event?.languages || []).join(", ") });
  const format = el("select", {}, el("option", { value: "" }, "–"), ...FORMATS.map((f) => el("option", { value: f }, f)));
  format.value = event?.format || "";
  const share = checks(["seats", "topics"] as const, Object.entries(event?.share || { seats: true, topics: true }).filter(([, v]) => v).map(([k]) => k));
  const iso = (input: HTMLInputElement) => (input.value ? withOffset(input.value, zone) : "");
  return el("form", { className: "panel", onsubmit: run(async () => {
    const requires = bring.value.split("\n").map((s) => s.trim()).filter(Boolean);
    await api(event ? `/api/manage/events/${event.id}` : "/api/manage/events", {
      title: title.value, description: text.value, starts_at: iso(start), ends_at: iso(end), deadline: iso(deadline), capacity: capacity.value ? Number(capacity.value) : "", level: level.get(),
      ...(requires.length || nothing.checked ? { requires } : {}), subjects: picker.get(), languages: lines(languages.value), format: format.value, share: { seats: share.get().includes("seats"), topics: share.get().includes("topics") },
    });
    done();
  }) }, el("h3", {}, event ? say("Change the session", "回を変更") : say("New session", "新しい回")),
  field(say("Title", "題名"), title), field(say("Description, shown as your own words", "説明（主催の言葉として表示されます）"), text), field(`${say("Starts", "開始")} (${zone})`, start), field(`${say("Ends", "終了")} (${zone})`, end),
  field(`${say("Apply by", "締め切り")} (${zone})`, deadline, say("Applications open only once capacity and deadline are set.", "定員と締め切りの両方を入れると、申し込みを受け付けます。")), field(say("Capacity", "定員"), capacity),
  field(say("Level", "対象レベル"), level.box), field(say("Things to bring, one per line", "持ち物・環境（1行に1つ）"), bring), el("label", {}, nothing, say(" Nothing is needed", " 何も要らない")),
  field(say("Subjects on top of the group's", "勉強会の分野に足す分野"), picker.box), field(say("Languages on top of the group's", "勉強会の言語に足す言語"), languages), field(say("Format", "形式"), format),
  field(say("Share with other sites", "ほかのサイトに渡してよいもの"), share.box), el("button", {}, say("Save", "保存")));
}

function minutesBox(event: any, minutes: any, reload: () => void) {
  const notes = el("textarea", { rows: 5, placeholder: say("What the session covered, and where it stopped", "扱ったことと、どこまで進んだか") });
  const typed = el("form", { onsubmit: run(async () => { await api(`/api/manage/events/${event.id}/minutes`, { text: notes.value }); reload(); }) }, field(say("Type the minutes instead", "議事録を手で入力"), notes), el("button", { className: "secondary" }, say("Make a draft", "下書きを作る")));
  if (!minutes) return el("details", {}, el("summary", {}, say("Minutes", "議事録")), event.minutesError ? el("p", {}, event.minutesError) : null, typed);
  const summary = el("textarea", { rows: 8, value: minutes.summary }), picker = subjectPicker(minutes.topics.filter((t: any) => t.subject && minutes.status === "confirmed").map((t: any) => t.subject));
  return el("details", { open: minutes.status === "draft" }, el("summary", {}, say("Minutes", "議事録"), ": ", minutes.status === "draft" ? say("draft, waiting for you", "下書き（確認待ち）") : say("confirmed", "確定済み")),
    el("form", { onsubmit: run(async () => { await api(`/api/manage/events/${event.id}/confirm`, { summary: summary.value, topics: picker.get() }); reload(); }) },
      field(say("Summary, for members", "要約（会員向け）"), summary),
      minutes.status === "draft" ? el("div", {}, el("p", {}, say("Topics found in the draft. Add the ones this session really covered.", "下書きから見つかった話題です。本当に扱ったものだけを加えてください。")), el("ul", {}, ...minutes.topics.map((t: any) => el("li", {}, t.subject ? el("button", { type: "button", className: "secondary", onclick: () => picker.add(t.subject) }, `+ ${subjects.label(t.subject, lang)}`) : el("em", {}, say(`"${t.words}" is not in the vocabulary`, `「${t.words}」は語彙にありません`)), t.quote ? ` “${t.quote}”` : "")))) : null,
      field(say("Topics covered", "扱った話題"), picker.box), el("button", {}, say("Confirm", "確定する"))), typed);
}

async function groupView() {
  const data = await api("/api/manage"), group = data.group;
  const reload = () => void groupView().catch((error) => { message.textContent = error.message; });
  const edit = groupForm(group), editing = el("div", {}), wanted = el("input", { type: "text", required: true, maxLength: 60 }), note = el("input", { type: "text", maxLength: 200 });
  const count = (id: string) => data.applications.filter((a: any) => a.event === id);
  app.replaceChildren(el("h1", {}, say("Manage", "管理"), `: ${group.name}`), message,
    data.notices.length ? el("section", { className: "panel" }, el("h2", {}, say("Notices", "お知らせ")), el("ul", {}, ...data.notices.slice(0, 10).map((n: any) => el("li", {}, `${when(n.at)}: ${n.text} (${data.events.find((e: any) => e.id === n.event)?.title || n.event})`)))) : "",
    el("section", {}, el("h2", {}, say("Sessions", "回")), el("button", { type: "button", onclick: () => { editing.replaceChildren(eventForm(group, undefined, reload)); } }, say("Add a session", "回を追加")), editing,
      ...data.events.map((e: any) => el("article", { className: "card" }, el("h3", {}, el("a", { href: `/events/${e.id}` }, e.title)), el("p", {}, when(e.starts_at, e.ends_at), ` · ${e.registered}${e.capacity ? ` / ${e.capacity}` : ""} ${say("applied", "人が申し込み")}`),
        count(e.id).length ? el("details", {}, el("summary", {}, say("Who applied", "申し込んだ人")), el("ul", {}, ...count(e.id).map((a: any) => el("li", {}, a.name)))) : null,
        el("button", { type: "button", className: "secondary", onclick: () => { editing.replaceChildren(eventForm(group, e, reload)); editing.scrollIntoView({ behavior: "smooth" }); } }, say("Change", "変更")),
        e.starts_ms <= data.now ? minutesBox(e, data.minutes.find((m: any) => m.event === e.id), reload) : null))),
    el("section", {}, el("h2", {}, say("The group", "勉強会")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/group", edit.read()); reload(); }) }, ...edit.fields, el("button", {}, say("Save", "保存")))),
    el("section", {}, el("h2", {}, say("Ask for a new subject", "新しい分野を申請")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/subject-requests", { name: wanted.value, note: note.value }); reload(); }) },
      field(say("Name", "名前"), wanted), field(say("Note for the operator", "運営への説明"), note), el("button", {}, say("Send", "申請する")),
      data.requests.length ? el("ul", {}, ...data.requests.map((r: any) => el("li", {}, `${r.name}: ${{ open: say("waiting", "確認待ち"), added: say("added", "追加済み"), declined: say("declined", "見送り") }[r.status as "open"]}`))) : null)));
}

async function newView() {
  const form = groupForm({}, page.base), who = await showAccount();
  app.replaceChildren(el("h1", {}, say("Run a study group", "勉強会を開く")), message,
    who.groups?.length ? el("section", { className: "panel" }, el("h2", {}, say("Your groups", "あなたの勉強会")), el("ul", {}, ...who.groups.map((g) => el("li", {}, el("a", { href: g.url }, g.name))))) : "",
    el("form", { className: "panel", onsubmit: run(async () => { location.assign((await api("/api/groups", form.read())).url); }) }, ...form.fields, el("button", {}, say("Create the site", "サイトを作る"))),
    who.admin ? el("p", {}, el("a", { href: "/admin" }, say("Subjects (operator)", "分野の管理（運営）"))) : "");
}

async function adminView() {
  const requests = await api<any[]>("/api/admin/requests"), id = el("input", { type: "text", required: true }), en = el("input", { type: "text", required: true }), ja = el("input", { type: "text" }), alt = el("input", { type: "text" });
  const broader = subjectPicker([]), related = subjectPicker([]), request = el("input", { type: "hidden" });
  app.replaceChildren(el("h1", {}, say("Subjects", "分野の管理")), message,
    el("section", { className: "panel" }, el("h2", {}, say("Requests", "申請")), requests.length ? el("ul", {}, ...requests.map((r) => el("li", {}, `${r.name} (${r.group}) ${r.note} `,
      el("button", { type: "button", className: "secondary", onclick: () => { request.value = r.id; (r.lang === "ja" ? ja : en).value = r.name; id.value = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); id.focus(); } }, say("Fill the form", "フォームに入れる")), " ",
      el("button", { type: "button", className: "secondary", onclick: run(async () => { await api("/api/admin/requests", { request: r.id }); await adminView(); }) }, say("Decline", "見送る"))))) : el("p", {}, say("None", "ありません"))),
    el("form", { className: "panel", onsubmit: run(async () => {
      await api("/api/admin/subjects", { id: id.value, names: { en: en.value, ...(ja.value ? { ja: ja.value } : {}) }, alt: { en: lines(alt.value) }, broader: broader.get(), related: related.get(), ...(request.value ? { request: request.value } : {}) });
      subjects = new Subjects(await api("/api/subjects")); await adminView();
    }) }, el("h2", {}, say("Add or change a subject", "分野を追加・変更")), field("ID", id), field(say("English name", "英語名"), en), field(say("Japanese name", "日本語名"), ja), field(say("Other names, with commas", "別名（カンマ区切り）"), alt), field(say("Broader subjects", "上位の分野"), broader.box), field(say("Related subjects", "関連する分野"), related.box), el("button", {}, say("Save", "保存"))));
}

(async () => {
  subjects = new Subjects(await loadSubjects());
  if (page.view === "group") { void showAccount(); await groupView(); } else if (page.view === "new") await newView(); else { void showAccount(); await adminView(); }
})().catch((error) => app.replaceChildren(el("p", { role: "alert" }, (error as Error).message)));
