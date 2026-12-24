---
type: "Service"
title: "掲示板サーバー"
description: "コミュニティのサイトを読んで載せ、検索、コミュニティへの質問、公開カタログ、語彙を提供するサーバー（board/）。"
tags: [board, server]
sources:
  - id: index
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts"
    title: "board/server/index.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts"
    title: "board/server/board.ts"
  - id: catalog
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts"
    title: "board/server/catalog.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 掲示板サーバー

掲示板は、コミュニティのサイトが公開した事実の「読み手」。申し込みは受けず、会員も議事録も持たない。[^app]

## 状態

保存するのは、載せているサイト（`site`）、運営が足した分野（`subject`）、見送った分野の申請（`declined`）と、ログイン関係だけ。各サイトから読んだコミュニティの分野と言語、これからの回はメモリにあり、起動のたびに全サイトを読み直して作る。[^board] [^index]

そのため、起動直後は検索結果が空になり、読み終えたサイトから順に現れる。

## 構成

| ファイル | 役割 |
| --- | --- |
| `server/index.ts` | 起動。1分ごとに `refresh` を呼ぶ |
| `server/app.ts` | 経路の振り分け、運営の操作（[HTTP](../interfaces/board-http.md)） |
| `server/board.ts` | サイトの読み取りと掲載の判断（[掲載](../flows/listing.md)） |
| `server/search.ts` | [検索](../flows/search.md)と、トップの一覧 |
| `server/catalog.ts` | `llms.txt`、`/vocab/`、`/catalog/` のファイル |
| `server/agentic.ts` | 案内役と質問役の指示文（[操作](../interfaces/agent-actions.md)） |
| `server/pages.ts`、`lp.ts` | HTML。`lp.ts` は参加する人と開く人への説明ページ |
| `web/top.ts`、`ask.ts`、`pick.ts`、`visit.ts` | トップ、[質問](../flows/ask.md)、[訪問](../flows/visit.md)の画面 |
| `web/on-device-*.ts`、`reading.ts` | 内蔵のモデルで答えるときの代わり |
| `web/ai-for-sites.ts` | 開いたコミュニティにAIを使わせる側 |

## カタログ

AIのキーもログインもなしに、外部のエージェントがリンクをたどるだけで回にたどり着けるようにしたファイル群。`/llms.txt` → `/vocab/<分野>.json` → `/catalog/<言語>/<分野>.json` の順に進む。[^catalog]

- 1つのファイルに50件まで。続きは `next` のリンク。終わっていない回が入る。
- 過去の回と、扱った話題（`covered_topics`）は含めない。
- サイトを読んだときと回が終わったときに、関係する一覧だけを書き直す。

## 運営の操作

`ADMIN_EMAILS` の人だけが `/admin` を開ける。サイトの取り下げと再掲載、分野の申請の確認、分野の追加と変更ができる。取り下げは、運営が戻すまで続く。[^board] [^app]

[^index]: [board/server/index.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts)
[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^board]: [board/server/board.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts)
[^catalog]: [board/server/catalog.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts)
