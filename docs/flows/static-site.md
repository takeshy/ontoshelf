---
type: "Flow"
title: "静的ファイルだけのコミュニティ"
description: "サーバーを持たず、GitHub Pagesなどに置いたファイルだけで掲示板に載り、AIの質問に答えるまで。"
tags: [static, github-pages, listing, agent]
sources:
  - id: static
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/static.ts"
    title: "packages/ontogather/server/static.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/static-bridge.ts"
    title: "packages/ontogather/web/static-bridge.ts"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 静的ファイルだけのコミュニティ

受付はGoogleフォームなど、開催はMeetやZoomで行い、サイトはファイルだけ、という主催のためのもの。`ontogather static` が、`gathering.json` から `site/` を作る。[^static]

1. 主催が `gathering.json` に、コミュニティの紹介と回を書く。回ごとに、申し込み先のURL（`apply_url`）、終わった回の話題と要約も書ける。知らない項目名や分野があれば、場所を示して止まる。
2. できたフォルダーを、GitHub Pagesなどの静的なホストに置く。
3. 掲示板に、一度だけサイトのアドレスを知らせる。あとは[ほかのサイトと同じ](listing.md)で、掲示板が `/ontoshelf.json` を読みに来る。
4. 掲示板の「申し込む」は、`apply_url` を別のタブで開く。
5. [質問](ask.md)には、訪問者のブラウザの中で、訪問者のAIを使って答える。答えの元は `/sessions.json`。日付の判断は読むときに行うので、回が終わってもファイルを作り直す必要はない。[^bridge]

## 決まり

- アドレスはホストの一番上でなければならない。エージェントの行き先と、事実の出どころを、ホストごとに確かめているため。GitHub Pagesでは `<名前>.github.io` のリポジトリか、独自ドメインを使う。`<名前>.github.io/<リポジトリ>/` には置けない。
- ほかのサイトから読めること（`Access-Control-Allow-Origin: *`）が要る。GitHub Pagesは標準で付ける。NetlifyとCloudflare Pages向けには `_headers` を入れる。
- 主催が自分で書いた `index.html` と `sessions/` のページは、上書きしない。
- 残席、キャンセル待ち、会議、議事録の作成、ログインはない。
- `sessions.json` の中身は、すべて公開される。

[^static]: [packages/ontogather/server/static.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/static.ts)
[^bridge]: [packages/ontogather/web/static-bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/static-bridge.ts)
