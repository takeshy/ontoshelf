---
type: "Flow"
title: "会議"
description: "会議に入れる人と時間、部屋の開け閉め、会議サーバーがないときの動き、画面でできること。"
tags: [flow, meeting, livekit]
sources:
  - id: meeting
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts"
    title: "packages/ontogather/server/meeting.ts"
  - id: meet
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/meet.ts"
    title: "packages/ontogather/web/meet.ts"
  - id: chat
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/chat.ts"
    title: "packages/ontogather/web/chat.ts"
  - id: arrange
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/arrange.ts"
    title: "packages/ontogather/web/arrange.ts"
  - id: float
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/float.ts"
    title: "packages/ontogather/web/float.ts"
  - id: devices
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/devices.ts"
    title: "packages/ontogather/web/devices.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-23T12:32:24Z" }
---

# 会議

会議に入れるのは主催と申し込んだ人だけで、開始から終了までのあいだだけ。確認はサーバーが `POST /api/events/<id>/meeting` で行い、通った人にだけLiveKitのトークンを渡す。[^meeting]

## 入れないとき

| `code` | 理由 |
| --- | --- |
| `sign_in` | 未ログイン |
| `not_applied` | 申し込んでいない |
| `waiting` | キャンセル待ち |
| `too_early`、`over` | 開催時間の外 |
| `no_meeting` | 会議の場所が決まっていない |

## 入れるとき

| `state` | 条件 | 画面 |
| --- | --- | --- |
| `open` | 会議サーバーが応答 | 会議に入る。[会議サーバー](../components/meeting-server.md)がない手元の環境では、代わりの部屋 |
| `preparing` | 会議サーバーが応答しない | 10秒ごとにやり直す |
| `elsewhere` | 会議サーバーがなく、主催がアドレスを登録済み | そのアドレスを出す |

会議サーバーがあれば、登録されたアドレスよりそちらを使う。[^meeting] [^meet]

## 部屋の一生

1. 最初の人が入るときに部屋を作り、音声だけの録音を始める。
2. 終了から10分は、中にいる人が続けられる。新しくは入れない。
3. 10分たつと部屋を閉じ、[議事録](minutes.md)の処理に移る。

開始の3分前から会議サーバーを確かめ、応答がなければ主催に知らせる。[^meeting]

## 画面

- 1画面に30人まで。小さい画面ではページに分かれ、見えない所で話した人が、いちばん長く黙っている人と入れ替わる。[^arrange]
- 画面共有。始めると自動で大きく出る。
- 背景のぼかしと差し替え。ブラウザの中で加工してから送る。[^devices]
- チャットとファイル（10MBまで）。ブラウザ間で送り、どこにも保存しない。議事録にも入らない。[^chat]
- 別のアプリの上に出る小窓。ChromeとEdgeでは参加者とボタン、ほかのブラウザでは映像1つ。[^float]

マイクとカメラは、最初は切れている。録音する会議では、入る前にそのことを示して同意を取る。[^meet]

[^meeting]: [packages/ontogather/server/meeting.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts)
[^meet]: [packages/ontogather/web/meet.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/meet.ts)
[^chat]: [packages/ontogather/web/chat.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/chat.ts)
[^arrange]: [packages/ontogather/web/arrange.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/arrange.ts)
[^float]: [packages/ontogather/web/float.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/float.ts)
[^devices]: [packages/ontogather/web/devices.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/devices.ts)
