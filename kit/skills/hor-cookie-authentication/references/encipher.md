# Encipher

`<Actor>PasswordHash#verifiesPassword()` compares a candidate password through `Encipher` ([token-models](./token-models.md#password-hash)), and every place that stores a password hashes through the same tool.

## `Encipher` is the project's own tool

No published package exports `Encipher`. The project writes it at `app/tools/Encipher.js` and imports it from there (`import Encipher from '../../app/tools/Encipher.js'` in a model under `sequelize/models/`). It hashes with `node:crypto`, so password hashing adds no dependency and no install script. The class below passes the lint configuration the boilerplate ships:

```js
import {
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import {
  promisify,
} from 'node:util'

const scryptAsync = /** @type {(password: string, salt: string, keyLength: number) => Promise<Buffer>} */ (
  promisify(scrypt)
)

const SCHEME = 'scrypt'
const HEX_PATTERN = /^[0-9a-f]+$/u
const SALT_BYTE_SIZE = 16
const KEY_LENGTH = 64

/**
 * Password enciphering with scrypt.
 */
export default class Encipher {
  /**
   * Constructor.
   *
   * @param {EncipherParams} params - Parameters.
   */
  constructor ({
    saltByteSize,
    keyLength,
  }) {
    this.saltByteSize = saltByteSize
    this.keyLength = keyLength
  }

  /**
   * Factory method.
   *
   * @template {X extends typeof Encipher ? X : never} T, X
   * @param {Partial<EncipherParams>} [params] - Parameters.
   * @returns {InstanceType<T>} - Instance of this constructor.
   * @this {T}
   */
  static create ({
    saltByteSize = SALT_BYTE_SIZE,
    keyLength = KEY_LENGTH,
  } = {}) {
    return /** @type {InstanceType<T>} */ (
      new this({
        saltByteSize,
        keyLength,
      })
    )
  }

  /**
   * Hash a text into `scrypt$<salt hex>$<key hex>`.
   *
   * @param {string} originalText - Text to hash.
   * @returns {Promise<string>} - Hashed text.
   */
  async hash (originalText) {
    const salt = randomBytes(this.saltByteSize)
      .toString('hex')
    const key = await scryptAsync(originalText, salt, this.keyLength)

    return [
      SCHEME,
      salt,
      key.toString('hex'),
    ]
      .join('$')
  }

  /**
   * Compare a text with a hashed text, answering false instead of throwing.
   *
   * @param {string | null | undefined} originalText - Candidate text.
   * @param {string | null | undefined} hashedText - Stored hashed text.
   * @returns {Promise<boolean>} - true when they match.
   */
  async compare (
    originalText,
    hashedText
  ) {
    const parts = hashedText?.split('$') ?? []

    if (parts.length !== 3) {
      return false
    }

    const [
      scheme,
      salt,
      keyHex,
    ] = parts

    if (
      !originalText
      || scheme !== SCHEME
      || !salt
      || keyHex.length !== this.keyLength * 2
      || !HEX_PATTERN.test(keyHex)
    ) {
      return false
    }

    const expected = Buffer.from(keyHex, 'hex')
    const actual = await scryptAsync(originalText, salt, this.keyLength)

    return timingSafeEqual(actual, expected)
  }
}

/**
 * @typedef {{
 *   saltByteSize: number
 *   keyLength: number
 * }} EncipherParams
 */
```

`compare()` answers `false` for an empty candidate, a stored value in another format (a part more or fewer, a key that is not lower-case hex), or a key of another length, and never throws. Every place that hashes a password (the sign-up resolver, the dev-login seeder) uses this same tool, so a stored hash always matches what `verifiesPassword` compares against.

## An application that already hashes keeps its own tool

Where the application already hashes passwords with a tool of its own, `verifiesPassword` compares through that tool, and nothing adds `Encipher` beside it. Two scrypt tools that store the same `scrypt$<salt hex>$<key hex>` shape still refuse each other's hashes when they feed scrypt a different salt input:

| Tool | Salt passed to `scrypt` |
| :-- | :-- |
| `Encipher` above | the 32-character hex text |
| a tool that decodes the salt first | the 16 bytes the hex decodes to |

So the sign-up resolver and the dev-login seeder hash through the tool `verifiesPassword` already uses. Mixing the two leaves sign-in refusing every password the other tool stored, with no error to show why.
