# Ontomeet

勉強会ごとにサイトとエージェントを持ち、掲示板で探して比べ、申し込み、会議、議事録までつなぐ。[Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) の応募作。デモの勉強会と人物は架空。

2つのサーバーに分かれている。

| | 内容 | 動かす人 |
| --- | --- | --- |
| **勉強会** [`packages/ontomeet`](packages/ontomeet/README.md) | 勉強会のサイト、エージェント、ログイン、申し込み、会議と録音（LiveKit）、議事録。npmパッケージ | 主催が自分で。または運営が複数の勉強会をまとめて |
| **掲示板** `board` | 案内役、検索、比較、公開カタログ（`llms.txt`）、分野の語彙 | 運営 |

- **載せる:** 勉強会のサイトが `/ontomeet.json` に回の事実を公開し、変わると掲示板に知らせる。掲示板は読みに行き、主催がこの掲示板を選んでいるサイトだけを載せる。10分ごとにも読み直す。会員、議事録、主催の説明文は渡らない。
- **探す:** 案内役が、載っている回から3件まで選ぶ。分野は言語や表記によらず1つのIDにそろえ、上位・下位の分野もたどる。
- **比べる:** 比較ページのエージェントが、訪問者の許可を得て各勉強会のエージェントに聞く。型の決まった事実だけがブラウザ内で渡り、[onto-ts](https://www.npmjs.com/package/onto-ts-core) の規則が「合う・合わない・未確定」と根拠を出す。
- **申し込む:** 勉強会のサイトで、本人がログインして確認する。別サイトのエージェントから頼んだときも、勉強会側の小窓で行う。
- **会う・残す:** 申込者だけが開催時間内に入れる。音声だけを録音し、議事録の下書きを作る。主催が確定した話題だけが「扱った話題」として検索に載る。

エージェントは訪問者のブラウザで、訪問者のAIのキーを使って動く。**キーはどのサーバーにも届かない。** 勉強会サーバーのGeminiのキーは議事録と、主催への分野の提案だけに使う。

## 手元で動かす

Node.js 24 以降。

```sh
npm install
npm run dev
```

掲示板は http://localhost:3000 、勉強会を作るページは http://localhost:3010 。データはメモリの中にあり、終了すると消える。ログインは架空の人物から選ぶ。会議は代わりの部屋になる（入室できる人と時間の確認は本物）。実際の会議や議事録を試すときは `.env.example` を `.env` に写して埋める。

キーなしでエージェントを試すには、別の端末で `node scripts/dev-model.mjs` を動かし、AI model settings のルーターに `http://localhost:3999/v1` を入れる。決まった順に道具を呼ぶだけの代役で、言語モデルではない。

## 画面を1つずつ見る

```sh
npm run storybook
```

http://localhost:6007 に、掲示板と勉強会の全ページと部品が、満席、未ログイン、会議の準備中などの状態ごとに並ぶ。言語は上のツールバーで切り替える。

- 表示するのは本物のページとスクリプト。サーバーの答えだけを `stories/` の架空のデータに置き換える。外部には通信せず、保存済みのAIのキーも読まない。
- `shared/`、`board/web/`、`packages/ontomeet/web/` を変えると作り直して読み込み直す。
- LiveKitにつないだ会議室の中と、AIとの会話は、ストーリーにない。
- `npm run build:storybook` で `storybook-static/` に書き出す。置く先のサーバーは `.mjs` をJavaScriptとして返す必要がある。

## 確認

```sh
npm run check
npm test
npm run check:package
npm run build && npm run check:site -- <agentic-webの複製の場所> [Chromeの場所]
```

- `check:package` は勉強会のパッケージを作り、空のフォルダーに入れて動かす。公開はしない。
- `check:site` は審査用チェックを、トップ、比較ページ、2つの勉強会に同時にかける。モデルの応答は代役なので費用はかからない。

## 構成

| 場所 | 内容 |
| --- | --- |
| `shared/` | 両方に組み込む部品。事実の型と検証、判定の規則、[語彙](shared/vocab/README.md)、保存、ログイン、画面の土台 |
| `packages/ontomeet/` | 勉強会。`livekit/` は会議サーバー一式（[手順](packages/ontomeet/livekit/README.md)） |
| `board/` | 掲示板 |
| `stories/`、`.storybook/` | 画面と部品の一覧（Storybook） |
| `vendor/agentic/` | 参照実装のランタイム。変更しない |
| `infra/cloud/` | 掲示板と、複数の勉強会をまとめるサーバーの置き場所（Google Cloud） |

決めていること:

- 会員は、主催と、その勉強会のどれかの回に申し込んだ人。
- 定員か締め切りが未登録の回は、申し込みを受け付けない。
- 掲示板の残席は、最後に読んだ時点のもの。比較と申し込みのときは勉強会のサイトで確かめる。
- 1日答えないサイトは、答えるまで検索から外れる。運営が取り下げたサイトは、運営が戻すまで載らない。
- 掲示板と勉強会のサーバーは、それぞれ1台で動かす。
- 主催が書いた文章は画面に出すだけで、エージェントと別サイトには渡さない。

## 公開する

`infra/cloud/` は未適用。費用が発生し、データベースには削除保護がかかる。1台のVMで掲示板と勉強会のサーバーを動かす。

1. `terraform -chdir=infra/cloud init`、`plan`、`apply`（`project_id` と `app_image` を渡す）。録音は30日で自動的に消える（`recording_days` で変えられる）。議事録は残る。
2. 掲示板のホスト、勉強会のホスト、そのワイルドカード（`board.example.com`、`groups.example.com`、`*.groups.example.com`）を、出力された `ip_address` に向ける。
3. Google の OAuth クライアントを作り、両方の `<アドレス>/auth/google` をリダイレクト先に登録する。
4. `infra/cloud/app.env.example` を埋め、シークレット `ontomeet-env` の版として登録する。
5. イメージを作って Artifact Registry に送り、VMを再起動する。設定やイメージを替えたときも再起動で反映する。

会議サーバーを自宅に置くときは、`RECORDING_BUCKET` を出力の `recording_bucket` にし、`recorder_account` の鍵を `livekit/keys/recorder.json` に置く。この鍵でできるのは録音の追加だけ。

デモの回は、最初に起動した日を基準に作られる。公開期間の直前に空のデータベースで始めるか、管理画面で日時を直す。

## ライセンス

[Apache-2.0](LICENSE)
