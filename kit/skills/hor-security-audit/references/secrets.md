# Secrets (checks 12–15 and 23)

`.gitignore` coverage of env files, secrets in committed env files, hardcoded secrets in code,
plaintext passwords in seed / fixture data, and bearer tokens stored at rest. Referenced from
[SKILL.md](../SKILL.md). **Mask every secret value in the report.**

## 12. Production-facing env files covered by `.gitignore`

Env files fall on two sides of one line, and the check differs by side.

| Side | Files | May be tracked |
|---|---|---|
| **production-facing** | `.env`, `.env.production`, `.env.prod`, `.env.staging` | never. `.env.staging` is shared with a client at times, so it is held as production |
| **local** | every other per-environment file — `.env.development`, `.env.live`, `.env.live-local`, `.env.test` and their like | yes, holding only values that reach the local machine (check 13) |

A `.gitignore` with a bare `.env` line matches **only** a file named exactly `.env` — it does **not**
match `.env.production`, `.env.staging` or `.env.prod`. Those stay trackable and are easily committed
with real secrets.

```bash
ls -a | grep -E '^\.env'                        # which env files exist on disk
git check-ignore -v .env .env.* 2>/dev/null     # prints the matching rule for each IGNORED file
git ls-files | grep -E '(^|/)\.env'             # env files TRACKED in git — sort each onto its side
```

- **Important:** adding a pattern to `.gitignore` does **not** untrack a file that is already
  committed — `.gitignore` only affects untracked files. If a production-facing env file is already
  tracked, it must be removed from the index with `git rm --cached <file>` (and the secret rotated).
  Verify with `git ls-files`, not just by reading `.gitignore`.
- **FINDING (HIGH if the tracked file holds real secrets, else MEDIUM):** a production-facing env file
  is **tracked** or **not ignored**. Recommend ignoring each by name, `git rm --cached` for anything
  already tracked, and — if a secret was ever committed — rotating it and purging history.
- **A local env file that is tracked is not a finding here.** Tracking it is allowed; what it holds
  is judged in check 13.
- **PASS:** every production-facing env file is ignored and untracked.

## 13. Committed env files hold only values that reach the local machine

A tracked local env file (check 12) is allowed on a condition, so **every one is read, every time** —
this check is never skipped, and never answered from the file's name. Read each file, and report
values **masked**: whether a value is local is judged on its shape, and the report never echoes it.

| Allowed in a local env file | A finding wherever it sits |
|---|---|
| an endpoint on `127.0.0.1` or `localhost` — `http://localhost:3000` included | an external host |
| a placeholder credential — `user` / `password` and their like | a real staging or production endpoint |
| the connection of a CI or test database (`live`) | a key-shaped value — an API key, a token, a private key |

```bash
# For each TRACKED local env file (from check 12), list every key, whether it holds a value MASKED:
git ls-files | grep -E '(^|/)\.env' | while read f; do echo "== $f =="; \
  sed -E 's/=.+$/=****(masked)/' "$f"; done
# Hosts are the one value read in full, since locality is the point: any that is not local is a
# finding. Credentials inside a URL are masked first:
git ls-files | grep -E '(^|/)\.env' | xargs grep -nE '(HOST|URL|ENDPOINT|DSN)[A-Z_]*=' \
  | sed -E 's#://[^@/]*@#://****@#' \
  | grep -vE '=([a-z+]+://)?(\*\*\*\*@)?(127\.0\.0\.1|localhost)([:/]|$)'
```

- **An auditor told not to read env files reports this check as BLOCKED, never as passed.** The
  allowance in check 12 rests on this reading; without it, nothing says the file stayed local.
- **FINDING (HIGH):** a tracked local env file holds a value outside the allowed column — an external
  host, a real staging or production endpoint, a key-shaped value. Recommend moving the value to a
  production-facing file or a secret manager, and rotating it if it was real.
- **PASS:** every tracked local env file holds only allowed values.

## 14. No hardcoded secrets in code / config

Search source and non-env config for inline credentials and known key shapes.

```bash
# Inline credential assignments (exclude ones sourced from env / set to null):
git grep -nE "(password|passwd|secret|api_?key|apikey|access_?token|client_?secret|private_?key)[[:space:]]*[:=][[:space:]]*['\"][^'\"]+['\"]" -- '*.js' '*.ts' '*.cjs' '*.json' '*.yml' '*.yaml' \
  | grep -viE "process\.env|env\.|= *null|: *null|placeholder|example|changeme|xxxx"
# Known provider key prefixes / private keys, anywhere in tracked files:
git grep -nE "AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----"
```

- **Pay special attention to connection / datastore config files** — per-environment blocks commonly
  carry hardcoded `username` / `password`. **A production or staging block takes its credentials from
  the environment**, and a literal there is a finding even if it looks like a placeholder, because
  it normalizes the pattern where it does harm.
- **The same line as check 13 holds outside env files.** A placeholder credential is not a finding
  where only the local machine is reached by it:

  | Not a finding | Why |
  |---|---|
  | the compose of local middleware whose ports are published on `127.0.0.1` only | nothing off the machine reaches it |
  | the config of a CI or test database | it holds test data, and is rebuilt from nothing |

  A port published on every interface (`3306:3306`, `0.0.0.0:…`) takes the compose out of the first
  row, and its credentials are a finding again.
- **FINDING (HIGH real / MEDIUM placeholder):** a literal credential in tracked code / config, outside
  the two rows above. Recommend sourcing from env / a secret manager; rotate if real.
- **PASS:** credentials come from `process.env` / a config facade, or are placeholders where only the
  local machine reaches them.

## 15. No plaintext passwords / secrets in seed / fixture data

Seed / fixture data that provisions accounts or reference data must not contain plaintext passwords
or secrets. This check reads seed and fixture data only; the tokens an application writes while it
runs are check 23. Distinguish two cases:

- **Production / master seed data** (data that ships to real environments) must contain **no**
  credentials at all — production accounts are provisioned out-of-band, not seeded.
- **Development / test fixtures** may create login accounts, but any password must be **hashed**
  (through the app's real hashing path), never stored as plaintext that reaches the datastore.

```bash
# Locate seed / fixture directories (names vary: seeders, seeds, fixtures, factories):
find . -type d \( -iname 'seed*' -o -iname 'fixture*' -o -iname 'factories' \) -not -path '*/node_modules/*' 2>/dev/null
# Secrets in seed/fixture files (point at the dirs found above):
git grep -nE "password|passwd|secret|api_?key|token|raw_password" -- '*seed*' '*fixture*' '*factor*' | head
# Confirm dev fixtures hash rather than store plaintext:
git grep -nE "hash|bcrypt|argon2|scrypt|pbkdf2|password_hash" -- '*seed*' '*fixture*' | head
```

- **FINDING (HIGH):** a plaintext `password` / secret literal in production / master seed data.
  Recommend removing it (provision production credentials out-of-band).
- **FINDING (MEDIUM):** a dev / test fixture stores a plaintext password that reaches the datastore
  unhashed.
- **PASS:** production seeds hold only non-secret reference data; dev fixtures hash any password.

## 23. Bearer tokens at rest are digests, or short-lived under a written policy

A bearer token is any value that authenticates whoever presents it: a refresh token, an access
token, an API key, a password-reset, invitation or remember-me token. Whoever reads the table that
stores one as issued holds every session or action it still opens. This check reads the tokens an
application writes while it runs; seed and fixture data is check 15.

**A long-lived or reusable bearer token is stored only as a digest**, and found by the digest of
the presented value. A refresh token, an API key, and a reset, invitation or remember-me token are
all of this kind.

**A short-lived access token may be stored as issued**, as its own lookup key, only while every
condition below holds. Each one is shown with evidence (`file:line`), never assumed:

1. a person's decision written in the repository states the policy
2. its lifetime is fixed in code at no more than 15 minutes, never read from the environment
3. the lookup refuses a token at or past its expiry
4. revoking a session deletes its access tokens

Where condition 3 holds, a row that has expired stays in the table and opens nothing, so deleting
expired rows is not one of the conditions.

**Classify every bearer token the project stores, and judge each on its own.** Each token that
fails is a finding of its own, and the check passes only when every token passes.

**What counts as a person's decision.**

- **Text in the repository that a person decided**: the project's spec or its documents, or an
  installed convention the project follows that states the policy (for a renchan backend,
  `/hor-cookie-authentication`, under "How each token is stored"). Cite the file and line.
- **Not an implementer's or an agent's note** that the point "looks acceptable" or is "accepted",
  and not a question still waiting for its answer. Where the project holds an open question on the
  point, the point is undecided whatever an installed convention says.
- **The audit records no finding as accepted.** It reports the finding and its evidence. Who may
  accept a finding, and where that is recorded, is decided outside this skill.

A session id that a session-store library keeps under its own key is outside this check.

```bash
# Token columns and attributes (names vary):
git grep -nEi "(access|refresh|reset|invite|invitation|remember|api)_?(token|key)|token_?hash" -- '*migration*' '*model*' '*schema*' '*.sql' '*.prisma' | head -40
# Whether a digest is taken on the way in:
git grep -nEi "createHash|hashToken|createHmac|digest\(" | head
# The lifetime, and whether the environment sets it:
git grep -nEi "ttl|lifetime|expire" -- '*.js' '*.ts' | head -40
# The lookup that authenticates, and the revocation:
git grep -nEi "findUser|findOne|findUnique|destroy\(|deleteMany|revoke" -- '*.js' '*.ts' | head -40
# Every written policy and every open question on storing a token; read all of them, because an open question wins:
git grep -nEi "access token|refresh token|stored as issued|plain(text)? token|token storage" -- '*.md'
```

- **FINDING (HIGH):** a long-lived or reusable bearer token stored as issued. An access token
  stored as issued whose condition 2 or 3 fails or has no evidence is one too, because a lifetime
  the environment sets, or an expiry the lookup ignores or that cannot be shown, leaves it no longer
  shown to be short-lived. Recommend storing its digest and looking it up by digest. Storing
  digests from now on leaves the rows already stored usable, so the fix also revokes them or
  reissues every token.
- **FINDING (MEDIUM):** an access token stored as issued whose conditions 2 and 3 hold, while
  condition 1 or 4 fails or has no evidence. Name the failing condition in the finding. Recommend
  meeting it, or storing the digest.
- **PASS:** every bearer token is stored as a digest; or the access token is stored as issued and
  all four conditions hold. A pass of the second kind names the written policy and the evidence of
  each condition in the summary table, so the reader sees the choice rather than a bare pass.
- **N/A:** the project stores no bearer token (only self-contained signed tokens, or no auth).
