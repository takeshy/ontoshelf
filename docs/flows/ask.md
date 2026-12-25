---
type: "Flow"
title: "質問"
description: "選んだコミュニティのエージェントに、過去の回や参加の状況を聞いて表示するまで。"
tags: [flow, ask, agent]
sources:
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: receptor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: runtime
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md"
    title: "vendor/agentic/runtime/README.md"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-ask.ts"
    title: "board/web/on-device-ask.ts"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 質問

トップの一覧かチャットの候補で「AIで質問する」を押すと、そのコミュニティだけに質問する `/ask/<id>/` に移る。「まとめて質問する」は、×で絞った候補の上から4つまでに聞く `/ask/<id>,<id>/` に移る。4つは参照実装が同時に動かせる数（`MOST_ASKED`）。主催の管理画面とコミュニティのトップは、掲示板に載っているあいだ、このリンクを出す。ページと、聞ける相手を限った定義は、開いたときにその場で作る。[^app] 相手のコミュニティのエージェントも、訪問者のブラウザの中で、訪問者のAIを使って動く。[^runtime]

## だれが答えるか

| 質問 | 答えるもの |
| --- | --- |
| これからの回（日時、レベル、言語、持ち物、分野） | 掲示板。公開情報の写しだけで答え、コミュニティには聞かない |
| 過去の回と扱った話題、一般公開の議事録の要約、参加の状況（人数、発表の内容） | コミュニティのエージェント |
| 議事録の全文、公開していない要約、自分の申し込み | コミュニティのサイトだけ。ログインして見るか、そこのアシスタントに聞く |

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant C as 質問役
  participant A as ask_n
  participant G as コミュニティのエージェント
  participant P as 質問のページ
  V->>C: 過去の回では何を扱った？
  C->>P: prepare_question
  P-->>C: 相手と、そのまま送る依頼文
  C->>A: 依頼文
  A->>V: 聞いてよいか確認
  A->>G: 依頼文
  G->>G: get_event_facts（相手のサイトの隠れた枠）
  G-->>P: 答え（チャットの外を通る）
  G-->>A: 「渡した」とだけ
  C->>P: show_answers
  P-->>C: 日時、話題、人数
  P-->>V: 「〇〇からの答え」
```

## 答えの通り道

- 答えは `sly_data` という、会話とは別の通路で渡る。[^bridge]
- `ask_n` は相手ごとに1つあり、受け取った `event_details` を `details_<n>` という名前に変える。ほかのコミュニティの分は書き換えられない。[^receptor]
- 窓口は、ログインしていない人に見えるものだけを読む。一般公開の要約と、公開された発表の内容だけで、名前は入らない。[^bridge]
- ページは、今の質問への答えで、そのサイトのものかを確かめる。人が書いた要約と発表の内容は画面にそのまま出し、質問役のモデルには読ませない。[^ask]

## 知っておくこと

- カードの判定は[判定の規則](../rules/judgement.md)による。AIは要らない。持ち物を持っているかは、カードの中で訪問者が答える。[^ask]
- 質問役は申し込めない。カードと答えの下にある「申し込む」ボタンを案内する。[^agentic]
- 訪問者が質問するまで、AIは動かない。[^ask]
- コミュニティのサイトにチャットの画面があるかどうかは、この流れに関係しない。画面は主催が設定で外せる（`noChat`）。外したサイトは、チャットの場所に質問ページへのボタンを出す。定義と窓口は残るので、答えられる。
- Chrome内蔵モデルとオントロジー優先のローカルLLMでは、質問役、各 `ask_n`、相手のエージェントが[同じ規則](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md)から次の操作を推論する。宛先ごとに返事、拒否、失敗のいずれかを受け取ると、その相手への問い合わせは終わる。全件が終わってから結果を表示する。[^ondevice]
- モデルには質問の種類、話題、レベル、言語の欄を埋めてもらう。答え方の例を指示と一緒に渡す。質問の文にない話題は捨て、「初心者」などの語があればモデルの答えより優先する。[^ondevice]

[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^agentic]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^receptor]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^runtime]: [vendor/agentic/runtime/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md)
[^ondevice]: [board/web/on-device-ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-ask.ts)
