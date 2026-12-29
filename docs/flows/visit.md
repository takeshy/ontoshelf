---
type: "Flow"
title: "訪問（掲示板の中で開く）"
description: "コミュニティのサイトを掲示板の枠の中に表示し、掲示板でつないだAIをキーを渡さずに使わせる仕組み。"
tags: [flow, visit, iframe, relay]
sources:
  - id: visit
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/visit.ts"
    title: "board/web/visit.ts"
  - id: serve
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ai-for-sites.ts"
    title: "board/web/ai-for-sites.ts"
  - id: relay
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/relay.ts"
    title: "shared/web/relay.ts"
  - id: common
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts"
    title: "shared/web/common.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/relay.test.ts"
    title: "tests/relay.test.ts"
generated: { by: "Codex", at: "2026-12-29T11:01:03Z" }
---

# 訪問（掲示板の中で開く）

`/visit/<id>/` は、薄い帯の下にコミュニティの本物のサイトを `iframe` で表示する。[^visit] コミュニティごとにAIをつなぎ直さなくて済むようにするため。サイトが表示されるまでは、枠の後ろに「〇〇を開いています…」と出す。[^visit]

## 詳細から掲示板に戻る

「詳しく」で開いたページを閉じると、元の掲示板のスクロール位置と会話が残る。ブラウザの「進む」で詳細を開き直すときも、掲示板を読み込み直さない。[^visit]

詳細で再読み込みした場合は履歴から、ログインした場合は同じタブの一時保存から、検索条件を含む掲示板のアドレスを取り出す。戻り先は検索ページと質問ページに限る。ページを作り直したときは、選んだコミュニティのカードに移動する。会話の本文は保存しない。[^visit]

## AIの中継

1. 枠の中のページが、親の掲示板に「AIを使えるか」を `postMessage` で聞く。[^relay]
2. 掲示板は、つながっているAIの種類と、通信用の `MessagePort` を返す。[^visit]
3. 枠の中の依頼（発言と道具の一覧）だけがポートを通り、掲示板が提供元へ送る。答えだけが戻る。[^relay] [^serve]

掲示板は、受け取る内容を信用しない。[^serve]

- 最初の1回は訪問者に許可を求める。30分か40回を超えたら、もう一度聞く。内蔵のモデルは料金がかからないので聞かない。[^visit]
- 1つの依頼は512KBまで。
- 提供元とモデルは掲示板側の設定で決まり、コミュニティは選べない。

許可と上限、キーが渡らないことにはテストがある。[^tests]

## 枠に入れられる相手

コミュニティのページの `frame-ancestors` は、載っている掲示板だけ。載っていなければ、誰も枠に入れられない。[^app]

## 枠の中でのログイン

Googleのログイン画面は枠の中で動かない。そのため、ページ全体でコミュニティのログインへ移り、終わったら `/auth/board` を経て掲示板の同じ場所に戻る。[^common] [^app]

ブラウザが、別のドメインの枠にCookieを渡さないことがある。戻っても未ログインのままなら、コミュニティのサイトを新しいタブで開く案内を出す。[^common]

[^visit]: [board/web/visit.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/visit.ts)
[^serve]: [board/web/ai-for-sites.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ai-for-sites.ts)
[^relay]: [shared/web/relay.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/relay.ts)
[^common]: [shared/web/common.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/common.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^tests]: [tests/relay.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/relay.test.ts)
