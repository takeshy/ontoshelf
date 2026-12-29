---
type: "Rule"
title: "判定の規則"
description: "申し込めるか、条件に合うかをonto-tsで決める規則。「合う・合わない・未確定」の3つの結果と、その根拠の出し方。"
tags: [rules, onto-ts]
sources:
  - id: rules
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/rules/session.md"
    title: "shared/rules/session.md"
  - id: judge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts"
    title: "shared/judge.ts"
  - id: facts
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts"
    title: "shared/facts.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/judge.test.ts"
    title: "tests/judge.test.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: words
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/judgement.ts"
    title: "shared/web/judgement.ts"
  - id: diagram
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/diagram.ts"
    title: "shared/diagram.ts"
generated: { by: "claude-code", at: "2026-12-28T03:16:35Z" }
---

# 判定の規則

合うかどうかを決めるのは、AIでも画面のコードでもなく、`shared/rules/session.md` に書いた規則。[^rules] `shared/judge.ts` がそれを読み、訪問者の条件と回の事実を当てはめる。[^judge] 同じ規則を、コミュニティのサーバー、コミュニティの画面、掲示板の画面が使う。

## 規則を変える

規則の本体は `session.md` のJSON-LD。コードに写しはなく、このファイルを変えると判定が変わり、差分にもそのまま出る。手で書いても、onto-ts Studio（`npx onto-ts-studio`）で開いて保存してもよい。

```sh
npx onto-ts test shared/rules/session.md --coverage
```

同じファイルに、事実と期待する結果の組がテストとして入っている。`npm test` もこれを確かめる。訪問者の希望の言語とレベル、持っている物は、規則ではなく事実として渡す（`WantedLanguage`、`WantedLevel`、`OwnedItem`）。分野だけは上位・下位をたどるため規則の中に書き、`SubjectFits` の `programming` を `judge.ts` が訪問者ごとに入れ替える。挙げなかった条件は外す。[^rules]

登録できるレベルは、`session.md` の `Level` に3つ列挙してある（`owl:oneOf`）。それ以外の値を事実に書くと、`onto-ts test` が誤りにする。画面とサーバーは `types.ts` の `LEVELS` を使い、両者がずれると `npm test` が失敗する。[^rules]

ブラウザ用のファイルとnpmのパッケージには、ビルドのときに規則を埋め込む。変えたあとは `npm run build` が要る。

## 3つの結果

| 値 | 画面の言葉 | 意味 |
| --- | --- | --- |
| `entailed` | 合う | 事実から確かに言える |
| `refuted` | 合わない | 事実から確かに否定できる |
| `unknown` | 未確定 | 登録されていない事実がある |

「未確定」を「合う」として見せない。[^words] 足りない事実は `missing` に入るので、画面はそれを訪問者に聞ける。[^judge]

## 判定の根拠を図で見る

掲示板の質問ページでは、候補カードの「判定の根拠を図で見る」を押す。持ち物の質問に答えたり、コミュニティから残席の回答が届いたりしたら、更新後のカードから新しい図を開ける。各回の申し込み欄では、一般枠について、残席・締め切り・申し込み済みかどうかを確認できる。図の上には、同じ判定時点での一般枠・キャンセル待ち・発表者枠の可否と理由を並べる。キャンセル待ちを受け付けない回や発表者枠を設けていない回では、該当する行を省く。

図を使う画面では、`withDiagram` を指定し、表示中の判定に使ったスナップショットを保持する。図を開いた時点で `snapshotToMermaid` と Pele がブラウザ内で図を作る。申し込みの図では、残席と締め切りは対象の回の判定を使う。未確定の条件については、条件ごとに `missingFacts` で足りない事実を調べる。[^judge] [^words]

図の上には結論を文で出す（`conclusion`）。未ログインで未確定のときは、席と締め切りが確かめ済みであることを先に書き、ログインのボタンを並べる。「未確定」だけでは、申し込めないと読まれるため。[^judge] [^words]

| 図の色 | 意味 |
| --- | --- |
| 緑 | 成立 |
| 黄 | 未確定 |
| 赤 | 不成立 |
| 灰 | 規則の部品。それ自体の判定はない |

凡例は図の上に出す。onto-tsが色を付けるのは判定の対象だけなので、申し込みの図では、対象の回の判定（残席、締め切り、受付条件）の色を `diagram.ts` が足す。[^diagram]

Mermaid と SVG はその時点の判定図。Markdown は共通の規則とテストを収めた `session.md` で、訪問者の回答は含まない。

## 条件

| キー | 満たす条件 | 使う判定 |
| --- | --- | --- |
| `seats` | 残席が1以上。残席を公開しない回では、満席でない。掲示板では、残席を知らないうちは条件に入れない（`onBoard`） | 両方 |
| `deadline` | 締め切りを過ぎていない | 両方 |
| `duplicate` | まだ申し込んでいない | 申し込めるか |
| `subject` | 希望の分野か、その下位の分野 | 条件に合うか |
| `language` | 希望の言語で開かれる | 条件に合うか |
| `level` | 希望のレベルが対象に入る | 条件に合うか |
| `requires` | 持ち物を全部持っている | 条件に合うか |
| `schedule` | 予定と重ならない | 条件に合うか |

- `judgeApplication` の一般枠は最初の3つで判定する。キャンセル待ちと発表者枠の条件は下記を参照。
- `judgeMatch`（条件に合うか）は、`seats`、`deadline`、`requires` と、訪問者が挙げた条件。挙げなかった条件は規則に入れない。[^judge]

## 閉じる一覧と閉じない一覧

onto-tsは、書かれていないことを「偽」とせず「不明」とみなす。そのため、一覧を「これで全部」と閉じるかどうかで結果が変わる。

- **閉じる:** 言語、レベル、持ち物。登録があれば完全な一覧とみなすので、入っていない言語は「合わない」になり、持ち物が `[]` なら「合う」になる。
- **閉じない:** 分野。登録された分野と違っても「合わない」とは言えず「未確定」になる。[^judge] [^tests]

残席、締め切り、予定の重なりの計算はonto-tsの外（`compute`）で行い、結果だけを渡す。[^facts]

## 申し込み方法ごとの判定

`judgeApplication` は1回の推論で3通りの結果を返す。募集ページとコミュニティのアシスタントはこの判定を使う。[^judge]

| 申し込み方法 | 規則 | 申し込める条件 |
| --- | --- | --- |
| 一般枠 | `AcceptedApplication` | 締め切りを過ぎておらず、空席があり、未申し込み |
| キャンセル待ち | `WaitlistApplication` | 締め切りを過ぎておらず、満席で、主催がキャンセル待ちを受け付けていて、未申し込み |
| 発表者枠 | `PresenterApplication` | 開始前で、まだ発表者ではなく、主催から指名されているか、締め切りを過ぎていない公募枠に空きがある |

一般枠やキャンセル待ちから発表者に切り替えることもできる。指名された人は一般の締め切り後も開始前まで申し込める。

未ログインでもキャンセル待ちを受け付けている回では、`onlyFull` を使ってログインを案内する。サーバーは[申し込み](../flows/apply.md)の取引内で最新の情報を使って判定し、選んだ枠の結果が `entailed` のときだけ登録する。[^events]

[^rules]: [shared/rules/session.md](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/session.md)
[^judge]: [shared/judge.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts)
[^facts]: [shared/facts.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts)
[^tests]: [tests/judge.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/judge.test.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^diagram]: [shared/diagram.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/diagram.ts)
[^words]: [shared/web/judgement.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/judgement.ts)
