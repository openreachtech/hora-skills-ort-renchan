# Session clerk

`app/session/SessionClerk.js` is the single window over the token tables — every find / save / update / delete across the access and refresh token tables. Resolvers depend only on it and never touch the tables. The **token models are injected**, so both audiences share one implementation.

```js
const sessionClerk = SessionClerk.create({
  AccessTokenModel: <Actor>AccessToken,
  RefreshTokenModel: <Actor>RefreshToken,
})
```

## Throwable-save, result objects

Each public write self-resolves a transaction and returns a **result object** rather than throwing — a throw rolls the transaction back and comes back as `result.error`. Naming the error is left to the resolver.

- `saveSession({ userId, now })` → `SavingSessionResult` — starts a new series (access + refresh pair). `result.credentialPair` is `{ accessTokenEntity, refreshTokenEntity, refreshToken }`, where `refreshToken` is the plaintext for the cookie.
- `rotateSession({ refreshTokenEntity, now })` → `SavingSessionResult`, spending the presented refresh row (`usedAt`), deleting the existing access tokens of the series via `deleteAllAccessTokens`, and issuing the next pair in the same `sessionKey`.
  - `result.hasRotationConflict()` is true when the guarded update spent nothing ([below](#rotation-detects-reuse)).
- `revokeSession({ sessionKey, now })` → `RevokingSessionResult` — revokes every refresh token in the series and deletes its access tokens.
- `findRefreshToken({ refreshToken })` → the row, looked up by digest, or `null`.

```js
const result = await sessionClerk.saveSession({
  userId,
  now: context.now,
})

if (result.hasError()) {
  throw new Error(result.extractErrorMessage())
}

// result.credentialPair.refreshToken → hand to the cookie clerk
// result.credentialPair.accessTokenEntity.accessToken → the response body
```

## Rotation detects reuse

Rotation spends the presented row with an update guarded on `usedAt: null` and `revokedAt: null`, so a row spent or revoked since the resolver read it updates nothing, and no pair is issued. `spendRefreshToken()` of `renchan-boilerplate` `1.19.8` guards on `usedAt: null` alone, so an app on it adds `revokedAt: null` to its `where` in its own `app/session/SessionClerk.js`, and `1.19.9` guards on both. The resolver reads `refreshTokenEntity.isUsed()` and treats a used row as a leak ([resolvers](./resolvers.md)). Revocation is keyed on `sessionKey`, so it takes down the whole series at once.

An update that spends nothing reports a `RotationConflictError`, and `SavingSessionResult#hasRotationConflict()` answers whether the caught error is one. A database failure stays a plain `Error`, so the resolver answers the two with different codes ([error-codes](./error-codes.md)). The error class and the predicate ship from `renchan-boilerplate` `1.19.9`. An app on `1.19.8` adds both to its own `app/session/`, and returns `RotationConflictError.create()` in place of the plain `Error` its `rotateSession()` builds when `updatedCount` is `0`. The error survives the self-resolved transaction, because `invokeRotateSession()` rethrows the same instance and wraps it again.

## Rotation retires the replaced access token

After `spendRefreshToken()` confirms the guarded update spent a row (`updatedCount > 0`), `rotateSession()` deletes the series's existing access tokens by calling `deleteAllAccessTokens({ sessionKey: refreshTokenEntity.sessionKey, transaction })` inside the same transaction before `saveTokenPair()`. Because the delete runs after the spend guard, a rotation conflict (`updatedCount === 0`) rolls back without touching the live access token. Because it runs before `saveTokenPair()`, only the replaced access token rows are removed, and the freshly issued access token becomes the sole active row for that `sessionKey` instead of leaving the previous token valid until its 15-minute expiry.

`renchan-boilerplate` does not yet call `deleteAllAccessTokens()` inside `rotateSession()`, so an application built from it adds `await this.deleteAllAccessTokens({ sessionKey: refreshTokenEntity.sessionKey, transaction })` to its own `app/session/SessionClerk.js` between the `updatedCount === 0` guard and `saveTokenPair()` until the boilerplate carries that step.

## Transactions and seams

Every write takes an optional `transaction`: pass one to join an outer transaction (the caller then decides rollback via `result.hasError()`), or omit it to self-resolve one here. The clerk builds tokens through a `SessionCredentialGenerator` (token, digest, session-key) defaulted in its factory — real callers get real behavior; tests substitute the injected models and the generator seam.
