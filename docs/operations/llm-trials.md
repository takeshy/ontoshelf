---
type: "Reference"
title: "LLMの試行錯誤（2026年12月）"
description: "OpenAI、Gemini、Chrome内蔵のモデル、llama.cppで動かしたQwenを実際に試した記録。"
tags: [llm, evaluation, on-device]
sources:
  - id: responses
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts"
    title: "shared/web/responses.ts"
  - id: agentic
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts"
    title: "board/server/agentic.ts"
  - id: ask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts"
    title: "board/web/ask.ts"
  - id: ondevice
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts"
    title: "shared/web/on-device.ts"
  - id: ondeviceask
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-ask.ts"
    title: "board/web/on-device-ask.ts"
  - id: reading
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/web/reading.ts"
    title: "board/web/reading.ts"
  - id: chromeskills
    resource: "https://developer.chrome.com/blog/skills-in-gemini-in-chrome"
    title: "Skills in Gemini in Chrome"
generated: { by: "claude-code", at: "2026-12-25T12:13:01Z" }
---

# LLMの試行錯誤（2026年12月）

モデルの誤りは、指示文を長くするより、選べる道を減らし、結果をプログラムで確かめるほうが減った。2026-12-25に、デモのサイトで本物のモデルを動かして測った記録。今の仕組みは[アシスタント](../components/assistant.md)と[質問](../flows/ask.md)にあり、このページは、そうなった理由と数字を残す。

## 結論

| 対象 | 直したこと | 直す前 | 直した後 |
| --- | --- | --- | --- |
| GPT-6 Luna、GPT-6.2 Sol | `/responses` で送る | 道具を使えずエラー | 動く |
| GPT-6 Luna | 考える深さを `low` にする | 55回中5回、引数が止まらない | 55回中0回 |
| GPT-6 Luna、残席の質問 | 残席を知っている相手を、指示、道具の説明、結果に書く | 78回中9回が誤答 | 80回中0回 |
| Chrome内蔵のモデル、質問ページの8問 | 例を持たせ、欄を分けなおす | 正解は1問（旧版）と0問（新版） | どちらも8問 |

## OpenAI

### 新しいモデルは、道具を別の送り先でしか受け付けない

参照実装は `/chat/completions` に送る。GPT-6 LunaとGPT-6.2 Solは、そこに道具を付けると400を返す。

- **外れた案:** `reasoning_effort: "none"` を足す。Lunaは通るが、Solは `none` を受け付けず、`low`、`medium`、`high` でも断られた。
- **採った案:** `api.openai.com` 宛てだけを `/responses` の形に直す。[^responses] LunaもSolも、用意した23の場面を通った。gpt-4o、4o-mini、4.1、4.1-mini、5.1、5.4-nanoも、この形の要求を受け付けた。

既定のモデルは、費用を抑えるため `gpt-5.5` から `gpt-6-luna` に替えた。gpt-4.1はつながるが、3問中2問を間違えたので勧めない。

### Lunaは、ときどき引数に空白を書き続ける

道具の引数を `{" }"` のように書き始め、そのあと空白と改行だけを出し続ける。画面には答えが出ない。26回聞いて6回、確認の画面まで進まなかった。

同じ要求を直接送って比べた。1回は25秒で打ち切った。

| 送り方 | 止まらなかった回数 |
| --- | --- |
| 既定の深さ（`medium`） | 55回中5回 |
| `low` | 55回中0回 |
| `strict` の欄を付けない | 15回中0回。ただし、聞かれていない `place: 1` などを必ず埋めた |

`low` を採った。Lunaだけに付ける。gpt-4.1のように、深さの指定を断るモデルがあるため。[^responses]

最初の23の場面では、この問題に気づかなかった。1回ずつの確認では、1割ほどで起きる失敗を見落とす。

### 残席を、知らない相手に聞いていた

掲示板は残席を持たない。それなのに「まだ空きはある？」と聞くと、Lunaは掲示板の判定（`judge_candidates`）を先に呼ぶことがあり、一部はそのまま「分からない」と答えた。

直したのは3か所。[^agentic] [^ask]

1. 質問役の指示に、残席は掲示板では分からないと書く。
2. 2つの道具の説明に、残席を知らないほうと、分かるほうを書く。
3. 判定の結果に、残席を聞かれたのならまだ答えず、次にどれを呼ぶかを書く。間違えて呼んでも戻れる。

残席の質問4種類を20回ずつ、ほかの質問4種類を10回ずつ聞いた。

| | 残席の誤答 | ほかの質問 | 残席の時間（中央値） |
| --- | --- | --- | --- |
| 直す前 | 78回中9回 | 40回とも正しい道具 | 9秒 |
| 直した後（`low` も含む） | 80回中0回 | 40回とも正しい道具 | 11秒 |

直す前の80回のうち2回は、測る側が早く打ち切ったので除いた。直した後は、GPT-6.2 Solの16問と、Gemini 4 Heliumの残席の10問も、正しい道具を選んだ。Heliumはこの日は遅く、1問に26〜60秒かかった。

## Chrome内蔵のモデル（Gemini Nano）

サイトは `LanguageModel` を呼ぶだけで、どの版が動くかはChromeが決める。[^ondevice] Chrome 158で2つの版を試した。

| 版 | 大きさ | 動いた場所 | 使われ方 |
| --- | --- | --- | --- |
| v3Nano | 約4GB | GPU | 試したパソコンでの既定 |
| Gemma 4 | 約2.4GB | CPU | `chrome://flags` の `gemma4-for-built-in-ai` をオンにしたとき |

### 読み違え方

直す前は、残席の4問をどちらの版も全部間違えた。

- 「これからの回」やコミュニティの名前を、話題として埋める。
- 「まだ空きはある？」を、申し込みと読む（v3Nano）。
- 言っていない分野、形式、時期を足す。

質問ページの指示には答え方の例がなく、質問の前にコミュニティの名前を並べていた。その名前が話題の欄に写っていた。

### 用紙の形をどう変えたか

モデルが用紙に書いた内容だけを、v3Nanoで比べた。「元の8問」は直す前から測っていた質問、「別の17問」は例に似せずに用意した質問。ただし3行目からは、17問の外れ方も見て直したので、初めて見る質問とは言えない。

| 用紙 | 元の8問 | 別の17問 |
| --- | --- | --- |
| 直す前。例なし、名前の一覧つき | 0 | 6 |
| 例を12個足し、名前の一覧をやめる | 8 | 7 |
| 真偽の欄をやめ、「残席」「過去の回」「1つの話題」などから1つ選ばせる | 7 | 14 |
| 選択肢の順と説明を直し、紛らわしい組の例を足す | 8 | 15 |
| 言語とレベルも同じ用紙で読む（2回測定） | 7、7 | 14、15 |

最後の形を採った。[^ondeviceask] 点は1つ前とほぼ同じで、条件の質問に要る読み取りが最大3回から、多くは1回になる。

- **例だけでは足りない。** 元の8問は全部直ったのに、別の質問では半分以上を外した。例に近い質問だけで測ると、直ったように見える。
- **真偽の欄は難しい。** 「これからの回か」を別の欄で聞くより、種類の名前に含めたほうが当たった。
- **モデルの答えは確かめる。** 質問の文にない話題は捨てる。例にある言葉を写したり、話題の欄に長い作文を書いたりしたため。文に「初心者」「beginner」などがあれば、モデルの選んだレベルより優先する。

### 画面での結果

| | v3Nano | Gemma 4 |
| --- | --- | --- |
| 元の8問 | 8問正解。8〜15秒 | 8問正解。8〜22秒 |
| 一度も使っていない10問 | 9問正解 | 9問正解 |

外した2問は、「日本語で参加できるのはどっち？」に言っていない「初級」を足したもの（v3Nano）と、「型ガードはやった？」を対象外と読んだもの（Gemma 4）。

### 効かなかった試み

- **`samplingMode: "most-predictable"`:** Chromeの中にこの名前はあるが、でたらめな値を渡しても受け付けた。効いていないと見て使わない。
- **案内役の例を足す:** 検索の用紙[^reading]にも例を足したが、言っていない「トーク形式」を足す誤りは残った。元に戻した。
- **Chromeのスキル:** `SKILL.md` は、利用者が自分で取り込み、サイドパネルのGeminiが使うもの。[^chromeskills] サイトが `LanguageModel` に読ませる方法は、説明に見当たらなかった。

## llama.cpp（Qwen3.8-4B-Distill、Q4_K_M）

Windows ARM64のCPU版 b10612 で、手元に保存済みの `Qwen3.8-4B-Q4_K_M.gguf` を使った。コンテキスト長は16,384、接続先は `http://127.0.0.1:8082/v1`。[起動と接続の手順](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)。

最初は「自分のキーを使う」の提供元のURLを指定し、モデル自身に道具の選択と回答を任せた。次に「ローカルLLM」のオントロジー優先に相当する設定で、[質問の読み取り](https://github.com/takeshy/ontoshelf/blob/main/shared/web/local-llm.ts)だけを頼んだ。Chrome内蔵モデルと同じ用紙を使い、`response_format` にJSON Schemaを渡す。温度は0、`enable_thinking` は無効、出力は最大256トークン。道具の選択、判定、回答はページ側が行う。

| デモ画面での質問 | モデルに回答まで任せたとき | 質問の読み取りだけを頼んだとき |
| --- | --- | --- |
| 型ガードを学べるコミュニティは？ | TypeScript全体に広げて2件。36秒 | 型ガードを扱う第5回だけ。3.1秒 |
| 日本語で参加できるのはどっち？ | 両方とも言語が合わないのに、両方を選択肢に出した。58秒 | 両方とも言語が合わないと表示。1.8秒 |
| これからの回はどれくらい埋まっている？ | 過去の回を問い合わせ、90秒で時間切れ | 2つの会から各5回の申し込み数と定員を表示。3.7秒 |
| 過去の回では何を扱った？ | 過去2回の話題を表示。65秒 | 同じ2回の話題を表示。2.1秒 |
| 次の回はあと何人申し込める？ | 第3回の残り8席を回答。66秒 | 同じ第3回の残り8席を表示。3.1秒 |

用紙を使っても最初は開催言語を落とし、「型ガードはやった？」を対象外と読んだ。[質問ページの例](https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-ask.ts)に開催言語の2例と、話題を短く尋ねる1例を足した。また、コミュニティ側で「次の回」を選ぶときに、すでに始まっている回を除いた。

最後にブラウザで検索4問、質問ページ7問、コミュニティ3問を各1回試し、14問とも想定した条件や回を表示した。各問で新しいブラウザ環境を使い、モデルは起動したままにした。時間は送信から表示までで、問い合わせの許可は自動で押した。指示の調整に使った問題を含み、サーバーのキャッシュも効いている。初回の所要時間や、初めて見る質問の正答率を示す数字ではない。

`npm run check:local-llm` は、このうち10問を実モデルで読み取り、検索条件と[規則](https://github.com/takeshy/ontoshelf/blob/main/shared/rules/assistant.md)が選ぶ操作や引数を照合する。問い合わせが必要な4問では、2つの宛先と操作結果をテスト用に用意し、定型文の中継、公開情報の取得、結果表示の呼び出しまでを確認する。実際の許可画面とコミュニティからの回答はブラウザで別に確かめる。

## 測るときの注意

- **自動操作のChromeでは、内蔵のモデルが出てこない。** Playwrightの既定の起動オプションでは「使えない」と返る。普通に起動したChromeに、あとからつなぐ。
- **GPUの判定は、1回で決めつけない。** 同じパソコンで、対象外と出た回と、使えた回があった。理由は分かっていない。状態は `chrome://on-device-internals` で見る。
- **内蔵のモデルの答えは、開き直すと変わる。** 開いたまま同じことを聞くと同じ答えになりやすいので、安定して見える。
- **打ち切りを誤答に数えない。** 測る側の時間切れと、モデルの誤りを分けて記録する。
- **キーを画面に入れない。** 通信の途中で付ければ、ページにも記録にも残らない。

## まだ確かめていないこと

- 公開中のサイトで、実際のモデルが答えるときの動き。測ったのは手元のデモだけ。
- 応募の適合チェックのうち、実際のモデルへの1回の依頼。2026-12-25に、`a9910f9` をコミットする直前の手元の5ページ（`npm run check:site`、[確認](checks.md)）と、配備した後の公開サイトのトップと質問ページが通ったが、この依頼だけは省いた。
- GPUの速いパソコンと、`nano_v3_cpu` での内蔵のモデル。
- コミュニティのサイトで、内蔵のモデルが質問をどれだけ読めるか。
- 案内役の読み違え。言っていない条件が足されて、0件になることがある。
- 内蔵のモデルは各1回が中心なので、正解の数は目安。

[^responses]: [shared/web/responses.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/responses.ts)
[^agentic]: [board/server/agentic.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/agentic.ts)
[^ask]: [board/web/ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/ask.ts)
[^ondevice]: [shared/web/on-device.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/web/on-device.ts)
[^ondeviceask]: [board/web/on-device-ask.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/on-device-ask.ts)
[^reading]: [board/web/reading.ts](https://github.com/takeshy/ontoshelf/blob/main/board/web/reading.ts)
[^chromeskills]: [Skills in Gemini in Chrome](https://developer.chrome.com/blog/skills-in-gemini-in-chrome)
