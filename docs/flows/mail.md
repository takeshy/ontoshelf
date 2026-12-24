---
type: "Flow"
title: "メール"
description: "申し込みや回の変更を知らせるメール。送るきっかけ、確実に届けるための保存、上限。"
tags: [flow, mail, resend]
sources:
  - id: mail
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts"
    title: "packages/ontogather/server/mail.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/mail.test.ts"
    title: "tests/mail.test.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# メール

`RESEND_API_KEY` を設定したサーバーだけがメールを送る。設定がなければ、申し込んだ人のアドレスも申し込みに残さない。[^events] [^tests]

## 送るきっかけ

| 種類 | きっかけ | 相手 |
| --- | --- | --- |
| `applied` | 申し込みが確定 | 本人 |
| `presenting` | 発表者として確定 | 本人 |
| `moved_up` | キャンセル待ちから繰り上がり | 本人 |
| `cancelled` | 主催が取り消し | 本人 |
| `invited` | 主催が発表者に指定 | 指定された人 |
| `changed` | 日時の変更 | 申し込んだ全員（キャンセル待ちも） |
| `deleted` | 終わっていない回か、そのコミュニティの削除 | 申し込んだ全員（キャンセル待ちも） |

キャンセル待ちに入ったときと、開始前のお知らせは送らない。文面は固定で、主催が書いた文は入らない。入るのはコミュニティと回の名前だけ。言語は申し込んだときのもの。[^mail]

## 送り方

メールは一度ストアに置き、15秒ごとの処理が送る。[^start] 確定、発表者、繰り上がり、取り消しのメールは、申し込みの変更と同じ取引で書くので、片方だけが残ることはない。[^events] 同じ鍵（`Idempotency-Key`）で送るため、再送しても二重に届かない。[^mail]

## 上限と失敗

- 1日の合計は `MAIL_PER_DAY`（既定100通）。
- 1人あたり1日20通。発表者の指定は、1つのコミュニティで1日20通。
- 一時的な失敗は、間隔を倍にしながら8回まで試す。
- 提供元の上限や鍵の誤りでは、全体を1分か30分止める。
- 作ってから3日か、回の終了の早い方を過ぎたら、送らずに捨てる。[^mail]

## 送らない相手

デモ参加者のアドレスは記録しない。デモ参加者が作ったコミュニティは、発表者の指定メールを送らない。[^events] [^app]

[^mail]: [packages/ontogather/server/mail.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^tests]: [tests/mail.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/mail.test.ts)
