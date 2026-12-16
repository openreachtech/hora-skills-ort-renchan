# Auth & transport (checks 6–11, 24–25)

Authentication / authorization on every endpoint, the public allow-list, datastore transport
encryption, introspection / debug endpoints, CORS scope, rate limiting, CSRF protection, and
session management. Referenced from [SKILL.md](../SKILL.md).

The right patterns depend on the stack. First identify: the HTTP framework (Express / Fastify / Koa /
Nest / Hapi …), whether there is a GraphQL server (Apollo / Yoga / Mercurius / a framework
integration), and how the project expresses "this endpoint is authenticated" (middleware, guard,
decorator, a per-operation filter, an allow-list of public operations). Then adapt the checks below.

## 6. Auth enforced on every endpoint

The goal: **every route and every GraphQL operation is authenticated by default**, and the set of
operations reachable **without** auth is small, explicit, and intentional. Two enforcement models are
common — identify which the project uses:

- **Default-deny** (a global guard / filter authenticates everything; a named allow-list enumerates
  the public operations). Verify the guard is actually wired, and audit the allow-list (check 7).
- **Per-endpoint opt-in** (each route/resolver attaches its own auth middleware / guard). Verify none
  are missing it — the failure mode here is a forgotten guard.

### HTTP routes

```bash
# How auth is expressed (adapt keyword to the project): middleware, guard, decorator, visa, policy:
git grep -nE "authenticate|requireAuth|isAuthenticated|ensureAuth|@UseGuards|AuthGuard|passport|verifyToken|visa" -- '*.js' '*.ts' '*.cjs' | head
# Enumerate routes so you can cross-check each has auth (adapt to the router style):
git grep -nE "\.(get|post|put|patch|delete)\([[:space:]]*['\"]/|route\(|@(Get|Post|Put|Patch|Delete)\(|routePath" -- '*.js' '*.ts' '*.cjs'
```

- **FINDING (HIGH):** a route exposing sensitive data / actions with no auth middleware / guard.
- **FINDING (MEDIUM):** a route whose auth status is ambiguous (no clear guard, not an intentional
  public route).
- Public routes (health check, an integration webhook, a public form submit) must be **intentional**
  and otherwise protected (signature verification, IP allow-list, token, captcha).

### GraphQL — queries, mutations, **and subscriptions**

Subscriptions are frequently forgotten: a project may authenticate queries/mutations over HTTP yet
leave the WebSocket subscription transport (`onConnect` / connection init) unauthenticated. Check all
three operation types.

```bash
# The enforcement point (adapt to the server): a context builder, a global validation rule, a filter:
git grep -nE "authorize|isAuthorized|isAllowed|checkPermission|hasPermission|Unauthenticated|Unauthorized|requireAuth|context[[:space:]]*:.*auth" -- '*.js' '*.ts' '*.cjs' | head
# Subscription transport auth (the commonly-missed one):
git grep -nE "onConnect|connectionParams|context.*subscription|subscriptions[[:space:]]*:|useServer|SubscriptionServer" -- '*.js' '*.ts' '*.cjs'
# Enumerate operations to cross-check coverage (adapt to how schemas/resolvers are declared):
git grep -nE "type (Query|Mutation|Subscription)|@(Query|Mutation|Subscription)\(|static get schema" -- '*.js' '*.ts' '*.cjs' '*.graphql'
```

- **FINDING (HIGH):** the auth check is missing entirely (everything becomes public), or the
  subscription transport authenticates on connect differently from (or weaker than) queries/mutations.
- **FINDING (HIGH):** a **state-changing mutation** reachable unauthenticated that is not an
  intentional public operation.
- **FINDING (MEDIUM):** an operation whose coverage is ambiguous (neither clearly guarded nor an
  intentional public entry).

## 7. Public / guest allow-list is minimal & intentional (classified)

If the project has an explicit list of unauthenticated operations / routes, enumerate it and
**classify every entry**, because severity depends on what the operation does:

- **Read-only, non-sensitive** public entry (health check, public content query, public form submit)
  → likely intentional; confirm and mark INFO/PASS.
- **State-changing** public entry (any mutation that writes data) → **HIGH** unless there is a
  compensating control (signature, captcha, strict rate limit, idempotency). A public write is an
  abuse / spam / resource-exhaustion vector.
- **Sensitive read** (PII, internal data) exposed publicly → **HIGH**.

Report the **full allow-list** so a human can confirm each entry matches product intent. Flag any
entry that looks like leftover scaffolding rather than a deliberate public endpoint (see check 20).

## 8. Datastore transport encryption (TLS / SSL)

Connections to a managed / remote datastore should be encrypted in transit. For SQL via most ORMs /
drivers this is a TLS/SSL option on the connection config; for Mongo it is `tls=true` /
`mongodb+srv`; for Redis it is a `rediss://` URL / `tls` options.

```bash
# Find the connection config the project uses (adapt filename):
git grep -lniE "dialect|connection|datasource|createConnection|new Sequelize|new Pool|MongoClient|createClient" -- '*.js' '*.ts' '*.cjs' | head
# TLS/SSL settings within it:
git grep -nE "ssl|tls|rejectUnauthorized|sslmode|rediss:|mongodb\+srv" -- '*.js' '*.ts' '*.cjs' '*.json' | head
```

- **FINDING (MEDIUM):** a **remote / non-local** environment (staging / production) connecting to a
  datastore with **no TLS/SSL** → traffic is unencrypted. Recommend enabling TLS and, where the
  driver supports it, verifying the server certificate (e.g. `rejectUnauthorized: true` rather than
  `false`, which accepts any cert — a weaker MEDIUM).
- **Severity nuance:** a **local test / dev DB** on loopback (e.g. a sqlite file or a localhost
  container) does not need TLS — mark **N/A** for that environment, but do not let a local exception
  hide a missing setting on the production connection.
- **PASS:** all non-local datastore connections use TLS with certificate verification.

## 9. Introspection / playground / debug endpoints disabled in prod

```bash
git grep -nE "introspection|playground|graphiql|ApolloServerPluginLandingPage|debug[[:space:]]*:[[:space:]]*true|NODE_ENV" -- '*.js' '*.ts' '*.cjs' | head
```

- **Make it actionable:** determine the **actual production value**, not just that the flag is
  mentioned. `introspection: true` unconditionally → MEDIUM. Gated on `NODE_ENV !== 'production'` (or
  a config flag that is off in prod) → PASS; note how it is gated. A landing page / GraphiQL served
  in production → MEDIUM.
- **FINDING (MEDIUM):** introspection or an interactive playground / debug console enabled in
  production. Recommend disabling in prod (keep it in development only).
- **N/A:** no GraphQL server.

## 10. CORS scoped (not wildcard in production)

```bash
git grep -nE "cors\(|Access-Control-Allow-Origin|origin[[:space:]]*:|credentials[[:space:]]*:[[:space:]]*true" -- '*.js' '*.ts' '*.cjs' | head
```

- **FINDING (HIGH):** `origin: '*'` (or reflecting any `Origin`) **together with**
  `credentials: true` — this is an invalid-but-dangerous combination that browsers partly block yet
  often leaks in practice; at minimum it signals no origin control.
- **FINDING (MEDIUM):** wildcard origin in production for anything beyond truly public, credential-less
  content.
- **Concrete secure pattern to recommend** (adapt to the app's real domains): allow only the app's
  own base domain **and its subdomains**, plus localhost for the test / dev environment, driven from
  an env var rather than hard-coded — e.g. an `origin` function that accepts a request origin when it
  equals or is a subdomain of the configured base domain, or is a localhost origin, and rejects
  everything else. Requests with no `Origin` header (server-to-server, curl) can be allowed since CORS
  is a browser control. Do not reflect arbitrary origins.
- **PASS:** origins are an explicit allow-list / env-driven and not `*` in production.

## 11. Rate limiting on public endpoints (and not bypassable)

```bash
git grep -nE "rateLimit|rate-limit|express-rate-limit|RateLimiter|throttle|slow-down|limiter" -- '*.js' '*.ts' '*.cjs' | head
# Client-IP resolution — the common bypass:
git grep -nE "x-forwarded-for|X-Forwarded-For|req\.ip|trust proxy|trustProxy|remoteAddress" -- '*.js' '*.ts' '*.cjs' | head
```

- **Make it actionable:** confirm a limiter is (a) actually **applied** to the public / expensive
  endpoints (unauthenticated forms, login, upload, AI/LLM calls), not merely imported; and (b) keyed
  on a **trustworthy client identifier**. If the limiter keys on a **spoofable header**
  (`X-Forwarded-For`) without a correctly configured `trust proxy` setting, an attacker rotates the
  header to bypass it.
- **FINDING (MEDIUM):** no rate limiting on a public, abusable, or expensive endpoint.
- **FINDING (MEDIUM):** rate limiting keyed on a client-controlled header without a trusted-proxy
  configuration (bypassable). Recommend keying on the real peer address / a correctly trusted proxy
  chain.
- **PASS:** limiter applied to the relevant endpoints and keyed on a trustworthy identifier.

## 24. CSRF protection on state-changing operations

Cross-Site Request Forgery arises when a browser automatically attaches authentication cookies to
cross-site requests that mutate server state (GraphQL mutations, REST POST/PUT/PATCH/DELETE, or
unsafe GET handlers).

```bash
# Cookie authentication and CSRF middleware / headers / SameSite settings:
git grep -nE "cookie-parser|req\.cookies|Set-Cookie|res\.cookie\(|sameSite|csurf|csrf|x-csrf-token|x-xsrf-token|x-requested-with" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Origin / Referer and Content-Type enforcement:
git grep -nE "req\.headers\.(origin|referer)|get\(['\"](origin|referer)['\"]\)|application/json|apollo-require-preflight" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# GET routes that may mutate state:
git grep -nE "\.get\([[:space:]]*['\"][^'\"]*(delete|remove|logout|signout|update|create|approve|cancel|reset|verify)" -- '*.js' '*.ts' '*.cjs' '*.mjs'
```

- **Identify every cookie-authenticated write.** For each GraphQL mutation and REST state-changing
  endpoint that authenticates via a cookie, confirm which explicit defense blocks cross-site
  forgeries: `SameSite=Strict` or `SameSite=Lax` (for non-GET writes), a synchronizer / double-submit
  CSRF token verified server-side, strict `Origin`/`Referer` allow-list matching, or enforcing a
  non-simple `Content-Type` (such as `application/json` with no `text/plain` or form-encoded
  fallback) or required custom header (such as `Apollo-Require-Preflight`) backed by a scoped CORS
  policy (check 10).
- **Inspect GET handlers.** No `GET` route may mutate server state (creating, updating, deleting,
  or logging out via a bare GET), because `SameSite=Lax` still sends cookies on top-level GET
  navigations.
- **FINDING (HIGH):** a cookie-authenticated state-changing operation has no CSRF defense (no
  `SameSite=Strict`/`Lax`, no CSRF token, no `Origin`/`Referer` check, and accepts simple
  cross-origin requests), or a `GET` endpoint mutates account or application data (creating,
  updating, deleting, approving, or changing privileges).
- **FINDING (MEDIUM):** CSRF defense relies on a bypassable `Origin`/`Referer` check (such as
  substring/prefix matching or allowing missing headers on browser writes), mixes
  `SameSite=None` cookies with no token or custom-header check, or exposes a logout-only `GET`
  endpoint (forced logout without data modification).
- **PASS:** every cookie-authenticated write enforces a verified CSRF defense and no `GET` route
  mutates state.
- **N/A:** the service does not authenticate via cookies (for example, `Authorization: Bearer`
  header only) and has no browser cookie-backed mutations (state why).

## 25. Session management (cookie flags, fixation, revocation, lifetime, entropy, no URL tokens)

Weak session handling exposes active accounts through cookie theft, session fixation, lingering
sessions after logout or role changes, predictable tokens, or tokens leaked via URLs.

```bash
# Cookie flags and session configuration:
git grep -nE "res\.cookie\(|Set-Cookie|httpOnly|sameSite|maxAge|expires|express-session|cookie-session|fastify/session" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Session regeneration, logout, and role/permission changes:
git grep -nE "session\.regenerate|session\.destroy|clearCookie|logout|signOut|signIn|login|revoke|invalidate" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Token generation entropy and tokens read from URLs:
git grep -nE "Math\.random\(|randomBytes|randomUUID|req\.query\.(token|session|sessionId|accessToken|jwt)|req\.params\.(token|session)" -- '*.js' '*.ts' '*.cjs' '*.mjs'
```

- **Check all six controls:**
  1. **Cookie flags:** session and auth cookies set `httpOnly: true`, `secure: true` in non-local
     environments, and an explicit `sameSite` (`'lax'` or `'strict'`; `'none'` only when cross-site
     cookies are strictly required and paired with check 24).
  2. **Session fixation:** login and privilege escalation issue a fresh session identifier (such as
     `req.session.regenerate` or a newly generated token) rather than reusing a pre-auth session ID.
  3. **Revocation:** logout, password change, and permission/role changes invalidate the active
     session or token server-side (not merely clearing the browser cookie while the token remains
     valid).
  4. **Lifetime:** sessions and tokens enforce an explicit expiry (`maxAge` / `expires` / `exp` or
     server-side `expiredAt`, checked on every lookup).
  5. **Unpredictability:** session IDs and auth tokens come from a CSPRNG (`crypto.randomBytes`,
     `crypto.randomUUID`, or equivalent), never `Math.random()`, timestamps, or sequential IDs.
  6. **No tokens in URLs:** session IDs and bearer tokens are never accepted in or written to URL
     query strings or path segments (where they leak into access logs, browser history, and
     `Referer` headers).
- **FINDING (HIGH):** session or auth tokens use `Math.random()` or predictable values, are passed
  in URL query/path parameters, are not invalidated server-side on logout or privilege change, or
  login reuses a pre-existing session ID without regeneration.
- **FINDING (MEDIUM):** a session cookie omits `httpOnly`, `secure` (non-local), or `sameSite`, or
  a session/token has no bounded expiry.
- **PASS:** all six controls hold across every session and auth cookie path.
- **N/A:** the repository maintains no user sessions or auth cookies (state why).
