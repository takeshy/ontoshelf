---
type: "Component"
title: "ストア（保存先）"
description: "メモリ、SQLiteの1ファイル、Firestoreの3つを同じ操作で使う保存の層と、その取引の約束。"
tags: [data, store, sqlite, firestore]
sources:
  - id: store
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts"
    title: "shared/server/store.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/store.test.ts"
    title: "tests/store.test.ts"
  - id: groupcfg
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts"
    title: "packages/ontogather/server/config.ts"
  - id: boardcfg
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/config.ts"
    title: "board/server/config.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# ストア（保存先）

どのコードも `Store` インターフェースだけを使い、保存先は設定で決まる。[^store]

| 保存先 | 選ばれる条件 | 特徴 |
| --- | --- | --- |
| `FirestoreStore` | `GOOGLE_CLOUD_PROJECT` がある | 掲示板とコミュニティで1つのデータベースを共用できる |
| `MemoryStore` | `DATA_FILE=:memory:` | 止めると消える。手元の作業とテスト用 |
| `FileStore` | 上のどちらでもない | SQLiteの1ファイル。全体をメモリにも持つ |

ファイルの既定の名前は、掲示板が `board.db`、コミュニティが `ontogather.db`。[^boardcfg] [^groupcfg] Firestoreのコレクション名は `board_` と `om_` で始まる。

## 取引の約束

- 先に全部読み、そのあとで書く。`MemoryStore` は、書いたあとに読むとエラーにする。
- 読んだものが途中で変わっていれば、関数を最初からやり直す。だから取引の中でメール送信などの副作用を起こしてはいけない。
- `take` は、読むのと消すのを1つの操作で行う。ログインのチケットを一度しか使えなくするため。

最後の1席を2人が取れないことは、この取引で守っている。[^store] [^tests]

## 運用上の注意

- `FileStore` はファイルを排他で開く。2つ目のサーバーは起動時に止まる。
- 変更はディスクに書けてから有効になる。
- バックアップはサーバーを止め、`-wal` ファイルがあれば一緒に写す。
- `list` は全件か、1つの項目の一致で絞るだけ。`FirestoreStore` でも並べ替えはアプリ側で行う。

[^store]: [shared/server/store.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts)
[^tests]: [tests/store.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/store.test.ts)
[^groupcfg]: [packages/ontogather/server/config.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts)
[^boardcfg]: [board/server/config.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/config.ts)
