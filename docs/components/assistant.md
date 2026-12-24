---
type: "Component"
title: "アシスタント（ブラウザ内のエージェント）"
description: "参照実装のランタイムを変えずに組み込み、訪問者のキーかChrome内蔵のモデルで動かす仕組み。"
tags: [agent, browser, ai]
sources:
  - id: assistant
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts"
    title: "shared/web/assistant.ts"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts"
    title: "shared/web/on-device.ts"
  - id: steps
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/steps.ts"
    title: "shared/web/steps.ts"
  - id: steady
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/steady.ts"
    title: "shared/web/steady.ts"
  - id: once
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts"
    title: "shared/web/once.ts"
  - id: partner
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts"
    title: "shared/web/partner-window.ts"
  - id: settings
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/ai-settings.ts"
    title: "shared/web/ai-settings.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: vendor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md"
    title: "vendor/agentic/README.md"
  - id: chatja
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/chat-ja.ts"
    title: "shared/web/chat-ja.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# アシスタント（ブラウザ内のエージェント）

エージェントの実行部分は、`vendor/agentic/runtime/` にある参照実装をそのまま使う。直したい点は `shared/web/` が外側から差し替える。更新は、フォルダーごと入れ替えて `npm test` と `npm run check:site` を通す。[^vendor]

## 載っているページ

掲示板のトップ（案内役）、質問のページ（質問役）、コミュニティのトップ（その会のアシスタント）の3種類。回のページにはなく、代わりに申し込みの操作がある。

サーバーはエージェントを動かさず、定義だけを公開する。`agent-manifest.json` と `<名前>.network.json` に、指示文、使える道具、聞いてよい相手を書く。[^agentic] 道具の一覧は[エージェントの操作](../interfaces/agent-actions.md)。

## 答えるAIの選び方

| つなぎ方 | 動き |
| --- | --- |
| 訪問者のキー | ブラウザから提供元へ直接送る。既定の接続先はOtari |
| このパソコンのAI | Chrome内蔵のGemini Nano。キー不要 |
| 掲示板でつないだAI | 掲示板の中でコミュニティを開いたとき。依頼だけを掲示板に渡す（[訪問](../flows/visit.md)） |

どこのキーか分からないものは、訪問者が選ぶまでどこにも送らない。[^settings]

## 内蔵のモデル

小さいモデルなので、答えを書かせない。発言をJSON Schemaの用紙に直させ、あとは決まった順にページの操作を呼び、決まった文で答える。モデルが分野を選ぶときも、語彙にあるIDの中からだけ。[^ondevice] [^steps] ランタイムのチャット関数をこの代役に差し替えるので、操作と規則は訪問者のキーのときと同じものが動く。[^assistant]

## 外側から足しているもの

- **確認の画面:** 取り消せない操作の前に、申し込みの内容を出して確かめる。[^assistant]
- **つなぎ直し:** 訪問者のキーで動かしていて、通信が切れたときと、提供元が混んでいるときに聞き直す。答えが揃うまでページは動かないので、二重に実行されない。[^steady]
- **二重送信の防止:** 送った発言をすぐ画面に出し、続けて押されたEnterを止める。[^once]
- **時間の延長:** 1つの発言には90秒の制限がある。相手の窓で訪問者がログインと確認をしているあいだは、その時計を止める。[^partner]
- **日本語:** チャット枠の英語を、外側から置き換える。[^chatja]

[^assistant]: [shared/web/assistant.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts)
[^ondevice]: [shared/web/on-device.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts)
[^steps]: [shared/web/steps.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/steps.ts)
[^steady]: [shared/web/steady.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/steady.ts)
[^once]: [shared/web/once.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/once.ts)
[^partner]: [shared/web/partner-window.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/partner-window.ts)
[^settings]: [shared/web/ai-settings.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/ai-settings.ts)
[^agentic]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^vendor]: [vendor/agentic/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md)
[^chatja]: [shared/web/chat-ja.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/chat-ja.ts)
