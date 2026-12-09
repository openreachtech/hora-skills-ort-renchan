# Environment & config

Set these up once per project, before (or alongside) building the auth cluster. The boilerplate already carries most of it: `BaseAppGraphqlServerEngine` assembles the cookie config, and `constants/authConstants.cjs` names the cookies. Steps:

## 1. Dependency

The cookie clerk ([cookie-context](./cookie-context.md)) parses and writes cookies with the `cookie` package. Add it:

```
npm install cookie
```

## 2. The two lifetimes

A session has two lifetimes, and they are set in different places:

| Lifetime | Set by | Default |
| :-- | :-- | :-- |
| the refresh-token row (`expiredAt`) | the module constant `LIFETIME_DAYS` of `<Actor>RefreshToken` | 14 days |
| the refresh-token cookie (`maxAge`) | `AUTH_REFRESH_TOKEN_TTL_DAYS`, read by the engine | 14 days, when the variable is empty |
| the access token | the module constant of `<Actor>AccessToken` | 15 minutes, never from the environment |

**The row's lifetime is a constant because nothing hands the model the environment.** `SessionClerk` builds each token through `buildWithGeneratedAttributes()` with `userId`, `sessionKey`, `generatedAt` and, for the refresh token, its plain `refreshToken` ([token-models](./token-models.md#how-each-token-is-stored)), so the model has no `env` to read.

**Keep the row and the cookie at the same number.** Changing one means changing the other in the same commit. The row's `expiredAt` is the one that decides, and a mismatch costs this much:

- **A cookie that outlives its row** is presented after the row expired. `renewAccessToken` refuses it as `Unauthenticated` and clears it, so the session ends on the row's day.
- **A row that outlives its cookie** is never presented again once the browser drops the cookie, so the session ends on the cookie's day, earlier than the row says.

## 3. Auth env vars

The boilerplate's env facade (`app/globals/env.js` + `env.cjs`) declares five `AUTH_*` variables, left empty for each app to fill. The engine reads two of them, through the facade (`env.AUTH_*`), never `process.env` directly:

| Variable | Read by `BaseAppGraphqlServerEngine` | Effect |
| :-- | :-- | :-- |
| `AUTH_REFRESH_TOKEN_TTL_DAYS` | `.get:refreshTokenCookieLifetimeDays` | the cookie's lifetime in days, 14 when empty |
| `AUTH_COOKIE_SECURE` | `.get:usesSecureRefreshTokenCookie` | `Secure` stays on unless the value is exactly `false` |
| `AUTH_COOKIE_SAME_SITE` | nothing | `SameSite` is fixed to `lax` in `.get:refreshTokenCookieConfig` |
| `AUTH_COOKIE_PATH` | nothing | the path is the engine's `graphqlEndpoint` ([cookie-context](./cookie-context.md#config-comes-from-the-engine)) |
| `AUTH_COOKIE_DOMAIN` | nothing | no `Domain` is set, on purpose: naming one widens the cookie to every subdomain |

An app that wants one of the last three read from the environment changes the engine that reads it, not only the variable.

## 4. Cookie-name constant, per audience

Each audience's refresh cookie has its own name, so two audiences never collide. The audience is the GraphQL engine the cookie belongs to, and the cookie's path is that engine's endpoint, so an actor served by two engines holds two cookies. The names live in a constant ([[hor-constant-definition]]): a CommonJS master under `constants/` plus its ESM bridge. The boilerplate ships one name per engine it carries:

```js
// constants/authConstants.cjs
module.exports = {
  REFRESH_TOKEN_COOKIE: {
    CUSTOMER: {
      NAME: 'customer_refresh_token',
    },
    ADMIN: {
      NAME: 'admin_refresh_token',
    },
  },
}
```

A new engine adds a key of its own beside these.

## 5. Engine cookie config

Each engine assembles the cookie config the context and clerk read: the shared attributes from the app base, plus its own name ([cookie-context](./cookie-context.md)):

```js
static buildRefreshTokenCookieConfig () {
  return {
    ...this.refreshTokenCookieConfig,
    name: REFRESH_TOKEN_COOKIE.<AUDIENCE>.NAME,
  }
}
```

`<AUDIENCE>` is the engine's key in `REFRESH_TOKEN_COOKIE` (`CUSTOMER` for `CustomerGraphqlServerEngine`), whichever actor signs in there.

## 6. TLS

`Secure` requires HTTPS: over plain HTTP the browser drops a `Secure` cookie. A plain-HTTP development host sets `AUTH_COOKIE_SECURE=false`; every other host leaves it empty, which keeps `Secure` on. It pairs with serving the frontend same-origin ([[hof-cookie-authentication]]).
