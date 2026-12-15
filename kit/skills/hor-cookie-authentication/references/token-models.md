# Token & credential models

An authenticated actor's credential and session live in a small cluster of tables, kept apart from the actor's profile. For an actor `<Actor>`:

- `<Actor>` — the entity (its profile fields are the app's own design; see [[hor-database-design]]).
- `<Actor>Secret` — the sign-in identifier (`email`), kept apart from the profile. Takes the backup mixin.
- `<Actor>PasswordHash` — the password digest; verifies a candidate password.
- `<Actor>AccessToken` — the short-lived token (15 min), sent on the `x-renchan-access-token` header.
- `<Actor>RefreshToken` — the long-lived token; stored only as a digest, delivered as an `HttpOnly` cookie.

Each is a normal renchan model ([[hor-sequelize-model]]); this reference is only the auth-specific shape. `<Actor>Id` is the foreign-key attribute, which starts with an upper-case letter (`UserId` for the actor `User`). Every datetime column is `DATE(3)`, as [[hor-database-design]] stores every datetime.

## The rotation columns (refresh token)

`sessionKey` is the **series**; `usedAt` / `revokedAt` / `expiredAt` drive rotation and reuse detection. Only the **digest** is stored (`tokenHash`, unique), so a dump of the table is not a set of usable sessions.

```js
// <Actor>RefreshToken.createAttributes — the auth-specific columns
<Actor>Id: {
  type: DataTypes.BIGINT,
  allowNull: false,
},
tokenHash: {
  type: DataTypes.STRING(191),
  allowNull: false,
},
sessionKey: {
  type: DataTypes.STRING(191),
  allowNull: false,
},
usedAt: {
  type: DataTypes.DATE(3),
  allowNull: true,
},
revokedAt: {
  type: DataTypes.DATE(3),
  allowNull: true,
},
generatedAt: {
  type: DataTypes.DATE(3),
  allowNull: false,
},
expiredAt: {
  type: DataTypes.DATE(3),
  allowNull: false,
},
```

`usedAt` is set when a rotation spends the row, and `revokedAt` on sign-out or reuse. `<Actor>AccessToken` mirrors these columns but has no `usedAt` / `revokedAt` (an access token is deleted, not flagged) and carries the `accessToken` value in place of `tokenHash`. The unique indexes are the migration's ([migrations](./migrations.md)).

## How each token is stored

| Token | Stored as | Lifetime |
| --- | --- | --- |
| Refresh token | its digest only, in `tokenHash` | 14 days, a constant of the model ([environment](./environment.md#2-the-two-lifetimes)) |
| Access token | as issued, in `accessToken`, which is its lookup key | 15 minutes, a constant of the model |

**The access token is stored as issued by decision of this convention.** The decision rests on three conditions, and a change that breaks one of them breaks the policy:

1. its lifetime is the model's fixed 15-minute constant, never read from the environment
2. the context's lookup (`findUser`) refuses a token at or past its `expiredAt` ([auth-filter](./auth-filter.md#resolving-the-actor-from-the-header))
3. `rotateSession` deletes the replaced access tokens of the series when it issues the next pair ([session-clerk](./session-clerk.md#rotation-retires-the-replaced-access-token)), and `revokeSession` deletes every access token of the series on sign-out and on refresh-token reuse ([session-clerk](./session-clerk.md))

A copy of the access-token table therefore opens only the sessions still inside their 15 minutes. A row is not deleted when it expires. It stays until the next rotation or until its series is revoked, and opens nothing in the meantime. `/hor-security-audit` checks the fixed lifetime, expiry enforcement, and revocation cleanup under its check 23 and cites this section as the written policy. Retiring replaced access tokens on rotation is enforced by `SessionClerk` on top of those baseline audit conditions.

`SessionClerk` builds both tokens through `buildWithGeneratedAttributes()`, passing `userId`, `sessionKey` and `generatedAt` (and the plain `refreshToken` for the refresh token). It passes nothing else, so each model works out its own value and expiry:

```js
// <Actor>AccessToken
const LIFETIME_MILLISECONDS = 15 * 60 * 1000

static createExpiredAt ({
  generatedAt,
}) {
  return new Date(generatedAt.getTime() + LIFETIME_MILLISECONDS)
}

static buildWithGeneratedAttributes ({
  userId,
  sessionKey,
  generatedAt,
}) {
  return this.build({
    <Actor>Id: userId,
    accessToken: SessionCredentialGenerator.create()
      .generateToken(),
    sessionKey,
    generatedAt,
    expiredAt: this.createExpiredAt({
      generatedAt,
    }),
  })
}
```

**The refresh token lives for days, so it is stored only as its digest.** `buildWithGeneratedAttributes()` takes the plain refresh token and stores only its digest through `hashToken()`; the plaintext is returned by the clerk for the cookie. `SessionClerk#findRefreshToken()` calls the same `hashToken()` on what the cookie presents, so the digest comes from `SessionCredentialGenerator` in both places:

```js
// <Actor>RefreshToken
const LIFETIME_DAYS = 14
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000

static hashToken ({
  token,
}) {
  return SessionCredentialGenerator.create()
    .hashToken({
      token,
    })
}

static createExpiredAt ({
  generatedAt,
}) {
  return new Date(generatedAt.getTime() + (LIFETIME_DAYS * DAY_MILLISECONDS))
}

static buildWithGeneratedAttributes ({
  userId,
  sessionKey,
  refreshToken,
  generatedAt,
}) {
  return this.build({
    <Actor>Id: userId,
    tokenHash: this.hashToken({
      token: refreshToken,
    }),
    sessionKey,
    usedAt: null,
    revokedAt: null,
    generatedAt,
    expiredAt: this.createExpiredAt({
      generatedAt,
    }),
  })
}
```

`SessionCredentialGenerator` is the boilerplate's `app/session/SessionCredentialGenerator.js`, imported as `../../app/session/SessionCredentialGenerator.js` from a model.

### When an application's schema may differ

An application's approved spec may decide the storage otherwise, and the model and the migration then follow the spec.

- **Storing the access token's digest as well is always open.** Look it up by the digest of the presented header, as the refresh token is, and change the model, the migration and the lookup together. The entity then holds only the digest, so the clerk's result carries the issued plaintext beside it, as it carries `refreshToken`, and `signIn` and `renewAccessToken` answer with that plaintext.
- **Anything weaker is a person's decision, written in the spec.** A refresh token stored as issued, an access-token lifetime past 15 minutes or read from the environment, and a lookup that skips the expiry are all of this kind. `/hor-security-audit` still reports each one, and whether to live with that finding is again a person's decision, never the implementer's.

## State reads live on the model

Availability and reuse are model methods, so a resolver never re-implements the rules. The refresh token carries all four; the access token carries `isExpired()` alone:

```js
isUsed () {
  return this.get('usedAt') !== null
}

isRevoked () {
  return this.get('revokedAt') !== null
}

isExpired ({
  pointsAt,
}) {
  return this.get('expiredAt')
    .getTime() <= pointsAt.getTime()
}

isAvailable ({
  pointsAt,
}) {
  return !this.isUsed()
    && !this.isRevoked()
    && !this.isExpired({
      pointsAt,
    })
}
```

A used row presented again is reuse, which `renewAccessToken` reads through `isUsed()` ([resolvers](./resolvers.md#renewaccesstoken)).

## Audience-neutral foreign-key read

The shared `SessionClerk` ([session-clerk](./session-clerk.md)) holds the token model without knowing the actor, so every model of the cluster exposes the concrete foreign key through `extractUserId()`. The resolvers read the secret and the password hash through it too:

```js
extractUserId () {
  return this.get('<Actor>Id')
}
```

## Secret

`<Actor>Secret` stores `email` and `savedAt`, and uses the backup mixin, so an address change leaves the previous one behind rather than overwriting it. It is the only thing `signIn` looks an actor up by. The mixin copies the row as it stands, `savedAt` included, and adds no column of its own, so the model declares `savedAt` and sets it on every save:

```js
static get Mixins () {
  return [
    BackupMixinModel,
  ]
}

static get BackupModel () {
  return this._.<Actor>SecretsBk
}
```

## Password hash

`<Actor>PasswordHash` stores `passwordHash` and `savedAt`, uses the backup mixin (history) the same way as the secret, and verifies a candidate through the enciphered compare, never a plain equality:

```js
static get BackupModel () {
  return this._.<Actor>PasswordHashesBk
}

async verifiesPassword ({
  password,
}) {
  const passwordHash = this.get('passwordHash')

  if (!passwordHash) {
    return false
  }

  return Encipher.create()
    .compare(password, passwordHash)
}
```

`Encipher` is the project's own tool, and an application that already hashes passwords keeps its own instead ([encipher](./encipher.md)).
