---
type: "Interface"
title: "エージェントの操作"
description: "各ページのエージェントが呼べる操作（website_*）と、ほかのサイトに開いている操作の一覧。"
tags: [agent, tools, actions]
sources:
  - id: top
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts"
    title: "board/web/top.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: group
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts"
    title: "packages/ontogather/web/group.ts"
  - id: bridge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts"
    title: "packages/ontogather/web/bridge.ts"
  - id: boardagents
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: groupagents
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts"
    title: "packages/ontogather/server/agentic.ts"
  - id: runtime
    resource: "https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md"
    title: "vendor/agentic/runtime/README.md"
  - id: assistant
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts"
    title: "shared/web/assistant.ts"
  - id: routing
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts"
    title: "shared/routing.ts"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# エージェントの操作

操作はページのJavaScriptに登録し、エージェントには `website_<名前>` の道具として見える。`read` はそのまま動き、`irreversible` は訪問者の確認を待つ。この区別をAIは変えられない。[^runtime]

## 掲示板

| ページ | 操作 | 種類 | 内容 |
| --- | --- | --- | --- |
| トップ | `search_groups` | read | [検索](../flows/search.md)[^top] |
| 質問 | `judge_candidates` | read | 掲示板の写しで、次の回が条件に合うかを判定し、カードに出す。残席は分からないので、聞かれたら `prepare_question` を使うよう結果で伝える[^ask] |
| 質問 | `prepare_question` | read | 聞く相手と、そのまま送る依頼文[^ask] |
| 質問 | `show_answers` | read | 届いた答えをチャットの下に出し、日時、話題、人数だけをモデルに返す[^ask] |

質問役の下に、相手ごとの `ask_1`〜`ask_4` がいる。[^boardagents]

## コミュニティ

| 操作 | 種類 | 内容 |
| --- | --- | --- |
| `get_event_facts` | read | 回の事実。話題や、過去の回でも引ける |
| `check_application` | read | 申し込めるかを[規則](../rules/judgement.md)で判定 |
| `check_match` | read | 条件に合うかを判定。予定の重なりも見られる |
| `get_minutes` | read | 読める範囲の議事録 |
| `get_participation` | read | 本人の申し込み、キャンセル待ちの順番、人数、発表の内容。ほかの人の名前は返さない |
| `apply_to_event` | irreversible | [申し込み](../flows/apply.md)。満席ならキャンセル待ち |

発表者としての申し込み、ひとこと、取り消しは、アシスタントからはできない。回のページを案内する。[^group] [^groupagents]

## ほかのサイトに開いているもの

載っている掲示板だけが、次の2つを呼べる。[^bridge]

| 操作 | 動く場所 | 返すもの |
| --- | --- | --- |
| `get_event_facts` | 隠れた枠 | 「渡した」という文だけ。回の事実、一般公開の要約、発表の内容は会話の外で渡る |
| `apply_to_event`（掲示板の「申し込む」ボタン用。掲示板のAIは使わない） | コミュニティ側の小窓 | 申し込めたか、キャンセル待ちか、断った理由 |

## 操作を足すとき

1. `web/` の `registerActions` に足す。
2. `server/agentic.ts` の `actions` と、使うエージェントの `tools` に名前を足す。
3. 指示文に、いつ使うかを書く。
4. `irreversible` なら、確認画面（`review`）に対応を足す。コミュニティのページでは、対応のない操作はエラーになる。[^group] [^assistant]
5. 内蔵のモデルと、オントロジー優先のローカルLLMでも使うなら、`on-device-*.ts`、`shared/rules/assistant.md`、`shared/routing.ts` に足す。[^routing]

[^top]: [board/web/top.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/top.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^group]: [packages/ontogather/web/group.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/group.ts)
[^bridge]: [packages/ontogather/web/bridge.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/web/bridge.ts)
[^boardagents]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^groupagents]: [packages/ontogather/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/agentic.ts)
[^runtime]: [vendor/agentic/runtime/README.md](https://github.com/takeshy/ontoshelf/blob/main/vendor/agentic/runtime/README.md)
[^assistant]: [shared/web/assistant.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/assistant.ts)
[^routing]: [shared/routing.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts)
