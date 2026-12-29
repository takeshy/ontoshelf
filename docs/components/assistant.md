---
type: "Component"
title: "アシスタント（ブラウザ内のエージェント）"
description: "参照実装のランタイムを変えずに組み込み、訪問者のキー、Chrome内蔵のモデル、ローカルLLMのどれかで動かす仕組み。"
tags: [agent, browser, ai]
sources:
  - id: assistant
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts"
    title: "shared/web/assistant.ts"
  - id: replylanguage
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/reply-language.ts"
    title: "shared/web/reply-language.ts"
  - id: group
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts"
    title: "packages/ontogather/web/group.ts"
  - id: grouppages
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/pages.ts"
    title: "packages/ontogather/server/pages.ts"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts"
    title: "shared/web/on-device.ts"
  - id: steps
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/steps.ts"
    title: "shared/web/steps.ts"
  - id: routing
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts"
    title: "shared/routing.ts"
  - id: steady
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/steady.ts"
    title: "shared/web/steady.ts"
  - id: responses
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts"
    title: "shared/web/responses.ts"
  - id: once
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts"
    title: "shared/web/once.ts"
  - id: partner
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts"
    title: "shared/web/partner-window.ts"
  - id: settings
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/ai-settings.ts"
    title: "shared/web/ai-settings.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: vendor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md"
    title: "vendor/agentic/README.md"
  - id: chatja
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/chat-ja.ts"
    title: "shared/web/chat-ja.ts"
generated: { by: "Codex", at: "2026-12-29T11:06:51Z" }
---

# アシスタント（ブラウザ内のエージェント）

エージェントの実行部分は、`vendor/agentic/runtime/` にある参照実装をそのまま使う。直したい点は `shared/web/` が外側から差し替える。更新は、フォルダーごと入れ替えて `npm test` と `npm run check:site` を通す。[^vendor]

## 載っているページ

掲示板のトップには案内役、質問のページには質問役がいる。主催がチャットを有効にすると、コミュニティのトップと各回のページに、そのコミュニティのアシスタントが出る。回のページの申し込み欄は、チャットを無効にしても使える。[^grouppages]

回のページで「空席は？」と聞くと、表示中の回について調べる。ほかの回を指定したり、話題から回を探したりすることもできる。申し込みには、これまでどおり本人の確認が必要。[^group]

サーバーはエージェントを動かさず、定義だけを公開する。`agent-manifest.json` と `<名前>.network.json` に、指示文、使える道具、聞いてよい相手を書く。[^agentic] 道具の一覧は[エージェントの操作](../interfaces/agent-actions.md)。

## 答えるAIの選び方

| つなぎ方 | 動き |
| --- | --- |
| 訪問者のキー | ブラウザから選択した提供元へ直接送る。OtariとOpenRouterはログインでも接続できる |
| このパソコンのAI | Chrome内蔵のGemini Nano。キー不要 |
| ローカルLLM | OpenAI互換APIの接続先URL、キー、モデルを指定し、ブラウザから直接接続する。[試し方と結果](../operations/llm-trials.md) |
| 掲示板でつないだAI | 掲示板の中でコミュニティを開いたとき。依頼だけを掲示板に渡す（[訪問](../flows/visit.md)） |

キーの入力や提供元の切り替えだけでは通信しない。「一覧を更新」や「保存して始める」を押したときに接続先を確認する。どこのキーか分からないものは、訪問者が提供元を選ぶまでどこにも送らない。提供元が分かるキーは、別の提供元には送らない。ポート8003は、ランタイムが接続先を書き換えるため使えない。[^settings]

提供元ごとの入力内容は、チャットが使用中の設定から分けておく。保存した設定は一覧から選択・削除できる。「その他の提供元」で保存済みのURLを書き換えるとキー欄が空になり、新しい設定として保存する。

## ローカルLLMの接続設定

接続先は通常HTTPSで、APIキーが必要。`NODE_ENV=development` のときだけ、ホスト名にかかわらずHTTPとキーなしを許可する。「その他の提供元」でローカルLLMも選べる。「保存して始める」で接続先とモデル、APIキーをブラウザに保存する。オントロジー優先の選択は設定ごとに記録する。[^settings]

「オントロジーを優先する」を外すと、モデルに会話と操作結果を渡し、使う道具と回答を決めてもらう。どちらのモードでも問い合わせの許可と申し込みの確認を行う。

## Chrome内蔵モデルとオントロジー優先時の動き

モデルは質問の種類、分野、言語、レベルなどをJSON Schemaに沿って読み取る。分野の候補は登録された語彙から選ぶ。ページが操作の結果を定型文とカードで表示する。[^ondevice] [^steps]

次に使う道具と問い合わせの順序は、[アシスタントのオントロジー](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md)に書いてある。ブラウザは発言ごとに、エージェントの役割、質問の種類、今回の操作結果を事実として `onto-ts-core` に渡す。結果が返るたびに推論し、次の操作を一つに決められ、実行環境で許された場合にだけ呼ぶ。[^routing]

| 訪問者の質問 | 規則から決まる操作 |
| --- | --- |
| 初心者が英語で参加できるのはどっち？ | 掲示板の掲載情報を `website_judge_candidates` で判定する |
| まだ空きはある？ | `website_prepare_question` が質問文と宛先を用意する。各 `ask_n` が許可を得て定型文を渡し、コミュニティが `website_get_event_facts` で公開情報を取得する |
| この回に参加できる？ | 会のページで、確認できる条件があれば `website_check_match`、なければ `website_check_application` を使う |

問い合わせ先は準備に成功したときに確定する。拒否や失敗もその相手への問い合わせの終了として扱い、再送しない。宛先が1件以上あり、すべての処理が終わると `website_show_answers` で結果を表示する。

TypeScriptは使える道具、引数、宛先、定型文を検査する。問い合わせの許可と申し込みの最終確認は利用者が行う。自分のAPIキーを使うモードでは、接続先のモデルが道具を選ぶ。[^assistant]

## 外側から足しているもの

- **確認の画面:** 取り消せない操作の前に、申し込みの内容を出して確かめる。[^assistant]
- **つなぎ直し:** 訪問者のキーで動かしていて、通信が切れたときと、提供元が混んでいるときに聞き直す。答えが揃うまでページは動かないので、二重に実行されない。[^steady]
- **OpenAIの新しい送り先:** GPT-6以降には、参照実装が使う `/chat/completions` では道具を受け付けないモデルがある。宛先が `api.openai.com` のときだけ、要求を `/responses` の形に直して送り、返事を元の形に戻す。ほかの提供元には手を加えない。OpenAIに会話を保存させない（`store: false`）ので、道具を呼ぶ前に考えた内容は暗号化されたまま受け取り、結果と一緒に送り返す。OpenAIのキーの既定のモデルも、費用を抑えるため参照実装の `gpt-5.5` から `gpt-6-luna` に替える。Lunaには考える深さを `low` で頼む。既定の深さでは、道具の引数に空白を書き続けて時間切れになることがある。[^responses]
- **メッセージの入力と送信**　入力欄は文章に合わせて広がる。Enterで改行し、Ctrl＋Enter、Macの⌘＋Enter、または送信ボタンで送る。送信直後は発言をすぐ画面に出し、二重送信を防ぐ。[^once]
- **時間の延長:** 1つの発言には90秒の制限がある。相手の窓で訪問者がログインと確認をしているあいだは、その時計を止める。[^partner]
- **応答の言語**　訪問者と話すエージェントには、画面で選んだ言語で答えるよう指示する。質問や検索結果の言語に引きずられないよう、モデルへ送る直前に質問のコピーにも回答言語を添える。画面と履歴には元の質問を残す。たとえば、英語の画面で日本語の回を探すと、案内は英語で返す。エージェント同士の定型文は変えない。[^assistant] [^replylanguage]
- **チャット枠の日本語表示**　参照実装の英語を外側から置き換える。[^chatja]

[^assistant]: [shared/web/assistant.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts)
[^replylanguage]: [shared/web/reply-language.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/reply-language.ts)
[^group]: [packages/ontogather/web/group.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts)
[^grouppages]: [packages/ontogather/server/pages.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/pages.ts)
[^ondevice]: [shared/web/on-device.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts)
[^steps]: [shared/web/steps.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/steps.ts)
[^routing]: [shared/routing.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts)
[^steady]: [shared/web/steady.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/steady.ts)
[^responses]: [shared/web/responses.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts)
[^once]: [shared/web/once.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts)
[^partner]: [shared/web/partner-window.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts)
[^settings]: [shared/web/ai-settings.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/ai-settings.ts)
[^agentic]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^vendor]: [vendor/agentic/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md)
[^chatja]: [shared/web/chat-ja.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/chat-ja.ts)
