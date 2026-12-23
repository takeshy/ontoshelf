---
type: "Service"
title: "会議サーバー（LiveKit）"
description: "会議と音声録音を受け持つLiveKit一式。自宅のパソコンでも動く構成で、録音はフォルダーかCloud Storageに置く。"
tags: [livekit, meeting, recording]
sources:
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/README.md"
    title: "packages/ontoshelf/livekit/README.md"
  - id: compose
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/compose.yaml"
    title: "packages/ontoshelf/livekit/compose.yaml"
  - id: config
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/livekit.yaml"
    title: "packages/ontoshelf/livekit/livekit.yaml"
  - id: start
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/start.sh"
    title: "packages/ontoshelf/livekit/start.sh"
  - id: meeting
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/meeting.ts"
    title: "packages/ontoshelf/server/meeting.ts"
  - id: tf
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/main.tf"
    title: "infra/cloud/main.tf"
generated: { by: "claude-code/2.1.357", at: "2026-12-23T12:32:24Z" }
---

# 会議サーバー（LiveKit）

会議サーバーは任意。なくても勉強会サーバーは動き、主催が別のサービスのアドレスを登録できる（[会議](../flows/meeting.md)）。

## 構成

LiveKit本体はパソコンの上で直接動かし、録音（egress）、Redis、CaddyをDockerで動かす。MacのDockerでは、通話に要る本当のネットワークのアドレスが隠れるため。[^config] [^compose]

| ポート | 用途 |
| --- | --- |
| TCP 80、443 | 証明書と接続 |
| TCP 7881 | UDPが使えないときの音声と映像 |
| UDP 7882–7885 | 音声と映像 |

起動は `bash start.sh`。手順は、フォルダーの中の `README.md` にある。[^readme] [^start]

## 部屋を作れるのは勉強会サーバーだけ

`auto_create: false` なので、入室の確認を通った人が来たときに勉強会サーバーが作った部屋だけが開く。[^config]

## 録音の置き場

| 設定 | 置き場 | 消し方 |
| --- | --- | --- |
| `RECORDINGS_DIR` | 同じパソコンのフォルダー | 勉強会サーバーが1日1回、`RECORDING_DAYS`（既定30日）を過ぎたものを消す |
| `RECORDING_BUCKET` | Cloud Storage | バケットの規則が消す（既定30日） |

録音は音声だけのOGG。[^meeting] バケットを使うとき、録音する側の鍵にできるのはファイルの追加だけで、読むことはできない。[^tf]

## 制限

TCP 443しか通さないネットワークの人は入れない。TURNサーバーが要るが、この構成には入っていない。[^readme]

[^readme]: [packages/ontoshelf/livekit/README.md](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/README.md)
[^compose]: [packages/ontoshelf/livekit/compose.yaml](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/compose.yaml)
[^config]: [packages/ontoshelf/livekit/livekit.yaml](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/livekit.yaml)
[^start]: [packages/ontoshelf/livekit/start.sh](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/livekit/start.sh)
[^meeting]: [packages/ontoshelf/server/meeting.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontoshelf/server/meeting.ts)
[^tf]: [infra/cloud/main.tf](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/main.tf)
