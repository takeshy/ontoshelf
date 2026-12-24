---
type: "Decision"
title: "設計で決めていること"
description: "実装を読むだけでは理由が分かりにくい決めごとと、その根拠。"
tags: [decisions]
sources:
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
  - id: store
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts"
    title: "shared/server/store.ts"
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts"
    title: "board/server/board.ts"
  - id: seed
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts"
    title: "packages/ontogather/server/seed.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: vendor
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md"
    title: "vendor/agentic/README.md"
  - id: build
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs"
    title: "scripts/build.mjs"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 設計で決めていること

| 決めたこと | 理由・結果 |
| --- | --- |
| 過去の回は掲示板に送らない | 開くたびに増え続けるため。これからの回はほぼ一定の数で済む。何を扱ったかは、コミュニティのエージェントに聞く[^readme] |
| 掲示板は写しだけを持つ | 正本はコミュニティのサイト。掲示板の残席は最後に読んだ時点のもので、参加の状況への質問と申し込みのときはコミュニティのサイトで確かめる[^readme] |
| 主催のAIはサーバーのキーで動かす | 下書き、書き起こし、要約の費用は、サーバーを動かす人が持つ。だからAIも会議室も使わない開き方（`basic`）を残し、下書きは1人1日20回、全体で300回までにする。訪問者のAIは、これまでどおり訪問者のもの |
| 新しい分野は運営が確かめる | 語彙はすべてのコミュニティで共有し、間違った別名が1つあると全員の検索に響く |
| 載せるかは相手のサイトが決める | 誰が登録を頼んでも、サイトの `boards` にこの掲示板がなければ載せない[^board] |
| 1日答えないサイトは検索から外す | 答えれば自動で戻る。運営の取り下げは自動では戻らない[^board] |
| 定員か締め切りが未登録なら受け付けない | 申し込めるのは、規則で確かに開いていると言えるときだけ[^events] |
| 取り消しは開始まで。締め切り後もできる | 空いた席はその場で、待っている先頭の人に渡る[^events] |
| サーバーは1台ずつ | 状態をメモリに持つ。SQLiteのファイルも1つのサーバーしか開けない[^readme] [^store] |
| 参照実装を変更しない | 直しは外側から差し替える。更新はフォルダーごと入れ替える[^vendor] |
| パッケージのサーバーはJavaScript1本に束ねる | Node.jsは `node_modules` の中のTypeScriptを動かさない[^build] |
| 掲示板のサーバーはTypeScriptのまま動かす | Node.js 24以降が前提 |
| コミュニティが消えても、アドレスは元の主催だけが使える | 古いリンクが、別の人のコミュニティに着くのを防ぐ[^readme] |
| デモ参加者は、ほかの人のコミュニティで席を取らない | 試すたびに満席になってしまうため[^events] |
| デモの回は動いているサイトにも足す | 1時間ごとに確かめ、すでにある回の日時は変えない[^seed] [^start] |

関連: [信頼の境界](trust-boundaries.md)、[判定の規則](judgement.md)、[ストア](../data/store.md)

[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
[^store]: [shared/server/store.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts)
[^board]: [board/server/board.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts)
[^seed]: [packages/ontogather/server/seed.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/seed.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^vendor]: [vendor/agentic/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/README.md)
[^build]: [scripts/build.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs)
