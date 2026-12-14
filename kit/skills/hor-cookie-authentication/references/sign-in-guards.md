# Sign-in guards

`signIn` is public and checks a password, so it is the operation an attacker repeats. Set these guards on the engine that holds it ([[hor-graphql-server-engine]]).

## Rate limit

**The sign-in mutation is rate-limited per client address.** `@openreachtech/renchan` ships no rate limiter, so the engine mounts an Express one in its own `collectMiddleware()`. The example uses `express-rate-limit` (`7` or later, where the cap is named `limit`), a dependency the app installs itself:

```js
import {
  rateLimit,
} from 'express-rate-limit'

/** @override */
collectMiddleware () {
  return [
    ...this.composeExpressMiddleware(),
    express.json({ /* as the engine declares it */ }),
    express.static(this.config.staticPath),
    graphqlUploadExpressWithResolvingContentType({ maxFileSize: 10000000, maxFiles: 10 }),
    express.urlencoded({ /* as the engine declares it */ }),
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      skip: req => !/\bsignIn\b/u.test(req.body?.query ?? ''),
    }),
  ]
}
```

- **It comes after the body parsers.** Only then does `req.body.query` hold the document, whether the request arrived as JSON or as `multipart/form-data`.
- **It counts every request whose document names `signIn`.** A query that only mentions the word is counted too, which errs on the side of the limit. A request cannot call `signIn` without naming it.
- **It keys on the address Express trusts.** Behind a proxy, set `trust proxy` to the proxy chain, or one client rotating `X-Forwarded-For` counts as many (`/hor-security-audit`, check 11).
- **A WebSocket never passes through it.** On the endpoint that holds `signIn`, turn the socket off with `config.graphqlServer.skipsWebSocket: true` when it serves no subscription, or refuse `signIn` in `onSubscribe` ([[hor-graphql-server-engine]], §9).
- **One request is still many attempts without the alias cap below.** The limiter counts requests, and aliases put several `signIn` fields into one.

## Alias cap

**The endpoint that holds `signIn` caps the aliased fields of one document.** `a1: signIn(...) a2: signIn(...)` checks one password per alias, so a document with a thousand aliases is a thousand attempts the rate limit counts once. `@openreachtech/renchan` caps the depth of a document (`maxDocumentDepth`) but not its aliases, so the engine adds a request validator of its own beside the depth cap. The request validators and the `BaseGraphqlRequestValidator` export arrived in `@openreachtech/renchan` `2.10.0`:

```js
import {
  BaseGraphqlRequestValidator,
} from '@openreachtech/renchan'

export default class TooManyAliasesGraphqlRequestValidator extends BaseGraphqlRequestValidator {
  /** @override */
  static get errorName () {
    return 'TooManyAliases'
  }

  /**
   * get: the most aliased fields one document may carry.
   *
   * @returns {number}
   */
  static get maxAliasCount () {
    return 10
  }

  /** @override */
  get Ctor () {
    return /** @type {typeof TooManyAliasesGraphqlRequestValidator} */ (this.constructor)
  }

  /** @override */
  defineValidationRule () {
    return context => ({
      Document: node => {
        const aliasCount = node.definitions
          .reduce((count, it) => count + this.countAliases({ selectionSet: it.selectionSet }), 0)

        if (aliasCount <= this.Ctor.maxAliasCount) {
          return
        }

        const error = this.createError({
          value: {
            aliasCount,
            maxAliasCount: this.Ctor.maxAliasCount,
          },
        })

        context.reportError(error.toGraphQLError())
      },
    })
  }

  /**
   * Count the aliased fields under a selection set, fragments included where they are defined.
   *
   * @param {{
   *   selectionSet: import('graphql').SelectionSetNode | undefined
   * }} params - Parameters.
   * @returns {number}
   */
  countAliases ({
    selectionSet,
  }) {
    return (selectionSet?.selections ?? [])
      .reduce((count, it) => count
        + (it.alias ? 1 : 0)
        + this.countAliases({ selectionSet: it.selectionSet }), 0)
  }
}
```

```js
// the engine that holds signIn
/** @override */
static collectGraphqlRequestValidatorCtors () {
  return [
    ...super.collectGraphqlRequestValidatorCtors(),
    TooManyAliasesGraphqlRequestValidator,
  ]
}
```

- **It runs in every environment.** The depth cap watches production alone. The alias cap guards a password check, which a development stack exposes as well, so `isAcceptable()` keeps the base's `true`.
- **Give `TooManyAliases` a code in `standardErrorCodeHash`** of the app base, which `buildErrorHash()` turns into the engine's error hash ([[hor-graphql-server-engine]], §6). `resolveErrorCtor()` falls back to `Unknown` for a name the hash does not hold, and the client then cannot tell the refusal from a crash.
- **The cap counts every aliased field, not only `signIn`.** Set `maxAliasCount` above the most aliases a screen of the app legitimately sends in one document.
- **It counts a fragment once, where it is defined.** A fragment spread twice at the root merges into the same fields, so `signIn` inside it runs once, as the count says.
