# Dev-login seeder

Removing the sample actor domain also removes the seeder that let `npm run dev` sign in. An app that adds cookie auth needs a **development** seeder (the `development/` directory, not `master/`) that inserts at least one actor with a known password, so a developer — and the E2E sign-in flow — can log in. Write it with [[hor-sequelize-seeder]] for the mechanics (directory choice, id-block numbering, `TimestampSeedsSupplier`).

For one actor, the seeder inserts the whole credential cluster ([token-models](./token-models.md)):

- the entity row (`<actor>s`),
- its secret row (`<actor>_secrets`) with the sign-in `email`,
- its password-hash row (`<actor>_password_hashes`).

The stored `password_hash` **must be produced by the same enciphering `verifiesPassword` compares against**, the project's `app/tools/Encipher.js` ([encipher](./encipher.md#encipher-is-the-projects-own-tool)). Hash a known dev password with it, never store the plaintext, or the login never matches.

Where the application already hashes with a tool of its own, the seeder hashes with that tool instead of `Encipher`. A hash in the same `scrypt$…` shape from another tool still fails to verify when the two feed scrypt a different salt input ([encipher](./encipher.md#an-application-that-already-hashes-keeps-its-own-tool)).

A seeder is a CommonJS file (`.cjs`) and `Encipher` is an ES module, so the seeder loads it with a dynamic `import()` inside `up`, never `require()`:

```js
const path = require('node:path')
const {
  pathToFileURL,
} = require('node:url')

async function loadEncipher () {
  const encipherPath = path.resolve(__dirname, '../../../app/tools/Encipher.js')
  const encipherModule = await import(pathToFileURL(encipherPath).href)

  return encipherModule.default
}
```

The path climbs from `sequelize/seeders/development/` to the project root. Inside `up`, hash the known dev password with it, then insert the rows:

```js
// pseudo: one dev <actor> whose password is a known, obviously fake dev value
// const Encipher = await loadEncipher()
// password_hash = await Encipher.create().hash('<dev password>')
// bulkInsert:
//   <actor>s                → id, ...
//   <actor>_secrets         → <actor>_id, email: '<actor>-dev-0001@example.com', saved_at
//   <actor>_password_hashes → <actor>_id, password_hash, saved_at
```

Keep every seeded value unique and obviously fake (the seeder convention). Do **not** seed tokens — access and refresh tokens are created by signing in ([session-clerk](./session-clerk.md)); the seeder only provides the credential to sign in with.
