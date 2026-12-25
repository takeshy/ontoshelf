---
type: "Playbook"
title: "確認（テスト）"
description: "変更のあとに動かす確認の種類と、どのテストが何を守っているか。"
tags: [testing]
sources:
  - id: package
    resource: "https://github.com/takeshy/ontoshelf/blob/main/package.json"
    title: "package.json"
  - id: checkpackage
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/check-package.mjs"
    title: "scripts/check-package.mjs"
  - id: checksite
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/check-site.mjs"
    title: "scripts/check-site.mjs"
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
  - id: helpers
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/helpers.ts"
    title: "tests/helpers.ts"
  - id: vendor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md"
    title: "vendor/agentic/README.md"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 確認（テスト）

| 命令 | 内容 |
| --- | --- |
| `npm run check` | 型検査。英日の片方だけの文言もここで落ちる |
| `npm test` | `tests/*.test.ts` をNode.jsのテスト機能で動かす |
| `npm run check:local-llm` | 手元の8082番で動くllama-serverに日本語の10問を送り、検索条件、操作の引数、2つの会への問い合わせから表示までの手順を確認する。[実測結果](llm-trials.md) |
| `npm run check:package` | パッケージを作り、空のフォルダーに入れて動かす。公開はしない[^checkpackage] |
| `npm run build && npm run check:site -- <agentic-webの複製>` | 審査用チェックを5つのページ（トップ、質問ページ2つ、コミュニティ2つ）に同時にかける。モデルは代役で費用なし[^checksite] |

[^package] [^readme]

`npm test` は外部に通信しない。両方のサーバーをメモリの保存先でつなぎ、時刻もテストが決める。[^helpers]

## テストと守っているもの

| ファイル | 対象 |
| --- | --- |
| `site.test.ts` | コミュニティサーバー全体。[申し込み](../flows/apply.md)、[ログイン](../flows/sign-in.md)、[議事録](../flows/minutes.md)、権限、削除、デモ |
| `board.test.ts` | [掲載](../flows/listing.md)、取り下げ、相手のファイルの検証、内部ネットワークへの接続の拒否 |
| `search.test.ts` | [検索](../flows/search.md)、カタログ、質問と訪問のページ |
| `judge.test.ts` | [判定の規則](../rules/judgement.md) |
| `vocab.test.ts` | [語彙](../rules/vocabulary.md) |
| `store.test.ts` | [ストア](../data/store.md)と、録音フォルダー |
| `mail.test.ts` | [メール](../flows/mail.md) |
| `openai.test.ts` | 録音の切り分けと、下書き |
| `relay.test.ts` | [訪問](../flows/visit.md)でのAIの中継 |
| `on-device.test.ts`、`reading.test.ts` | 内蔵のモデルの代役 |
| `routing.test.ts` | [アシスタントの規則](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md)の例、規則変更による操作の切り替え、応答が一部だけのときの判断 |
| `local-llm.test.ts` | 開発環境だけの例外、送信先とキーの扱い、オントロジー優先とモデルによるツール選択、途中で切れた出力の扱い |
| `steady.test.ts` | AIへのつなぎ直し |
| `responses.test.ts` | OpenAIの新しい送り先への変換。参照実装の送受信の部分と組み合わせて確かめる |
| `chat.test.ts` | チャット枠の訳が、今のランタイムの文と合うか |
| `meeting-view.test.ts` | 会議の画面の並びと、チャットの表示 |
| `seed.test.ts` | デモのコミュニティ |

## 変えた場所ごとの目安

- `vendor/agentic/` を入れ替えた: `npm test` と `npm run check:site`[^vendor]
- `packages/ontogather/` の配布物や `scripts/build.mjs`: `npm run check:package`
- MediaPipeの版: `web/devices.ts` の番号とそろっていないとビルドが止まる。`check-package.mjs` にも同じ番号がある[^checkpackage]

[^package]: [package.json](https://github.com/takeshy/ontoshelf/blob/main/package.json)
[^checkpackage]: [scripts/check-package.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/check-package.mjs)
[^checksite]: [scripts/check-site.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/check-site.mjs)
[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
[^helpers]: [tests/helpers.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/helpers.ts)
[^vendor]: [vendor/agentic/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md)
