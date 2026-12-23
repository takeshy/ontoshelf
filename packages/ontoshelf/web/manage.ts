import { formatName, levelName } from "../../../shared/lang.ts";
import { FORMATS, LEVELS } from "../../../shared/types.ts";
import { onClock, withOffset } from "../../../shared/time.ts";
import { api, el, lang, page, say, showAccount, when } from "../../../shared/web/common.ts";
import { app, field, lines, message, run, subjectPicker, subjects, useSubjects } from "../../../shared/web/form.ts";

const checks = <T extends string>(values: readonly T[], name: (value: T) => string, chosen: readonly string[] = []) => {
  const boxes = values.map((value) => el("input", { type: "checkbox", value, checked: chosen.includes(value) }));
  return { box: el("span", { className: "checks" }, ...boxes.map((b, i) => el("label", {}, b, ` ${name(values[i])}`))), get: () => boxes.filter((b) => b.checked).map((b) => b.value) };
};

/** `create` makes a new site. With `base`, the server holds many, and each gets an address. */
function groupForm(group: any, create = false, base?: string) {
  const id = el("input", { type: "text", required: true, pattern: "[a-z0-9][a-z0-9\\-]{2,39}" }), name = el("input", { type: "text", required: true, maxLength: 60, value: group.name || "" });
  const text = el("textarea", { rows: 5, maxLength: 4000, value: group.description || "" }), languages = el("input", { type: "text", required: true, value: (group.languages || [lang]).join(", ") });
  const zone = el("input", { type: "text", value: group.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone });
  const picker = subjectPicker(group.subjects || []), listed = el("input", { type: "checkbox", checked: group.listed !== false }), meeting = el("input", { type: "url", maxLength: 500, value: group.meetingUrl || "", placeholder: "https://" });
  // Before the site exists, the request goes along with the form. Later the manage page has a form for it.
  const wanted = el("input", { type: "text", maxLength: 60 }), note = el("input", { type: "text", maxLength: 200 });
  const missing = create && page.board ? el("details", {}, el("summary", {}, say("Your subject is not in the list?", "選びたい分野が一覧にないとき")),
    el("p", {}, say("Choose the closest subject above for now, and write the one you want here. The board's operator gets your request when you create the site. Once it is added, you can choose it on the manage page.", "まず上の欄で、いちばん近い分野を選んでください。追加してほしい分野をここに書くと、サイトを作るときに掲示板の運営へ届きます。追加されたら、管理画面で選び直せます。")),
    field(say("Subject to add", "追加してほしい分野"), wanted), field(say("What it is about (optional)", "どんな分野か（任意）"), note)) : null;
  const read = () => ({ ...(missing && wanted.value.trim() ? { wanted: wanted.value, wantedNote: note.value } : {}), ...(base ? { id: id.value } : {}), listed: listed.checked, meetingUrl: meeting.value, name: name.value, description: text.value, languages: lines(languages.value), timeZone: zone.value, subjects: picker.get() });
  const suggest = el("button", { type: "button", className: "secondary", onclick: run(async () => {
    const found = (await api(create ? "/api/suggest" : "/api/manage/suggest", { text: `${name.value}\n${text.value}` })).subjects as { id: string; name: string }[];
    suggestions.replaceChildren(...(found.length ? found.map((s) => el("button", { type: "button", className: "secondary", onclick: () => picker.add(s.id) }, `+ ${s.name}`)) : [say("Nothing found. Type a subject instead.", "見つかりません。名前を入力してください。")]));
  }) }, say("Suggest from the description", "説明文から提案")), suggestions = el("div", { className: "options" });
  return { read, fields: [
    base ? field(say("Address", "アドレス"), id, `https://<address>.${base}`) : null, field(say("Name", "名前"), name), field(say("Description, shown as your own words", "説明（主催の言葉として表示されます）"), text),
    field(say("Languages", "言語"), languages, say("Codes such as en, ja", "en、ja などのコード")), field(say("Subjects", "分野"), picker.box), suggest, suggestions, missing, field(say("Time zone", "タイムゾーン"), zone),
    field(say("Meeting address, if you use another service", "会議のアドレス（別のサービスを使う場合）"), meeting, say("Only people who applied see it, during the session. A meeting server connected here comes first.", "申し込んだ人だけに、開催時間のあいだ見せます。このサイトに会議サーバーがあれば、そちらを使います。")),
    page.board ? el("label", {}, listed, say(` List this group on ${new URL(page.board).host}`, ` ${new URL(page.board).host}の掲示板に載せる`)) : null,
  ] };
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00Z`) + 86400_000).toISOString().slice(0, 10);

function eventForm(group: any, event: any, done: () => void) {
  const zone = group.timeZone, local = (iso?: string) => (iso ? onClock(iso, zone) : "");
  const title = el("input", { type: "text", required: true, maxLength: 80, value: event?.title || "" }), text = el("textarea", { rows: 3, value: event?.description || "" });
  const [date, from] = local(event?.starts_at).split("T"), [, to] = local(event?.ends_at).split("T");
  const day = el("input", { type: "date", required: true, value: date || "" }), start = el("input", { type: "time", required: true, value: from || "" }), end = el("input", { type: "time", required: true, value: to || "" }), deadline = el("input", { type: "datetime-local", value: local(event?.deadline) });
  const capacity = el("input", { type: "number", min: "1", value: event?.capacity ? String(event.capacity) : "" }), level = checks(LEVELS, (l) => levelName(l, lang), event?.level), bring = el("textarea", { rows: 2, value: (event?.requires || []).join("\n") });
  const nothing = el("input", { type: "checkbox", checked: event?.requires?.length === 0 }), picker = subjectPicker(event?.subjects || []), languages = el("input", { type: "text", value: (event?.languages || []).join(", ") });
  const format = el("select", {}, el("option", { value: "" }, "–"), ...FORMATS.map((f) => el("option", { value: f }, formatName(f, lang))));
  format.value = event?.format || "";
  const share = checks(["seats", "topics"] as const, (s) => (s === "seats" ? say("Seats left", "残席") : say("Topics covered", "扱った話題")), Object.entries(event?.share || { seats: true, topics: true }).filter(([, v]) => v).map(([k]) => k));
  const always = (names: string[]) => say(`Already included from the group: ${names.join(", ")}. Leave this empty if that is all.`, `勉強会に登録した「${names.join("、")}」は自動で入ります。ほかになければ空のままにします。`);
  const iso = (clock: string) => (clock ? withOffset(clock, zone) : "");
  return el("form", { className: "panel", onsubmit: run(async () => {
    const requires = bring.value.split("\n").map((s) => s.trim()).filter(Boolean);
    await api(event ? `/api/manage/events/${event.id}` : "/api/manage/events", {
      title: title.value, description: text.value, starts_at: iso(`${day.value}T${start.value}`), ends_at: iso(`${end.value < start.value ? nextDay(day.value) : day.value}T${end.value}`), deadline: iso(deadline.value), capacity: capacity.value ? Number(capacity.value) : "", level: level.get(),
      ...(requires.length || nothing.checked ? { requires } : {}), subjects: picker.get(), languages: lines(languages.value), format: format.value, share: { seats: share.get().includes("seats"), topics: share.get().includes("topics") },
    });
    done();
  }) }, el("h3", {}, event ? say("Change the session", "回を変更") : say("New session", "新しい回")),
  field(say("Title", "題名"), title), field(say("Description, shown as your own words", "説明（主催の言葉として表示されます）"), text), field(say("Date of the session", "開催日"), day), field(`${say("Start time", "開始時刻")} (${zone})`, start), field(`${say("End time", "終了時刻")} (${zone})`, end, say("Earlier than the start means the next day.", "開始より早い時刻は、翌日になります。")),
  field(`${say("Applications close", "申し込みの締め切り")} (${zone})`, deadline, say("Applications open only once capacity and deadline are set.", "定員と締め切りの両方を入れると、申し込みを受け付けます。")), field(say("Capacity", "定員"), capacity),
  field(say("Level", "対象レベル"), level.box), field(say("Things to bring, one per line", "持ち物・環境（1行に1つ）"), bring), el("label", {}, nothing, say(" Nothing is needed", " 何も要らない")),
  field(say("More subjects, for this session only", "この回だけの分野（任意）"), picker.box, always(group.subjects.map((id: string) => subjects.label(id, lang)))), field(say("More languages, for this session only", "この回だけの言語（任意）"), languages, `${always(group.languages)} ${say("Codes such as en, ja.", "en、ja などのコードで入力します。")}`), field(say("Format", "形式"), format),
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
    group.listed && data.listing && !data.listing.ok ? el("p", { className: "panel", role: "status" }, say("The board does not list this group yet: ", "掲示板にまだ載っていません："), data.listing.text) : "",
    data.notices.length ? el("section", { className: "panel" }, el("h2", {}, say("Notices", "お知らせ")), el("ul", {}, ...data.notices.slice(0, 10).map((n: any) => el("li", {}, `${when(n.at)}: ${n.text} (${data.events.find((e: any) => e.id === n.event)?.title || n.event})`)))) : "",
    el("section", { ariaLabel: say("Sessions", "回") }, el("button", { type: "button", onclick: () => { editing.replaceChildren(eventForm(group, undefined, reload)); } }, say("Add a session", "回を追加")), editing,
      ...data.events.map((e: any) => el("article", { className: "card" }, el("h3", {}, el("a", { href: `/events/${e.id}` }, e.title)), el("p", {}, when(e.starts_at, e.ends_at), ` · ${e.registered}${e.capacity ? ` / ${e.capacity}` : ""} ${say("applied", "人が申し込み")}`),
        count(e.id).length ? el("details", {}, el("summary", {}, say("Who applied", "申し込んだ人")), el("ul", {}, ...count(e.id).map((a: any) => el("li", {}, a.name)))) : null,
        el("button", { type: "button", className: "secondary", onclick: () => { editing.replaceChildren(eventForm(group, e, reload)); editing.scrollIntoView({ behavior: "smooth" }); } }, say("Change", "変更")),
        e.starts_ms <= data.now ? minutesBox(e, data.minutes.find((m: any) => m.event === e.id), reload) : null))),
    el("section", {}, el("h2", {}, say("The group", "勉強会")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/group", edit.read()); reload(); }) }, ...edit.fields, el("button", {}, say("Save", "保存")))),
    page.board ? el("details", { open: data.requests.length > 0 }, el("summary", {}, say("Your subject is not in the list?", "選びたい分野が一覧にないとき")),
      el("p", {}, say("All groups choose from one shared list of subjects, so that visitors can find them. If yours is missing, ask the board's operator to add it. Once it is added, you can choose it under Subjects.", "分野は、探す人が見つけやすいように、全勉強会で共通の一覧から選びます。一覧にない分野は、掲示板の運営に追加を頼めます。追加されると、「分野」の欄で選べるようになります。")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/subject-requests", { name: wanted.value, note: note.value }); reload(); }) },
      field(say("Subject to add", "追加してほしい分野"), wanted), field(say("What it is about (optional)", "どんな分野か（任意）"), note), el("button", {}, say("Ask to add it", "追加を頼む")),
      data.requests.length ? el("ul", {}, ...data.requests.map((r: any) => el("li", {}, `${r.name}: ${r.added ? say("added, you can choose it now", "追加されました。「分野」の欄で選べます") : say("waiting for the operator", "運営の確認待ち")} `, el("button", { type: "button", className: "secondary", onclick: run(async () => { await api("/api/manage/subject-requests", { withdraw: r.id }); reload(); }) }, say("Remove", "消す"))))) : null)) : "");
}

async function newView() {
  const form = groupForm({}, true, page.base), who = await showAccount();
  app.replaceChildren(el("h1", {}, say("Run a study group", "勉強会を開く")), message,
    who.groups?.length ? el("section", { className: "panel" }, el("h2", {}, say("Your groups", "あなたの勉強会")), el("ul", {}, ...who.groups.map((g) => el("li", {}, el("a", { href: g.url }, g.name))))) : "",
    el("form", { className: "panel", onsubmit: run(async () => {
      location.assign((await api("/api/groups", form.read())).url);
      // The new page takes a moment to open. Until then the button stays off.
      await new Promise((done) => setTimeout(done, 10_000));
    }) }, ...form.fields, el("button", {}, say("Create the site", "サイトを作る"))));
}

(async () => {
  await useSubjects();
  if (page.view === "group") { void showAccount(); await groupView(); } else await newView();
})().catch((error) => app.replaceChildren(el("p", { role: "alert" }, (error as Error).message)));
