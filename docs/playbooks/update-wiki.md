---
type: "Playbook"
title: "このwikiの更新のしかた"
description: "docs/ のOKFバンドルを、人とエージェントが直すときの決まり。ページの形、出典、索引、記録、点検。"
tags: [wiki, okf, maintenance]
sources:
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# このwikiの更新のしかた

`docs/` は、[Open Knowledge Format](https://cloud.google.com/blog/products/data-analytics/introducing-okf-v0-3) 0.3の形式で書いたwiki。正本はコードで、wikiはその要約。食い違ったらコードが正しい。使い方の入口はREADMEで、[^readme] ここには仕組みと理由を書く。

## 読むとき

[索引](../index.md)から始め、必要なページだけを開く。全体像は[システム概要](../overview.md)、コードを変える前は[実装ポイント](../system/implementation.md)と[変更の当たりどころ](../system/change-guide.md)。

## コードを変えたとき

1. 変えたファイルのパスで `docs/` を検索する。`sources` に載せているページが、直す候補になる。
2. 本文を直す。意味が変わったときは `generated` を、自分の名前と今の時刻にする。誤字やリンクの直しでは変えない。
3. ページを足す、消す、`description` を変えるときは、そのフォルダーの `index.md` も直す。
4. [記録](../log.md)に、日付の新しい順で1行足す。

## ページの形

- 1ページに1つの対象。最初の段落に結論を書く。
- frontmatterには `type`、`title`、`description`、`tags`、`sources`、`generated` を書く。`type` は既にある語から選ぶ。
- コードから分かることには脚注を付ける。脚注の名前は `sources` の `id` と同じにする。
- `sources` の `resource` は、GitHubのURLにする。バンドルの外を相対パスで指さない。
- ページ間のリンクは相対パスで書く。`/` で始まるリンクもOKFでは使えるが、GitHubの画面では切れる。
- コードを見れば足りる一覧（関数の引数など）は写さない。
- 用語はREADME.ja.mdに合わせる。コミュニティ、回、主催、運営、掲示板。

## 人が確かめたとき

内容をコードと照らして確かめた人は、`verified` に足す。`generated.at` より後のものだけが、今の内容の確認として数えられる。

```yaml
verified:
  - { by: "human:<名前>", at: "2027-01-10T09:00:00Z" }
```

`verified` がないページは、未確認。

## 点検

- `index.md` と `log.md` 以外の全ページに、`type` がある。
- どのページも、索引からたどれる。
- ページ間のリンクと、`sources` のファイルがある。
- 脚注と `sources` の `id` が、過不足なく合う。

[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
