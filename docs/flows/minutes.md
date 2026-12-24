---
type: "Flow"
title: "議事録"
description: "録音から下書きを作り、主催が確定し、扱った話題が事実になるまで。読める人の範囲。"
tags: [flow, minutes, openai, recording]
sources:
  - id: meeting
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts"
    title: "packages/ontogather/server/meeting.ts"
  - id: openai
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/openai.ts"
    title: "packages/ontogather/server/openai.ts"
  - id: ogg
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/ogg.ts"
    title: "packages/ontogather/server/ogg.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts"
    title: "tests/site.test.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 議事録

AIが作るのは下書きまで。主催が確定したものだけが読まれ、確定した話題だけが事実になる。

## 録音から下書きまで

終了の10分後から、1分ごとの処理が進める。[^meeting]

1. 部屋を閉じ、録音の保存が終わるのを待つ。
2. OGGを約5分ごとに、音を復号せずに切り分ける。[^ogg]
3. 1つずつ文字に起こす。話した人は区別されず、時刻は切り分けた部分の始まりだけ。[^openai]
4. 全体から要約と話題を作る。モデルは `OPENAI_MODEL`。[^openai]
5. 話題を[語彙](../rules/vocabulary.md)のIDに当てる。決まらない言葉は、主催が選ぶ。[^openai]
6. 下書きとして保存し、主催に知らせる。

要約だけ失敗したときは、文字起こしを残す。録音の保存に失敗した、キーがない、文字起こしに失敗した、のどれかなら `minutesError` を記録し、自動ではやり直さない。誰も入らず録音が1つもない回では、何も起きない。主催は手で書ける。[^meeting]

主催が先に下書きを書いていれば、録音の分はその後ろに足す。確定済みなら何もしない。[^meeting]

処理の対象は、終わってから1日以内の回。それより長くサーバーが止まっていた回の下書きは作られない。[^meeting]

## 確定

- 下書きは主催だけに見える。
- 確定すると、選んだ話題が回の `covered_topics` になる。コミュニティのサイトとそのエージェントが答えるための事実で、掲示板には送らない。
- 下書きに戻すと、話題も外れる。[^events]

## 読める人

| | 会員 | ほかの人 |
| --- | --- | --- |
| 要約 | 読める | 主催が公開したときだけ |
| 全文、話題の引用 | 読める | 読めない |

会員の範囲は[保存するデータ](../data/records.md)。[^app]

## 残るもの

録音は30日で消え、議事録は残る（[会議サーバー](../components/meeting-server.md)）。OpenAIへの要約の依頼は `store: false` で送る。[^openai]

下書き、確定、公開の各段階にはテストがある。[^tests]

[^meeting]: [packages/ontogather/server/meeting.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts)
[^openai]: [packages/ontogather/server/openai.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/openai.ts)
[^ogg]: [packages/ontogather/server/ogg.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/ogg.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^tests]: [tests/site.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts)
