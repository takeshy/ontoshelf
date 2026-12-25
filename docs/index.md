---
okf_version: "0.3"
title: "OntoShelf システムwiki"
description: "コミュニティのサイトと掲示板をエージェントでつなぐOntoShelfの、構成、規則、データ、処理の流れ、API、運用を説明する。コードを直す人とエージェント向け。使い方の案内は含まない。"
license: "Apache-2.0"
---

# OntoShelf システムwiki

OntoShelfの仕組みを、1ページ1対象でまとめたOKFバンドル。正本はコードで、使い方は[README](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)にある。

## はじめに

* [システム概要](overview.md) - OntoShelf全体の構成。コミュニティサーバーと掲示板サーバーの役割分担、データの流れ、エージェントが動く場所。
* [更新の記録](log.md) - このwikiの変更履歴と、もとにしたコミット。

## アーキテクチャと実装

* [アーキテクチャ](system/architecture.md) - コードの層と依存の向き、外部につながる部分の差し替え方、1つの変更が検索に届くまで、判定が動く場所、再起動で消える状態。
* [実装ポイント](system/implementation.md) - 型検査だけでは気づけない、コードを変えるときに壊しやすい約束。取引、未登録の値、回の更新、要求の入口、定期処理、参照実装の差し替え、モデルに渡す範囲。
* [変更の当たりどころ](system/change-guide.md) - 回の事実、エージェントの操作、保存する記録、画面、設定を足すときに、直すファイルと確かめ方。

## 構成要素

* [コミュニティサーバー](components/group-server.md) - コミュニティのサイト、申し込み、会議、議事録、メールを受け持つサーバー（packages/ontogather）。1つのコミュニティでも、多数でも動く。
* [掲示板サーバー](components/board.md) - コミュニティのサイトを読んで載せ、検索、コミュニティへの質問、公開カタログ、語彙を提供するサーバー（board/）。
* [共通部品（shared/）](components/shared.md) - 掲示板とコミュニティの両方に組み込む部品。事実の型、判定、語彙、保存、ログイン、HTTPの土台、画面の土台。
* [アシスタント（ブラウザ内のエージェント）](components/assistant.md) - 参照実装のランタイムを変えずに組み込み、訪問者のキー、Chrome内蔵のモデル、ローカルLLMのどれかで動かす仕組み。
* [会議サーバー（LiveKit）](components/meeting-server.md) - 会議と音声録音を受け持つLiveKit一式。自宅のパソコンでも動く構成で、録音はフォルダーかCloud Storageに置く。

## 規則と設計

* [判定の規則](rules/judgement.md) - 申し込めるか、条件に合うかをonto-tsで決める規則。「合う・合わない・未確定」の3つの結果と、その根拠の出し方。
* [分野の語彙](rules/vocabulary.md) - 分野を言語や表記によらず1つのIDにそろえるSKOS型の語彙。作り方、引き方、足し方。
* [信頼の境界](rules/trust-boundaries.md) - 何がどこから先へ渡らないか。AIのキー、個人の情報、主催の文章、ほかのサイトの内容の扱い。
* [設計で決めていること](rules/design-decisions.md) - 実装を読むだけでは理由が分かりにくい決めごとと、その根拠。

## データ

* [回の事実（EventFacts）](data/event-facts.md) - サイト間とエージェント間を渡る、1回のコミュニティの型の決まったデータ。日時、定員、分野など。
* [保存するデータの種類](data/records.md) - 両サーバーが保存する記録の一覧と、申し込みまわりの項目の意味。
* [ストア（保存先）](data/store.md) - メモリ、SQLiteの1ファイル、Firestoreの3つを同じ操作で使う保存の層と、その取引の約束。

## 流れ

* [掲載（コミュニティ → 掲示板）](flows/listing.md) - コミュニティのサイトが事実を公開し、掲示板が読んで載せるまで。載る条件、間隔、外れる条件。
* [静的ファイルだけのコミュニティ](flows/static-site.md) - サーバーを持たず、GitHub Pagesなどに置いたファイルだけで掲示板に載り、AIの質問に答えるまで。
* [検索と案内役](flows/search.md) - トップの検索、一覧、AIの案内役が使う検索の決まり。絞り込み、並び順、見つからないときの広げ方。
* [質問](flows/ask.md) - 選んだコミュニティのエージェントに、過去の回や参加の状況を聞いて表示するまで。
* [訪問（掲示板の中で開く）](flows/visit.md) - コミュニティのサイトを掲示板の枠の中に表示し、掲示板でつないだAIをキーを渡さずに使わせる仕組み。
* [申し込みと取り消し](flows/apply.md) - 申し込みの入口、サーバーでの判定と席の確保、キャンセル待ち、発表者、取り消しの決まり。
* [ログイン](flows/sign-in.md) - Googleログイン、サブドメインへ結果を渡すチケット、30日のセッション、デモ用リンク、手元用ログイン。
* [会議](flows/meeting.md) - 会議に入れる人と時間、部屋の開け閉め、会議サーバーがないときの動き、画面でできること。
* [議事録](flows/minutes.md) - 録音から下書きを作り、主催が確定し、扱った話題が事実になるまで。読める人の範囲。
* [メール](flows/mail.md) - 申し込みや回の変更を知らせるメール。送るきっかけ、確実に届けるための保存、上限。

## インターフェース

* [掲示板のHTTP](interfaces/board-http.md) - 掲示板サーバーの経路の一覧。誰でも読めるファイル、画面、API、運営の操作。
* [コミュニティサーバーのHTTP](interfaces/group-http.md) - コミュニティサーバーの経路の一覧。公開ファイル、参加者のAPI、主催の管理API、ほかのサイト向けの窓口。
* [エージェントの操作](interfaces/agent-actions.md) - 各ページのエージェントが呼べる操作（website_*）と、ほかのサイトに開いている操作の一覧。

## 開発と運用

* [手元で動かす](operations/local-development.md) - npm run dev での起動、架空の人物でのログイン、キーなしでエージェントを試す方法、Storybook。
* [設定（環境変数）](operations/configuration.md) - 両サーバーの環境変数の一覧と、組み合わせの決まり。
* [確認（テスト）](operations/checks.md) - 変更のあとに動かす確認の種類と、どのテストが何を守っているか。
* [LLMの試行錯誤（2026年12月）](operations/llm-trials.md) - OpenAI、Gemini、Chrome内蔵のモデル、llama.cppで動かしたQwenを実際に試した記録。
* [配備（Google Cloud）](operations/deploy.md) - ontoshelf.com を動かしている構成と、最初と更新のときの配備手順、つまずきやすい点。
* [質問1回のAIの費用](operations/ai-cost.md) - 質問のページでコミュニティに聞いたときの、AIの呼び出し回数、トークン数、費用の実測。測り方と計算式も載せる。

## wikiの手入れ

* [このwikiの更新のしかた](playbooks/update-wiki.md) - docs/ のOKFバンドルを、人とエージェントが直すときの決まり。ページの形、出典、索引、記録、点検。
