---
type: "Reference"
title: "設定（環境変数）"
description: "両サーバーの環境変数の一覧と、組み合わせの決まり。"
tags: [configuration, env]
sources:
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: store
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts"
    title: "shared/server/store.ts"
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/config.ts"
    title: "board/server/config.ts"
  - id: group
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts"
    title: "packages/ontogather/server/config.ts"
  - id: groupenv
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/env.example"
    title: "packages/ontogather/env.example"
  - id: cloudenv
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/app.env.example"
    title: "infra/cloud/app.env.example"
  - id: compose
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml"
    title: "infra/cloud/compose.yaml"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 設定（環境変数）

設定は起動時に環境変数から読み、決まりに合わなければ起動しない。ブラウザへは送らない。ひな形は、単独のコミュニティが `packages/ontogather/env.example`、公開環境が `infra/cloud/app.env.example`。[^groupenv] [^cloudenv]

## 両方のサーバー

| 変数 | 内容 |
| --- | --- |
| `ORIGIN` | 開くアドレス。手元以外では https が必須 |
| `PORT`、`HOST` | 待ち受ける場所。httpsのときの既定は `127.0.0.1` で、前にWebサーバーを置く前提 |
| `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` | httpsでは必須。リダイレクト先は `<ORIGIN>/auth/google` |
| `GOOGLE_CLOUD_PROJECT`、`FIRESTORE_DATABASE_ID` | 指定するとFirestoreに保存[^store] |
| `DATA_FILE` | SQLiteのファイル[^store] |
| `DEV_LOGIN` | 架空の人物でログイン。httpsでは起動しない |

決まりは `webConfig` にある。[^web]

## 掲示板

| 変数 | 内容 |
| --- | --- |
| `ADMIN_EMAILS` | 運営のメールアドレス。カンマ区切り |
| `HOSTED` | コミュニティを作れるサーバーのアドレス。`/run` と `/host` から案内する |
| `EXAMPLE` | トップで紹介する質問のページの例。IDをカンマ区切りで |

決まりは掲示板の `loadConfig` にある。[^board]

## コミュニティ

| 変数 | 内容 |
| --- | --- |
| `ORGANIZER_EMAIL` | サイトを作れる人。httpsで単独のとき必須 |
| `BOARD` | 載せてもらう掲示板。なければどこにも載らない |
| `MANY_GROUPS` | `true` で多数のコミュニティ |
| `GROUP_ORIGINS` | `id=アドレス` の一覧。手元用 |
| `LIVEKIT_URL`、`LIVEKIT_API_KEY`、`LIVEKIT_API_SECRET` | [会議サーバー](../components/meeting-server.md) |
| `RECORDINGS_DIR` か `RECORDING_BUCKET` | `LIVEKIT_URL` があるとき、どちらか必須。両方あればバケット |
| `RECORDING_DAYS` | フォルダーの録音を残す日数。既定30 |
| `OPENAI_API_KEY`、`OPENAI_MODEL` | [議事録](../flows/minutes.md)、コミュニティの下書き、新しい分野の別名の案。キーがあればモデルも必須。ないサーバーでは手で入力する |
| `RESEND_API_KEY`、`MAIL_FROM`、`MAIL_PER_DAY` | [メール](../flows/mail.md)。キーがあれば差出人も必須 |
| `DEMO_DATA` | `true` でデモのコミュニティを作る |
| `DEMO_LOGIN_KEY` | デモ用リンクの鍵。24文字以上。`MANY_GROUPS` のときだけ効く |

決まりはコミュニティの `loadConfig` にある。[^group]

## 公開環境での対応

`app.env` は両サーバー分を1つにまとめ、`compose.yaml` がそれぞれに必要な分だけ渡す。名前が変わるものは次のとおり。[^compose]

| `app.env` | 掲示板 | コミュニティ |
| --- | --- | --- |
| `BOARD_ORIGIN` | `ORIGIN` | `BOARD` |
| `GROUPS_ORIGIN` | `HOSTED` | `ORIGIN` |
| `DEMO_ORGANIZER_EMAIL` | | `ORGANIZER_EMAIL` |

[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^store]: [shared/server/store.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts)
[^board]: [board/server/config.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/config.ts)
[^group]: [packages/ontogather/server/config.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts)
[^groupenv]: [packages/ontogather/env.example](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/env.example)
[^cloudenv]: [infra/cloud/app.env.example](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/app.env.example)
[^compose]: [infra/cloud/compose.yaml](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml)
