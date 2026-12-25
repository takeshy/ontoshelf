---
type: "System"
title: "アーキテクチャ"
description: "コードの層と依存の向き、外部につながる部分の差し替え方、1つの変更が検索に届くまで、判定が動く場所、再起動で消える状態。"
tags: [architecture, layers, state]
sources:
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: service
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts"
    title: "packages/ontogather/server/service.ts"
  - id: events
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts"
    title: "packages/ontogather/server/events.ts"
  - id: meeting
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts"
    title: "packages/ontogather/server/meeting.ts"
  - id: mail
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts"
    title: "packages/ontogather/server/mail.ts"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts"
    title: "packages/ontogather/server/start.ts"
  - id: board
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts"
    title: "board/server/board.ts"
  - id: boardindex
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts"
    title: "board/server/index.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: judge
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts"
    title: "shared/judge.ts"
  - id: routing
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts"
    title: "shared/routing.ts"
  - id: facts
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts"
    title: "shared/facts.ts"
  - id: store
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts"
    title: "shared/server/store.ts"
  - id: helpers
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/helpers.ts"
    title: "tests/helpers.ts"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# アーキテクチャ

2つのサーバーは互いのコードを読み込まず、公開されたHTTPだけでつながる。両方が同じ答えを出せるのは、事実の形と判定の規則を `shared/` に1つだけ置いているから。サーバーの役割分担は[システム概要](../overview.md)、変えるときの注意は[実装ポイント](implementation.md)にある。

## 層

| 層 | コミュニティ（`packages/ontogather`） | 掲示板（`board`） | 共通（`shared`） |
| --- | --- | --- | --- |
| 起動と定期処理 | `server/cli.ts`、`start.ts` | `server/index.ts` | |
| HTTPの入口 | `server/app.ts` | `server/app.ts` | `server/web.ts`、`auth.ts` |
| 業務の処理 | `server/service.ts`、`events.ts`、`meeting.ts`、`mail.ts`、`files.ts` | `server/board.ts`、`search.ts`、`catalog.ts` | |
| 規則と型 | | | `rules/session.md`、`rules/assistant.md`、`rules.ts`、`judge.ts`、`routing.ts`、`facts.ts`、`vocab.ts`、`types.ts` |
| 保存と外部 | `server/openai.ts`、`meeting.ts` の `Rooms` | | `server/store.ts`、`remote.ts` |
| HTML | `server/pages.ts` | `server/pages.ts`、`lp.ts` | `server/pages.ts`、`manual.ts` |
| ブラウザ | `web/` | `web/` | `web/` |

## 依存の向き

```mermaid
flowchart TB
  group["packages/ontogather"] --> sserver["shared/server"]
  board["board"] --> sserver
  group --> sweb["shared/web"]
  board --> sweb
  sserver --> core["shared/*.ts<br/>規則と型"]
  sweb --> core
  core --> onto["onto-ts-core"]
  sweb -. "実行時に読み込む" .-> runtime["vendor/agentic/runtime"]
```

- `board` と `packages/ontogather` は互いを読み込まない。`shared` はどちらも読み込まない。
- `shared/*.ts` はブラウザでもサーバーでも動くので、Node.jsのAPIもDOMも使わない。
- ブラウザのコードがサーバーのコードから取り込むのは、型だけ（`import type`）。

この向きを自動で調べる仕組みはない。`import` を足すときに自分で確かめる。

## 差し替えられる境目

時刻と外部への接続は、業務のクラスが引数で受け取る。テストはここを差し替えて、両方のサーバーを1つのプロセスでつなぐ。[^helpers]

| 境目 | 本番 | テスト |
| --- | --- | --- |
| `Store` | SQLiteのファイルかFirestore | `MemoryStore` |
| `Remote`（ほかのサイトを読む） | 公開アドレスだけに接続する | 相手のテスト用サーバーに接続する |
| `now` | `Date.now` | テストが進める時計 |
| `Rooms`（会議） | LiveKit | 代役 |
| `Writer`（議事録） | OpenAI | 代役 |

業務のコードで `Date.now()` や `fetch` を直接呼ぶと、この仕組みから外れる。今の例外は、回数制限の時計、LiveKitの入室券の期限、起動処理、Googleへの接続、会議サーバーと録音の読み取り。

## 1つの申し込みが検索に届くまで

1. ブラウザが `POST /api/events/<回>/apply` を送る。`WebServer` が `Host` からサイトを決め、`Origin` を確かめる。[^web]
2. `Events.apply` が1つの取引の中で、読み、判定し、書く。[^events]
3. 書けたら `service.changed(group)` が、そのコミュニティに「掲示板に未連絡」の印を付ける。申し込みはここで完了する。
4. 5秒ごとの `tellBoard` が掲示板の `/open/sites` に、サイトのアドレスだけを送る。[^start] [^service]
5. 掲示板が `/ontoshelf.json` を読み、検証し、検索とカタログの関係する部分を作り直す。[^board]

知らせに中身を載せないので、誰かが偽の知らせを送っても、掲示板は本物のサイトを読み直すだけになる。掲示板が止まっていても申し込みはでき、届かなかった知らせは次の回に送り直す。詳しくは[掲載](../flows/listing.md)。

## 事実の通り道

外に出る事実は、すべて `Service.facts` が作る。[^service] 受け取り方は3つある。

| 通り道 | 使う場面 | 受け取る側の検証 |
| --- | --- | --- |
| `/ontoshelf.json` | 掲示板の検索とカタログ | `readFeed` と `readFacts`[^facts] |
| 窓口の `get_event_facts` | [質問](../flows/ask.md)。隠れた枠を通り、チャットには出ない | 質問のページの `readDetails`（`shared/web/details.ts`）[^ask] |
| `/api/facts` | コミュニティ自身のページとアシスタント | なし（同じサイトのため） |

## 判定が動く場所

規則は[1つ](../rules/judgement.md)で、動く場所は3つ。[^judge]

| 場所 | 使う事実 | 結果の役割 |
| --- | --- | --- |
| コミュニティサーバーの `apply` | 保存している本当の値 | 席を渡すかを決める |
| コミュニティの画面、窓口 | 公開している値 | 何を見せ、どのボタンを出すか |
| 掲示板の画面 | コミュニティから届いた値か、掲示板の写し | 候補の判定 |

席を決めるのはサーバーだけで、ブラウザの判定は案内にすぎない。

アシスタントが次に使う操作を選ぶ規則（`rules/assistant.md`）は別にあり、内蔵のモデルかオントロジー優先のローカルLLMを使うとき、ブラウザの中だけで動く。[^routing] 詳しくは[アシスタント](../components/assistant.md)。

## 再起動したとき

正本は `Store` にある。メモリの状態は、消えてもよいか、作り直せるものに限っている。

| メモリにあるもの | 再起動のあと |
| --- | --- |
| 掲示板が読んだ事実、検索のキー、カタログ | 全サイトを読み直して作る[^boardindex] |
| 掲示板に未連絡の印 | 全部のコミュニティに付け直す[^service] |
| コミュニティの一覧の写し | 読み直す。動作中も30秒より古ければ読み直す[^service] |
| メール送信中、議事録作成中の印 | 保存してあるメールと回から続ける[^mail] [^meeting] |
| 回数制限の数 | 0に戻る |

サーバーを2台に増やせないのは、この表の状態が台ごとに分かれるため。たとえば掲示板は、載せるサイトの一覧を起動時にしか保存先から読まない。[^board] `FirestoreStore` を使っても、この制約は変わらない。[^store]

[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^service]: [packages/ontogather/server/service.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/service.ts)
[^events]: [packages/ontogather/server/events.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/events.ts)
[^meeting]: [packages/ontogather/server/meeting.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/meeting.ts)
[^mail]: [packages/ontogather/server/mail.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/mail.ts)
[^start]: [packages/ontogather/server/start.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/start.ts)
[^board]: [board/server/board.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/board.ts)
[^boardindex]: [board/server/index.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/index.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^judge]: [shared/judge.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/judge.ts)
[^routing]: [shared/routing.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/routing.ts)
[^facts]: [shared/facts.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/facts.ts)
[^store]: [shared/server/store.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/store.ts)
[^helpers]: [tests/helpers.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/helpers.ts)
