---
type: "Interface"
title: "コミュニティサーバーのHTTP"
description: "コミュニティサーバーの経路の一覧。公開ファイル、参加者のAPI、主催の管理API、ほかのサイト向けの窓口。"
tags: [http, api, group]
sources:
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts"
    title: "packages/ontogather/server/agentic.ts"
  - id: files
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/files.ts"
    title: "packages/ontogather/server/files.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# コミュニティサーバーのHTTP

多数のコミュニティを動かすときは、下の経路がコミュニティごとのサブドメインにある。`ORIGIN` 自身にあるのは、作成ページ `/new`、`POST /api/groups`、`POST /api/suggest`、`POST /api/draft`（AIの下書き）、`POST /api/name-subject`（新しい分野の案）、ログイン、デモ用リンク、`GET /api/me`、`GET /api/subjects`、マニュアル。[^app]

## 誰でも読めるもの

| 経路 | 内容 |
| --- | --- |
| `/`、`/events/<回>` | コミュニティと回のページ。回のページにはschema.orgの `Event` も入る |
| `/manual`、`/manual/host` | 参加する人、開く人のマニュアル |
| `/ontoshelf.json` | [掲示板向けの公開ファイル](../data/event-facts.md) |
| `/agent-manifest.json`、`/study_group.network.json` | アシスタントの定義 |
| `/api/facts` | 回の事実。`event_id`、`topic`、`past`。一度に5件、過去の回は20件まで |
| `/api/events/<回>/people` | 発表と、公開されている参加者 |
| `/api/me` | 本人の申し込み状況。未ログインなら `user: null` |
| `/files/<id>/<名前>` | 説明文の画像とファイル |

## ログインが要るもの

| 経路 | 内容 |
| --- | --- |
| `GET /api/events/<回>/minutes` | [議事録](../flows/minutes.md)。要約が公開なら、未ログインでも要約だけ読める |
| `POST /api/events/<回>/apply` | [申し込み](../flows/apply.md)。`wait`、`comment`、`presenter`、`talk`、`shown` |
| `POST /api/events/<回>/cancel` | 取り消し |
| `POST /api/events/<回>/meeting` | [会議](../flows/meeting.md)に入る |

POSTの3つは、合わせて1分に30回まで。会議の画面は `/meet/<回>`。[^app]

## 主催だけのもの

画面は `/manage`。APIは `/api/manage` で始まり、GETで管理ページの全データを返す。[^app]

| `POST /api/manage/…` | 内容 |
| --- | --- |
| `group`、`delete` | コミュニティの設定、削除 |
| `suggest`、`name-subject` | 説明文から分野を探す。新しい分野の案を出す（AIを使うコミュニティだけ） |
| `events`、`events/<回>` | 回の作成、変更 |
| `events/<回>/delete` | 回の削除 |
| `events/<回>/dismiss` | 申し込みの取り消し |
| `events/<回>/minutes`、`/confirm` | 議事録の下書き、確定 |
| `events/<回>/summarize` | 書いた文から要約を作る。保存はしない |
| `files?name=` | ファイルを置く。本文は中身そのもの[^files] |
| `suggest`、`subject-requests` | 分野の提案、追加の申請 |

## ほかのサイト向けの窓口

`/bridge/action-bridge.html` を、掲示板が隠れた枠か小窓で開く。呼べるのは、載っている掲示板だけ。載っていなければ、呼べる相手はいない。[^agentic] [^app] 使える操作は[エージェントの操作](agent-actions.md)。

## 運用向け

`/healthz` は動いているか、`/tls-check?domain=` はそのホストのコミュニティがあるかを答える。後者は、Caddyが証明書を取ってよいかを決めるのに使う。[^web]

[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^agentic]: [packages/ontogather/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts)
[^files]: [packages/ontogather/server/files.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/files.ts)
