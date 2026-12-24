---
type: "Flow"
title: "ログイン"
description: "Googleログイン、サブドメインへ結果を渡すチケット、30日のセッション、デモ用リンク、手元用ログイン。"
tags: [flow, auth, oauth]
sources:
  - id: auth
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/auth.ts"
    title: "shared/server/auth.ts"
  - id: web
    resource: "https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts"
    title: "shared/server/web.ts"
  - id: app
    resource: "https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts"
    title: "packages/ontogather/server/app.ts"
  - id: tests
    resource: "https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts"
    title: "tests/site.test.ts"
  - id: boardapp
    resource: "https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts"
    title: "board/server/app.ts"
generated: { by: "claude-code/2.1.357", at: "2026-12-24T13:01:58Z" }
---

# ログイン

Googleとのやりとりは、サーバーの `ORIGIN` でだけ行う。コミュニティごとのサブドメインには、一度だけ使えるチケットで結果を渡す。リダイレクト先の登録が1つで済む。[^auth]

```mermaid
sequenceDiagram
  participant V as ブラウザ
  participant S as コミュニティのサイト
  participant H as ORIGIN
  participant G as Google
  V->>S: /auth/login
  S-->>V: nonceのCookieを置き、ORIGINへ
  V->>H: /auth/login?host&nonce
  H-->>V: Googleへ（state、PKCE）
  V->>G: ログイン
  G-->>V: codeを持って戻る
  V->>H: /auth/google
  H-->>V: チケットを持って元のサイトへ
  V->>S: /auth/complete?ticket
  S-->>V: そのサイトのセッション
```

`ORIGIN` ですでにログインしていれば、Googleへは行かずにチケットを出す。[^web]

## 約束

- チケットは60秒、1回限り。頼んだホストの、頼んだブラウザでしか使えない。[^auth]
- セッションは30日。Cookieの値そのものは保存せず、ハッシュで引く。[^auth]
- ログイン後の行き先は、同じサイトの中のパスだけ。[^auth]
- コミュニティのサイトでログアウトすると、`ORIGIN` 側もログアウトする。残すと、次に誰なのかを聞かずに入れてしまうため。[^web]
- Cookieの名前は、掲示板が `ob_`、コミュニティが `om_` で始まる。同じホストの別ポートでも混ざらない。[^boardapp] [^app]

有効期限と1回限りであることにはテストがある。[^tests]

## Google以外の入り方

| 方法 | 条件 | 内容 |
| --- | --- | --- |
| デモ用リンク `/auth/demo/<鍵>` | `DEMO_LOGIN_KEY`、`MANY_GROUPS` | ブラウザごとに別の「Demo Visitor」になる。ボタンを押すまでログインしない[^app] |
| 手元用 `/auth/dev` | `DEV_LOGIN=true` | 架空の人物から選ぶ。httpsのサイトでは起動時に拒む[^web] |

[^auth]: [shared/server/auth.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/auth.ts)
[^web]: [shared/server/web.ts](https://github.com/takeshy/ontoshelf/blob/main/shared/server/web.ts)
[^app]: [packages/ontogather/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/packages/ontogather/server/app.ts)
[^tests]: [tests/site.test.ts](https://github.com/takeshy/ontoshelf/blob/main/tests/site.test.ts)
[^boardapp]: [board/server/app.ts](https://github.com/takeshy/ontoshelf/blob/main/board/server/app.ts)
