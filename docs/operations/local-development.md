---
type: "Playbook"
title: "手元で動かす"
description: "npm run dev での起動、架空の人物でのログイン、キーなしでエージェントを試す方法、Storybook。"
tags: [development]
sources:
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
  - id: demo
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/demo.mjs"
    title: "scripts/demo.mjs"
  - id: dev
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/dev.mjs"
    title: "scripts/dev.mjs"
  - id: devmodel
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/dev-model.mjs"
    title: "scripts/dev-model.mjs"
  - id: localllm
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/local-llm.ts"
    title: "shared/web/local-llm.ts"
  - id: storybook
    resource: "https://github.com/takeshy/ontoshelf/blob/main/.storybook/main.ts"
    title: ".storybook/main.ts"
  - id: seed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts"
    title: "packages/ontogather/server/seed.ts"
  - id: boardapp
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: package
    resource: "https://github.com/takeshy/ontoshelf/blob/main/package.json"
    title: "package.json"
generated: { by: "Codex", at: "2026-12-29T09:43:06Z" }
---

# 手元で動かす

Node.js 24以降が要る。[^package]

```sh
npm install
npm run dev
```

| アドレス | 内容 |
| --- | --- |
| http://localhost:3000 | 掲示板 |
| http://localhost:3010 | コミュニティサーバー。コミュニティを作るページ |
| http://127.0.0.1:3001 | TypeScript Circle |
| http://127.0.0.1:3002 | Type Night |

データはメモリの中だけで、止めると消える。2つのコミュニティが別のアドレスを持つのは、サイトごとにホストを分けるため（`GROUP_ORIGINS`）。[^demo]

`npm run dev` はブラウザ用のファイルを最初に一度だけ作る。`web/` や `shared/` を変えたら、起動し直すか `npm run build` を動かす。

## ログイン

架空の人物から選ぶ。

| 人物 | 役割 |
| --- | --- |
| Olivia Organizer | デモのコミュニティの主催[^seed] |
| Max Member | 申し込んだことがある人[^seed] |
| Nina Newcomer | まだ申し込んでいない人[^seed] |
| Opal Operator | 掲示板の運営。掲示板だけ[^boardapp] |

## キーなしでエージェントを試す

別の端末で `node scripts/dev-model.mjs` を動かし、「AIモデル設定」で「その他の提供元」を選び、接続先URLに `http://localhost:3999/v1` を入れる。キーとモデル名は何でもよい。決まった順に道具を呼ぶだけの代役で、言語モデルではない。[^devmodel]

## ローカルLLMで試す

OpenAI互換のAPIを持つサーバー（`llama-server` など）を手元で動かす。「AIモデル設定」で「その他の提供元」を選び、接続先URLを入れる。「一覧を更新」でモデルを選び、「保存して始める」を押す。[^readme] `npm run dev` では `NODE_ENV` が `development` になり、HTTPとキーなしの接続を使える。最初に入っている接続先は `http://127.0.0.1:8082/v1`。[^localllm]

実際のモデルが質問を正しく読むかは、`npm run check:local-llm` で確かめる（[確認](checks.md)）。測った結果は[LLMの試行錯誤](llm-trials.md)にある。

## 会議と議事録

既定では代わりの部屋になる。入れる人と時間の確認は本物。本物の会議や議事録を試すときは、`.env.example` を `.env` に写して埋める。[^dev] [^readme]

## 画面を1つずつ見る

`npm run storybook` で http://localhost:6007 に、全ページと部品が状態ごとに並ぶ。LiveKitにつないだ会議室の中と、AIとの会話はない。本物のスクリプトを使い、サーバーの答えだけを `stories/` のデータに替える。`web/` と `shared/` の変更は自動で作り直す。[^storybook] [^readme]

[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
[^demo]: [scripts/demo.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/demo.mjs)
[^dev]: [scripts/dev.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/dev.mjs)
[^devmodel]: [scripts/dev-model.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/dev-model.mjs)
[^localllm]: [shared/web/local-llm.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/local-llm.ts)
[^storybook]: [.storybook/main.ts](https://github.com/takeshy/ontoshelf/blob/main/.storybook/main.ts)
[^seed]: [packages/ontogather/server/seed.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts)
[^boardapp]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^package]: [package.json](https://github.com/takeshy/ontoshelf/blob/main/package.json)
