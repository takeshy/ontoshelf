# 更新の記録

## 2026-12-30

* **更新**　npmに `ontogather` 0.2.0を公開し、[コミュニティサーバー](components/group-server.md)の版の記述を直した。

## 2026-12-29

* **追加**　チャットを有効にしたコミュニティでは、各回のページで[アシスタント](components/assistant.md)にその回について質問できるようにした。
* **修正**　[詳細から掲示板に戻る](flows/visit.md)とき、再読み込みやログインを挟んでも元の検索条件と選んだコミュニティに戻れるようにした。
* **変更**　ローカルLLMを「その他の提供元」にまとめ、[APIキーの保存方法](rules/trust-boundaries.md)をほかの提供元とそろえた。
* **修正**　[アシスタント](components/assistant.md)に、画面で選んだ言語で答えるよう指示した。回の開催言語と回答の言語を区別する。

## 2026-12-28

* **Update**: [判定の図](rules/judgement.md)で、満たした条件を緑にし、凡例と結論の文を付けた。
* **Addition**: トップの[検索結果](flows/search.md)に一致した条件を出し、検索した条件を質問ページに引き継ぐようにした。
* **Addition**: 検索していない[トップ](flows/search.md)に、判定の見本を1つ置いた。
* **Addition**: [訪問](flows/visit.md)の枠に、読み込み中の表示を付けた。

## 2026-12-25

* **Addition**: OpenAIのキーのとき、[アシスタント](components/assistant.md)が `/responses` に送るようにした。`gpt-6-luna` と `gpt-6.2-sol` は、それまで道具を使えずエラーになっていた。
* **Update**: OpenAIのキーの既定のモデルを `gpt-6-luna` に変更。考える深さは `low`。
* **Update**: [質問](flows/ask.md)で残席を聞かれたとき、掲示板の判定で答えずコミュニティに聞くよう、質問役の指示と操作の説明を修正。
* **Update**: Chrome内蔵のモデルが[質問](flows/ask.md)を読み違えにくいように、欄を分けなおし、答え方の例を持たせた。
* **Addition**: モデルを実際に動かして測った結果を[LLMの試行錯誤](operations/llm-trials.md)にまとめた。
* **Addition**: [質問1回のAIの費用](operations/ai-cost.md)の実測を追加。
* **Addition**: [アシスタント](components/assistant.md)に、OpenAI互換のローカルLLMへの接続と、使う操作を規則で選ぶ「オントロジーを優先する」を追加。Chrome内蔵のモデルも同じ規則で動く。メッセージは改行でき、Ctrl＋Enterで送る。
* **Update**: コミット [`a9910f9`](https://github.com/takeshy/ontoshelf/commit/a9910f9) のコードと照らし、[検索](flows/search.md)の並び順、[質問役の相手の数](interfaces/agent-actions.md)、[適合チェックの対象](operations/checks.md)の古い記述を修正。ローカルLLMと規則の説明を、[信頼の境界](rules/trust-boundaries.md)や[変更の当たりどころ](system/change-guide.md)などに追加。

## 2026-12-24

* **Update**: 日本語の呼び名を「集まり」から「コミュニティ」に変更。英語はgatheringのまま。
* **Addition**: 1つのコミュニティだけに質問できるリンクを、主催の管理画面とコミュニティのトップに追加。
* **Addition**: コミュニティのサイトのチャットを、主催が外せるようにした（`noChat`）。デモのJazz Keysはチャットなし。チャットのないページは、応募の適合チェックの `page.runs` を満たさない。
* **Update**: [質問](flows/ask.md)は、候補の1つに、または×で絞った4つまでにまとめて聞く形に変更。
* **Update**: `/run` に、GitHub Pagesで載せる手順とサイトの登録欄を並べた。
* **Addition**: 静的ファイルだけのコミュニティ（`ontogather static`）。申し込み先は `apply_url`。
* **Addition**: 回ごとに、キャンセル待ちを受け付けるかを選べるようにした（`noWaiting`）。
* **Update**: 残席（`capacity`、`registered`、`full`）を掲示板に渡すのをやめた。知っているのはコミュニティだけ。
* **Update**: 比較ページを、選んだコミュニティに[質問](flows/ask.md)するページに変更（`/compare/` は `/ask/` へ転送）。候補は12件まで並べ、これからの回は掲示板の写しだけで答える。コミュニティに聞くのは、過去の回、一般公開の要約、参加の状況。
* **Update**: 比較ページのエージェントから申し込む機能（`prepare_application`）と、集まりのアシスタントから取り消す機能（`cancel_application`）を削除。どちらも画面のボタンで行う。
* **Addition**: 集まりのアシスタントが、本人の申し込みと参加の状況に答える（`get_participation`）。過去の回は一度に20件まで読む。
* **Update**: npmで配る集まりのパッケージを `ontogather` に改名（元は `ontoshelf`）。フォルダーは `packages/ontogather/`、コマンドは `npx ontogather`。OntoShelfはサービスと掲示板の名前。
* **Addition**: 集まりを作る画面のAIの下書き、AIを使わない開き方（会議のURLが必須）、新しい分野の別名の候補を追加。
* **Update**: 掲示板が持つのを、集まりの分野と言語、これからの回だけにした。過去の回と扱った話題は集まりが持つ。

## 2026-12-23

* **Update**: 残席を公開しない回に申し込めるよう直したのに合わせ、`full` を追加。
* **Addition**: `system/` に、アーキテクチャ、実装ポイント、変更の当たりどころを追加。
* **Update**: コミット [`22dceb0`](https://github.com/takeshy/ontoshelf/commit/22dceb0) に合わせてマニュアルの経路を追加。
* **Creation**: コミット [`4d5477a`](https://github.com/takeshy/ontoshelf/commit/4d5477a) のコードを読んで、最初の版を作成。人による確認はまだ。
