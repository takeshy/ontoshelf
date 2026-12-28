---
type: "Data Model"
title: "回の事実（EventFacts）"
description: "サイト間とエージェント間を渡る、1回のコミュニティの型の決まったデータ。日時、定員、分野など。"
tags: [data, facts, feed]
sources:
  - id: types
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/types.ts"
    title: "shared/types.ts"
  - id: facts
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts"
    title: "shared/facts.ts"
  - id: feed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts"
    title: "shared/feed.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 回の事実（EventFacts）

サイトの外へ出る回の情報は、すべてこの形になる。登録されていない値は、空の値にせず項目ごと省く。省かれた項目を使う規則は「未確定」になる。[^types]

## 項目

| 項目 | 内容 |
| --- | --- |
| `event_id` | 回のID。必須。英小文字、数字、ハイフンで64文字まで |
| `title` | 題名。80文字まで |
| `cover_url` | 任意のアイキャッチ画像の絶対URL。回のページと同じオリジンの `/files/` または `/assets/covers/` の公開画像に限る |
| `starts_at`、`ends_at`、`deadline` | ISO 8601。時差の指定が必須 |
| `capacity`、`registered` | 定員と申込数。コミュニティのサイトだけが持ち、掲示板には渡さない |
| `apply_url` | 申し込み先のURL。サイト自身が申し込みを受けないときだけ |
| `no_waiting` | キャンセル待ちを受け付けない回だけにある |
| `full` | 満席かどうか。主催が残席を公開しない回だけにあり、上の2つの代わりになる |
| `level` | `beginner`、`intermediate`、`advanced` の一覧 |
| `requires` | 持ち物。`[]` は「何も要らない」と主催が答えたこと |
| `subjects` | 分野のID（[語彙](../rules/vocabulary.md)） |
| `languages` | BCP 47のコード |
| `format` | `talk`、`hands-on`、`reading`、`co-working`、`discussion` |
| `covered_topics` | 主催が確定した「扱った話題」だけ |
| `source` | その回のページ |

分野と言語には、コミュニティそのものに付けたものも足される。[^service]

## 受け取る側の検証

`readFacts` は、知っている項目を正しい型のときだけ残す。

- 相手のサイトを指定して読むとき、`source` がそのサイトのものでなければ、全体を捨てる。
- 一覧に1つでも不正な値があれば、その一覧ごと「不明」にする。1つだけ落とすと、完全な一覧だと偽ることになるため。[^facts]

## 公開の範囲

主催は回ごとに、残席（`capacity` と `registered`）と、扱った話題を公開しないことを選べる。残席を公開しない回でも、満席かどうか（`full`）だけは伝わる。コミュニティの画面が申し込みとキャンセル待ちのどちらを出すかを決めるため。どちらの場合も、残席の3項目は掲示板には渡さない（`withoutSeats`）。申し込みのたびに変わるので、数が増えると掲示板の読み直しが追いつかない。サーバーは、公開の範囲によらず本当の値で判定する。[^service]

## 公開ファイル `/ontoshelf.json`

コミュニティのサイトが掲示板のために出すファイル。形は `Feed`。[^feed]

| 項目 | 内容 |
| --- | --- |
| `ontoshelf` | 形式の版。`1` |
| `id`、`name` | 希望する短い名前と、コミュニティの名前 |
| `boards` | 載せてよい掲示板。空ならどこにも載らない |
| `subjects`、`languages` | コミュニティそのものの分野と言語。次の回がないときも、これで探せる |
| `wanted_subjects` | 語彙に足してほしい分野。20件まで |
| `sessions` | 回の事実。終わっていない回だけを近い順に、500件まで |

使われ方は[掲載](../flows/listing.md)。

[^types]: [shared/types.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/types.ts)
[^facts]: [shared/facts.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts)
[^feed]: [shared/feed.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/feed.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
