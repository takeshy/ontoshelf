import { ICONS } from "../icons.ts";
import { BRAND, escape, langLink, pick, shell, type Lang } from "./pages.ts";

export type Sizes = Record<string, { en: [number, number]; ja: [number, number] }>;
/** The pictures every site has, in CSS pixels. A new picture needs its size here, so that the page does not jump while it loads. */
export const SCREENS: Sizes = {
  confirm: { en: [560, 498], ja: [560, 500] },
  applied: { en: [800, 596], ja: [800, 596] },
  lobby: { en: [800, 760], ja: [800, 758] },
  create: { en: [812, 1375], ja: [812, 1397] },
  meet: { en: [800, 490], ja: [800, 490] },
  session: { en: [800, 851], ja: [800, 851] },
  people: { en: [800, 632], ja: [800, 657] },
  draft: { en: [766, 877], ja: [766, 877] },
};
export const figure = (lang: Lang, src: string, [width, height]: [number, number], alt: string, first = false) =>
  `<figure><img src="/assets/${src}-${lang}.webp" width="${width}" height="${height}" alt="${escape(alt)}"${first ? ` fetchpriority="high"` : ` loading="lazy"`}><figcaption>${pick(lang)("Sample screen", "画面の見本")}</figcaption></figure>`;

interface Part { id: string; title: string; intro?: string; steps?: string[]; notes?: string[]; more?: string; shot?: [name: string, alt: string] }
/** The words on a button or a link. */
const b = (text: string) => `<b>${text}</b>`;
const icon = (name: string) => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const rows = (list: [string, string, string?][], wide = false) => `<dl class="manual-rows${wide ? " wide" : ""}">${list.map(([name, text, drawing]) => `<div><dt>${drawing ? icon(drawing) : ""}${name}</dt><dd>${text}</dd></div>`).join("")}</dl>`;

function forPeople(lang: Lang): Part[] {
  const say = pick(lang);
  return [
    { id: "sign-in", title: say("Sign in", "ログインする"),
      steps: [say(`Press ${b("Sign in")} at the top right of the gathering's site, and choose your Google account.`, `コミュニティのサイトの右上にある${b("ログイン")}を押し、Googleアカウントを選びます。`), say("You come back to the page you were on. Your name is at the top right.", "元のページに戻り、右上にあなたの名前が出ます。")],
      notes: [say("Each gathering's site has its own sign-in. It lasts 30 days.", "ログインはコミュニティのサイトごとです。30日続きます。")] },
    { id: "applying", title: say("Apply to a session", "回に申し込む"),
      steps: [say(`Open the session from the gathering's page, and press ${b("Apply")}.`, `コミュニティのページから回を開き、${b("申し込む")}を押します。`),
        say(`Check the date. You can leave ${b("a few words")}. The window tells you who can read them.`, `日時を確かめます。${b("ひとこと")}も書けます。だれに見えるかは、欄の下に書いてあります。`),
        say(`Press ${b("Apply")} once more. The page then says ${b("You have applied")}.`, `もう一度${b("申し込む")}を押します。${b("申し込み済みです")}と出れば完了です。`)],
      notes: [say(`If the session is full, the button says ${b("Join the waiting list")}. When a seat becomes free, the first in line gets it. Some sessions take no waiting list.`, `満席のときは、ボタンが${b("キャンセル待ちに申し込む")}に変わります。席が空くと、先に並んだ人から自動で確定します。キャンセル待ちを受け付けない回もあります。`),
        say("If places for presenters are open, you can choose to present. Then you write what you will talk about.", "発表者の枠が空いていれば、発表者として申し込めます。そのときは発表の内容を書きます。")],
      shot: ["confirm", say("The window to confirm, with a field for a few words.", "申し込みを確かめる画面。ひとことの欄がある。")] },
    { id: "after", title: say("After you applied", "申し込んだあと"),
      intro: say("The session's page shows where you stand and what to do next. There is no reminder before the start, so please note the time.", "いまの状態と次にすることは、回のページに出ます。始まる前のお知らせは届かないので、日時を控えておいてください。"),
      notes: [say("If the page says that we tell you by mail, you get a mail when the time changes or you move up from the waiting list. If it says we send no message, please look at the page again before the start.", "ページに「メールでお知らせします」とあれば、日時の変更や、キャンセル待ちからの繰り上がりがメールで届きます。「お知らせは送らない」とあれば、始まる前にもう一度ページを確かめてください。"),
        say(`To cancel, press ${b("Cancel the application")} on the same page. You can do that until the session starts.`, `取り消すときは、同じページの${b("申し込みを取り消す")}を押します。開始までできます。`)],
      shot: ["applied", say("A session's page after applying, with the button to cancel.", "申し込んだあとの回のページ。取り消すボタンがある。")] },
    { id: "meeting", title: say("Join the meeting", "会議に入る"),
      steps: [say(`At the start time, open the session's page and press ${b("Join the meeting")}.`, `開始時刻になったら、回のページを開いて${b("会議に入る")}を押します。`),
        say("Your microphone and camera are off at first. Turn them on with the buttons on the picture. If the browser asks, choose Allow.", "マイクとカメラは、最初は切れています。映像の上のボタンで入れます。ブラウザに聞かれたら「許可」を選びます。"),
        say(`Press ${b("Join")}. If the meeting is recorded, the button says ${b("I agree. Join")}.`, `${b("入る")}を押します。録音する会議では、ボタンが${b("同意して入る")}になります。`)],
      notes: [say("You can join from the start time until the end time, also late. Ten minutes after the end time the room closes by itself.", "入れるのは開始時刻から終了時刻までです。遅れても入れます。終了時刻の10分後に、会議は自動で閉じます。"),
        say("Some gatherings meet on another service, such as Zoom. Then the page shows its address.", "Zoomなど別のサービスを使うコミュニティでは、そのアドレスが出ます。")],
      shot: ["lobby", say("The page before you enter, with the buttons for the microphone and the camera.", "会議に入る前の画面。マイクとカメラのボタンがある。")] },
    { id: "buttons", title: say("Buttons in the meeting", "会議中のボタン"),
      more: rows([[say("Microphone", "マイク"), say("Turns your microphone on or off.", "マイクを入れる、切る"), "mic"], [say("Camera", "カメラ"), say("Turns your camera on or off.", "カメラを入れる、切る"), "camera"],
        [say("Share your screen", "画面を共有"), say("Shows everyone your screen. Browsers on phones cannot do this.", "自分の画面をみんなに見せる。スマホのブラウザではできません"), "screen"],
        [say("Little window", "小さな窓"), say("Keeps the meeting in sight over other apps, on a computer whose browser can do it.", "ほかのアプリを使うあいだも会議を表示する。PCの対応ブラウザだけで出ます"), "window"],
        [say("More", "その他"), say("Choose the microphone, the camera and your background, or make your own picture small.", "マイク、カメラ、背景を選ぶ。自分の映像だけ小さくする"), "more"],
        [say("Leave", "退出"), say("Leaves the meeting. You can come back until it ends.", "会議を出る。終わるまでは入り直せます"), "leave"],
        [say("People here", "参加者"), say("Lists who is in the meeting.", "いま会議にいる人を見る"), "people"], [say("Chat", "チャット"), say("Messages and files up to 10 MB. They are gone when you leave.", "メッセージとファイル（10 MBまで）を送る。退出すると消えます"), "chat"]]),
      shot: ["meet", say("A meeting. The buttons are at the bottom.", "会議の画面。下にボタンが並ぶ。")] },
    { id: "minutes", title: say("Read the minutes", "議事録を読む"),
      intro: say("Minutes appear on the page of a past session, once the organizer has published them.", "主催が公開すると、終わった回のページに議事録が出ます。"),
      notes: [say("The full text is for members: people who have applied to any session of the gathering. Sign in to read it.", "全文を読めるのは会員だけです。会員とは、そのコミュニティのどれかの回に申し込んだ人です。ログインすると読めます。"), say("The summary is for members or for everyone, as the organizer chose.", "要約を会員だけに見せるか、誰でも読めるようにするかは、主催が決めます。")] },
    { id: "help", title: say("When something does not work", "困ったとき"),
      more: rows([[say("“Only people who applied to this session can join”", "「この回に申し込んだ人だけが入れます」"), say("Are you signed in with the account you applied with? The name at the top right tells you.", "申し込んだときと同じアカウントでログインしているか、右上の名前で確かめてください。")],
        [say("Nobody hears or sees you", "声や映像が届かない"), say("Allow the microphone and the camera for this site in the browser's settings. Close other apps that use them. Then check the devices under More.", "ブラウザの設定で、このサイトのマイクとカメラを許可してください。ほかに使っているアプリがあれば閉じます。それから「その他」で機器を確かめます。")],
        [say("“The meeting server is getting ready”", "「会議サーバーの準備中です」"), say("Please wait. The page tries again every 10 seconds.", "そのままお待ちください。10秒ごとに自動でつなぎ直します。")],
        [say("You do not know whether you applied", "申し込めたか分からない"), say("Load the session's page again. It says whether you have applied.", "回のページを読み込み直すと、申し込み済みかどうかが出ます。")]], true) },
  ];
}

function forOrganizers(lang: Lang): Part[] {
  const say = pick(lang);
  return [
    { id: "create", title: say("Create the site", "サイトを作る"),
      steps: [say("Sign in with Google on the page to start a gathering.", "「コミュニティを作る」のページで、Googleでログインします。"), say(`Choose how to run it. ${b("With AI and a meeting room")}, people meet on the site and AI drafts for you. ${b("Without AI")}, you type everything and give the link to your own meeting, such as Zoom.`, `開き方を選びます。${b("AIと会議室を使う")}なら、会議はサイトの中で開け、AIが下書きをします。${b("AIを使わない")}なら、自分で入力し、Zoomなどの会議のURLを入れます。`), say(`With AI, write in a few words what you want to do and press ${b("Draft with AI")}. Check what it wrote.`, `AIを使うときは、どんなコミュニティにしたいかをひとこと書いて、${b("AIで下書きする")}を押します。できた内容を確かめて直します。`), say(`Make sure of the ${b("name")}, the ${b("address")} and the ${b("subject")}. Everything else can wait.`, `${b("コミュニティの名前")}、${b("サイトのアドレス")}、${b("分野")}が決まれば作れます。ほかはあとからで構いません。`), say(`Press ${b("Create the site")}. The manage page opens.`, `${b("サイトを作る")}を押すと、管理画面が開きます。`)],
      notes: [say("The address cannot be changed later.", "アドレスは、あとから変えられません。"), say("On a server for many gatherings, one person can run up to three.", "たくさんのコミュニティが入るサーバーでは、1人3つまで作れます。"), say("On a server that has no AI or no meeting room, those choices do not appear.", "AIや会議室がないサーバーでは、その選択は出ません。"), say(`Later, open the manage page with ${b("Manage")} at the top right of your gathering's site.`, `次からは、コミュニティのサイトの右上にある${b("管理")}から管理画面を開きます。`)],
      shot: ["create", say("The form to create a site: name, address and subject.", "サイトを作る画面。名前、アドレス、分野の欄がある。")] },
    { id: "session", title: say("Add a session", "回を追加する"),
      steps: [say(`Press ${b("Add a session")} on the manage page.`, `管理画面で${b("回を追加")}を押します。`), say(`Enter the title, the date, the times and the ${b("number of people")}. Without a number, nobody can apply.`, `題名、開催日、時刻、${b("定員")}を入れます。定員が空だと、申し込みを受け付けません。`), say("To show a cover on the session page and in listings, choose an image up to 5 MB and check the 16:9 preview.", "募集ページと一覧にアイキャッチ画像を載せる場合は、5MB以内の画像を選び、16:9のプレビューを確認します。"), say("Write what you will do. The buttons make headings, lists and tables, and you can attach pictures and files.", "内容を書きます。ボタンで見出し、箇条書き、表を入れられます。画像やファイルも添付できます。"), say(`Press ${b("Publish the session")}.`, `${b("この回を公開")}を押します。`)],
      notes: [say(`The closing date, the level and things to bring are under ${b("More settings")}.`, `申し込みの締め切り、対象レベル、持ち物は${b("詳しい設定")}にあります。`)],
      shot: ["session", say("The form for a new session.", "新しい回を作る画面。")] },
    { id: "invite", title: say("Send the link", "参加者を呼ぶ"),
      steps: [say(`Copy the ${b("link to send to people")} from the session on the manage page.`, `管理画面の回に出ている${b("参加者に送るリンク")}をコピーします。`), say("Send it by mail or chat. People sign in, apply and join the meeting on that one page.", "メールやチャットで送ります。参加者は、そのページだけでログイン、申し込み、会議への入室ができます。")],
      notes: [say("Your coming sessions can also be found on the board, unless you turned that off in the settings of the gathering.", "これからの回は、掲示板の検索にも出ます。コミュニティの設定で、出さないようにもできます。")] },
    { id: "presenters", title: say("Presenters", "発表者を決める"),
      intro: say("Set the number of presenters in the form of the session. They do not count toward the number of people.", "回の画面で「発表者の人数」を入れます。定員とは別に数えます。"),
      notes: [say("To name someone, enter their Google address. The form says whether we send them a mail or you send the link yourself. They confirm by writing what they will talk about.", "人が決まっていれば、Googleのメールアドレスを入れます。メールが届くか、自分でリンクを送るかは、欄の下に書いてあります。本人が発表の内容を書いて申し込むと確定します。"), say("Places without an address are open. Anyone can apply for them.", "アドレスを入れない枠は募集になり、誰でも申し込めます。")] },
    { id: "people", title: say("See who applied", "申し込んだ人を確かめる"),
      intro: say(`Open ${b("Who applied")} in the session. You see the names, their few words and what presenters will talk about.`, `回の${b("申し込んだ人")}を開くと、名前、ひとこと、発表の内容が見えます。`),
      notes: [say(`You can cancel an application with ${b("Cancel")}. Before you confirm, the page says whether the person is told by mail.`, `${b("取り消し")}で、申し込みを取り消せます。本人にメールが届くかどうかは、確定する前に出ます。`), say("When a seat becomes free, the waiting list moves up by itself. You can turn the waiting list off for each session.", "席が空くと、キャンセル待ちの人が自動で繰り上がります。キャンセル待ちを受け付けるかは、回ごとに選べます。")],
      shot: ["people", say("A session on the manage page with the people who applied.", "管理画面の回。申し込んだ人が並ぶ。")] },
    { id: "meeting", title: say("Hold the meeting", "会議を開く"),
      steps: [say(`From the start time, press ${b("Join the meeting")} on the session. You do not apply yourself.`, `開始時刻から、回の${b("会議に入る")}を押せます。主催は申し込まなくて大丈夫です。`), say("People who applied come in by themselves. You do not have to let them in.", "申し込んだ人は、自分で入ってきます。入室の許可は要りません。")],
      notes: [say(`If the site records meetings, it starts by itself, and people are told before they enter. Only the sound is recorded, and it is deleted after 30 days.`, "録音するサイトでは、録音は自動で始まり、参加者には入る前に知らせます。録音は音声だけで、30日で消えます。"), say(`The buttons are explained in <a href="/manual#buttons">the manual for people who join</a>.`, `ボタンの説明は<a href="/manual#buttons">参加する人のマニュアル</a>にあります。`)] },
    { id: "minutes", title: say("Publish the minutes", "議事録を公開する"),
      steps: [say(`Open ${b("Minutes")} in the past session. If it was recorded, a draft is there some ten minutes after the end. If not, write it yourself.`, `終わった回の${b("議事録")}を開きます。録音した会議なら、終わって10分ほどで下書きが入ります。録音がなければ、自分で書きます。`), say(`Correct the full text and the summary. ${b("Summarize with AI")} writes the summary again from the full text, where the site offers it.`, `全文と要約を直します。${b("AIで要約")}が出ていれば、全文から要約を作り直せます。`), say("Choose who can read the summary: members only, or everyone. The full text is always for members.", "要約を読める人を、「会員だけ」か「誰でも」から選びます。全文はいつも会員だけです。"), say(`Press ${b("Confirm")}. Until then nobody else sees it.`, `${b("確定する")}を押します。それまでは、ほかの人には見えません。`)],
      notes: [say("With the topics covered, your assistant can tell visitors which session was about what. You can leave them empty.", "「扱った話題」を入れると、どの回で何を扱ったかを、アシスタントが答えられます。空のままでも構いません。")],
      shot: ["draft", say("The minutes as a draft.", "議事録の下書き。")] },
    { id: "ask", title: say("Let people ask with their own AI", "自分のAIで質問してもらう"),
      intro: say(`Once the board lists your gathering, the manage page shows ${b("A link to ask your gathering")}. Put it on your blog or in a post.`, `掲示板に載ると、管理画面に${b("コミュニティに質問できるリンク")}が出ます。ブログやSNSに貼ってください。`),
      notes: [say("Whoever opens it can ask about past sessions, public summaries and seats, with an AI they connect on the board. It costs you nothing.", "開いた人は、掲示板でつないだ自分のAIで、過去の回、一般公開した要約、参加の状況を質問できます。主催の費用はかかりません。"), say("Members-only minutes are never part of the answers.", "会員だけの議事録は、答えに含まれません。"), say("You can leave the chat off your own site and use only this link: turn it off in the gathering's settings.", "自分のサイトにはチャットを出さず、このリンクだけにもできます。コミュニティの設定で外せます。")] },
    { id: "change", title: say("Change or delete", "変える、消す"),
      more: rows([[say("Change a session", "回を変える"), say("Press Change in the session. People who get mails are told when the time changes.", "回の「変更」を押します。日時を変えると、メールが届く人には知らせます。")], [say("Delete a session", "回を消す"), say("Open Delete this session. Applications and minutes go too, and it cannot be undone.", "「この回を消す」を開きます。申し込みと議事録も消え、元には戻せません。")],
        [say("Name, description, subjects", "名前、説明、分野"), say("Open Settings of the gathering at the bottom of the manage page.", "管理画面の下にある「コミュニティの設定を変える」を開きます。")], [say("Delete the gathering", "コミュニティを消す"), say("Open Delete this gathering and type its name. Everything on the site is deleted.", "「コミュニティを消す」を開き、確認のために名前を入力します。サイトの内容がすべて消えます。")]], true) },
    { id: "help", title: say("When something does not work", "困ったとき"),
      more: rows([[say("Nobody can apply", "申し込みを受け付けない"), say("Look at the line under the session's title. Usually the number of people is empty or the closing date has passed. Change fixes both.", "回の題名の下の表示を見てください。多くは、定員が空か、締め切りを過ぎています。どちらも「変更」で直せます。")],
        [say("The board does not list the gathering", "掲示板に載らない"), say("The manage page says why at the top.", "管理画面の上のほうに、理由が出ます。")],
        [say("Your subject is missing", "選びたい分野がない"), say("Choose the closest one, and ask for yours under “Your subject is not in the list?”. AI can suggest the other names people search for. Once it is added, your gathering is listed under it by itself.", "いちばん近い分野を選び、「選びたい分野が一覧にないとき」から追加を頼んでください。探す人が使いそうな別名の候補を、AIに出してもらえます。追加されると、コミュニティの分野にも自動で入ります。")],
        [say("No draft of the minutes", "議事録の下書きが出ない"), say("Wait some ten minutes and load the page again. Problems are listed under Notices on the manage page.", "10分ほど待って、ページを読み込み直してください。問題があれば、管理画面の「お知らせ」に出ます。")]], true) },
  ];
}

export interface ManualSite { brand?: string; tone?: string; origin?: string }
/** How to use a site once you are signed in. Every site has it, so nobody has to leave the one they are on. */
export function manualPage(lang: Lang, path: string, { brand, tone, origin }: ManualSite = {}): string | undefined {
  const host = path === "/manual/host";
  if (!host && path !== "/manual") return undefined;
  const say = pick(lang), parts = host ? forOrganizers(lang) : forPeople(lang), title = host ? say("Manual for organizers", "開く人のマニュアル") : say("Manual for people who join", "参加する人のマニュアル");
  const to = (href: string, text: string, here: boolean) => `<a href="${href}"${here ? ` aria-current="page"` : ""}>${text}</a>`;
  return shell({
    lang, kind: tone ? "group" : "service", ...(tone ? { tone } : {}), script: "plain", title: `${title} · ${brand || "OntoShelf"}`, origin,
    body: `<header class="bar">${brand ? `<a class="brand" href="/">${escape(brand)}</a>` : BRAND}<nav>${to("/manual", say("For people who join", "参加する人"), !host)}${to("/manual/host", say("For organizers", "開く人"), host)}${langLink(lang)}</nav></header>
<main class="wide manual"><nav class="manual-list" aria-label="${say("On this page", "このページの内容")}"><ol>${parts.map((p) => `<li><a href="#${p.id}">${p.title}</a></li>`).join("")}</ol></nav>
<div><h1>${title}</h1>
${parts.map((p) => `<section aria-labelledby="${p.id}"><h2 id="${p.id}">${p.title}</h2>${p.intro ? `<p>${p.intro}</p>` : ""}${p.steps ? `<ol>${p.steps.map((s) => `<li>${s}</li>`).join("")}</ol>` : ""}${p.notes ? `<ul>${p.notes.map((n) => `<li>${n}</li>`).join("")}</ul>` : ""}${p.more || ""}${p.shot ? figure(lang, `screens/${p.shot[0]}`, SCREENS[p.shot[0]][lang], p.shot[1]) : ""}</section>`).join("\n")}
</div></main>`,
  });
}
