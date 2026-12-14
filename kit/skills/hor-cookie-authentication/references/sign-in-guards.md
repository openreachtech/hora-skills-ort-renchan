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
