---
type: "Data Model"
title: "保存するデータの種類"
description: "両サーバーが保存する記録の一覧と、申し込みまわりの項目の意味。"
tags: [data, records]
sources:
  - id: records
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/records.ts"
    title: "shared/server/records.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: auth
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/auth.ts"
    title: "shared/server/auth.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-23T12:32:24Z" }
---

# 保存するデータの種類

記録は「種類 + ID → JSON」で保存する。種類は `Kinds` にまとまっている。[^records] 保存先は[ストア](store.md)。

| 種類 | 持つサーバー | 内容 |
| --- | --- | --- |
| `session`、`ticket`、`login` | 両方 | [ログイン](../flows/sign-in.md)の状態 |
| `group` | 集まり | 集まり。主催、分野、言語、タイムゾーン、掲載の希望 |
| `removed` | 集まり | 消した集まりの跡 |
| `event` | 集まり | 回 |
| `application` | 集まり | 申し込み。IDは `<回>_<人>` |
| `minutes` | 集まり | 議事録。IDは回と同じ |
| `mail`、`mailDay` | 集まり | 送信待ちのメールと、1日の通数 |
| `file`、`filePart` | 集まり | 説明文の画像とファイル。中身はbase64で分けて持つ |
| `subjectRequest` | 集まり | 分野の追加の申請 |
| `notice` | 集まり | 主催へのお知らせ |
| `vocabulary` | 集まり | 掲示板から読んだ語彙 |
| `site` | 掲示板 | 載せているサイト |
| `subject` | 掲示板 | 運営が足した、または変えた分野 |
| `declined` | 掲示板 | 見送った申請 |

## 人のID

メールアドレスのSHA-256から作る。先頭24桁を使い、同じアドレスはどのサーバーでも同じIDになる。[^auth]

## 回と申し込みの関係

人の一覧の正本は `application`。回の側にも、同時に変えると困るものを持つ。[^records]

| `event` の項目 | 意味 |
| --- | --- |
| `registered` | 席を取っている人数。発表者、キャンセル待ち、席を取らないデモ参加者は数えない |
| `waiting` | キャンセル待ちの列。先頭が次の人 |
| `presenters` | 発表者の枠。定員とは別 |
| `invited` | 主催が指定した発表者のメールアドレス。主催だけに見える |
| `speakers` | 発表の内容を書いて申し込んだ発表者 |
| `removed` | 主催が取り消した申し込み。本人の画面で知らせるため。最新200件 |

発表者の空き枠は `presenters` から、`speakers` と `invited` を重複なしで数えた人数を引いたもの。[^events]

## 会員

主催と、その集まりのどれかの回に申し込んだ人。発表者も含み、キャンセル待ちだけの人は含まない。[^service] 会員が読めるものは[議事録](../flows/minutes.md)。

[^records]: [shared/server/records.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/records.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^auth]: [shared/server/auth.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/auth.ts)
