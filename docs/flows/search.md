---
type: "Flow"
title: "検索と案内役"
description: "トップの検索、一覧、AIの案内役が使う検索の決まり。絞り込み、並び順、見つからないときの広げ方。"
tags: [flow, search]
sources:
  - id: search
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts"
    title: "board/server/search.ts"
  - id: top
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts"
    title: "board/web/top.ts"
  - id: pages
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/pages.ts"
    title: "board/server/pages.ts"
  - id: sample
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/sample.ts"
    title: "board/web/sample.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: reading
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/reading.ts"
    title: "board/web/reading.ts"
  - id: candidates
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/candidates.ts"
    title: "board/web/candidates.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/search.test.ts"
    title: "tests/search.test.ts"
generated: { by: "claude-code", at: "2026-12-28T03:18:44Z" }
---

# 検索と案内役

検索は1つ。トップの一覧（AIもJavaScriptも不要）も、案内役の `search_groups` も、同じ `search()` を通る。[^search]

## 絞り込み

| 条件 | 扱い |
| --- | --- |
| 分野 | 下位の分野の回も含む |
| 言語、形式 | 一致するものだけ |
| レベル | 登録がない回は残し、判定で「未確定」にする |
| 時期 | 開始時刻で見る。始まった回は出さない |

次の回がないコミュニティは、分野と言語だけで探したときに、最後に出る。時期、レベル、形式は回の条件なので、それらを付けると出ない。

過去の回は探せない。何を扱ったかは、コミュニティのエージェントに聞く。

結果は1つのコミュニティにつき1回だけ。案内役にも、トップの一覧にも12件まで返す。案内役のモデルが読むのは最初の5件。[^search]

## 並び順

締め切り前 → 希望のレベルを挙げたときは、レベルが登録済み → 早い順。残席は、掲示板が知らないので使わない。[^search]

## 結果の状態

| 状態 | 意味 |
| --- | --- |
| `found` | 見つかった。4件以上なら、下位の分野を `choices` で示す |
| `widened` | その分野になかったので、上位の分野で見つけた。元の分野は `widenedFrom` |
| `choose_subject` | 言葉が1つの分野に決まらない。`choices` から選ぶ |
| `none` | 上位まで広げてもない |

トップの一覧では、分野で見つからないときに、コミュニティの名前と回の題名も探す。[^search]

## 一致した理由

トップで検索すると、各行に一致した条件（「✓ 分野: TypeScript」「✓ 言語: 英語」）を出す。`widened` のときは✓を付けず「近い分野」と書く。名前や題名で見つけた行には付けない。検索していない一覧にも付けない。希望が分からないため。[^pages]

検索していないトップには、代わりに判定の見本を1つ置く。架空の回と訪問者を、本物と同じ[規則](../rules/judgement.md)でブラウザが判定し、結果、条件、図へのリンクを出す。AIは要らない。[^sample]

## 検索キー

回とコミュニティのそれぞれに「言語 × 分野（上位も含む）」のキーを先に作っておき、検索はその一致を見る。だから、語彙が変わると全部作り直す。[^search] 絞り込み、広げ方、件数にはテストがある。[^tests]

## 案内役の動き

1. 訪問者の言葉から条件を分け、`search_groups` を呼ぶ。分野は訪問者の言葉のまま渡し、IDに直すのは語彙。[^agentic]
2. 答えの下に、AIが何を書いたかに関係なく、ページが候補ごとに「詳しく」と「申し込む」のボタンを置く。[^candidates]
3. 「AIで質問する」を押すと、そのコミュニティの[質問](ask.md)ページに移る。候補は×で外せ、残した上から4つまでは「まとめて質問する」で一度に聞ける。条件は `sessionStorage` で引き継ぐ。トップの一覧からも同じように移れ、検索した分野と言語、表示中の回を引き継ぐ。検索していなければ、前の条件を消す。[^top]

内蔵のモデルを使うときは、発言を条件の用紙に直し、読み取った条件を画面に出す。訪問者はそこを直して探し直せる。[^reading]

[^search]: [board/server/search.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts)
[^top]: [board/web/top.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts)
[^pages]: [board/server/pages.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/pages.ts)
[^sample]: [board/web/sample.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/sample.ts)
[^agentic]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^reading]: [board/web/reading.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/reading.ts)
[^candidates]: [board/web/candidates.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/candidates.ts)
[^tests]: [tests/search.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/search.test.ts)
