---
type: "Flow"
title: "掲載（コミュニティ → 掲示板）"
description: "コミュニティのサイトが事実を公開し、掲示板が読んで載せるまで。載る条件、間隔、外れる条件。"
tags: [flow, listing, feed]
sources:
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts"
    title: "board/server/board.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: feed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts"
    title: "shared/feed.ts"
  - id: remote
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/remote.ts"
    title: "shared/server/remote.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/board.test.ts"
    title: "tests/board.test.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 掲載（コミュニティ → 掲示板）

掲示板に「登録する」APIはない。あるのは「このサイトを読んで」と頼むAPIだけで、載るかどうかは読んだファイルの中身で決まる。

```mermaid
sequenceDiagram
  participant O as 主催
  participant G as コミュニティサーバー
  participant B as 掲示板
  O->>G: 回を作る・変える
  G->>G: 変わったコミュニティとして記録
  G->>B: POST /open/sites（5秒以内）
  B->>G: GET /ontoshelf.json
  B->>B: 検証し、検索とカタログに入れる
  B-->>G: 載った、または理由
```

1. 回、申し込み、設定が変わると、コミュニティサーバーが印を付ける。5秒ごとの処理が掲示板に知らせる。失敗したら次の回にまた試す。[^service] [^start]
2. 掲示板は `/ontoshelf.json` を読み、形と発信元を確かめる。[^feed] [^remote]
3. `boards` に自分のアドレスがあれば載せる。なければ断り、載っていたなら外す。[^board]
4. 結果は、主催の管理ページに出る。

`POST /open/sites` は誰でも呼べる。`/run` のページから手で頼むときも同じAPIを使う。[^app]

## 読む頻度

- 知らせがあったとき。同じサイトは3秒に1回まで。
- 知らせがなくても10分ごとに、8サイトずつ並行で全部。[^board]

## 掲示板でのID

サイトが希望する `id` を使う。先に使われていれば、ホスト名から作る。[^board]

## 載らない回

終わった回と、題名がない、終了が開始より後でない、IDが重複している回は飛ばす。[^board]

## 外れるとき

| きっかけ | 動き |
| --- | --- |
| 主催が掲載をやめる、コミュニティを消す | `boards` が空になり、次に読んだときに外れる |
| 24時間続けて読めない | 検索から外れる。読めれば戻る |
| 運営が取り下げる | 運営が戻すまで読まない |

主なものにはテストがある。[^tests]

[^board]: [board/server/board.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^feed]: [shared/feed.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts)
[^remote]: [shared/server/remote.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/remote.ts)
[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^tests]: [tests/board.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/board.test.ts)
