---
type: "Playbook"
title: "変更の当たりどころ"
description: "回の事実、エージェントの操作、保存する記録、画面、設定を足すときに、直すファイルと確かめ方。"
tags: [change-guide, extension]
sources:
  - id: types
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/types.ts"
    title: "shared/types.ts"
  - id: facts
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts"
    title: "shared/facts.ts"
  - id: records
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/records.ts"
    title: "shared/server/records.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: gpages
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/pages.ts"
    title: "packages/ontogather/server/pages.ts"
  - id: manage
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/manage.ts"
    title: "packages/ontogather/web/manage.ts"
  - id: rules
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/rules/session.md"
    title: "shared/rules/session.md"
  - id: judge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts"
    title: "shared/judge.ts"
  - id: judgement
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/judgement.ts"
    title: "shared/web/judgement.ts"
  - id: search
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts"
    title: "board/server/search.ts"
  - id: top
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts"
    title: "board/web/top.ts"
  - id: gagentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts"
    title: "packages/ontogather/server/agentic.ts"
  - id: bagentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: group
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts"
    title: "packages/ontogather/web/group.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/on-device-group.ts"
    title: "packages/ontogather/web/on-device-group.ts"
  - id: assistantrules
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md"
    title: "shared/rules/assistant.md"
  - id: routing
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts"
    title: "shared/routing.ts"
  - id: build
    resource: "https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs"
    title: "scripts/build.mjs"
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: gconfig
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts"
    title: "packages/ontogather/server/config.ts"
  - id: compose
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml"
    title: "infra/cloud/compose.yaml"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# 変更の当たりどころ

足したいものごとに、直す場所を並べる。どの場合も最後に `npm run check` と `npm test` を動かし、[wikiも直す](../playbooks/update-wiki.md)。壊しやすい点は[実装ポイント](implementation.md)にある。

## 回の事実に項目を足す

1. `shared/types.ts` の `EventFacts` に、省略できる項目として足す。[^types]
2. `shared/facts.ts` の `readFacts` で検証する。**忘れてもエラーにならず、受け取る側で黙って消える。**[^facts]
3. `shared/server/records.ts` の `EventRecord` と、`events.ts` の `readEvent` に足す。[^records] [^events]
4. `service.ts` の `facts` で外に出す。値がなければ項目ごと省く。主催が隠せるようにするなら `share` も見る。[^service]
5. 入力欄を `web/manage.ts` に、表示を `server/pages.ts` に足す。[^manage] [^gpages]

出した項目は、掲示板のカタログにも自動で載る。公開してよいものだけを足す。

**判定に使う場合:** `shared/rules/session.md` に概念、プロパティ、テストを足す。[^rules] `judge.ts` には条件のキーと事実の渡し方を足し、`shared/web/judgement.ts` に条件の名前を足す。計算が要るなら `compute` で済ませ、結果だけを渡す。[^judge] [^judgement] `judge.test.ts` には、満たす、満たさない、分からないの3つを書く。

**検索で絞る場合:** `search.ts` の `SearchQuery`、`readQuery`、`search` と、`web/top.ts` の `search_groups` の入力を直す。登録がない回を外すか残すかを決める。今は、レベルがない回は残し、形式がない回は外す。[^search] [^top]

## エージェントの操作を足す

1. ページのスクリプトの `registerActions` に登録する。読むだけなら `read`、戻せないなら `irreversible`。[^group]
2. `server/agentic.ts` の `actions` に名前を足し、使う場面を指示文に書く。名前がないと、エージェントから見えない。[^gagentic] [^bagentic]
3. `irreversible` なら、確認画面の内容を `reviewApplication` に足す。知らない操作はエラーになる。[^group]
4. 内蔵のモデルと、オントロジー優先のローカルLLMでも使わせるなら、次の3つを直す。どれかが抜けると、このモードでは呼ばれない。
   - `on-device-group.ts` など: 用紙の選択肢と結果の文[^ondevice]
   - `shared/rules/assistant.md`: 操作を選ぶ条件と、その例[^assistantrules]
   - `shared/routing.ts`: `actions` の一覧[^routing]
5. ほかのサイトに開くなら `web/bridge.ts` にも登録し、`callerOrigins` を渡す。窓で確認する操作は `confirmsInWindow` にする。[^bridge]

確かめるのは `on-device.test.ts`、`routing.test.ts` と `npm run check:site`。[操作の一覧](../interfaces/agent-actions.md)も直す。

## 保存する記録を足す

1. `records.ts` の `Kinds` に種類を足す。SQLiteもFirestoreも、ほかに準備は要らない。[^records]
2. **消す処理に足す。** コミュニティごとの記録は `Service.clear`、回ごとの記録は `Events.remove` にも書く。忘れると、消したコミュニティのデータが残る。[^service] [^events]

絞り込みは `list` の1項目の一致と、`between` の数値の範囲だけ。組み合わせは読んだあとに行う。

## 画面を足す

1. `server/app.ts` に経路を、`server/pages.ts` にHTMLを足す。
2. 専用のスクリプトがあるなら、`scripts/build.mjs` の名前の一覧に足す。[^build]
3. ログイン中の人が要るなら、`web.ts` で `context.user` を読む経路に足す。[^web]
4. `stories/` に見本を足す。

文言は `say(英語, 日本語)` で対にする。サーバーから渡す値は `page` に入れ、ブラウザでは `common.ts` の `page` から読む。

## 設定を足す

1. `server/config.ts` の `loadConfig` で読み、組み合わせの誤りは起動時に止める。[^gconfig]
2. 公開環境で使うなら、`infra/cloud/compose.yaml` にも書く。サーバーに渡る変数は、ここに名前があるものだけ。[^compose]
3. [設定の一覧](../operations/configuration.md)を直す。

[^types]: [shared/types.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/types.ts)
[^facts]: [shared/facts.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts)
[^records]: [shared/server/records.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/records.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^gpages]: [packages/ontogather/server/pages.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/pages.ts)
[^manage]: [packages/ontogather/web/manage.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/manage.ts)
[^rules]: [shared/rules/session.md](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/session.md)
[^judge]: [shared/judge.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts)
[^judgement]: [shared/web/judgement.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/judgement.ts)
[^search]: [board/server/search.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/search.ts)
[^top]: [board/web/top.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts)
[^gagentic]: [packages/ontogather/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts)
[^bagentic]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^group]: [packages/ontogather/web/group.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^ondevice]: [packages/ontogather/web/on-device-group.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/on-device-group.ts)
[^assistantrules]: [shared/rules/assistant.md](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md)
[^routing]: [shared/routing.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts)
[^build]: [scripts/build.mjs](https://github.com/takeshy/ontoshelf/blob/main/scripts/build.mjs)
[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^gconfig]: [packages/ontogather/server/config.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/config.ts)
[^compose]: [infra/cloud/compose.yaml](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml)
