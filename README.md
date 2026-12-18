# Hacker News サイトプラグイン（Siki）

Siki で [Hacker News](https://news.ycombinator.com/) のトップページとスレッド（記事とコメント）を閲覧するためのサイトプラグインです。閲覧専用で、書き込みはできません。

> **注意**: サイトプラグインは Siki 本体と同じ権限で動作します。このプラグインが行うのは、Hacker News の読み取り専用の API（hn.algolia.com の HN Search API と hacker-news.firebaseio.com の公式 API）の取得だけです。ファイル操作や子プロセスの起動はしません。

## 導入

Siki の「設定 › プラグイン › サイトプラグイン」の「登録一覧」から「Hacker News」を導入します。

以前の Siki に内蔵されていた Hacker News の対応は、このプラグインに置き換わりました。内蔵の対応はサイトの HTML を読んでいましたが、今の Hacker News の HTML とは合わなくなっていました。

## 対応する URL

| URL | 開くもの |
| --- | --- |
| `https://news.ycombinator.com/`、`/news`、`/front` など | トップページ（板「front」） |
| `https://news.ycombinator.com/item?id=<記事>` | 記事のスレッド |
| `https://news.ycombinator.com/item?id=<コメント>` | そのコメントのある記事のスレッドの、そのコメント |

## 動作

- トップページは HN Search API の `front_page`（今トップページに載っている記事）から作ります。並びは Search API の順で、Hacker News のトップページの順位とは一致しないことがあります。
- スレッドは、記事を 1 番目のレスにして、コメントを書かれた順に並べます。記事のレスの本文は、リンク先の URL と記事の本文です。
- コメントには通し番号がないため、Siki の番号（1 から）を振ります。一度保存したレスの番号は変わりません。サイトでコメントが消えても、保存済みのレスと番号はそのまま残り、新しいコメントは後ろに続きます。コメントの id は Siki のレスの id（`postId`）として持ち、レスへのリンク（`item?id=<コメント>`）に使います。
- 返信のコメントは、本文の先頭に返信先のレスの番号（`>>3` など）を書きます。Siki のポップアップと返信のツリーがそのまま使えます。
- コメントの URL を開くと、公式 API でコメントの親をたどって記事を探します。たどった結果は Siki を終了するまで覚えています。
- Search API には更新の有無を問い合わせる方法がないため、毎回スレッド全体を読みます。保存済みのレスしかなければ「変化なし」として扱います。

## 開発

Node.js 20 以降が必要です。

| コマンド | 内容 |
| --- | --- |
| `npm test` | `test/` の試験を実行します。手で書いた小さな JSON を使い、ネットワークには接続しません。 |
| `npm run typecheck` | TypeScript の型を検査します。 |
| `npm run build` | `dist/index.js` を作ります。 |
| `npm run validate` | ビルドしたうえで、package.json と `dist/index.js` を Siki と同じ規則で検査します。 |
| `npm run pack` | 配布用の `release/hacker_news-<version>.siki-site.zip` を作り、SHA-256 を表示します。 |

`v1.0.0` のようなタグを push すると、GitHub Actions（`release.yml`）が zip を作って Release に添付します。新しい版は、登録一覧（[sikiapp/siki-site-plugins](https://github.com/sikiapp/siki-site-plugins)）の `index.json` の `versions` に追加します。

SDK は npm の [`@romtenma/siki-site-plugin-sdk`](https://www.npmjs.com/package/@romtenma/siki-site-plugin-sdk) を使います。プラグインが SDK から使うのは型と `numberPosts`（`@romtenma/siki-site-plugin-sdk/numbering`）だけで、`dist/index.js` には `src/index.ts` のコードとその小さなモジュールだけが入ります。

## ライセンス

MIT
