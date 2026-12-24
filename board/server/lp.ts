import { inLang } from "../../shared/lang.ts";
import { figure as picture, SCREENS, type Sizes } from "../../shared/server/manual.ts";
import { BRAND, escape, langLink, pick, shell, type Lang } from "../../shared/server/pages.ts";

type Side = "join" | "host";
interface Shot { file: string; alt: string }
interface Part { id: string; title: string; text: string[]; points?: string[]; shot: Shot }

/** The pictures only these pages have. The others come from the manual. */
const OWN: Sizes = {
  find: { en: [616, 759], ja: [616, 910] },
  ask: { en: [396, 519], ja: [396, 381] },
  apply: { en: [700, 560], ja: [700, 560] },
  now: { en: [800, 596], ja: [800, 596] },
  minutes: { en: [800, 688], ja: [800, 688] },
  site: { en: [800, 610], ja: [800, 610] },
};

const figure = (lang: Lang, { file, alt }: Shot, first = false) => file in OWN ? picture(lang, `lp/${file}`, OWN[file][lang], alt, first) : picture(lang, `screens/${file}`, SCREENS[file][lang], alt, first);

/** Two pages with the same frame: one for people who look for a group, one for people who run one. */
function landing(lang: Lang, side: Side, origin: string | undefined, page: { title: string; description: string; heading: string; lead: string; shot: Shot; start: string; more: string; parts: Part[]; rest: string; end: string }) {
  const say = pick(lang), to = (s: Side, text: string) => `<a href="/${s}"${s === side ? ` aria-current="page"` : ""}>${text}</a>`;
  return shell({
    lang, kind: "service", script: "plain", title: `${page.title} · OntoShelf`, description: page.description, origin,
    body: `<header class="bar">${BRAND}<nav>${to("join", say("Join a gathering", "参加する人へ"))}${to("host", say("Run a gathering", "開く人へ"))}${langLink(lang)}</nav></header>
<main class="wide lp">
<section class="lp-top"><div><h1>${page.heading}</h1><p class="lead">${page.lead}</p><p class="actions">${page.start}<a class="button secondary" href="#${page.parts[0].id}">${page.more}</a></p></div>${figure(lang, page.shot, true)}</section>
${page.parts.map((p) => `<section class="lp-part" id="${p.id}"><div><h2>${p.title}</h2>${p.text.map((t) => `<p>${t}</p>`).join("")}${p.points ? `<ul>${p.points.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}</div>${figure(lang, p.shot)}</section>`).join("\n")}
${page.rest}
<section class="lp-end">${page.end}</section>
</main>
<footer><p>${say("The gatherings and the people in the pictures are fictional.", "画面に出てくるコミュニティと人物は架空です。")}</p><p><a href="/manual${side === "host" ? "/host" : ""}">${say("Manual: what to do once you are signed in", "マニュアル：ログインしたあとの使い方")}</a></p></footer>`,
  });
}

export function joinPage(lang: Lang, origin?: string) {
  const say = pick(lang), find = `<a class="button" href="/">${say("Find a gathering", "コミュニティを探す")}</a>`;
  return landing(lang, "join", origin, {
    title: say("Join an online gathering", "オンラインのコミュニティに参加する"),
    description: say("Find an online gathering, ask what it covered before, apply, and join from your browser.", "オンラインのコミュニティを探し、過去の内容などを質問して、申し込み、ブラウザから参加できます。"),
    heading: say("Find a gathering that <mark>fits you</mark>", "自分に<mark>合う</mark>コミュニティが見つかる"),
    lead: say("Search, ask, apply and meet, all in your browser. There is nothing to install.", "探す、質問する、申し込む、参加する。すべてブラウザでできます。アプリは要りません。"),
    shot: { file: "meet", alt: say("A meeting. A shared slide is large, and four people are beside it.", "会議の画面。共有したスライドが大きく、横に4人が並ぶ。") },
    start: find, more: say("See how it works", "流れを見る"),
    parts: [
      { id: "find", title: say("Say what you want to learn", "学びたいことを伝える"),
        text: [say("Type a subject into the search box, or tell the AI guide in your own words. It lists the gatherings that match, with their next session.", "検索欄に分野を入れるか、AIの案内役にふつうの言葉で相談します。合うコミュニティを、次の回と一緒に並べます。"),
          say("The search works without an AI and without an account.", "検索だけなら、AIもアカウントも要りません。")],
        shot: { file: "find", alt: say("The AI guide lists the gatherings that match. Each has a Details and an Apply button, and a box to pick it.", "AIの案内役が、合うコミュニティを並べた画面。それぞれに「詳しく」と「申し込む」、選ぶための欄がある。") } },
      { id: "ask", title: say("Ask one, or several at once", "1つに、またはまとめて質問する"),
        text: [say("What did it cover before? What do the public minutes say? How full is the next session? Press “Ask with AI” on a gathering, and the AI asks its own assistant once you allow it. With many candidates, one button asks up to four at once.", "過去の回で何を扱ったか。公開されている議事録の要約は。次の回はどれくらい埋まっているか。「AIで質問する」を押すと、あなたの許可を得て、AIがそのコミュニティのアシスタントに聞きます。候補が多いときは、4つまでまとめて質問できます。"),
          say("The page also shows whether the next session suits you, with the reasons. What a gathering has not written stays “unknown”.", "次の回が自分に合うかも、理由と一緒に出ます。コミュニティが書いていないことは「分からない」のまま示します。")],
        shot: { file: "ask", alt: say("The answer from a gathering: its past sessions, the topics covered and a public summary.", "コミュニティからの答え。過去の回、扱った話題、公開されている要約が並ぶ。") } },
      { id: "applying", title: say("Apply in a small window", "申し込みは小さな窓で"),
        text: [say("The gathering's own site opens in a small window. You read what you are applying to and press the button yourself. The AI cannot do it for you.", "コミュニティのサイトが小さな窓で開きます。内容を確かめて、最後のボタンはあなたが押します。AIが勝手に申し込むことはありません。"),
          say("You sign in with Google. If a session is full, most let you join a waiting list. You can cancel until it starts.", "ログインはGoogleアカウントです。満席でも、受け付けている回ならキャンセル待ちに入れます。開始までは取り消せます。")],
        shot: { file: "apply", alt: say("The window asks whether to apply to the session, with the date and two buttons.", "回の日時と、申し込むボタン、やめるボタンが出ている小さな窓。") } },
      { id: "meet", title: say("Join from the same page", "時間になったら、同じページから入る"),
        text: [say("The meeting runs in your browser, on a phone too.", "会議はブラウザで開きます。スマホからも入れます。")],
        points: [say("Shared screens are shown large", "共有画面は大きく表示"), say("Chat, with files", "チャットとファイルのやりとり"), say("Blur your background or put a picture there", "背景をぼかす、画像にする"), say("If the sound is recorded, the page tells you before you enter", "録音する会議は、入る前に知らせます")],
        shot: { file: "now", alt: say("A session's page while the meeting is open. A button joins it.", "会議が開いている回のページ。入室のボタンがある。") } },
      { id: "minutes", title: say("Read what you missed", "休んだ回は、議事録で追いつく"),
        text: [say("After a session, the organizer can publish a summary and the topics it covered. You can also ask the gathering's assistant which session covered what.", "回が終わると、主催が要約と扱った話題を載せられます。「この話題を扱った回は？」と、コミュニティのアシスタントに聞くこともできます。")],
        shot: { file: "minutes", alt: say("The page of a past session, with its minutes.", "終わった回のページ。議事録が載っている。") } },
    ],
    rest: `<section class="lp-note"><h2>${say("Your AI key stays with you", "AIのキーは、あなたの手元だけに")}</h2><p>${say("To talk to the guide, you connect an AI service of your choice. The key is kept in your browser, and what you write goes straight to that service. Our server never receives the key.", "案内役と話すときは、好きなAIサービスをつなぎます。キーはブラウザの中に置かれ、あなたの発言はそのAIサービスへ直接送られます。キーが当サービスのサーバーに届くことはありません。")}</p></section>`,
    end: `<h2>${say("What do you want to learn?", "何を学びたいですか？")}</h2><p class="actions">${find}<a class="button secondary" href="/host">${say("Run a gathering yourself", "自分でコミュニティを開く")}</a></p>`,
  });
}

export function hostPage(lang: Lang, hosted: string | undefined, origin?: string) {
  const say = pick(lang), make = `<a class="button" href="${escape(hosted ? inLang(`${hosted}/new`, lang) : "/run")}">${say("Start a gathering", "コミュニティを作る")}</a>`;
  return landing(lang, "host", origin, {
    title: say("Run an online gathering", "オンラインのコミュニティを開く"),
    description: say("A site for your gathering that takes applications, holds the online meeting and keeps the minutes.", "コミュニティごとに専用のサイトができ、申し込みの受付、オンライン会議、議事録までまとめてできます。"),
    heading: say("Your gathering gets <mark>its own site</mark>", "コミュニティに、<mark>専用のサイト</mark>を"),
    lead: say("Announcements, applications, the online meeting and the minutes, in one place. A name and a subject are enough to start.", "お知らせ、申し込み、オンライン会議、議事録を1か所で。名前と分野を決めれば始められます。"),
    shot: { file: "site", alt: say("A gathering's site: its name, the organizer's text and an assistant that answers questions.", "コミュニティのサイト。名前、主催の説明、質問に答えるアシスタントがある。") },
    start: make, more: say("See what it does", "できることを見る"),
    parts: [
      { id: "announce", title: say("Write a session, send the link", "回を書いて、リンクを送る"),
        text: [say("Give the date, the number of people and what you will do. The text can hold headings, lists, tables, pictures and files.", "日時、定員、内容を入れます。説明には、見出し、箇条書き、表、画像、ファイルを入れられます。"),
          say("The session gets its own page. People apply and join the meeting there.", "回ごとにページができ、参加者は申し込みも会議への入室も、そこでできます。")],
        shot: { file: "session", alt: say("The form for a new session: title, date, times, number of people and text.", "新しい回を作る画面。題名、開催日、時刻、定員、内容の欄がある。") } },
      { id: "people", title: say("Free seats fill themselves", "空いた席は、自動で埋まる"),
        text: [say("When someone cancels, the next person on the waiting list gets the seat. You see who applied and what they wrote.", "取り消しが出ると、キャンセル待ちの人が順に繰り上がります。申し込んだ人とひとことは、一覧で確かめられます。")],
        points: [say("Name presenters, or leave places open for volunteers", "発表者を指定する、または募集する"), say("Mails tell people about a confirmed seat, a new time or a session called off", "参加の確定、日時の変更、中止をメールで知らせる"), say("Choose whether the list of people is public", "参加者の一覧を公開するか選べる")],
        shot: { file: "people", alt: say("A session on the manage page, with its link and two people who applied.", "管理画面の回。参加者に送るリンクと、申し込んだ2人が見える。") } },
      { id: "meeting", title: say("The meeting room is included", "会議室もついてくる"),
        text: [say("You need no other meeting service. People press one button on the session's page and are in.", "別の会議サービスは要りません。参加者は、回のページのボタンから入ります。")],
        points: [say("Screen sharing, chat and files", "画面共有、チャット、ファイル"), say("If you prefer Zoom or another service, choose “Without AI” and give its link", "Zoomなどを使うときは、「AIを使わない」を選んでリンクを入れる")],
        shot: { file: "meet", alt: say("A meeting. A shared slide is large, and four people are beside it.", "会議の画面。共有したスライドが大きく、横に4人が並ぶ。") } },
      { id: "minutes", title: say("The minutes begin as a draft", "議事録は、下書きから"),
        text: [say("If the meeting was recorded, its text and a summary are ready some ten minutes after it ends. You correct them, and choose whether members or everyone can read the summary.", "録音した会議なら、終わって10分ほどで全文と要約の下書きができます。直してから、要約を会員だけに見せるか、誰でも読めるようにするかを選びます。"),
          say("Only the sound is recorded. People are told before they enter, and the recording is deleted after 30 days.", "録音は音声だけです。入室の前に知らせ、録音は30日で消します。")],
        shot: { file: "draft", alt: say("The minutes as a draft: the full text, the summary and who can read it.", "議事録の下書き。全文、要約、読める人の選択がある。") } },
    ],
    rest: `<section class="lp-more"><h2>${say("People find you", "探している人に見つかる")}</h2><ul class="cards">
<li class="card"><h3>${say("On the board", "掲示板に載る")}</h3><p>${say("OntoShelf lists your coming sessions by subject, language and level. Once you are listed, visitors can have their own AI look into you: past sessions, public minutes, how full you are. It costs you nothing. You can stay off the list.", "これからの回が、分野、言語、レベルでOntoShelfの検索に出ます。載せておくだけで、訪問者は自分のAIを使って、過去の回、公開した議事録、参加の状況まで調べられます。主催の費用はかかりません。載せないこともできます。")}</p></li>
<li class="card"><h3>${say("Your own assistant", "専用のAIアシスタント")}</h3><p>${say("It answers visitors about dates, seats and past topics, using what your site says. Visitors connect their own AI, so it costs you nothing.", "日時、残席、過去の話題について、サイトの情報をもとに答えます。AIは訪問者が自分でつなぐので、主催の費用はかかりません。")}</p></li>
<li class="card"><h3>${say("Keep your own form and meetings", "受付と会議は、いまのままで")}</h3><p>${say("If you already use a form and meet on Meet or Zoom, plain files on GitHub Pages are enough to be on the board and to have visitors ask you with their own AI.", "Googleフォームで受け付け、MeetやZoomで開いているなら、GitHub Pagesに静的ファイルを置くだけで掲示板に載り、訪問者が自分のAIで質問できます。")} <a href="/run#pages">${say("How to do it", "手順を見る")}</a></p></li>
<li class="card"><h3>${say("On your own server", "自分のサーバーでも")}</h3><p>${say("The software is open source. You can run it for free at your own address and still be on the board. For AI drafts and meetings there, you add your own OpenAI key and LiveKit server.", "ソフトは公開しています。自分のアドレスで無料で動かせて、掲示板にも載せられます。AIの下書きと会議室は、自分のOpenAIのキーとLiveKitのサーバーを用意すると使えます。")} <a href="/run">${say("For engineers", "エンジニア向けの説明")}</a></p></li></ul></section>
<section class="lp-more"><h2>${say("Start in a few minutes", "数分で始められます")}</h2><ol class="lp-steps"><li>${say("Sign in with Google.", "Googleでログインします。")}</li><li>${say("Say in a few words what you want to do. AI drafts the name, the text and the subject, and you correct them.", "どんなコミュニティにしたいか、ひとこと書きます。名前、説明、分野をAIが下書きするので、直して決めます。")}</li><li>${say("Add the first session, and send its link to people.", "第1回の日時を入れて、リンクを参加者に送ります。")}</li></ol></section>`,
    end: `<h2>${say("What will you study together?", "みんなで、何を学びますか？")}</h2><p class="actions">${make}<a class="button secondary" href="/">${say("Look at other gatherings", "ほかのコミュニティを見る")}</a></p>`,
  });
}
