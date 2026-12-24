// The chat comes from the reference runtime, which speaks English only and stays unchanged. On a
// Japanese page this replaces its own words once they are on the screen. Only whole texts listed
// here are replaced, so what the visitor or the assistant writes is left alone.

/** A name in the runtime's English and in Japanese. Buttons and the texts about them must agree. */
const CONNECT: Record<string, string> = { "Connect with Otari (US or EU)": "「Otariで接続」（米国かEU）", "Connect with OpenRouter": "「OpenRouterで接続」" };

export const WORDS: Record<string, string> = {
  "API key required": "APIキーが必要です", "⚠ MOCK LLM — no real model": "⚠ 模擬のAIです（本物のモデルではありません）", "LLM configured — awaiting verification": "AIを設定済み（応答はまだ確認していません）",
  "LLM ERROR — not verified": "AIのエラー（応答を確認できません）", "LLM ROUTING ERROR — peer used mock": "AIの接続先エラー（相手が模擬のAIを使いました）", "LLM active — provider omitted model": "AIが応答中（モデル名は不明）",
  "The configured LLM request failed.": "設定したAIへの要求が失敗しました。", "The endpoint returned the nsDeploy mock model.": "接続先は模擬のモデルを返しました。",
  "The default router is a deterministic mock — it ignores the model name. Add a real key + router in ⚙ settings.": "標準の接続先は模擬のAIです。本物を使うには、⚙ 設定でキーと接続先を入れてください。",
  "The configured non-mock router returned a successful response, but the provider did not identify the actual model.": "応答は正常ですが、提供元が実際のモデル名を返しませんでした。",
  "⚙ Developer": "⚙ 開発者向け", "Show the technical execution trace": "技術的な実行の記録を表示",
  "You confirm actions that cannot be undone before they run. Other actions run right away.": "取り消せない操作は、実行の前に確認します。ほかの操作はすぐに実行します。",
  "Actions run after you review and confirm them. Server responses appear as receipts.": "操作は、内容を確認してから実行します。サーバーの応答は控えとして表示します。",
  "No website actions connected": "使えるサイトの操作はありません", "This agent can collect information, but no website operations are connected.": "このアシスタントは質問に答えられますが、サイトの操作はできません。",
  "Type a request…": "メッセージを入力…", "Add guidance while the agents work…": "作業中に追加の指示を入力…", "Send": "送信", "Update": "追加", "Send a new request": "メッセージを送る", "Add guidance to the running turn": "進行中の作業に指示を加える",
  "New chat": "新しい会話", "Clear conversation history": "会話の履歴を消す", "Drag to resize the panels": "ドラッグして幅を変える",
  "Agents working for you": "動いているアシスタント", "Ready when you are.": "いつでもどうぞ。", "your concierge": "このサイトの案内役", "partner network": "相手のサイト", "linked partner network": "つないだ相手のサイト", "hosted MCP server": "MCPサーバー", "Destination service": "接続先のサービス",
  "idle": "待機中", "active": "動作中", "done": "完了", "error": "エラー", "waiting": "待機中",
  "Agent graph & origins": "アシスタントの構成と提供元", "Execution log": "実行の記録", "Export JSON": "JSONで書き出す", "defined above": "上に記載", "pending agent-network link": "未接続の相手",
  "Close": "閉じる", "Loaded when first contacted.": "最初に問い合わせたときに読み込みます。", "What it did this session": "今回したこと", "Nothing yet.": "まだありません。",
  "⚙ AI model settings": "⚙ AIモデル設定", "Saved setup": "保存した設定", "Custom / unsaved": "未保存の設定", "Don't have an API key?": "APIキーを持っていないとき",
  "An API key is a private code from an AI provider. It lets this page use that provider for you; it is not your password.": "APIキーは、AIの提供元が発行する秘密の文字列です。このページがあなたの代わりにAIを使うためのもので、パスワードとは別です。",
  "What is an API key and how do I get one?": "APIキーとは？ 取得の方法（英語）", "Choose a provider below and create a key. Its recommended settings will be filled in for you.": "下から提供元を選んで、キーを作ってください。お勧めの設定は自動で入ります。",
  "Free tier": "無料枠あり", "Billing may be required": "支払い設定が必要な場合あり", "Free tiers have usage limits and may vary by region. Other providers may require billing.": "無料枠には利用の上限があり、地域によって異なります。ほかの提供元では、支払いの設定が必要な場合があります。",
  "API key": "APIキー", "Paste your API key": "APIキーを貼り付け", "Manage this key on OpenRouter": "このキーをOpenRouterで管理", "Manage this key on Otari": "このキーをOtariで管理",
  "See what it spends, set a spending limit, or revoke it.": "利用額の確認、上限の設定、キーの無効化ができます。", "See what it spends, or revoke it.": "利用額の確認と、キーの無効化ができます。",
  "Save and start": "保存して始める", "or": "または", "Connect with Otari (US)": "Otariで接続（米国）", "Connect with Otari (EU)": "Otariで接続（EU）", "Connect with OpenRouter": "OpenRouterで接続",
  "Connect with Otari: pick the region your Otari account is in, sign in to otari.ai and approve a key for this site, with nothing to copy. You choose its spending limit and when it expires.": "Otariで接続: アカウントのある地域を選び、otari.aiにログインして、このサイト用のキーを承認します。キーを写す必要はありません。利用額の上限と有効期限は自分で決められます。",
  "Connect with OpenRouter: sign in and approve a key for this site, with nothing to copy. It uses a free model, which has a daily limit.": "OpenRouterで接続: ログインして、このサイト用のキーを承認します。キーを写す必要はありません。1日の上限がある無料のモデルを使います。",
  "Advanced settings (optional)": "詳しい設定（任意）", "Setup name (optional)": "設定の名前（任意）", "Local model, Google AI Studio, Groq": "例: 手元のモデル、Google AI Studio、Groq", "Model (optional)": "モデル（任意）", "Model": "モデル",
  "Uses this site's model": "このサイトのモデルを使います", "Enter a model your provider supports": "提供元で使えるモデルを入力", "Provider URL (optional)": "提供元のURL（任意）", "Uses the configured default": "標準の接続先を使います", "Save setup": "設定を保存", "Delete setup": "設定を削除",
  "Your browser sends your key directly to the Provider URL above.": "キーは、このブラウザから上の「提供元のURL」へ直接送られます。", "This site passes your key on to your AI provider.": "キーは、このサイトを通ってAIの提供元へ送られます。",
  "Saved setups are kept in this browser for this site.": "保存した設定は、このサイト用にこのブラウザの中だけに残ります。",
  "Saved setups are kept in this browser and mirrored to a local cookie, so they follow nsDeploy across localhost ports.": "保存した設定はこのブラウザに残り、手元のほかのポートでも使えるようにCookieにも入ります。",
  "API key is required. Paste your key above to continue.": "APIキーが必要です。上の欄に貼り付けてください。",
  "Your API key is ready. Select Save and start before sending a request.": "APIキーが入力されています。送る前に「保存して始める」を押してください。", "Your model is ready. Select Save and start before sending a request.": "モデルが入力されています。送る前に「保存して始める」を押してください。",
  "In use: no key yet": "使用中: キーは未設定", "In use: the demo mock, no real model": "使用中: 模擬のAI（本物のモデルではありません）",
  "Planning your request…": "進め方を考えています…", "Planning your trip…": "進め方を考えています…", "Thinking…": "考えています…", "Update received; adjusting the plan…": "追加の指示を受け取りました。進め方を直しています…", "Applying your latest guidance…": "追加の指示を反映しています…",
  "Done — see your answer on the left.": "終わりました。会話の欄に答えがあります。", "Skipping that partner…": "この相手には問い合わせずに続けます…", "Continuing without that network…": "この相手なしで続けます…",
  "🔗 Contact": "🔗", "on your behalf?": "に、あなたの代わりに問い合わせてもよいですか？", "Allow": "許可", "Always allow": "常に許可", "Decline": "許可しない", "✓ Allowed": "✓ 許可しました", "✕ Declined": "✕ 許可しませんでした",
  "will open its own window, so you can check and finish this there.": "の窓が開きます。内容を確かめて、そこで手続きを終えてください。", "Your browser blocked the window. Allow pop-ups for this page, then click again.": "ブラウザが窓を止めました。このページのポップアップを許可して、もう一度押してください。",
  "Cancel": "やめる", "✕ Cancelled": "✕ 取り消しました", "Confirm": "確認する", "Submit": "送る", "Review action": "操作を確認", "Review actions": "操作の確認", "Confirm actions": "実行する", "Open action site": "操作するサイトを開く", "Allow popups for this page, then try again.": "このページのポップアップを許可して、もう一度試してください。",
  "Private to you. The assistant can't see this.": "あなただけに見えます。アシスタントには伝わりません。", "The agent turn ended without a result.": "アシスタントが結果を返さずに終わりました。",
  "Opening Otari...": "Otariを開いています…", "Opening OpenRouter...": "OpenRouterを開いています…",
  "Connect with Otari needs this page to be open in its own tab over https.": "Otariで接続するには、このページをhttpsで、独立したタブに開いてください。", "Connect with OpenRouter needs this page to be open in its own tab over https.": "OpenRouterで接続するには、このページをhttpsで、独立したタブに開いてください。",
  "The Otari sign-in was cancelled. To try again, select Connect with Otari in ⚙ AI model settings.": "Otariへのログインを取り消しました。もう一度試すには、⚙ AIモデル設定の「Otariで接続」を押してください。",
  "The Otari sign-in was not finished. To try again, select Connect with Otari in ⚙ AI model settings.": "Otariへのログインが終わっていません。もう一度試すには、⚙ AIモデル設定の「Otariで接続」を押してください。",
  "The OpenRouter sign-in was not finished. To try again, select Connect with OpenRouter in ⚙ AI model settings.": "OpenRouterへのログインが終わっていません。もう一度試すには、⚙ AIモデル設定の「OpenRouterで接続」を押してください。",
};

/** What the site's own agents and actions do, for the lines that name them. */
const DOES: Record<string, string> = {
  "search groups": "コミュニティを探す", "open groups": "コミュニティを開く", "prepare question": "質問を用意する", "show answers": "答えを出す", "judge candidates": "条件に合うか調べる", "get event facts": "回の情報を読む",
  "check application": "申し込めるか調べる", "check match": "希望に合うか調べる", "get minutes": "議事録を読む", "apply to event": "申し込む", "guide": "案内役", "asker": "質問役", "group assistant": "コミュニティの案内役", "an agent": "アシスタント", "a service": "サービス",
};
const does = (name: string) => (/^ask[ _]\d+$/i.test(name) ? "コミュニティへの問い合わせ" : undefined) || DOES[name.toLowerCase().replace(/^website[ _]/, "").replaceAll("_", " ")] || name;
const setup = (how: string) => `はじめに、AIの提供元につなぎます。チャットの下の「⚙ AIモデル設定」で、${how}提供元を選び、そのサイトでキーを作って「APIキー」の欄に貼り付け、「保存して始める」を押してください。キーはこのブラウザに保存されます。`;
const inUse = (part: string) => ({ "via this site": "このサイト経由", "no provider set": "提供元は未設定", "no model set": "モデルは未設定", "key set": "キーは設定済み", "paid for by this site, no key needed": "費用はこのサイトが負担（キーは不要）" })[part]
  || part.replace(/^key ending …/, "キーの末尾 …").replace(/ \(this site's model\)$/, "（このサイトのモデル）");
const HAPPENED: Record<string, string> = { "did not accept the key": "がキーを受け付けませんでした", "has reached its limit": "の利用の上限に達しました", "is busy or unavailable": "が混み合っているか、使えません", "refused the request": "が要求を断りました" };
const ADVICE: Record<string, string> = {
  "Check the key in ⚙ AI model settings.": "⚙ AIモデル設定でキーを確かめてください。", "Check the key and the model in ⚙ AI model settings.": "⚙ AIモデル設定でキーとモデルを確かめてください。",
  "Wait a minute and try again, or choose another provider in ⚙ AI model settings.": "1分ほど待ってからもう一度試すか、⚙ AIモデル設定でほかの提供元を選んでください。", "Try again in a moment.": "少し待ってから、もう一度試してください。",
};

type Pattern = [RegExp, (...found: string[]) => string];
const PATTERNS: Pattern[] = [
  [/^To start, connect an AI provider\. In ⚙ AI model settings, select (.+?)\. Or choose a provider, create a key on its site, paste it into the API key field and select Save and start\. Your key is saved in this browser\.$/,
    (names) => setup(`${names.split(/ or (?=Connect)/).map((n) => CONNECT[n] || n).join("か")}を押します。または、`)],
  [/^To start, add an AI provider key\. In ⚙ AI model settings, choose a provider, .* Your key is saved in this browser\.$/, () => setup("")],
  [/^(\d+) website actions connected$/, (n) => `使えるサイトの操作: ${n}件`],
  [/^Actions: (.+)\.$/, (names) => `操作: ${names.split(", ").map((n) => { const asks = n.endsWith(" (asks you first)"); return does(n.replace(/ \(asks you first\)$/, "")) + (asks ? "（先に確認します）" : ""); }).join("、")}`],
  [/^(\d+) events$/, (n) => `${n}件`],
  [/^In use: (.+)$/, (parts) => `使用中: ${parts.split(" · ").map(inUse).join(" · ")}`],
  [/^● real LLM \((.+)\)$/, (m) => `● AIが応答中（${m}）`], [/^LLM active \(requested: (.+)\)$/, (m) => `AIが応答中（指定: ${m}）`], [/^Verified response from (.+)\.$/, (m) => `${m} からの応答を確認しました。`],
  [/^Configured router: (.*)\. It will be verified by the first response\.$/, (url) => `設定した接続先: ${url}。最初の応答で確かめます。`],
  [/^(.{1,60}) is working…$/, (who) => `${does(who)}: 作業中…`], [/^(.{1,60}) is still working…$/, (who) => `${does(who)}: まだ作業中です…`],
  [/^(.{1,60}) finished; (?:bringing the answer together|reviewing the result)…$/, (who) => `${does(who)}: 終わりました。結果をまとめています…`],
  [/^(.{1,60}) could not complete; continuing with available results…$/, (who) => `${does(who)}: 完了できませんでした。ある結果で続けます…`],
  [/^(?:Asking|Contacting) (.{1,120})…$/, (who) => `${does(who)} に問い合わせています…`], [/^Loading (.{1,120})…$/, (who) => `${who} を読み込んでいます…`], [/^Checking (.{1,120}?)(?: systems)?…$/, (who) => `${does(who)} を確かめています…`],
  [/^Running (.{1,120})…$/, (what) => `実行中: ${does(what)}…`],
  [/^Waiting for your OK to contact (.+)…$/, (who) => `${who} に問い合わせてよいか、返事を待っています…`], [/^Waiting for you to open (.+)…$/, (who) => `${who} の窓を開くのを待っています…`], [/^Waiting for (.+)…$/, (who) => `${who} の手続きを待っています…`],
  [/^Opens on (\S+)$/, (host) => `開く先: ${host}`], [/^Open (?!action site$)(.{1,120})$/, (who) => `${who} を開く`], [/^✓ Opened (.+)$/, (who) => `✓ ${who} を開きました`],
  [/^(\S+) · est\. ~([\d,]+) tokens(.*)$/, (origin, n, cost) => `${origin} · 約${n}トークン${cost}`],
  [/^(.+) key detected\. Recommended settings are ready\.$/, (who) => `${who} のキーです。お勧めの設定を入れました。`], [/^(.+) selected\. Create a key in the new tab, then paste it here\.$/, (who) => `${who} を選びました。新しいタブでキーを作り、ここに貼り付けてください。`],
  [/^Saved setup "(.+)"\. Reloading\.\.\.$/, (name) => `設定「${name}」を保存しました。読み込み直しています…`], [/^Saved setup "(.+)"\.$/, (name) => `設定「${name}」を保存しました。`], [/^Deleted setup "(.+)"\.$/, (name) => `設定「${name}」を削除しました。`],
  [/^Loaded setup "(.+)"\. Select Save and start to use it for this page\.$/, (name) => `設定「${name}」を読み込みました。このページで使うには「保存して始める」を押してください。`],
  [/^(?:⚠️ )?(?:An AI provider key is required for|A model is required for) .*$/s, () => "⚠️ AIの設定が足りません。⚙ AIモデル設定でキーとモデルを確かめ、「保存して始める」を押してください。"],
  [/^((?:⚠️ )?)The AI provider(?: at (\S+))? (did not accept the key|has reached its limit|is busy or unavailable|refused the request) \(HTTP (\d+)\)\.(?: (Check the key.*?\.|Wait a minute.*?\.|Try again in a moment\.))?(?: It said: "(.*)")?$/s,
    (mark, host, what, status, advice, said) => `${mark}AIの提供元${host ? `（${host}）` : ""}${HAPPENED[what]}（HTTP ${status}）。${advice ? ADVICE[advice] || advice : ""}${said ? ` 提供元の応答: "${said}"` : ""}`],
  [/^((?:⚠️ )?)Couldn’t connect to the (?:local )?AI router at (\S+?)\. .*$/s, (mark, host) => `${mark}AIの接続先（${host}）につながりません。⚙ AIモデル設定のURLが正しいか、接続先が動いているかを確かめてください。`],
  [/^Connected to (Otari|OpenRouter)\. Your new key is saved in this browser for this site\. .*$/s, (who) => `${who} につながりました。新しいキーは、このサイト用にこのブラウザへ保存しました。利用額の確認と無効化は、⚙ AIモデル設定の「このキーを${who}で管理」からできます。`],
  [/^((?:⚠️ )?)The (Otari|OpenRouter) sign-in failed: (.*)\. To try again, .*$/s, (mark, who, why) => `${mark}${who} へのログインに失敗しました（${why}）。もう一度試すには、⚙ AIモデル設定の「${who}で接続」を押してください。`],
  [/^Model "(.+)" is not published by this upstream\. Available: (.+?)(?:, and (\d+) more)?\.$/, (model, names, more) => `モデル「${model}」は、この提供元にありません。使えるモデル: ${names}${more ? ` ほか${more}件` : ""}`],
  [/^Continue at (\S+) to authorize this action\. Sign in there if needed\.$/, (where) => `${where} で、この操作を承認してください。必要ならログインします。`],
];

/** The Japanese for one text of the runtime, or nothing if it is not one. */
export function inJapanese(text: string): string | undefined {
  const words = text.replace(/\s+/g, " ").trim();
  if (Object.hasOwn(WORDS, words)) return WORDS[words];
  if (words.startsWith("⚠️ ") && Object.hasOwn(WORDS, words.slice(3))) return `⚠️ ${WORDS[words.slice(3)]}`;
  for (const [form, say] of PATTERNS) { const found = form.exec(words); if (found) return say(...found.slice(1).map((f) => f ?? "")); }
  return undefined;
}

const ATTRIBUTES = ["placeholder", "title", "aria-label"];
/** The visitor's words, and answers of the assistant. Notices of the runtime are single plain texts too, so those are looked at. */
const written = (node: Node) => !!(node instanceof Element ? node : node.parentElement)?.closest("dialog.review, .candidates, .answers, .ns-msg.user, .ns-msg.bot:not(.ns-consent) :is(li, a), .ns-consent-req, pre, [contenteditable]");

function translate(root: Node) {
  const text = (node: Text) => {
    if (written(node)) return;
    // "Open ..." is a button of the runtime. Elsewhere it may be a gathering's name, such as Open Room.
    if (/^\s*Open /.test(node.data) && !node.parentElement?.closest("button")) return;
    const now = inJapanese(node.data);
    if (now === undefined) return;
    const next = `${/^\s*/.exec(node.data)![0]}${now}${/\s*$/.exec(node.data)![0]}`;
    if (next !== node.data) node.data = next;
  };
  const attributes = (node: Element) => { for (const name of ATTRIBUTES) { const value = node.getAttribute(name), now = value && inJapanese(value); if (now && now !== value) node.setAttribute(name, now); } };
  if (root instanceof Text) return text(root);
  if (!(root instanceof Element)) return;
  attributes(root);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (walk.nextNode()) { const node = walk.currentNode; if (node instanceof Text) text(node); else attributes(node as Element); }
}

/** Keeps the chat, and the runtime's dialogs, in Japanese as they change. */
export function speakJapanese(chat: Element) {
  const watch = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "childList") change.addedNodes.forEach(translate); else if (change.type === "characterData") translate(change.target);
      else { const node = change.target as Element, value = node.getAttribute(change.attributeName!), now = value && inJapanese(value); if (now && now !== value) node.setAttribute(change.attributeName!, now); }
    }
  });
  const follow = (node: Node) => { translate(node); watch.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES }); };
  follow(chat);
  new MutationObserver((changes) => { for (const change of changes) change.addedNodes.forEach((node) => { if (node instanceof HTMLDialogElement) follow(node); }); }).observe(document.body, { childList: true });
}
