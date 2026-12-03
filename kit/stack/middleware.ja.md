# ミドルウェアと、API スタイルの既定

*[English](./middleware.md)*

backend の横で何が動くか、そのうち何が落とせないか、そして API スタイルについて何も言っていない spec は何を選んだことになるか。宣言はあくまで spec 自身の表です。この文書は、その既定値と結合規則の出どころです。

## 既定のミドルウェア

spec の手動確認表の出発点。プロジェクトが実際に何を使うかは spec が宣言し、そこに書くバージョンはサーバー自身のもの、CI と一致するものです。

| Middleware | Version | profile | 用途 |
|---|---|---|---|
| MariaDB | 10.5.12 | (default) | 主データストア |
| Redis | 7.4 | (default) | キューのストア(BullMQ) |
| MinIO | latest | `minio` | S3 互換オブジェクトストレージ |
| Elasticsearch | (なし) | `elasticsearch` | 検索。導入するバージョンで |
| Kafka | (なし) | `kafka` | イベントストリーミング。導入するバージョンで |
| Qdrant | (なし) | `qdrant` | ベクトル検索。導入するバージョンで |

**npm 依存のバージョンではなく、サーバーのバージョンを書く。** npm クライアントライブラリのバージョンは、接続先サーバーについて何も言いません。

**ミドルウェアを使うのは backend だけです。** frontend リポジトリは DB クライアントも Redis クライアントも持ちません。

## 表を縛る規則

- **バックグラウンドジョブのあるプロジェクトで Redis は落とせない。** Job 規約は BullMQ に乗り、BullMQ は Redis を必要とします。background-jobs セクションに行が 1 つでもある spec は、手動確認表にも Redis を宣言しなければなりません
- **プロファイルは spec が有効化する。手作業ではない。** どのオプションサービスをローカルで動かすかは、spec の手動確認セクションに従い、`COMPOSE_PROFILES` を通して決まります([`origins/renchan.ja.md`](./origins/renchan.ja.md))
- **MariaDB のバージョンは CI(`test-with-mariadb.yml`)と一致させる。** ローカルで通るものが CI でも通るように
- **別のデータベースを宣言する spec は、`/hora-setup` の step 7 で切り替える**。切り替えが何を変えるかは [`origins/renchan.ja.md`](./origins/renchan.ja.md) にあります

## API スタイルの既定

**サーバーのプロトコルを何も指定していない spec は、プロジェクトの既定を選んだことになります。** 既定は `.hora/stack/resolved.json` の `stack.defaultProtocol` から読み、決め打ちしません。

**既定以外のプロトコルで話すサーバーには、理由の明記が必要です。** REST を選ぶ理由として数えられるもの:

- すでに存在し、すでに REST を話す消費者
- GraphQL を話せない第三者(webhook、コールバック、デバイスなど)
- GraphQL が不得手な転送: ファイルダウンロード、リダイレクト、生のペイロード
- 固定の URL 形状が契約の一部である公開サーフェス

**1 つの backend にサーバー単位で両方が同居してよく、それを宣言する場所は spec のサーバー表です。** spec に属するのは、どのサーバーが存在し、誰がそれぞれを消費し、なぜか、です。
