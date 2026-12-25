---
type: "Service"
title: "コミュニティサーバー"
description: "コミュニティのサイト、申し込み、会議、議事録、メールを受け持つサーバー（packages/ontogather）。1つのコミュニティでも、多数でも動く。"
tags: [group, server, npm]
sources:
  - id: cli
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/cli.ts"
    title: "packages/ontogather/server/cli.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: seed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts"
    title: "packages/ontogather/server/seed.ts"
  - id: files
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/files.ts"
    title: "packages/ontogather/server/files.ts"
  - id: markdown
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/markdown.ts"
    title: "packages/ontogather/server/markdown.ts"
  - id: package
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/package.json"
    title: "packages/ontogather/package.json"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# コミュニティサーバー

コミュニティの正本を持つサーバー。npmパッケージ `ontogather` として公開していて（2026-12-25に0.1.0）、`npx ontogather` で単独でも動く。[^package]

## 2つの動かし方

| | 1つのコミュニティ | 多数のコミュニティ（`MANY_GROUPS=true`） |
| --- | --- | --- |
| アドレス | `ORIGIN` そのもの | `<id>.<ORIGINのホスト>` |
| 作れる人 | `ORGANIZER_EMAIL` の人だけ | ログインした人なら誰でも。1人3つまで |
| ログイン | そのサイトで | `ORIGIN` で行い、チケットで渡す（[ログイン](../flows/sign-in.md)） |

どのコミュニティへの要求かは `Host` ヘッダーで決まる。[^app] [^service]

## 命令

- `ontogather demo`: 架空のコミュニティで試す。何も残らない
- `ontogather init`: `.env` のひな形を書く
- `ontogather`: `.env` の設定で動かす
- `ontogather static`: `gathering.json` から、[静的ファイルだけのサイト](../flows/static-site.md)を書き出す
- `ontogather livekit`: [会議サーバー](meeting-server.md)のフォルダーを、新しいキーつきで書き出す

`init` と `livekit` は、既にあるファイルを上書きしない。`static` は、`gathering.json` がなければ見本を書いて止まる。[^cli]

## 構成

| ファイル | 役割 |
| --- | --- |
| `server/start.ts` | 起動と定期処理[^start] |
| `server/app.ts` | 経路の振り分け（[HTTP](../interfaces/group-http.md)） |
| `server/service.ts` | コミュニティ、語彙、掲示板への知らせ、公開する事実 |
| `server/events.ts` | 回、[申し込み](../flows/apply.md)、議事録の保存 |
| `server/meeting.ts` | [会議](../flows/meeting.md)と録音 |
| `server/openai.ts`、`ogg.ts` | [議事録](../flows/minutes.md)の下書き |
| `server/mail.ts` | [メール](../flows/mail.md) |
| `server/files.ts`、`markdown.ts` | 説明文の画像、ファイル、Markdown |
| `server/seed.ts`、`demo-texts.ts` | デモのコミュニティ |
| `web/group.ts`、`manage.ts`、`meet.ts` | コミュニティのページ、管理、会議の画面 |
| `web/bridge.ts` | 掲示板からの依頼を受ける窓口 |

## 説明文とファイル

説明はMarkdown（GFM）。生のHTMLは文字として表示され、`javascript:` などのリンクは外れる。[^markdown] ファイルは1つ5MBまで、1つのコミュニティで60個・合計50MBまで（デモ参加者のコミュニティは10MB）。画像かどうかは名前でなく中身で決め、画像以外は保存だけできる。どの説明からも使われなくなったファイルは、1日たったあと、次に説明を保存したときに消える。[^files]

## 削除

主催は回もコミュニティも消せる。コミュニティを消すと、アドレスと主催のIDと日時だけを `removed` に残す。掲示板に外してもらうためと、ほかの人に同じアドレスを使わせないため。消す途中で止まっても、次の起動で続きを消す。[^service]

## デモ

`DEMO_DATA=true` で6つの架空のコミュニティと、いつでも会議に入れる「Open Room」ができる（単独のサーバーでは最初の1つだけ）。1時間ごとに足りない回を足す。主催が消した回は戻さない。[^seed]

[^cli]: [packages/ontogather/server/cli.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/cli.ts)
[^start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^seed]: [packages/ontogather/server/seed.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts)
[^files]: [packages/ontogather/server/files.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/files.ts)
[^markdown]: [packages/ontogather/server/markdown.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/markdown.ts)
[^package]: [packages/ontogather/package.json](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/package.json)
