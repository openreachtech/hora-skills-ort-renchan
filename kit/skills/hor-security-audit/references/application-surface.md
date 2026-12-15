# Application surface (checks 19–22, 28–30)

File-upload validation, exposed unused / scaffold operations, GraphQL query depth / complexity,
error-response leakage, HTTP header injection, mail header injection, and clickjacking protection.
Referenced from [SKILL.md](../SKILL.md).

## 19. File-upload validation (type + content + size)

Any endpoint that accepts an uploaded file must validate it in **three** ways. Checking only one
(commonly just size, or just the client-declared MIME type) is insufficient.

1. **Declared type allow-list** — accept only the MIME type(s) / extension(s) the feature needs.
2. **Content / magic-byte check** — verify the bytes actually match the claimed type. The client-sent
   MIME type and filename extension are attacker-controlled and trivially spoofed; a real check reads
   the file's magic number (e.g. `%PDF-` for PDF, `\x89PNG` for PNG, `PK\x03\x04` for zip/office).
3. **Size limit** — cap the accepted size to bound memory / disk / downstream cost.

```bash
# Find upload handling (adapt to the stack: multer, busboy, formidable, GraphQL Upload, framework multipart):
git grep -nE "multer|busboy|formidable|multipart|createReadStream|GraphQLUpload|Upload([^[:alnum:]_]|$)|fileFields|\.files?([^[:alnum:]_]|$)" -- '*.js' '*.ts' '*.cjs' | head
# Evidence of type/content/size validation near uploads:
git grep -nE "mimetype|mime-type|content-type|fileFilter|magic|%PDF|signature|limits?[[:space:]]*:|maxFileSize|fileSize|allowed.*[Tt]ype" -- '*.js' '*.ts' '*.cjs' | head
```

- **FINDING (MEDIUM):** an upload endpoint that validates size only, or trusts the client-declared
  MIME type without a magic-byte / content check (spoofable). Recommend a type allow-list **plus** a
  content check **plus** a size cap.
- **FINDING (MEDIUM/HIGH):** no validation at all on an upload that is stored, parsed, or forwarded
  (parsing an unexpected type can be an exploitation or DoS vector).
- A robust content check reads the leading bytes and compares against the expected magic number for
  the allow-listed type(s), and rejects anything that does not match even if the declared MIME type
  looks correct.
- **PASS:** uploads enforce type allow-list + content/magic check + size limit. **N/A:** no uploads.

## 20. No unused / scaffold / boilerplate operations exposed

Generated scaffolding, boilerplate CRUD, and leftover example endpoints are **attack surface** even
when the product does not use them — they are often less reviewed, may be unauthenticated, and can
mutate data. Every reachable route / resolver / subscription should correspond to a real product
feature.

```bash
# Enumerate all operations, then reconcile against features actually in use:
git grep -nE "\.(get|post|put|patch|delete)\([[:space:]]*['\"]/|type (Query|Mutation|Subscription)|@(Query|Mutation|Subscription|Get|Post|Put|Patch|Delete)\(|static get schema|routePath" -- '*.js' '*.ts' '*.cjs' '*.graphql'
# Names that smell like scaffolding / examples / unused features:
git grep -niE "example|sample|scaffold|boilerplate|todo|foobar|test-?only|demo|playground" -- '*.js' '*.ts' '*.cjs' '*.graphql' | head
```

- Cross-reference each operation with whether the frontend / product actually calls it. Operations
  with no caller, or clearly generated example CRUD, are candidates for removal.
- **FINDING (MEDIUM):** an exposed operation that is unused / scaffold and **state-changing or
  sensitive** — especially if unauthenticated (ties into checks 6–7). Recommend removing it to shrink
  the attack surface.
- **FINDING (LOW):** an unused read-only operation left exposed.
- **PASS:** every exposed operation maps to a real, intended feature.
- Report the operation inventory so a human can confirm the mapping — do not delete anything (this
  skill is read-only).
- **A body parser is judged by the frontend's transport, never by the operations that read it.**
  A furo frontend sends every request as `multipart/form-data`, uploads or not, so where one calls
  this backend the multipart parser is in use even when no operation takes a file. Find the frontend
  through `.hora/stack/resolved.json`: an entry of `origins` whose `name` is `furo` is one. There the
  parser is never reported as unused, and removing it turns every request from the frontend into
  `415`.
- **A recommendation that removes middleware names the transport check to run after the fix.** A
  parser, a CORS layer or a cookie layer the backend alone never calls may be what the frontend's
  requests pass through. The recommendation tells whoever applies it to send one request the way
  the frontend sends it and confirm the answer is not `415` or `400`. For a furo frontend, that is a
  multipart GraphQL request:

  ```bash
  curl -sS -o /dev/null -w '%{http_code}\n' \
    -F 'operations={"query":"{ __typename }"}' -F 'map={}' \
    http://127.0.0.1:<port>/<graphql-path>
  ```

## 21. GraphQL query depth / complexity limits

Without a depth / complexity / cost limit, a client can send a deeply nested or highly branching
query (e.g. cyclic relations) that forces enormous resolution work — a denial-of-service vector.

```bash
git grep -nE "depthLimit|graphql-depth-limit|complexity|costAnalysis|createComplexityRule|maxDepth|queryComplexity|validationRules" -- '*.js' '*.ts' '*.cjs' | head
```

- **FINDING (MEDIUM):** a GraphQL server with **no** depth or complexity limit and a schema that
  contains nested / cyclic relations. Recommend a depth limit and/or a query-cost / complexity rule
  as a validation rule.
- **PASS:** a depth and/or complexity limit is configured. **N/A:** no GraphQL server, or a trivial
  flat schema with no nesting (note the reasoning).

## 22. Error responses don't leak internals in production

Error responses returned to clients must not include stack traces, raw DB / driver errors, internal
file paths, or SQL — these leak implementation detail useful to an attacker. Detail belongs in server
logs (via the redacting logger, check 5), not the HTTP / GraphQL response.

```bash
git grep -nE "stack|err\.stack|error\.stack|formatError|maskError|debug[[:space:]]*:[[:space:]]*true|NODE_ENV|sendError|res\.(json|send)\([[:space:]]*err" -- '*.js' '*.ts' '*.cjs' | head
```

- **Make it actionable:** determine what the client actually receives in **production**. A GraphQL
  server exposing `error.extensions.exception.stacktrace`, or an HTTP handler returning `err.stack` /
  the raw error message, is a leak. A production error formatter that maps to a safe message / code
  while logging detail server-side is correct.
- **Input values written back.** `graphql` `16` writes a variable's whole value into the message
  of a variable error (`Variable "$input" got invalid value { …, password: "…" }`), and a GraphQL
  server returns it unless a `formatError` masks it. Send a mutation whose input carries one unknown
  field, and read the message.
- **FINDING (HIGH):** a credential or another secret input value appears in an error message.
  Recommend masking the value in the server's `formatError` (`/hor-graphql-server-engine`).
- **FINDING (MEDIUM):** stack traces / raw internal errors returned to clients in production.
  Recommend a production error formatter that returns a generic message + a correlation id, and logs
  the detail server-side.
- **PASS:** production responses carry only safe, sanitized errors and write back no input value; detail is logged, not returned.

## 28. HTTP header injection (CRLF)

Placing untrusted input into HTTP response headers or redirect targets without stripping or
rejecting carriage return (`\r`) and line feed (`\n`) characters can allow header injection,
response splitting, or unsafe `Content-Disposition` / `Location` values.

```bash
# Dynamic HTTP response headers and redirects:
git grep -nE "setHeader\(|writeHead\(|res\.(set|header|append|redirect)\(|Content-Disposition|Location['\"]?[[:space:]]*[:=,]" -- '*.js' '*.ts' '*.cjs' '*.mjs'
```

- **Inspect every header built from request or database values.** Check `Location` redirects,
  `Content-Disposition` download filenames, custom `X-*` headers, and cookies set from user input.
  Even though modern Node HTTP rejects bare `\r`/`\n` in `setHeader`, unvalidated header parameters
  (such as `filename="..."` with quotes, semicolons, or control characters) and unvalidated
  `Location` URLs (open redirect) remain exploitable.
- **FINDING (HIGH):** caller input is interpolated into an HTTP header or redirect `Location`
  without rejecting `\r`/`\n` control characters or validating redirect targets against an
  allow-list / relative-path rule.
- **FINDING (MEDIUM):** `Content-Disposition` filename or header parameter uses raw caller input
  without stripping control characters, quotes, and semicolons (or RFC 5987 encoding).
- **PASS:** all dynamic HTTP headers and redirect targets reject control characters and validate or
  encode caller values safely.
- **N/A:** no HTTP response headers or redirects incorporate caller-supplied values.

## 29. Mail header injection

Passing untrusted user input into email header fields (`subject`, `to`, `cc`, `bcc`, `from`,
`replyTo`, or custom headers) without rejecting or stripping `\r` and `\n` before handoff to the
mail library can inject extra headers, alter recipients, or abuse the mail relay.

```bash
# Mail libraries and mail header construction:
git grep -nE "nodemailer|mailgun|sendgrid|@aws-sdk/client-ses|resend|postmark|createTransport|sendMail\(" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Run on the mail files found above (replace <mail-files> with matched paths):
git grep -nE "(^|[^[:alnum:]_])(to|cc|bcc|from|subject|replyTo|reply_to|reply-to)[[:space:]]*:" -- <mail-files>
```

- **Verify sanitization before the mail client call.** Confirm every user-influenced `subject`,
  `to`, `cc`, `bcc`, `from`, and `replyTo` value is validated before being passed to the mail
  transport (Mailgun, Nodemailer, SendGrid, SES, and similar): reject or strip `\r` and `\n` (and
  disallow arbitrary header lists), and validate recipient addresses strictly rather than accepting
  comma-separated untrusted strings.
- **FINDING (HIGH):** untrusted user input flows into `to`, `cc`, `bcc`, `from`, `replyTo`,
  `subject`, or custom mail headers without stripping or rejecting `\r` and `\n` before calling the
  mail library.
- **FINDING (MEDIUM):** email sending relies solely on library defaults with no explicit input
  validation on caller-supplied recipient or subject fields.
- **PASS:** every caller-influenced mail header field strips or rejects `\r`/`\n` and validates
  address format before handoff to the mail client.
- **N/A:** the repository does not send email.

## 30. Clickjacking protection

Without framing restrictions, an attacker can embed application screens inside a transparent
`<iframe>` and trick signed-in users into clicking unintended actions.

```bash
# Clickjacking headers and framework security header configs:
git grep -nE "frame-ancestors|X-Frame-Options|x-frame-options|frameguard|helmet\(|Content-Security-Policy|routeRules|securityHeaders" -- '*.js' '*.ts' '*.cjs' '*.mjs' '*.json'
```

- **Check every entry point that serves HTML or UI.** Confirm responses include
  `Content-Security-Policy: frame-ancestors 'none'` (or `'self'`) and/or `X-Frame-Options: DENY`
  (or `SAMEORIGIN`).
- **Verify intentionally embeddable views.** Screens meant to be embedded (such as previews or
  widgets) must narrow `frame-ancestors` to an explicit origin allow-list instead of omitting the
  header or allowing `*`.
- **FINDING (MEDIUM):** an HTML-serving entry point sets neither
  `Content-Security-Policy: frame-ancestors` nor `X-Frame-Options`, or an embeddable preview/widget
  route omits framing restrictions or allows `*`.
- **FINDING (LOW):** framing protection relies only on legacy `X-Frame-Options` without
  `CSP frame-ancestors`, or covers only a subset of HTML routes.
- **PASS:** every HTML entry point sets `CSP frame-ancestors` (and/or `X-Frame-Options`), and any
  embeddable route restricts `frame-ancestors` to explicit allowed origins.
- **N/A:** API-only service serving no HTML pages or browser UI (state so explicitly).
