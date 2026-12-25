---
type: "Rule"
title: "実装ポイント"
description: "型検査だけでは気づけない、コードを変えるときに壊しやすい約束。取引、未登録の値、回の更新、要求の入口、定期処理、参照実装の差し替え、モデルに渡す範囲。"
tags: [implementation, pitfalls]
sources:
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: meeting
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts"
    title: "packages/ontogather/server/meeting.ts"
  - id: mail
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts"
    title: "packages/ontogather/server/mail.ts"
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: store
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts"
    title: "shared/server/store.ts"
  - id: facts
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts"
    title: "shared/facts.ts"
  - id: judge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts"
    title: "shared/judge.ts"
  - id: catalog
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts"
    title: "board/server/catalog.ts"
  - id: remote
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/remote.ts"
    title: "shared/server/remote.ts"
  - id: responses
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts"
    title: "shared/web/responses.ts"
  - id: responsestest
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/responses.test.ts"
    title: "tests/responses.test.ts"
  - id: assistant
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts"
    title: "shared/web/assistant.ts"
  - id: partner
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts"
    title: "shared/web/partner-window.ts"
  - id: once
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts"
    title: "shared/web/once.ts"
  - id: sagentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: common
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts"
    title: "shared/web/common.ts"
  - id: spages
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/pages.ts"
    title: "shared/server/pages.ts"
  - id: chattest
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/chat.test.ts"
    title: "tests/chat.test.ts"
  - id: sitetest
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts"
    title: "tests/site.test.ts"
  - id: storetest
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/store.test.ts"
    title: "tests/store.test.ts"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 実装ポイント

ここに挙げるのは、破っても型検査では気づけない約束。構造は[アーキテクチャ](architecture.md)、手順は[変更の当たりどころ](change-guide.md)にある。

## 取引

`store.transaction` に渡した関数は、競合すると最初からやり直される。[^store]

- **読んでから書く。** 書いたあとに読むと `MemoryStore` がエラーにする。`Events.seat` は繰り上がる人を先に読むので、呼び出し側の書き込みは引数 `writes` で渡し、読み終えてから動かす。[^events]
- **外への通信を中に入れない。** やり直しのたびに実行される。メールは `mail` の記録として同じ取引で書き、15秒ごとの処理が送る。どちらか片方だけが残ることはない。[^mail]
- **回を書き換えたら `service.changed(group)` を呼ぶ。** 呼ばないと、掲示板には次の定期読み取りまで伝わらない。`Events.change` を通せば自動で呼ばれる。[^events]

`FirestoreStore` を動かすテストはない。取引を変えたら、Firestoreでも確かめる。[^storetest]

## 「未登録」と「空」は違う

登録されていない値は、項目ごと省く。`null`、`0`、`[]` で埋めると判定が変わる。

- `requires` がなければ「未確定」、`[]` なら「何も要らない」で条件を満たす。[^judge]
- 受け取った一覧に1つでも不正な値があれば、一覧ごと捨てる。その値だけを除くと、完全な一覧だと偽ることになる。[^facts]
- 主催が隠した値も、受け取る側には「未登録」と同じに見える。残席を隠した回は代わりに `full`（満席か）を出す。これがないと、申し込める回なのに画面がボタンを出さない。掲示板はどちらも持たないので、判定に `onBoard` を渡す。隠せる項目を増やすときは、判定に要る分を別の形で残す。[^service]
- 言語、レベル、持ち物は `closeProperty` で閉じ、分野は閉じない。条件を足すときは、どちらにするかを決める。[^judge]

## 回の更新は、残す項目を名指しする

`Events.update` は、フォームの値から回を組み直し、サーバーが管理する項目（`registered`、`waiting`、`speakers`、`recordings` など）を1つずつ書き写す。`EventRecord` にサーバーが管理する省略可能な項目を足し、ここに書き忘れると、**主催が回を変更したときに黙って消える**。[^events]

## 要求の入口

- **`context.user` は決まった経路でしか入らない。** `/api/`、`/auth/`、`/meet/` の下と、`/manage`、`/new`、`/admin` だけ。ほかの経路では、ログインしていても `undefined` になる。[^web]
- **`/open/` の下は `Origin` を確かめない。** ほかのサーバーから呼ぶための場所なので、Cookieに頼る処理を置かない。[^web]
- **ほかのサイトを読むときは `remote()` を使う。** 読み取り先は誰でも指定できるため、`fetch` を直接使うと内部ネットワークに届く。[^remote]
- **HTMLに入れる値は `escape`、`<script>` に入れるJSONは `data` を通す。** ブラウザでは `el()` を使う。[^spages] [^common]

## 定期処理は、今の状態から決める

「どこまで終わったか」をメモリに頼らず、毎回保存した記録を見て決める。途中で止まっても続きから進む。

- 議事録は、下書きも失敗の記録（`minutesError`）もない回を、終了から1日のあいだだけ見る。それより長く止まっていた回の下書きは、自動では作られない。[^meeting]
- 主催への知らせは `<回>_<種類>` をIDにして、1度だけ残す。[^meeting]
- 時間のかかる処理のあとは、書く前に読み直す。議事録を作るあいだに、主催が回を消したり、手で確定したりするため。[^meeting] [^sitetest]
- 削除は、入口になる記録から消す。コミュニティ、回、申し込みの順にすれば、消している途中に新しい申し込みが入らない。残りは次の起動で消す。[^service]

## 参照実装の差し替え

`vendor/agentic/runtime` は変更せず、公開されていない部分を外側から差し替えている。更新で壊れやすいのは次の4か所。

| 触れている部分 | 目的 | 場所 |
| --- | --- | --- |
| `engine._compile`、`engine.top.llm.chat` | つなぎ直し、内蔵のモデル、ローカルLLM、掲示板のAI | `assistant.ts`[^assistant] |
| `/chat/completions` への `fetch`、`API_KEY_PROVIDERS` | OpenAIにだけ、新しい送り先の形で送る。既定のモデルを替える | `responses.ts`[^responses] |
| `engine._makeCtx`、`engine.actions` | 相手の窓を待つあいだ時計を止める | `partner-window.ts`[^partner] |
| `#ns-input`、`#ns-msgs` などの要素 | 二重送信の防止、文言、設定欄の整理 | `once.ts`、`ai-settings.ts` ほか[^once] |

`_compile` も差し替えるのは、質問のページで動く相手のエージェントが別の `llm` を持つため。片方だけ直すと、質問のページでだけ効かない。

`npm test` が参照実装と突き合わせるのは、日本語に訳す原文と、OpenAIとの送受信だけ。[^chattest] [^responsestest] ほかの3か所は、`npm run check:site` とブラウザでの操作で確かめる。

## モデルに渡すもの

- 質問役のモデルには、判定の状態、短い名前、日時、話題、人数だけを返す。答えは `sly_data` を通ってページに届き、チャットには入らない。[^ask]
- 答えのキーはコミュニティごとに分かれている（`details_1`、`details_2`）。書けるのは、そのコミュニティに聞く担当だけ。[^sagentic]
- 規則が出した状態は、文を作るときも言い換えない。合うかどうかをモデルに考えさせない。[^sagentic]

## 結果は3つに分ける

取り消せない操作の結果は、「できた」「していない」「分からない」を区別する。送信前に窓が閉じたら「していない」、送信後に通信が切れたか、サーバーが500番台を返したら「分からない」。「分からない」を失敗として扱うと、訪問者が二重に申し込む。[^bridge]

## 公開カタログは項目を選ばない

`/catalog/` は、`covered_topics` を除いた事実をそのまま書き出す。[^catalog] `EventFacts` に足した項目は、何もしなくても公開される。

[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^meeting]: [packages/ontogather/server/meeting.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts)
[^mail]: [packages/ontogather/server/mail.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts)
[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^store]: [shared/server/store.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts)
[^facts]: [shared/facts.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts)
[^judge]: [shared/judge.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts)
[^catalog]: [board/server/catalog.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts)
[^remote]: [shared/server/remote.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/remote.ts)
[^responses]: [shared/web/responses.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts)
[^responsestest]: [tests/responses.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/responses.test.ts)
[^assistant]: [shared/web/assistant.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts)
[^partner]: [shared/web/partner-window.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts)
[^once]: [shared/web/once.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts)
[^sagentic]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^common]: [shared/web/common.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts)
[^spages]: [shared/server/pages.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/pages.ts)
[^chattest]: [tests/chat.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/chat.test.ts)
[^sitetest]: [tests/site.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts)
[^storetest]: [tests/store.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/store.test.ts)
