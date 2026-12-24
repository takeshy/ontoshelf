---
type: "Flow"
title: "比較"
description: "比較ページのエージェントが各集まりのエージェントに事実を聞き、規則で判定して並べるまで。"
tags: [flow, compare, agent]
sources:
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
  - id: compare
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/compare.ts"
    title: "board/web/compare.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: receptor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts"
    title: "shared/server/agentic.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: runtime
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md"
    title: "vendor/agentic/runtime/README.md"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-compare.ts"
    title: "board/web/on-device-compare.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-23T12:32:24Z" }
---

# 比較

比較は `/compare/<id>,<id>/` を開いたときにその場で作る。載っている集まりを3つまで。[^app] 相手の集まりのエージェントも、訪問者のブラウザの中で、訪問者のAIを使って動く。[^runtime]

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant C as 比較役
  participant A as ask_n
  participant G as 集まりのエージェント
  participant P as 比較ページ
  V->>C: 比べて
  C->>P: get_comparison
  P-->>C: 相手と、そのまま送る依頼文
  C->>A: 依頼文
  A->>V: 聞いてよいか確認
  A->>G: 依頼文
  G->>G: get_event_facts（相手のサイトの隠れた枠）
  G-->>P: 事実（チャットの外を通る）
  G-->>A: 「渡した」とだけ
  C->>P: judge_candidates
  P-->>C: 結果の状態
  P-->>V: 理由つきの表
```

## 事実の通り道

- 事実は `sly_data` という、会話とは別の通路で渡る。相手のモデルも比較役のモデルも、中身を文章にしない。[^bridge]
- `ask_n` は相手ごとに1つあり、受け取った事実を `facts_<n>` という名前に変える。ほかの集まりの分は書き換えられない。[^receptor]
- ページは `readFacts` で、相手のサイトの事実かどうかを確かめる。[^compare]
- 判定は[判定の規則](../rules/judgement.md)。並び順は、合う → 未確定 → 合わない。[^compare]

## 知っておくこと

- 開いた時点では、掲示板が持つ写しで判定した表を出す。「比べる」を押すと、相手に直接確かめる。[^compare]
- 1つの発言で、同じ相手には1回しか聞けない。だから `prepare_application` は、先に聞いていなければ掲示板の写しから回を選び、申し込みのための1回を残す。[^compare] [^agentic]
- 持ち物を持っているかは、表の中で訪問者が答える。
- 検索から来た人には自動で比べ始める。共有されたリンクから開いた人のAIは、本人が頼むまで使わない。[^compare]
- 内蔵のモデルでは、比較役も `ask_n` も相手のエージェントも、同じ代役が決まった順で動かす。[^ondevice]

[^app]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
[^compare]: [board/web/compare.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/compare.ts)
[^agentic]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^receptor]: [shared/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/agentic.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^runtime]: [vendor/agentic/runtime/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md)
[^ondevice]: [board/web/on-device-compare.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-compare.ts)
