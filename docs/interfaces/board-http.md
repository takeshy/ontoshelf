---
type: "Interface"
title: "掲示板のHTTP"
description: "掲示板サーバーの経路の一覧。誰でも読めるファイル、画面、API、運営の操作。"
tags: [http, api, board]
sources:
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: search
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts"
    title: "board/server/search.ts"
  - id: catalog
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts"
    title: "board/server/catalog.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 掲示板のHTTP

## 誰でも読めるファイル

ログイン不要で、CORSは `*`。[^app] [^catalog]

| 経路 | 内容 |
| --- | --- |
| `/llms.txt` | 外部のエージェントの入口 |
| `/vocab.json` | 語彙の全体。コミュニティサーバーも読む |
| `/vocab/<分野>.json` | 1つの分野と、上位、下位、カタログへのリンク |
| `/catalog/<言語>/<分野>[/<ページ>].json` | 終わっていない回 |
| `/agent-manifest.json`、`/ontoshelf_guide.network.json` | 案内役の定義 |
| `/ask/<id>/agent-manifest.json`、`…/ontoshelf_ask.network.json` | そのコミュニティの質問役の定義 |

それぞれの場所に `links.json` と `agent-mcp.json` もある。公開のMCPサーバーはなく、`agent-mcp.json` はそのことを示す。

## 画面

| 経路 | 内容 |
| --- | --- |
| `/?q=&in=` | トップ。[検索](../flows/search.md)と案内役 |
| `/ask/<id>/` | [質問](../flows/ask.md)。以前の `/compare/…` と、複数のIDが並ぶ `/ask/…` は、先頭の1つへ転送する |
| `/visit/<id>/?at=` | [訪問](../flows/visit.md) |
| `/join`、`/host` | 参加する人、開く人への紹介 |
| `/manual`、`/manual/host` | 参加する人、開く人のマニュアル |
| `/run` | コミュニティを開く方法。サイトを読ませるフォーム |
| `/admin` | 運営専用 |

## API

| 経路 | 内容 | 1分あたり |
| --- | --- | --- |
| `GET /api/search` | `subject`、`language`、`level`、`format`、`from`、`to`、`lang`[^search] | 60 |
| `GET /api/sessions?id=` | 掲示板が持つ、そのコミュニティのこれからの回 | |
| `GET /api/visit?id=` | 枠で開くための情報 | |
| `GET /api/subjects` | 画面用の語彙 | |
| `GET /api/me` | ログイン中の人 | |
| `POST /open/sites` | `{"site": "https://…"}` を読ませる（[掲載](../flows/listing.md)） | 120 |
| `GET /api/admin` | 載っているサイトと、分野の申請 | |
| `POST /api/admin/sites`、`/subjects`、`/decline` | 取り下げ、分野の保存、見送り | |

トップの検索（`/?q=`）も同じ60回の枠に入る。ログイン関係は[ログイン](../flows/sign-in.md)、`/healthz` と `/tls-check` は[共通部品](../components/shared.md)にある。

## エラー

APIは `{"error": 文, "code": 種類}` を返す。文は表示の言語。`/open/` は日本語の `ja` も一緒に返す。画面への要求ならHTMLのページになる。[^web]

[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^search]: [board/server/search.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts)
[^catalog]: [board/server/catalog.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/catalog.ts)
