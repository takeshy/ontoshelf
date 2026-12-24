---
type: "Rule"
title: "分野の語彙"
description: "分野を言語や表記によらず1つのIDにそろえるSKOS型の語彙。作り方、引き方、足し方。"
tags: [vocabulary, skos, wikidata]
sources:
  - id: vocab
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/vocab.ts"
    title: "shared/vocab.ts"
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/vocab/README.md"
    title: "shared/vocab/README.md"
  - id: import
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/import-wikidata.mjs"
    title: "scripts/import-wikidata.mjs"
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts"
    title: "board/server/board.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 分野の語彙

分野は文字列でなくIDで扱う。「TypeScript」も「タイプスクリプト」も同じIDになり、上位の分野を探すと下位の分野の回も見つかる。

## もとのデータ

| ファイル | 内容 |
| --- | --- |
| `subjects.tsv` | 手で書いた分類。2026-12-23時点で124分野、最上位は9つ |
| `wikidata.json` | ほかの言語での名前（CC0） |
| `subjects.json` | 上の2つから作ったもの。サーバーはこれを読む |

作り直すのは `npm run vocab:wikidata`。Wikidataも読み直すときは `-- --fetch` を付ける。細かい分野があるのは、デモで使う情報技術、語学、音楽だけ。[^readme] [^import]

## 引き方

`Subjects` クラスが受け持つ。[^vocab]

- 名前は、大文字小文字、全角半角、空白やハイフンの違いをならして比べる。
- 1つに決まれば `id` を返す。決まらなければ、近いものを最大12件か、最上位の分野を候補として返す。
- **語彙にないIDは決して返さない。** AIが分野を作り出せないようにするため。
- 統合や改名した分野は `replacedBy` をたどって今のIDになる。

## 足し方

1. 主催が、ない分野を、コミュニティを作る画面か管理ページから申請する。AIがあるサーバーでは、英語名、日本語名、別名、上位の分野の案（`proposal`）が付く。すでにほかの分野を指す別名は、案から外れる。
2. 申請は `/ontoshelf.json` の `wanted_subjects` に載り、掲示板が読む。
3. 掲示板の運営が `/admin` で足すか、見送る。案があればフォームに入る。英語名と、上位の分野が要る。画面にない言語の名前は、変えても残る。[^app]
4. 掲示板は全部の回の検索キーを作り直す。[^board]
5. コミュニティサーバーは、1時間ごとに `/vocab.json` を読んで取り込む。頼んだコミュニティの分野にも、1度だけ自動で入れる。[^service]

両サーバーとも、同梱の語彙の上に、足された分野を重ねて使う。掲示板に届かないときも、最後に読んだ語彙で動く。[^service]

[^vocab]: [shared/vocab.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/vocab.ts)
[^readme]: [shared/vocab/README.md](https://github.com/takeshy/ontoshelf/blob/main/shared/vocab/README.md)
[^import]: [scripts/import-wikidata.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/import-wikidata.mjs)
[^board]: [board/server/board.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
