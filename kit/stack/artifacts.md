# What each API kind produces

*[日本語](./artifacts.ja.md)*

The spec states the kind of every operation (`query`, `mutation`, `subscription`, or REST) and the kind is never inferred. The build checkpoints branch on that value; **what each value actually produces, at each layer, is this stack's answer and lives here.** How any of it is *written* stays with the equipped skills and the real trees.

## The contract a server's consumers read

One contract file per server whose consumer is elsewhere, under `.hora/contracts/<version>/`:

| The server's protocol | The contract file |
|---|---|
| GraphQL | the SDL, as `<server>.graphql` |
| REST | the route table (method, path, renderer, request and response shapes) as `<server>.md` |

A server whose only consumer lives in the same repository (a worker) needs no contract file.

## At schema design

| Kind | What has to be designed |
|---|---|
| GraphQL query | the SDL for the operation |
| GraphQL mutation | the SDL for the operation |
| GraphQL subscription | the SDL, plus the schema half of a subscription resolver |
| REST | the renderer's route and version |

**Type interfaces and constants belong to schema design.** A `.d.ts` under `types/resolvers/` and an enum-like constant are the schema expressed as types, and the stub already needs both before the real implementation exists.

## At the actual implementation

| Kind | What has to be implemented |
|---|---|
| GraphQL query | a query resolver |
| GraphQL mutation | a mutation resolver |
| GraphQL subscription | a subscription resolver |
| REST | the renderer itself |

## Serving the stub alone

The build asks for a **stub-only launch target** beside the **actual launch target**. The usual server cannot be the first. An engine reads two resolver pools from its static `config`, `actualResolversPath` and `stubResolversPath`, and where both hold an operation the actual resolver answers (`GraphqlResolversBuilder#buildResolverHash()` in `@openreachtech/renchan`). Once an actual implementation exists, the usual server answers that operation with it.

**`actualResolversPath: null` is the seam.** The config types the field `string | null`. With `null` the engine never loads the actual pool, so no actual resolver module is imported and every operation answers from the stub pool. Start the target from an entry of its own, `server/stub-only.js` beside the usual `server/index.js`, with one subclass per GraphQL engine the frontend calls, the way the usual entry starts its servers:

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

- **Named post-workers are off too.** A post-worker answers by operation name, whichever pool resolved it, so `postWorkersPath: null` keeps a stub mutation from running the one behind it. The engine's own `defineOnResolved()` hook still runs here, so where the app does real work in it, the stub subclass overrides it to do nothing
- **The builder is the app's `AppGraphqlServerBuilder`**, as in the usual entry, so the error messages of this target mask input values as well (`/hor-graphql-server-engine`)
- **Nothing the usual server runs changes.** The default precedence, the usual entry, the pm2 config and every production path stay as they are, and none of them imports this entry. The usual server is the actual launch target
- **The port is one the usual servers do not take**, on `127.0.0.1` like theirs
- **No filter runs on this target.** An engine attaches its filters, the access check among them, only to operations the actual pool names. A refusal from a filter is evidence of the actual target alone
- **A REST renderer has no stub pool**, so this target serves GraphQL operations only. A checkpoint that needs a stub-only answer takes a REST endpoint's answer from a double on the frontend side instead, one that answers the response shape the route table in `.hora/contracts/<version>/<server>.md` states, and records that the double answered it, not this target. The endpoint's first answer from the backend comes from the actual launch target
- **Check which implementation answered, never only that one did.** Ask both targets an operation both pools hold, and expect the stub's literal from this one
