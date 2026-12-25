---
type: "Reference"
title: "質問1回のAIの費用"
description: "質問のページでコミュニティに聞いたときの、AIの呼び出し回数、トークン数、費用の実測。測り方と計算式も載せる。"
tags: [cost, tokens, measurement]
sources:
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/tree/01171b5/board/web"
    title: "board/web（測定したときの版）"
generated: { by: "claude-code/2.1.356", at: "2026-12-25T12:13:31Z" }
---

# 質問1回のAIの費用

安いモデル（Qwen3.8 Flash）で4つのコミュニティにまとめて質問すると、約4万トークンを使い、表示価格の計算で約0.004ドルになる。払うのは、自分のAIをつないだ訪問者。

## 測った結果

2026-12-25（日本時間）、コミット [`01171b5`](https://github.com/takeshy/ontoshelf/commit/01171b5) の版を手元で動かして測った。[^ask] それぞれ1回ずつの結果。

| 質問 | AIの呼び出し | 入力トークン | 出力トークン | 費用 |
| --- | ---: | ---: | ---: | ---: |
| 4つに質問（英語） | 20 | 37,058 | 2,495 | $0.00403 |
| 4つに質問（日本語） | 20 | 37,010 | 1,955 | $0.00388 |
| 1つに質問（英語） | 8 | 15,927 | 617 | $0.00161 |

## 測り方

- 質問は、質問のページに並ぶ最初の候補「過去の回では何を扱った？」。
- 相手は、デモのTypeScript Circle、Type Night、Morning Python、Jazz Keys。1つのときはTypeScript Circleだけ。
- モデルはOtari経由の `alibaba/qwen3.8-flash`。
- トークン数は、質問を押してから答えが出るまでの、AIの応答に付く `prompt_tokens` と `completion_tokens` の合計。質問したコミュニティのエージェントの分も含む。

## 計算

単価は、測定した日にOtariのモデル一覧が返した価格。100万トークンあたり、入力0.09ドル、出力0.28ドル。

```
英語で4つ: (37,058 × 0.09 + 2,495 × 0.28) ÷ 1,000,000 = 0.00403ドル
```

## 注意

- 費用は計算値で、請求の明細とは照合していない。
- 1回ずつの測定なので、質問、過去の回の数、モデルの答え方で変わる。
- 測定のあとに変えたコードでは、測り直していない。

[^ask]: [board/web（測定したときの版）](https://github.com/takeshy/ontoshelf/tree/01171b5/board/web)
