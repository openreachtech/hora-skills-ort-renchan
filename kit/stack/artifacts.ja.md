# API 種別ごとに何が生み出されるか

*[English](./artifacts.md)*

spec はすべての操作の種別(`query` / `mutation` / `subscription` / REST)を明記し、種別は決して推測されません。ビルドのチェックポイントはその値で分岐します。**それぞれの値が各レイヤーで実際に何を生み出すかは、このスタックの答えであり、ここにあります。** それらを*どう書くか*は、装備されたスキルと実物の木のものです。

## サーバーの消費者が読む契約

消費者が別の場所にいるサーバーごとに 1 つの契約ファイルを `.hora/contracts/<version>/` に置きます:

| サーバーのプロトコル | 契約ファイル |
|---|---|
| GraphQL | SDL。`<server>.graphql` として |
| REST | ルート表(method、path、renderer、リクエストとレスポンスの形)を `<server>.md` として |

唯一の消費者が同じリポジトリにいるサーバー(worker)に契約ファイルは要りません。

## スキーマ設計で

| 種別 | 設計されるもの |
|---|---|
| GraphQL query | その操作の SDL |
| GraphQL mutation | その操作の SDL |
| GraphQL subscription | SDL に加え、subscription resolver のスキーマ側半分 |
| REST | renderer のルートとバージョン |

**型インターフェースと定数はスキーマ設計に属します。** `types/resolvers/` 配下の `.d.ts` や enum 的な定数は、型として表現されたスキーマで、実物の実装が存在する前に、スタブがすでに両方を必要とします。

## 実物の実装で

| 種別 | 実装されるもの |
|---|---|
| GraphQL query | query resolver |
| GraphQL mutation | mutation resolver |
| GraphQL subscription | subscription resolver |
| REST | renderer そのもの |

## スタブだけを配信する

ビルドは **actual launch target** と並べて **stub-only launch target** を求めます。通常のサーバーは前者にはなれません。エンジンは静的な `config` から `actualResolversPath` と `stubResolversPath` の 2 つの resolver プールを読み、両方が同じ操作を持つときは actual の resolver が答えます(`@openreachtech/renchan` の `GraphqlResolversBuilder#buildResolverHash()`)。actual の実装ができた時点で、通常のサーバーはその操作に actual で答えます。

**継ぎ目は `actualResolversPath: null` です。** config はこのフィールドを `string | null` と型付けしています。`null` ならエンジンは actual のプールを読み込まず、actual の resolver モジュールは 1 つも import されず、すべての操作がスタブのプールから答えます。このターゲットは通常の `server/index.js` と並ぶ専用のエントリ `server/stub-only.js` から、frontend が呼ぶ GraphQL エンジンごとに 1 つのサブクラスで、通常のエントリがサーバーを起動するのと同じやり方で起動します:

```js
import activate from '../sequelize/_.js'

import AppGraphqlServerBuilder from './graphql/AppGraphqlServerBuilder.js'
import CustomerGraphqlServerEngine from './graphql/CustomerGraphqlServerEngine.js'

class StubOnlyCustomerGraphqlServerEngine extends CustomerGraphqlServerEngine {
  /** @override */
  static get config () {
    return {
      ...super.config,
      actualResolversPath: null,
      postWorkersPath: null,
    }
  }
}

await activate()

AppGraphqlServerBuilder.createAsync({
  Engine: StubOnlyCustomerGraphqlServerEngine,
})
  .then(builder =>
    builder.buildHttpServer()
      .listen(3910, '127.0.0.1')
  )
```

- **名前付きの post-worker も止めます。** post-worker はどちらのプールが解決したかに関係なく操作名で動くので、`postWorkersPath: null` がスタブの mutation からその処理を走らせないようにします。エンジン自身の `defineOnResolved()` フックはここでも動くので、アプリがそこで実際の処理をしているなら、スタブのサブクラスはそれを何もしないものに上書きします
- **ビルダーは通常のエントリと同じくアプリの `AppGraphqlServerBuilder` です。** このターゲットのエラーメッセージも入力値を伏せます(`/hor-graphql-server-engine`)
- **通常のサーバーが動かすものは何も変わりません。** 既定の優先順位、通常のエントリ、pm2 の設定、本番のすべての経路はそのままで、どれもこのエントリを import しません。通常のサーバーが actual launch target です
- **ポートは通常のサーバーが使わないもの**にし、通常のサーバーと同じく `127.0.0.1` に置きます
- **このターゲットでは filter が 1 つも動きません。** エンジンは filter(アクセスチェックを含む)を actual のプールが名指す操作にだけ付けます。filter による拒否は actual のターゲットだけの証拠です
- **REST の renderer にはスタブのプールがありません。** このターゲットが配信するのは GraphQL の操作だけです。スタブだけの応答を求めるチェックポイントは、REST のエンドポイントの応答を代わりに frontend 側の代役から受けます。代役は `.hora/contracts/<version>/<server>.md` のルート表が示すレスポンスの形で答え、答えたのはこのターゲットではなく代役だと記録します。そのエンドポイントがバックエンドから最初に答えを返すのは actual launch target です
- **どの実装が答えたかを確かめ、答えたことだけで済ませません。** 両方のプールが持つ操作を両方のターゲットに尋ね、このターゲットからはスタブのリテラルを期待します
