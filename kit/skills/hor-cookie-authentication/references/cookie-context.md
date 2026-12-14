# Refresh-token cookie

The refresh token reaches the browser only as an `HttpOnly` cookie, so no page script can read it. All cookie logic lives in `RefreshTokenExpressCookieClerk` (`server/graphql/contexts/tools/`), not on the context — the context stays a plain DTO. A session resolver builds a clerk from the `context` it receives in `resolve()`; every other resolver never touches it.

```js
const cookieClerk = RefreshTokenExpressCookieClerk.create({ context })

cookieClerk.saveRefreshTokenCookie({ refreshToken }) // sign-in / renew
cookieClerk.clearRefreshTokenCookie()                // sign-out, or not-found
const presented = cookieClerk.extractRefreshToken()  // renew / sign-out only
```

## Config comes from the engine

Cookie name, lifetime, `secure`, `sameSite`, `httpOnly` are read from the engine config the context carries, so they change in one place — the engine. The path is the engine's GraphQL endpoint, so the cookie stays off every other route.

```js
get refreshTokenCookieConfig () {
  return this.context.config.refreshTokenCookie
}

get refreshTokenCookiePath () {
  return this.context.config.graphqlEndpoint // cookie scoped to this endpoint only
}
```

The engine supplies that config per audience, and the cookie name differs per audience ([environment](./environment.md#4-cookie-name-constant-per-audience) for where it is set):

```js
static buildRefreshTokenCookieConfig () {
  return {
    ...this.refreshTokenCookieConfig,
    name: REFRESH_TOKEN_COOKIE.<AUDIENCE>.NAME,
  }
}
```

## Clearing must match the write

Clearing presents the same attributes as the write, minus the lifetime. The write uses the attributes plus `maxAge`; clearing uses the attributes alone. A mismatch leaves the browser holding the original cookie, and the session appears to survive sign-out.

```js
buildRefreshTokenCookieOptionHash () {
  return {
    ...this.buildRefreshTokenCookieAttributeHash(), // httpOnly, secure, sameSite, path
    maxAge: this.refreshTokenMaxAgeMilliseconds,
  }
}
```

## Reading is not authenticating

`extractRefreshToken()` only reads the value. **Only `renewAccessToken` and `signOut` may treat it as a credential** — every other operation authenticates by the access-token header ([auth-filter](./auth-filter.md)).

## A same-site request on the cookie mutations

**A page on the same site can call `renewAccessToken` and `signOut`, and the skill accepts that.** `SameSite=lax` sends the cookie on every request from the same site, and the browser sends a cross-origin `multipart/form-data` POST without a preflight, because that content type needs none. So a page on another subdomain of the same registrable domain can sign the user out or rotate the refresh token.

- **It cannot read the answer while CORS lets no other origin read with credentials.** The boilerplate's CORS lists exact origins and sends no `Access-Control-Allow-Credentials`, so the fresh access token never reaches that page, and at worst the session ends and the user signs in again. A CORS rule that admits the site's subdomains, as `/hor-security-audit` (check 10) suggests, together with `credentials: true`, hands that page the fresh access token from `renewAccessToken`. Where both hold, the `Origin` check below is required, not optional.
- **`SameSite=strict` changes nothing here.** It holds the cookie back from a cross-site request, and this one is same-site.

**Where a page on the same site is not trusted**, such as a subdomain another party runs, refuse the request before any resolver runs. Put an Express middleware first in the engine's `collectMiddleware()` ([[hor-graphql-server-engine]], §6) that answers `403` to a request whose `Origin` header is present and is not the frontend's own. A browser sends `Origin` on every cross-origin POST, so the check stops exactly these requests and leaves a tool that sends none alone.
