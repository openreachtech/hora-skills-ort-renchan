# Auth resolvers

Four mutations, all thin: each wires `SessionClerk` ([session-clerk](./session-clerk.md)) and `RefreshTokenExpressCookieClerk` ([cookie-context](./cookie-context.md)). Write them with [[hor-mutation-resolver]]; this reference is only the auth wiring. Both clerks are reached through getter seams (`SessionClerkCtor`, `RefreshTokenExpressCookieClerkCtor`) so tests substitute them, and every resolver below creates them the same way:

```js
createSessionClerk () {
  return this.Ctor.SessionClerkCtor.create({
    AccessTokenModel: <Actor>AccessToken,
    RefreshTokenModel: <Actor>RefreshToken,
  })
}

createCookieClerk ({
  context,
}) {
  return this.Ctor.RefreshTokenExpressCookieClerkCtor.create({
    context,
  })
}
```

## signIn

Verify the password, start a session, set the cookie **after** the write commits, return only the access token.

```js
async resolve ({
  variables: {
    input,
  },
  context,
}) {
  const validationError = this.validateInput({
    input,
  })

  if (validationError) {
    throw validationError
  }

  const passwordHashEntity = await this.findPasswordHashByEmail({
    email: input.email,
  })

  if (!passwordHashEntity) {
    throw this.errorHash.IncorrectSecret.create()
  }

  const isValidPassword = await passwordHashEntity.verifiesPassword({
    password: input.password,
  })

  if (!isValidPassword) {
    throw this.errorHash.IncorrectSecret.create()
  }

  const result = await this.createSessionClerk()
    .saveSession({
      userId: passwordHashEntity.extractUserId(),
      now: context.now,
    })

  if (result.hasError()) {
    throw new Error(result.extractErrorMessage())
  }

  this.createCookieClerk({
    context,
  })
    .saveRefreshTokenCookie({
      refreshToken: result.credentialPair.refreshToken,
    })

  return this.formatResponse({
    accessToken: result.credentialPair.accessTokenEntity.accessToken,
  })
}
```

- **A wrong email and a wrong password throw the same `IncorrectSecret`**, so the answer never says which of the two was wrong ([error-codes](./error-codes.md)).
- **The cookie is set only after `saveSession()` committed.** A cookie for a rolled-back session leaves the client holding a refresh token no row backs.

The lookup goes through the secret, the only table that holds the email ([token-models](./token-models.md#secret)):

```js
async findPasswordHashByEmail ({
  email,
}) {
  const secretEntity = await <Actor>Secret.findOne({
    where: {
      email,
    },
  })

  if (!secretEntity) {
    return null
  }

  return <Actor>PasswordHash.findOne({
    where: {
      <Actor>Id: secretEntity.extractUserId(),
    },
  })
}
```

## renewAccessToken

Authenticate from the **cookie** (the access token is usually expired when this runs, so the op skips filtering, [auth-filter](./auth-filter.md)). Rotate, set the next cookie, return the fresh access token.

```js
async resolve ({
  context,
}) {
  const sessionClerk = this.createSessionClerk()
  const cookieClerk = this.createCookieClerk({
    context,
  })

  const refreshTokenEntity = await sessionClerk.findRefreshToken({
    refreshToken: cookieClerk.extractRefreshToken(),
  })

  if (!refreshTokenEntity) {
    cookieClerk.clearRefreshTokenCookie()

    throw this.errorHash.Unauthenticated.create()
  }

  if (refreshTokenEntity.isUsed()) {
    return this.handleReusedToken({
      context,
      sessionClerk,
      cookieClerk,
      refreshTokenEntity,
    })
  }

  if (!refreshTokenEntity.isAvailable({
    pointsAt: context.now,
  })) {
    cookieClerk.clearRefreshTokenCookie()

    throw this.errorHash.Unauthenticated.create()
  }

  const result = await sessionClerk.rotateSession({
    refreshTokenEntity,
    now: context.now,
  })

  if (result.hasRotationConflict()) {
    throw this.errorHash.RefreshTokenRotationConflict.create()
  }

  if (result.hasError()) {
    throw new Error(result.extractErrorMessage())
  }

  cookieClerk.saveRefreshTokenCookie({
    refreshToken: result.credentialPair.refreshToken,
  })

  return this.formatResponse({
    accessToken: result.credentialPair.accessTokenEntity.accessToken,
  })
}
```

**A used token presented again is a leak**, so the whole series goes and the client is told to sign in again:

```js
async handleReusedToken ({
  context,
  sessionClerk,
  cookieClerk,
  refreshTokenEntity,
}) {
  const result = await sessionClerk.revokeSession({
    sessionKey: refreshTokenEntity.sessionKey,
    now: context.now,
  })

  if (result.hasError()) {
    throw new Error(result.extractErrorMessage())
  }

  cookieClerk.clearRefreshTokenCookie()

  throw this.errorHash.RefreshTokenReused.create()
}
```

The cookie is cleared only after the revocation committed, as `signOut` does. A revocation that failed leaves the series alive, and a cleared cookie would then strand a session nobody can renew or end.

### The read before the rotation is not the guard

**`isUsed()` and `isAvailable()` read the row before the rotation's transaction**, so another request can change the row between that read and the write. The write itself has to refuse a row that stopped being live: the update that spends it is guarded on `usedAt: null` **and** `revokedAt: null` ([session-clerk](./session-clerk.md#rotation-detects-reuse)). Without the second condition, a `signOut` that commits after the read leaves the update free to spend the revoked row and issue a new pair in the revoked series.

### A failed rotation is not reuse

`rotateSession()` reports an error when the guarded update spends nothing or the database fails. None of the causes shows a leak, and the resolver answers each with the code below:

| Case | What happened | Answer |
| :-- | :-- | :-- |
| the database failed | the transaction rolled back, so the presented row is still unused | a plain `Error`, which the engine answers with its `Unknown` code in production |
| another request spent the row first | two requests renewed with the same cookie at once, and the other one won | `RefreshTokenRotationConflict` |
| the series was revoked after the read | a sign-out or a reuse elsewhere already ended the session | `RefreshTokenRotationConflict` |

`result.hasRotationConflict()` is true for the last two, because the update spent nothing ([session-clerk](./session-clerk.md#rotation-detects-reuse)). The clerk cannot tell them apart without reading the row again, and the frontend need not: one more renewal ends in a fresh pair after a lost race, and in `Unauthenticated` after a revocation ([error-codes](./error-codes.md)).

A failed rotation touches neither the series nor the cookie, whichever code it ends in:

- **Revoking the series here would end a healthy session** on a database hiccup or a lost race.
- **Clearing the cookie here would erase the winner's cookie.** The browser keeps one cookie per name, and the request that won has already set the next one.

### Two tabs renewing at once

Two tabs that present the same cookie end in one of these ways, decided by when the second one reads the row:

- **It reads the row after the first one committed.** It presents a spent token, `isUsed()` is true, and the series is revoked with `RefreshTokenReused`. This stays a hard sign-out by decision: nothing on the server tells a second tab from a replay, so letting it through would give up reuse detection.
- **It reads the row before the first one committed.** Its rotation spends nothing and it receives `RefreshTokenRotationConflict`, with the series and the cookie untouched. A frontend that renews once more after the winner's cookie has landed gets its own fresh pair, and the winner's session stays valid.

The retry after a conflict is where the first case can return. A retry sent while the browser still holds the cookie both tabs presented reads the spent row, and the server answers it as reuse and revokes the series for both tabs. So the frontend of [[hof-cookie-authentication]] treats the conflict as a renewal to repeat once, after the winning renewal's response has set the next cookie, and never as the end of the session. A frontend that does not know the code falls back to its handling of any failed renewal.

A client that sends one renewal at a time across its tabs avoids all of these.

## signOut

Authenticate from the cookie, revoke the whole series, clear the cookie. **Idempotent**: a missing or unmatched cookie still clears the cookie and returns success, because signing out is never an error.

```js
async resolve ({
  context,
}) {
  const sessionClerk = this.createSessionClerk()
  const cookieClerk = this.createCookieClerk({
    context,
  })

  const refreshTokenEntity = await sessionClerk.findRefreshToken({
    refreshToken: cookieClerk.extractRefreshToken(),
  })

  const result = await this.revokeSeries({
    context,
    sessionClerk,
    refreshTokenEntity,
  })

  if (result?.hasError()) {
    throw new Error(result.extractErrorMessage())
  }

  cookieClerk.clearRefreshTokenCookie()

  return this.formatResponse()
}

async revokeSeries ({
  context,
  sessionClerk,
  refreshTokenEntity,
}) {
  if (!refreshTokenEntity) {
    return null
  }

  return sessionClerk.revokeSession({
    sessionKey: refreshTokenEntity.sessionKey,
    now: context.now,
  })
}
```

`revokeSeries()` answers `null` when the cookie matched nothing, so there is nothing to revoke and nothing failed.

## signUp

Creates the actor together with its secret (email) and password hash. The profile fields are the app's own design; the auth-specific part is enciphering the password into the password-hash table (the same enciphering `verifiesPassword` compares against, [encipher](./encipher.md)). It may start a session like `signIn`, or leave the actor to sign in afterward.

All four operations are public: they are listed in `schemasToSkipFiltering` ([auth-filter](./auth-filter.md)).
