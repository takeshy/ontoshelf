---
type: "Playbook"
title: "配備（Google Cloud）"
description: "ontoshelf.com を動かしている構成と、最初と更新のときの配備手順、つまずきやすい点。"
resource: "https://ontoshelf.com"
tags: [deploy, gcp, terraform]
sources:
  - id: deploy
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/deploy.sh"
    title: "infra/cloud/deploy.sh"
  - id: tf
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/main.tf"
    title: "infra/cloud/main.tf"
  - id: compose
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml"
    title: "infra/cloud/compose.yaml"
  - id: caddy
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/Caddyfile"
    title: "infra/cloud/Caddyfile"
  - id: startup
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/startup.sh"
    title: "infra/cloud/startup.sh"
  - id: docker
    resource: "https://github.com/takeshy/ontoshelf/blob/main/Dockerfile"
    title: "Dockerfile"
  - id: readme
    resource: "https://github.com/takeshy/ontoshelf/blob/main/README.ja.md"
    title: "README.ja.md"
  - id: env
    resource: "https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/app.env.example"
    title: "infra/cloud/app.env.example"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# 配備（Google Cloud）

1台のVM（`e2-small`、東京）で、Caddy、掲示板、コミュニティの3つのコンテナを動かす。掲示板とコミュニティは同じイメージで、起動する命令だけが違う。[^tf] [^compose] [^docker] 費用が発生する。

## 構成要素

| 要素 | 役割 |
| --- | --- |
| Compute Engine | VM。SSHはIAP経由だけ |
| Firestore | 両サーバーのデータ。削除保護つき |
| Cloud Storage | 録音。30日で消える（`recording_days`） |
| Secret Manager | `app.env` を丸ごと `ontoshelf-env` に置く |
| Artifact Registry | イメージ。タグはコミットのID |

すべて `main.tf` で定義している。[^tf]

Caddyは、コミュニティのホストごとに、最初に開かれたときに証明書を取る。そのホストがあるかはコミュニティサーバーの `/tls-check` に聞く。[^caddy]

## 最初の準備

1. GoogleのOAuthクライアントを作り、掲示板とコミュニティの `<アドレス>/auth/google` を登録する。
2. `infra/cloud/app.env.example` を `app.env` に写して埋める。Gitの管理外。[^env]
3. `bash infra/cloud/deploy.sh <プロジェクトID>`。Terraformが変更の前に確認を求める。
4. 掲示板のホスト、コミュニティのホスト、そのワイルドカードを、表示されたIPアドレスに向ける。[^readme]

`gcloud`（ログイン済み）、`terraform`、`docker` が要る。[^deploy]

## 更新

コミットして、手順3をもう一度行う。VMが再起動し、数分止まる。設定だけを変えたときも同じ。VMは起動のたびに、イメージの名前と設定を読む。[^startup] [^readme]

## つまずきやすい点

- コミットしていない変更があると止まる。イメージの名前がコミットのIDだから。[^deploy]
- `app.env` に `example.com` が残っていると止まる。使わない `LIVEKIT_URL` や `MAIL_FROM` も、ひな形のままにせず空にする。[^deploy] [^env]
- Terraformの状態は `infra/cloud/terraform.tfstate` にだけある。Gitの管理外なので、控えを取る。[^readme]
- 会議サーバーはこの構成に含まれない。自宅などで動かし、出力の `recording_bucket` と `recorder_account` を使ってつなぐ（[会議サーバー](../components/meeting-server.md)）。[^readme]

起動の記録は、`gcloud compute instances get-serial-port-output ontoshelf` で見られる。[^deploy]

[^deploy]: [infra/cloud/deploy.sh](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/deploy.sh)
[^tf]: [infra/cloud/main.tf](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/main.tf)
[^compose]: [infra/cloud/compose.yaml](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/compose.yaml)
[^caddy]: [infra/cloud/Caddyfile](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/Caddyfile)
[^startup]: [infra/cloud/startup.sh](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/startup.sh)
[^docker]: [Dockerfile](https://github.com/takeshy/ontoshelf/blob/main/Dockerfile)
[^readme]: [README.ja.md](https://github.com/takeshy/ontoshelf/blob/main/README.ja.md)
[^env]: [infra/cloud/app.env.example](https://github.com/takeshy/ontoshelf/blob/main/infra/cloud/app.env.example)
