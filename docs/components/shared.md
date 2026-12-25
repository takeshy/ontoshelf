---
type: "Library"
title: "共通部品（shared/）"
description: "掲示板とコミュニティの両方に組み込む部品。事実の型、判定、語彙、保存、ログイン、HTTPの土台、画面の土台。"
tags: [shared, library]
sources:
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: http
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/http.ts"
    title: "shared/server/http.ts"
  - id: lang
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/lang.ts"
    title: "shared/lang.ts"
  - id: tone
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/tone.ts"
    title: "shared/tone.ts"
  - id: common
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts"
    title: "shared/web/common.ts"
  - id: build
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs"
    title: "scripts/build.mjs"
  - id: manual
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/manual.ts"
    title: "shared/server/manual.ts"
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 共通部品（shared/）

2つのサーバーは互いのコードを読み込まず、共有するものは `shared/` に置く。サーバー用とブラウザ用で場所を分けている。

| 場所 | 動く所 | 内容 |
| --- | --- | --- |
| `shared/*.ts` | 両方 | [事実の型と検証](../data/event-facts.md)、[判定](../rules/judgement.md)、[操作の選び方](assistant.md)、[語彙](../rules/vocabulary.md)、公開ファイルの形、言語、時刻、色 |
| `shared/server/` | サーバー | HTTPの土台、[ログイン](../flows/sign-in.md)、[保存](../data/store.md)、外部サイトの読み取り、エージェントのファイル生成、ページの枠、使い方のマニュアル |
| `shared/web/` | ブラウザ | [アシスタント](assistant.md)の組み込み、AI設定、内蔵のモデル、ローカルLLM、フォーム、スタイル |
| `shared/rules/` | データ | 規則とそのテスト。`session.md` は[判定](../rules/judgement.md)、`assistant.md` は[アシスタント](assistant.md)が次に使う操作 |
| `shared/vocab/` | データ | 分野の語彙 |

## WebServer

`shared/server/web.ts` の抽象クラス。両方の `App` がこれを継ぐ。[^web]

- `Host` からサイトを決め、なければ404。
- GET以外は、`Origin` がそのサイト自身でなければ403。`/open/` だけは例外で、Cookieを読まない。
- `?lang=` を受けてCookieに覚え、その指定を外したアドレスへ移す。
- 接続元のアドレスごとに、1分あたりの回数を制限する。
- `/runtime/` と `/assets/` を `dist/` から返す。
- `/healthz` と `/tls-check` に答える。

## 言語

文言は英日を必ず対で書く（`say`、`HttpError`、`Words`）。片方がないと型検査で落ちる。既定は英語。[^lang] [^http] [^readme]

## 色

コミュニティの色はIDから計算し、7色のどれかになる。保存していないので、どのサイトでも同じ色が出る。[^tone]

## 画面

使い方のマニュアル（`/manual`、`/manual/host`）は `manual.ts` に1つだけあり、掲示板とどのコミュニティのサイトでも開ける。[^manual] フレームワークは使わない。サーバーがHTMLを作り、ブラウザは `el()` で要素を足す。文字列は常に文字として入り、HTMLにならない。[^common] esbuildがページごとに束ね、`vendor/agentic/runtime` はそのまま写す。[^build]

[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^http]: [shared/server/http.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/http.ts)
[^lang]: [shared/lang.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/lang.ts)
[^tone]: [shared/tone.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/tone.ts)
[^common]: [shared/web/common.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts)
[^build]: [scripts/build.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs)
[^manual]: [shared/server/manual.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/manual.ts)
[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
