---
type: "Service"
title: "勉強会サーバー"
description: "勉強会のサイト、申し込み、会議、議事録、メールを受け持つサーバー（packages/ontoshelf）。1つの勉強会でも、多数でも動く。"
tags: [group, server, npm]
sources:
  - id: cli
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/cli.ts"
    title: "packages/ontoshelf/server/cli.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/start.ts"
    title: "packages/ontoshelf/server/start.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/app.ts"
    title: "packages/ontoshelf/server/app.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/service.ts"
    title: "packages/ontoshelf/server/service.ts"
  - id: seed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/seed.ts"
    title: "packages/ontoshelf/server/seed.ts"
  - id: files
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/files.ts"
    title: "packages/ontoshelf/server/files.ts"
  - id: markdown
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/markdown.ts"
    title: "packages/ontoshelf/server/markdown.ts"
  - id: package
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/package.json"
    title: "packages/ontoshelf/package.json"
generated: { by: "claude-code/2.1.357", at: "2026-12-23T12:32:24Z" }
---

# 勉強会サーバー

勉強会の正本を持つサーバー。npmパッケージ `ontoshelf` として配る前提の作りで、`npx ontoshelf` で単独でも動く。`package.json` は今 `private: true`。[^package]

## 2つの動かし方

| | 1つの勉強会 | 多数の勉強会（`MANY_GROUPS=true`） |
| --- | --- | --- |
| アドレス | `ORIGIN` そのもの | `<id>.<ORIGINのホスト>` |
| 作れる人 | `ORGANIZER_EMAIL` の人だけ | ログインした人なら誰でも。1人3つまで |
| ログイン | そのサイトで | `ORIGIN` で行い、チケットで渡す（[ログイン](../flows/sign-in.md)） |

どの勉強会への要求かは `Host` ヘッダーで決まる。[^app] [^service]

## 命令

- `ontoshelf demo`: 架空の勉強会で試す。何も残らない
- `ontoshelf init`: `.env` のひな形を書く
- `ontoshelf`: `.env` の設定で動かす
- `ontoshelf livekit`: [会議サーバー](meeting-server.md)のフォルダーを、新しいキーつきで書き出す

`init` と `livekit` は、既にあるファイルを上書きしない。[^cli]

## 構成

| ファイル | 役割 |
| --- | --- |
| `server/start.ts` | 起動と定期処理[^start] |
| `server/app.ts` | 経路の振り分け（[HTTP](../interfaces/group-http.md)） |
| `server/service.ts` | 勉強会、語彙、掲示板への知らせ、公開する事実 |
| `server/events.ts` | 回、[申し込み](../flows/apply.md)、議事録の保存 |
| `server/meeting.ts` | [会議](../flows/meeting.md)と録音 |
| `server/openai.ts`、`ogg.ts` | [議事録](../flows/minutes.md)の下書き |
| `server/mail.ts` | [メール](../flows/mail.md) |
| `server/files.ts`、`markdown.ts` | 説明文の画像、ファイル、Markdown |
| `server/seed.ts`、`demo-texts.ts` | デモの勉強会 |
| `web/group.ts`、`manage.ts`、`meet.ts` | 勉強会のページ、管理、会議の画面 |
| `web/bridge.ts` | 掲示板からの依頼を受ける窓口 |

## 説明文とファイル

説明はMarkdown（GFM）。生のHTMLは文字として表示され、`javascript:` などのリンクは外れる。[^markdown] ファイルは1つ5MBまで、1つの勉強会で60個・合計50MBまで（デモ参加者の勉強会は10MB）。画像かどうかは名前でなく中身で決め、画像以外は保存だけできる。どの説明からも使われなくなったファイルは、1日たったあと、次に説明を保存したときに消える。[^files]

## 削除

主催は回も勉強会も消せる。勉強会を消すと、アドレスと主催のIDと日時だけを `removed` に残す。掲示板に外してもらうためと、ほかの人に同じアドレスを使わせないため。消す途中で止まっても、次の起動で続きを消す。[^service]

## デモ

`DEMO_DATA=true` で6つの架空の勉強会と、いつでも会議に入れる「Open Room」ができる（単独のサーバーでは最初の1つだけ）。1時間ごとに足りない回を足す。主催が消した回は戻さない。[^seed]

[^cli]: [packages/ontoshelf/server/cli.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/cli.ts)
[^start]: [packages/ontoshelf/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/start.ts)
[^app]: [packages/ontoshelf/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/app.ts)
[^service]: [packages/ontoshelf/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/service.ts)
[^seed]: [packages/ontoshelf/server/seed.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/seed.ts)
[^files]: [packages/ontoshelf/server/files.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/files.ts)
[^markdown]: [packages/ontoshelf/server/markdown.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/markdown.ts)
[^package]: [packages/ontoshelf/package.json](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/package.json)
