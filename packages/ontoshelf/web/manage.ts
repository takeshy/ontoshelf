import { formatName, languageName, levelName } from "../../../shared/lang.ts";
import { FORMATS, LEVELS } from "../../../shared/types.ts";
import { onClock, withOffset } from "../../../shared/time.ts";
import { api, el, lang, page, say, showAccount, when } from "../../../shared/web/common.ts";
import { markdownEditor } from "./editor.ts";
import { app, field, message, run, subjectPicker, subjects, useSubjects } from "../../../shared/web/form.ts";

const checks = <T extends string>(values: readonly T[], name: (value: T) => string, chosen: readonly string[] = []) => {
  const boxes = values.map((value) => el("input", { type: "checkbox", value, checked: chosen.includes(value) }));
  return { box: el("span", { className: "checks" }, ...boxes.map((b, i) => el("label", {}, b, ` ${name(values[i])}`))), get: () => boxes.filter((b) => b.checked).map((b) => b.value) };
};

/** Languages by name. The ones in use, English and Japanese stand in front. */
const LANGUAGES = ["en", "ja", "zh", "ko", "es", "fr", "de", "pt", "it", "vi", "th", "id", "hi", "ar", "ru"];
function languagePicker(chosen: string[]) {
  const near = [...new Set([...chosen, lang, "ja", "en"])], name = (code: string) => languageName(code, lang), first = checks(near, name, chosen), rest = checks(LANGUAGES.filter((l) => !near.includes(l)), name);
  return { box: el("span", {}, first.box, el("details", { className: "more" }, el("summary", {}, say("Other languages", "ほかの言語")), rest.box)), get: () => [...first.get(), ...rest.get()] };
}
const more = (...children: (Node | null)[]) => el("details", {}, el("summary", {}, say("More settings (optional)", "詳しい設定（任意）")), ...children);

/** `create` makes a new site. With `base`, the server holds many, and each gets an address. */
function groupForm(group: any, create = false, base?: string) {
  const id = el("input", { type: "text", required: true, pattern: "[a-z0-9][a-z0-9\\-]{2,39}", maxLength: 40, title: say("3 to 40 lowercase letters, digits and hyphens", "英小文字、数字、ハイフンで3〜40文字"), placeholder: "my-gathering", autocapitalize: "none" }), name = el("input", { type: "text", required: true, maxLength: 60, value: group.name || "" });
  const text = markdownEditor(group.description || "", { files: !create, placeholder: say("What you do together, and who it is for", "何をする会か、どんな人に来てほしいか") }), languages = languagePicker(group.languages || [lang]);
  const address = el("small", {}), showAddress = () => { address.textContent = `https://${id.value || "…"}.${base}${say(" (letters a-z, digits and hyphens. It cannot be changed later.)", "（英小文字、数字、ハイフン。あとから変えられません）")}`; };
  let typed = false;
  id.addEventListener("input", () => { typed = true; showAddress(); });
  // A name in Latin letters suggests the address.
  name.addEventListener("input", () => { if (typed) return; id.value = name.value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-$/, ""); showAddress(); });
  showAddress();
  const zone = el("input", { type: "text", value: group.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone });
  const picker = subjectPicker(group.subjects || []), listed = el("input", { type: "checkbox", checked: group.listed !== false }), meeting = el("input", { type: "url", maxLength: 500, value: group.meetingUrl || "", placeholder: "https://" });
  // Before the site exists, the request goes along with the form. Later the manage page has a form for it.
  const wanted = el("input", { type: "text", maxLength: 60 }), note = el("input", { type: "text", maxLength: 200 });
  const missing = create && page.board ? el("details", {}, el("summary", {}, say("Your subject is not in the list?", "選びたい分野が一覧にないとき")),
    el("p", {}, say("Choose the closest subject above for now, and write the one you want here. The board's operator gets your request when you create the site. Once it is added, you can choose it on the manage page.", "まず上の欄で、いちばん近い分野を選んでください。追加してほしい分野をここに書くと、サイトを作るときに運営へ届きます。追加されたら、管理画面で選び直せます。")),
    field(say("Subject to add", "追加してほしい分野"), wanted), field(say("What it is about (optional)", "どんな分野か（任意）"), note)) : null;
  const read = () => ({ ...(missing && wanted.value.trim() ? { wanted: wanted.value, wantedNote: note.value } : {}), ...(base ? { id: id.value } : {}), listed: listed.checked, meetingUrl: meeting.value, name: name.value, description: text.get(), languages: languages.get(), timeZone: zone.value, subjects: picker.get() });
  const suggest = el("button", { type: "button", className: "secondary", onclick: run(async () => {
    const found = (await api(create ? "/api/suggest" : "/api/manage/suggest", { text: `${name.value}\n${text.get()}` })).subjects as { id: string; name: string }[];
    suggestions.replaceChildren(...(found.length ? found.map((s) => el("button", { type: "button", className: "secondary", onclick: () => picker.add(s.id) }, `+ ${s.name}`)) : [say("Nothing found. Type a subject instead.", "見つかりません。名前を入力してください。")]));
  }) }, say("Suggest from the description", "説明文から提案")), suggestions = el("div", { className: "options" });
  return { read, fields: [
    field(say("Name", "集まりの名前"), name), base ? el("label", { className: "field" }, el("span", {}, say("Address of the site", "サイトのアドレス")), id, address) : null, field(say("Description (optional)", "説明（任意）"), text.box),
    field(say("Subject", "分野"), picker.box, say("Type a word and choose from the list. You can choose more than one.", "言葉を入力して、出てきた候補から選びます。複数選べます。")), suggest, suggestions, missing, field(say("Language you speak there", "使う言語"), languages.box),
    more(field(say("Time zone", "タイムゾーン"), zone),
      field(say("Meeting address, if you use Zoom or another service", "会議のアドレス（Zoomなど別のサービスを使う場合）"), meeting, say("Usually empty: this site holds the meeting. If you give one and this site has no meeting server, only people who applied see it, during the session.", "ふだんは空のままで、会議はこのサイトで開きます。このサイトに会議サーバーがない場合だけ、申し込んだ人に開催時間のあいだ見せます。")),
      page.board ? el("label", {}, listed, say(` Let people find this gathering on ${new URL(page.board).host}`, ` ${new URL(page.board).host}で探せるようにする`)) : null),
  ] };
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00Z`) + 86400_000).toISOString().slice(0, 10);

/** `cancel` closes the form without saving. Without it there is no such button: the first session has nothing to go back to. */
function eventForm(group: any, event: any, done: () => void, cancel?: () => void) {
  const zone = group.timeZone, local = (iso?: string) => (iso ? onClock(iso, zone) : "");
  const title = el("input", { type: "text", required: true, maxLength: 80, value: event?.title || "" }), text = markdownEditor(event?.description || "", { files: true });
  const [date, from] = local(event?.starts_at).split("T"), [, to] = local(event?.ends_at).split("T");
  const day = el("input", { type: "date", required: true, value: date || "" }), start = el("input", { type: "time", required: true, value: from || "" }), end = el("input", { type: "time", required: true, value: to || "" }), deadline = el("input", { type: "datetime-local", value: event?.deadline === event?.ends_at ? "" : local(event?.deadline) });
  const capacity = el("input", { type: "number", min: "1", value: event ? String(event.capacity || "") : "10" }), level = checks(LEVELS, (l) => levelName(l, lang), event?.level), bring = el("textarea", { rows: 2, value: (event?.requires || []).join("\n") });
  const nothing = el("input", { type: "checkbox", checked: event?.requires?.length === 0 }), picker = subjectPicker(event?.subjects || []), languages = languagePicker(event?.languages || []);
  const format = el("select", {}, el("option", { value: "" }, "–"), ...FORMATS.map((f) => el("option", { value: f }, formatName(f, lang))));
  format.value = event?.format || "";
  const share = checks(["seats", "topics"] as const, (s) => (s === "seats" ? say("Seats left", "残席") : say("Topics covered", "扱った話題")), Object.entries(event?.share || { seats: true, topics: true }).filter(([, v]) => v).map(([k]) => k));
  const presenters = el("input", { type: "number", min: "0", max: "20", value: String(event?.presenters || 0) }), invited = el("textarea", { rows: 2, value: (event?.invited || []).join("\n"), placeholder: "name@gmail.com", autocapitalize: "none", spellcheck: false }), openMembers = el("input", { type: "checkbox", checked: !!event?.openMembers });
  const always = (names: string[]) => say(`${names.join(", ")} is included already.`, `「${names.join("、")}」は自動で入ります。ほかにあれば足してください。`);
  // The zone is worth a word only when it is not the organizer's own.
  const there = zone === Intl.DateTimeFormat().resolvedOptions().timeZone ? "" : ` (${zone})`;
  const iso = (clock: string) => (clock ? withOffset(clock, zone) : "");
  return el("form", { className: "panel", onsubmit: run(async () => {
    const ends = iso(`${end.value < start.value ? nextDay(day.value) : day.value}T${end.value}`);
    const requires = bring.value.split("\n").map((s) => s.trim()).filter(Boolean);
    await api(event ? `/api/manage/events/${event.id}` : "/api/manage/events", {
      title: title.value, description: text.get(), starts_at: iso(`${day.value}T${start.value}`), ends_at: ends, deadline: iso(deadline.value) || ends, capacity: capacity.value ? Number(capacity.value) : "", presenters: Number(presenters.value) || 0, invited: invited.value.split(/[\s,、]+/).filter(Boolean), openMembers: openMembers.checked, level: level.get(),
      ...(requires.length || nothing.checked ? { requires } : {}), subjects: picker.get(), languages: languages.get(), format: format.value, share: { seats: share.get().includes("seats"), topics: share.get().includes("topics") },
    });
    done();
  }) }, el("h3", {}, event ? say("Change the session", "回を変更") : say("New session", "新しい回")),
  field(say("Title", "題名"), title), field(say("Date", "開催日"), day), field(`${say("Start time", "開始時刻")}${there}`, start), field(`${say("End time", "終了時刻")}${there}`, end, say("Earlier than the start means the next day.", "開始より早い時刻は、翌日になります。")),
  field(say("Number of people", "定員"), capacity, say("Without a number, nobody can apply.", "空にすると、申し込みを受け付けません。")), field(say("What you will do (optional)", "内容（任意）"), text.box),
  el("label", { className: "field" }, openMembers, say(" Show everyone who takes part", " 参加者の一覧を公開する"), el("small", {}, say("Names and comments appear on the session's page. People who applied while it was off stay hidden. Off: only you see them.", "回のページに、名前とひとことが載ります。非公開のあいだに申し込んだ人は、公開に変えても載りません。オフなら、見えるのは主催だけです。"))),
  field(say("Number of presenters", "発表者の人数"), presenters, say("On top of the number of people above. 0: no presenters.", "上の定員とは別に数えます。0なら、発表者はなしです。")),
  field(say("Google addresses of presenters, one per line (optional)", "発表者のGoogleメールアドレス（任意、1行に1つ）"), invited, `${page.invites ? say("Only you see them. When you save, we send each new person a mail with the link.", "見えるのは主催だけです。保存すると、新しく入れた人にリンクをメールで送ります。") : say("Only you see them. We send no mail, so send the person the link yourself.", "見えるのは主催だけです。メールは送らないので、ご自分でリンクを送ってください。")}${say(" Places without an address are open for anyone to apply.", "アドレスのない枠は、発表者の募集になります。")}`),
  more(field(`${say("Applications close", "申し込みの締め切り")}${there}`, deadline, say("Empty: people can apply until the session ends.", "空なら、終了時刻まで申し込めます。")), field(say("Level", "対象レベル"), level.box),
    field(say("Things to bring, one per line", "持ち物・環境（1行に1つ）"), bring), el("label", { className: "field" }, nothing, say(" Nothing is needed", " 何も要らない")), field(say("Format", "形式"), format),
    field(say("More subjects, for this session only", "この回だけの分野"), picker.box, always(group.subjects.map((id: string) => subjects.label(id, lang)))), field(say("More languages, for this session only", "この回だけの言語"), languages.box, always(group.languages.map((l: string) => languageName(l, lang)))),
    field(say("What other sites may show", "ほかのサイトに見せてよいもの"), share.box, say("Without the seats left, pages still say whether the session is full.", "「残席」を外しても、満席かどうかは表示されます。"))),
  el("div", { className: "actions" }, el("button", {}, event ? say("Save", "保存") : say("Publish the session", "この回を公開")), cancel ? el("button", { type: "button", className: "secondary", onclick: cancel }, say("Cancel", "キャンセル")) : null));
}

/** Whether people can apply right now, in one line, and what to do if not. */
function applying(e: any, now: number): string {
  if (e.ends_ms <= now) return say("Over", "終了しました");
  if (!e.capacity) return say("Not open: set the number of people under Change.", "受け付けていません。「変更」で定員を入れてください。");
  if (!e.deadline) return say("Not open: save it once more under Change.", "受け付けていません。「変更」で保存し直してください。");
  if (Date.parse(e.deadline) <= now) return say("Applications are closed. You can change the closing time under Change.", "締め切りました。「変更」の詳しい設定で延ばせます。");
  if (e.registered >= e.capacity) return say("Full. More people can join the waiting list.", "満席です。キャンセル待ちを受付中");
  return say("People can apply", "申し込みを受付中");
}
/** The link to send to people. */
function invite(url: string, first: boolean) {
  const link = el("input", { type: "text", readOnly: true, value: url, "aria-label": say("Link to send", "送るリンク"), onfocus: () => link.select() }), copy = el("button", { type: "button", className: "secondary", onclick: async () => {
    try { await navigator.clipboard.writeText(url); copy.textContent = say("Copied", "コピーしました"); } catch { link.focus(); }
  } }, say("Copy", "コピー"));
  return el("div", { className: "invite" }, el("p", {}, !first ? say("Link to send to people", "参加者に送るリンク") : say("Send this link to people. They sign in, apply, and join the meeting from the same page.", "このリンクを参加者に送ってください。参加者は同じページで、ログイン、申し込み、会議への入室ができます。")), el("div", {}, link, copy));
}

/** One form for the minutes: the full text, the summary made from it, the topics, and who may read the summary. */
function minutesBox(event: any, minutes: any, summarize: boolean, now: number, reload: () => Promise<void>) {
  const path = `/api/manage/events/${event.id}`, confirmed = minutes?.status === "confirmed";
  const full = (minutes?.transcript || []).map((l: any) => [l.at, l.speaker && `${l.speaker}:`, l.text].filter(Boolean).join(" ")).join("\n");
  const text = el("textarea", { rows: 10, value: full, placeholder: say("What was said and done, and where it stopped", "話したこと、やったこと、どこまで進んだか") }), summary = el("textarea", { rows: 7, maxLength: 8000, value: minutes?.summary || "" });
  const picker = subjectPicker(minutes?.chosen || (confirmed ? minutes.topics.flatMap((t: any) => t.subject || []) : [])), suggestions = el("div", {});
  let found: any[] = confirmed ? [] : minutes?.topics || [];
  const suggest = () => {
    const known = found.filter((t) => t.subject);
    suggestions.replaceChildren(...(known.length ? [el("small", {}, say("Found in the minutes. Add the ones this session really covered.", "議事録から見つかった話題です。本当に扱ったものだけを加えてください。")),
      el("ul", {}, ...known.map((t) => el("li", {}, el("button", { type: "button", className: "secondary", onclick: () => picker.add(t.subject) }, `+ ${subjects.label(t.subject, lang)}`), t.quote ? ` “${t.quote}”` : "")))] : []));
  };
  suggest();
  const undo = el("button", { type: "button", className: "link", hidden: true }, say("Put my summary back", "元の要約に戻す")), working = el("span", { role: "status" });
  const byAI = el("button", { type: "button", className: "secondary", title: say("Writes the summary below from the full text above", "上の全文から、下の要約を作ります"), onclick: run(async () => {
    working.textContent = say("Writing the summary…", "要約しています…");
    try {
      const before = summary.value, made = await api(`${path}/summarize`, { text: text.value });
      summary.value = made.summary; found = made.topics; suggest();
      undo.hidden = !before.trim();
      undo.onclick = () => { summary.value = before; undo.hidden = true; };
    } finally { working.textContent = ""; }
  }) }, say("Summarize with AI", "AIで要約"));
  const who = (open: boolean, label: string) => el("label", {}, el("input", { type: "radio", name: `open-${event.id}`, value: open ? "all" : "", checked: !!minutes?.open === open }), ` ${label}`), readers = el("span", { className: "checks" }, who(false, say("Members only", "会員だけ")), who(true, say("Everyone", "誰でも（一般公開）")));
  const save = (to: "minutes" | "confirm", done: string) => run(async () => {
    // An untouched text is not sent, so a long recording keeps every line as it was.
    await api(`${path}/${to}`, { ...(text.value === full ? {} : { text: text.value }), summary: summary.value, topics: picker.get(), found, origin: minutes?.origin || "typed", open: !!readers.querySelector<HTMLInputElement>("[value=all]")!.checked });
    await reload();
    message.textContent = done;
  });
  const waiting = page.recorded && !minutes && !event.minutesError && now < event.ends_ms + 3600_000;
  return el("details", { open: minutes?.status === "draft" }, el("summary", {}, say("Minutes", "議事録"), !minutes ? "" : confirmed ? `: ${say("confirmed", "確定済み")}（${minutes.open ? say("summary open to everyone", "要約は一般公開") : say("members only", "会員だけ")}）` : say(": saved, not shown to anyone yet", "：仮保存（まだ誰にも見えません）")),
    !minutes && event.minutesError ? el("p", {}, event.minutesError) : null,
    waiting ? el("p", {}, say("If the meeting was recorded, its text and a summary appear here some minutes after it ends.", "録音した会議なら、終わって10分ほどすると、ここに全文と要約の下書きが入ります。")) : null,
    el("form", { className: "minutes", onsubmit: save("confirm", say("Confirmed.", "確定しました。")) },
      field(say("Minutes, the full text", "議事録（全文）"), text, say("Only members can read it, once you confirm.", "確定すると、会員だけが読めます。")),
      summarize ? el("p", { className: "ai-summary" }, byAI, " ", undo, working) : null, field(say("Summary", "要約"), summary),
      field(say("Who can read the summary", "要約を読める人"), readers),
      field(say("Topics covered (optional)", "扱った話題（任意）"), picker.box, say("You can leave it empty. With it, your assistant can tell visitors which session covered the topic.", "空のままで確定できます。入れると、どの回でその話題を扱ったかを、アシスタントが答えられます。")), suggestions,
      el("div", { className: "actions" }, el("button", { type: "button", className: "secondary", onclick: save("minutes", say("Saved. Nobody else can see it yet.", "仮保存しました。まだ誰にも見えません。")) }, confirmed ? say("Hide it and save as a draft", "公開をやめて仮保存") : say("Save for now", "仮保存")), el("button", {}, confirmed ? say("Confirm the changes", "変更を確定する") : say("Confirm", "確定する")))));
}

function removal(event: any, applied: any[], now: number, reload: () => void) {
  const people = event.registered + event.waiting + (event.speakers || []).length, started = event.starts_ms <= now, unread = event.ends_ms > now ? applied.filter((a) => !a.mailed).length : applied.length;
  return el("details", {}, el("summary", {}, say("Delete this session", "この回を消す")),
    el("p", {}, say("This cannot be undone. ", "元には戻せません。"), people ? say(`${people} ${people === 1 ? "person has" : "people have"} applied. `, `${people}人が申し込んでいます。`) : "",
      applied.length > unread ? say("They are told by mail. ", "メールでお知らせします。") : "", unread && event.ends_ms > now ? say(`${unread} of them cannot be told by mail, so tell them yourself. `, `うち${unread}人にはメールが届かないので、ご自分で伝えてください。`) : "",
      started ? say("Its minutes are deleted too, and a meeting that is running ends.", "議事録も消え、開催中の会議は終了します。") : ""),
    el("button", { type: "button", className: "danger", onclick: run(async () => { await api(`/api/manage/events/${event.id}/delete`, {}); reload(); }) }, say("Delete for good", "完全に消す")));
}

/** Deleting cannot be undone, so the organizer types the name first. */
function deletion(group: any, mail: boolean) {
  const name = el("input", { type: "text", autocomplete: "off" }), button = el("button", { className: "danger", disabled: true }, say("Delete this gathering for good", "この集まりを完全に消す"));
  name.addEventListener("input", () => { button.disabled = name.value.trim() !== group.name; });
  return el("details", {}, el("summary", {}, say("Delete this gathering", "集まりを消す")), el("form", { className: "panel", onsubmit: run(async () => {
    location.assign((await api("/api/manage/delete", { name: name.value })).next);
    await new Promise((done) => setTimeout(done, 10_000));
  }) }, el("div", {}, el("p", {}, say("This cannot be undone.", "元には戻せません。")), el("ul", {},
    el("li", {}, say("The site, all sessions, applications and minutes are deleted.", "サイト、すべての回、申し込み、議事録が消えます。")),
    el("li", {}, mail ? say("People who applied to a coming session are told by mail, if we have their address. A meeting that is running ends.", "これからの回に申し込んだ人には、アドレスが分かる場合にメールでお知らせします。開催中の会議は終了します。") : say("People who applied are not told. A meeting that is running ends.", "申し込んだ人に知らせは届きません。開催中の会議は終了します。")),
    page.board ? el("li", {}, say("The board stops listing the gathering, usually within a minute.", "掲示板からも、ふつう1分ほどで外れます。")) : null,
    el("li", {}, say("Sound recordings are deleted 30 days after they were made, as always.", "録音は、これまでどおり録音から30日後に消えます。")))),
  field(say(`To go on, type the name: ${group.name}`, `消すには、名前を入力してください：${group.name}`), name), button));
}

async function groupView() {
  const data = await api("/api/manage"), group = data.group;
  const reload = () => groupView().catch((error) => { message.textContent = error.message; });
  const edit = groupForm(group), editing = el("div", {}), wanted = el("input", { type: "text", required: true, maxLength: 60 }), note = el("input", { type: "text", maxLength: 200 });
  const count = (id: string) => data.applications.filter((a: any) => a.event === id);
  /** One person who applied, for the organizer alone. */
  const person = (e: any, a: any) => {
    const ask = el("span", { hidden: true }, a.mailed ? say("Cancel this application? The person is told by mail. ", "この申し込みを取り消しますか？本人にメールで知らせます。") : say("Cancel this application? The person is not told by mail. ", "この申し込みを取り消しますか？本人にメールは届きません。"), el("button", { type: "button", className: "danger", onclick: run(async () => { await api(`/api/manage/events/${e.id}/dismiss`, { application: a.id }); reload(); }) }, say("Cancel it", "取り消す")));
    return el("li", {}, el("div", {}, el("strong", {}, a.name), a.talk ? say(" (presenter)", "（発表者）") : a.waiting ? say(" (waiting list)", "（キャンセル待ち）") : "", a.email ? ` ${a.email}` : "", a.comment ? el("p", { className: "note" }, a.comment) : "", a.talk ? el("p", { className: "summary" }, a.talk) : ""),
      e.ends_ms > data.now ? el("button", { type: "button", className: "secondary", onclick: () => { ask.hidden = !ask.hidden; } }, say("Cancel", "取り消し")) : "", ask);
  };
  const unanswered = (e: any): string[] => (e.invited || []).filter((email: string) => !count(e.id).some((a: any) => a.talk && a.email === email));
  /** Opens the form. Cancelling goes back to the button that opened it. */
  const form = (event?: any) => (click: Event) => {
    const from = click.currentTarget as HTMLElement;
    editing.replaceChildren(eventForm(group, event, reload, () => { editing.replaceChildren(); message.textContent = ""; from.focus({ preventScroll: true }); from.scrollIntoView({ behavior: "smooth", block: "center" }); }));
    editing.scrollIntoView({ behavior: "smooth" });
  }, none = !data.events.length;
  // The next session stands first, and the ones that are over come last, the latest first.
  const over = (e: any) => Number(e.ends_ms <= data.now), events = [...data.events].sort((a: any, b: any) => over(a) - over(b) || (over(a) ? b.starts_ms - a.starts_ms : a.starts_ms - b.starts_ms));
  if (none) editing.replaceChildren(eventForm(group, undefined, reload));
  app.replaceChildren(el("h1", {}, say("Manage", "管理"), `: ${group.name}`), message,
    none ? el("p", { className: "lead" }, say("Your site is ready. Next, add the first session. Then you get a link to send to people.", "サイトができました。次に、第1回の日時を入れて公開しましょう。公開すると、参加者に送るリンクが出ます。")) : "",
    group.listed && data.listing && !data.listing.ok ? el("p", { className: "panel", role: "status" }, say("The board does not list this gathering yet: ", "掲示板にまだ載っていません："), data.listing.text) : "",
    data.notices.length ? el("section", { className: "panel" }, el("h2", {}, say("Notices", "お知らせ")), el("ul", {}, ...data.notices.slice(0, 10).map((n: any) => el("li", {}, `${when(n.at)}: ${n.text} (${data.events.find((e: any) => e.id === n.event)?.title || n.event})`)))) : "",
    el("section", { ariaLabel: say("Sessions", "回") }, none ? null : el("button", { type: "button", onclick: form() }, say("Add a session", "回を追加")), editing,
      ...events.map((e: any) => el("article", { className: "card" }, el("h3", {}, el("a", { href: `/events/${e.id}` }, e.title)), el("p", {}, when(e.starts_at, e.ends_at), ` · ${e.registered}${e.capacity ? ` / ${e.capacity}` : ""} ${say("applied", "人が申し込み")}${e.waiting ? say(`, ${e.waiting} waiting`, `、キャンセル待ち${e.waiting}人`) : ""}`), el("p", { className: "state" }, applying(e, data.now)), e.ends_ms > data.now ? invite(new URL(`/events/${e.id}`, location.origin).href, e === events[0]) : null,
        e.presenters ? el("p", { className: "note" }, say(`Presenters: ${(e.speakers || []).length} of ${e.presenters}.`, `発表者：${e.presenters}人中${(e.speakers || []).length}人が確定。`), unanswered(e).length ? say(` Not confirmed yet: ${unanswered(e).join(", ")}`, `未確定：${unanswered(e).join("、")}`) : "") : null,
        count(e.id).length ? el("details", {}, el("summary", {}, say("Who applied", "申し込んだ人"), ` (${count(e.id).length})`), el("ul", { className: "people" }, ...count(e.id).map((a: any) => person(e, a)))) : null,
        el("div", { className: "actions" }, e.starts_ms <= data.now && e.ends_ms > data.now ? el("a", { className: "button", href: `/meet/${e.id}` }, say("Join the meeting", "会議に入る")) : null, el("button", { type: "button", className: "secondary", onclick: form(e) }, say("Change", "変更"))),
        e.starts_ms <= data.now ? minutesBox(e, data.minutes.find((m: any) => m.event === e.id), data.summarize, data.now, reload) : null,
        removal(e, count(e.id), data.now, reload)))),
    el("details", { className: "settings" }, el("summary", {}, say("Settings of the gathering", "集まりの設定を変える")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/group", edit.read()); reload(); }) }, ...edit.fields, el("button", {}, say("Save", "保存")))),
    page.board ? el("details", { open: data.requests.length > 0 }, el("summary", {}, say("Your subject is not in the list?", "選びたい分野が一覧にないとき")),
      el("p", {}, say("All gatherings choose from one shared list of subjects, so that visitors can find them. If yours is missing, ask the board's operator to add it. Once it is added, you can choose it under Subjects.", "分野は、探す人が見つけやすいように、すべての集まりで共通の一覧から選びます。一覧にない分野は、掲示板の運営に追加を頼めます。追加されると、「分野」の欄で選べるようになります。")), el("form", { className: "panel", onsubmit: run(async () => { await api("/api/manage/subject-requests", { name: wanted.value, note: note.value }); reload(); }) },
      field(say("Subject to add", "追加してほしい分野"), wanted), field(say("What it is about (optional)", "どんな分野か（任意）"), note), el("button", {}, say("Ask to add it", "追加を頼む")),
      data.requests.length ? el("ul", {}, ...data.requests.map((r: any) => el("li", {}, `${r.name}: ${r.added ? say("added, you can choose it now", "追加されました。「分野」の欄で選べます") : say("waiting for the operator", "運営の確認待ち")} `, el("button", { type: "button", className: "secondary", onclick: run(async () => { await api("/api/manage/subject-requests", { withdraw: r.id }); reload(); }) }, say("Remove", "消す"))))) : null)) : "",
    deletion(group, data.applications.some((a: any) => a.mailed)));
}

async function newView() {
  const form = groupForm({}, true, page.base), who = await showAccount();
  app.replaceChildren(el("h1", {}, say("Run a gathering", "集まりを開く")), el("p", { className: "lead" }, say("Name, address and subject are enough. You can change the rest later.", "名前、アドレス、分野を決めれば作れます。ほかはあとから変えられます。")), message,
    who.groups?.length ? el("section", { className: "panel" }, el("h2", {}, say("Your gatherings", "あなたの集まり")), el("ul", {}, ...who.groups.map((g) => el("li", {}, el("a", { href: g.url }, g.name))))) : "",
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
