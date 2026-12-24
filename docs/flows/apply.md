---
type: "Flow"
title: "申し込みと取り消し"
description: "申し込みの入口、サーバーでの判定と席の確保、キャンセル待ち、発表者、取り消しの決まり。"
tags: [flow, application, waiting-list, presenter]
sources:
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: group
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts"
    title: "packages/ontogather/web/group.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: window
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/apply-window.ts"
    title: "board/web/apply-window.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts"
    title: "tests/site.test.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 申し込みと取り消し

どこから始めても、本人がコミュニティのサイトでログインし、そこで確認する。最後に決めるのは常にコミュニティサーバーの `apply`。

## 入口

| 入口 | 経路 |
| --- | --- |
| 回のページのボタン | そのまま確認画面へ[^group] |
| コミュニティのアシスタント | `apply_to_event` → 確認画面[^group] |
| 掲示板の「申し込む」 | コミュニティ側の小窓を直接開く。AIは不要[^window] |

小窓では発表者としての申し込みや、ひとことの記入はできない。回のページから行う。相手のサイトに伝わるのは結果（申し込めた、キャンセル待ち、できなかった理由）だけ。[^bridge]

## サーバーでの処理

`POST /api/events/<id>/apply` は、1つの[取引](../data/store.md)の中で次を行う。[^events]

1. 回と、本人のこれまでの申し込みを読む。
2. [判定の規則](../rules/judgement.md)で確かめる。公開していない残席も本当の値で見る。
3. 確かに申し込めるなら、申し込みを書いて `registered` を1増やす。
4. 満席だけが妨げで、`wait` の指定があれば、列の最後に入れる。主催がキャンセル待ちを受け付けない回（`noWaiting`）では、満席として断る。すでに並んでいる人は残り、繰り上がる。
5. どちらでもなければ、理由を付けて409を返す。[^app]

## キャンセル待ち

席が空いた変更（取り消し、定員の増加、発表者への切り替え）と同じ取引の中で、先頭の人から順に席を渡す。回が終わるまで続く。[^events]

## 発表者

定員とは別の枠で、20人まで。[^events]

- 主催がメールアドレスで指定した人は、締め切り後も開始まで引き受けられる。
- 残りの枠は、締め切り前なら誰でも申し込める。どちらも発表の内容が必須。
- すでに席がある人が発表者になると、その席が空く。

## 取り消し

| 誰が | いつまで | メール |
| --- | --- | --- |
| 本人 | 開始まで。締め切り後もできる | なし |
| 主催 | 終了まで | 本人に知らせる |

本人が取り消しても、締め切りを過ぎていれば申し込み直せない。[^group] [^events]

## 結果が分からないとき

通信が途切れて結果が不明なら、「申し込めた」とも「失敗」とも言わず、回のページで確かめるよう案内する。確定する前に小窓を閉じたときは「送っていない」と言い切る。[^window] [^bridge]

## デモ参加者

デモ用リンクで入った人は、流れは同じで席を減らさない。デモ参加者が作ったコミュニティでは席を取る。[^events]

最後の1席、繰り上がりの順、発表者の枠にはテストがある。[^tests]

[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^group]: [packages/ontogather/web/group.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^window]: [board/web/apply-window.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/apply-window.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^tests]: [tests/site.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts)
