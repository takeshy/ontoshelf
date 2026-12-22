# 会議サーバー（自宅のMacで常時起動）

LiveKitはMacで直接動かし、録音（Egress）、Redis、証明書（Caddy）はDockerで動かす。MacのDockerは外から届くアドレスを隠すため、LiveKitを中に入れると通話がつながりにくい。

## 用意

1. ドメインを自宅の外側のIPアドレスに向ける。
2. ルーターで、次のポートをこのMacに転送する。Macのファイアウォールでも許可する。

   | ポート | 用途 |
   | --- | --- |
   | TCP 80、443 | 証明書の取得と接続 |
   | TCP 7881 | UDPが使えない人の音声と映像 |
   | UDP 7882–7885 | 音声と映像 |

3. `brew install livekit` と Docker Desktop。
4. `.env.example` を `.env` に写し、`livekit-server generate-keys` のキーを入れる。
5. `egress.yaml` の `BUCKET_NAME` を、Terraformの出力 `recording_bucket` にする。
6. 出力 `recorder_account` のサービスアカウントの鍵を作り、`recorder.json` として置く。この鍵でできるのは録音の追加だけ。Gitには入らない。

## 動かす

```sh
bash start.sh
```

`https://<ドメイン>/` が `OK` を返せば届いている。自宅の中からは、ルーターによって外側のアドレスに届かないことがあるので、携帯回線などでも確かめる。

サイト側には同じキーと、`LIVEKIT_URL=wss://<ドメイン>`、`RECORDING_BUCKET` を設定する。

- `start.sh` は動いている間、電源につないだMacを眠らせない。Macを再起動したら、もう一度動かす。
- 応答がないとき、入室画面は「準備中」と出して10秒ごとにやり直し、主催の管理画面に知らせが出る。
- 企業などTCP 443しか通さないネットワークの人は入れない。必要ならTURNを足す。
