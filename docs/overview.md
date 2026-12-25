---
type: "System"
title: "システム概要"
description: "OntoShelf全体の構成。コミュニティサーバーと掲示板サーバーの役割分担、データの流れ、エージェントが動く場所。"
resource: "https://ontoshelf.com"
tags: [overview, architecture]
sources:
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
  - id: group-start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: board-index
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts"
    title: "board/server/index.ts"
  - id: feed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts"
    title: "shared/feed.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: compose
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml"
    title: "infra/cloud/compose.yaml"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# システム概要

OntoShelfは、コミュニティごとに独立したサイトとエージェントを持たせ、掲示板がそれらを探す、質問する、申し込むまでつなぐシステム。中央に会員や議事録を集めない。掲示板が持つのは、各サイトが公開した「コミュニティの分野と言語」と「これからの回の事実」の写しだけ。過去の回はコミュニティが持つ。[^readme]

## 2つのサーバー

| | [コミュニティサーバー](components/group-server.md) | [掲示板](components/board.md) |
| --- | --- | --- |
| 場所 | `packages/ontogather`（npmパッケージ） | `board` |
| 動かす人 | 主催が自分で、または運営が複数のコミュニティをまとめて | 運営 |
| 正本として持つもの | コミュニティ、回、申し込み、議事録、ログイン | 載せているサイトの一覧、分野の語彙への追加分 |
| 写しとして持つもの | 掲示板の語彙 | 各サイトの、これからの回の事実（メモリの中だけ） |

両方に組み込む部品は[共通部品](components/shared.md)の `shared/` にある。会議は別の[会議サーバー](components/meeting-server.md)（LiveKit）が受け持つ。

```mermaid
flowchart LR
  subgraph browser["訪問者のブラウザ"]
    page["ページ"]
    agent["エージェント<br/>(vendor/agentic)"]
    page --- agent
  end
  ai["AIの提供元"]
  board["掲示板"]
  group["コミュニティサーバー"]
  livekit["LiveKit + 録音"]
  openai["OpenAI"]
  agent -- "訪問者のキー" --> ai
  page -- "検索・質問" --> board
  page -- "申し込み・議事録" --> group
  page -- "会議" --> livekit
  board -- "/ontoshelf.json を読む" --> group
  group -- "変わったと知らせる" --> board
  group -- "部屋・録音" --> livekit
  group -- "議事録の下書き" --> openai
```

コードの層と依存の向きは[アーキテクチャ](system/architecture.md)にある。

## 押さえておくこと

- **エージェントはサーバーで動かない。** 訪問者のブラウザで、訪問者のAIのキー、Chrome内蔵のモデル、訪問者が指定したローカルLLMのどれかを使って動く。キーはどのサーバーにも届かない。詳しくは[アシスタント](components/assistant.md)。[^readme]
- **判定はAIがしない。** 合うか、申し込めるかは、[判定の規則](rules/judgement.md)がonto-tsで決める。エージェントは結果を伝えるだけ。[^agentic]
- **サイト間を渡るのは型の決まった事実だけ。** 形は[回の事実](data/event-facts.md)にある。会員、議事録、主催の説明文は渡らない。[^feed]
- **それぞれ1台で動かす。** 読んだ内容、回数制限、処理中の印をプロセスのメモリに持つため、複数台に増やせない。[^readme]

## 定期的に動く処理

| サーバー | 間隔 | 処理 |
| --- | --- | --- |
| コミュニティ | 5秒 | 変わったコミュニティを掲示板に知らせる（[掲載](flows/listing.md)） |
| コミュニティ | 15秒 | 待っているメールを送る（[メール](flows/mail.md)） |
| コミュニティ | 1分 | 会議サーバーの確認、部屋を閉じる、議事録の下書き（[議事録](flows/minutes.md)） |
| コミュニティ | 1時間 | 掲示板の語彙を読む。デモの回を足す |
| 掲示板 | 1分 | 終わった回をカタログから外す |
| 掲示板 | 10分 | 載せている全サイトを読み直す |

コミュニティ側の間隔は起動処理で決まり、[^group-start] 掲示板側は1分ごとの呼び出しの中で10分たったかを見る。[^board-index]

## 主な流れ

1. 主催が回を作る → [掲載](flows/listing.md)
2. 訪問者が探す → [検索](flows/search.md)
3. 選んで質問する → [質問](flows/ask.md)
4. コミュニティのサイトを開く → [訪問](flows/visit.md)
5. 申し込む → [申し込み](flows/apply.md)
6. 会議に入る → [会議](flows/meeting.md)
7. 記録が残る → [議事録](flows/minutes.md)

公開環境 https://ontoshelf.com は、1台のVMで掲示板、コミュニティ、Caddyの3つのコンテナを動かしている。[^compose] 手順は[配備](operations/deploy.md)。

[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
[^group-start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^board-index]: [board/server/index.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts)
[^feed]: [shared/feed.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts)
[^agentic]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^compose]: [infra/cloud/compose.yaml](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml)
