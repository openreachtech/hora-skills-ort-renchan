# Code safety (checks 1–3, 26–27)

Injection (SQL / NoSQL / command), dynamic code execution (`eval`), malicious / obfuscated code or
install hooks, path traversal, and cross-site scripting (XSS). Referenced from
[SKILL.md](../SKILL.md).

Commands below use `git grep` so the search stays on tracked source (no `node_modules`, no build
output). Adjust the patterns to the ORM / driver / framework the project uses.

## 1. Injection (SQL / NoSQL / command)

Most ORMs and query builders parameterize by default and are safe. Risk appears where a **raw query
is built with string interpolation / concatenation from untrusted input** (request body, query
params, headers, path params, GraphQL variables, message payloads).

```bash
# Raw SQL entry points (varies by library — include the ones the project uses):
#   node-postgres/mysql2: .query(  |  Sequelize: sequelize.query / literal( / QueryTypes
#   Knex: .raw(  |  Prisma: $queryRawUnsafe / $executeRawUnsafe  |  TypeORM: createQueryBuilder / .query(
git grep -nE "\.query\(|\.raw\(|\\\$queryRawUnsafe|\\\$executeRawUnsafe|literal\(|QueryTypes|createQueryBuilder" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# The dangerous shape — interpolation/concatenation inside a raw query:
git grep -nE "\.(query|raw)\([[:space:]]*\`[^\`]*\\\$\{" -- '*.js' '*.ts' '*.cjs' '*.mjs'
git grep -nE "(WHERE|SELECT|INSERT|UPDATE|DELETE)[^\"'\`]*(\+|\\\$\{)" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# NoSQL (Mongo) operator injection — raw request objects flowing into a filter:
git grep -nE "\.(find|findOne|updateOne|deleteOne|aggregate)\([[:space:]]*(req\.|request\.|input|variables|body|params|query)" -- '*.js' '*.ts'
```

- **Distinguish the source of interpolated values.** Interpolating a **constant** (e.g. a table name
  from a file-local constant in a migration) is not injection. Interpolating anything that traces
  back to **request input** (`variables`, `input`, `req`, `args`, `body`, `params`, `headers`) is.
- **NoSQL note:** passing a raw request object straight into a Mongo filter allows operator injection
  (`{ "$gt": "" }`), even without string building. Flag request objects used as query filters
  without validation / casting.
- **FINDING (HIGH):** a raw query whose interpolated / concatenated value comes from user input, or a
  request object used directly as a NoSQL filter. Recommend parameterized queries (placeholders /
  bind params), the ORM's safe builder, or validating + casting the input first.
- **FINDING (LOW/INFO):** raw query with only constant interpolation — note it, confirm the value
  cannot become input-derived.
- **PASS:** no raw queries, or raw queries use bind params / only constants; NoSQL filters are
  validated.

## 2. `eval` / dynamic-exec code

```bash
git grep -nE "(^|[^[:alnum:]_])eval[[:space:]]*\(|new Function[[:space:]]*\(|vm\.(run|compile|Script)|require\(['\"]vm['\"]\)|from ['\"]vm['\"]" -- '*.js' '*.ts' '*.cjs' '*.mjs'
git grep -nE "child_process|execSync|spawnSync|(^|[^[:alnum:]_])(exec|spawn|execFile)\(" -- '*.js' '*.ts' '*.cjs' '*.mjs'
```

- **FINDING (HIGH):** `eval(` / `new Function(` / `vm` run on any value that could be
  attacker-influenced; `child_process` exec/spawn with interpolated input (command injection — a
  shell string built from input is worse than an args array).
- **FINDING (LOW):** `child_process` with fully-static args (still worth noting).
- **PASS:** none found, or all uses are on static values.

## 3. Malicious / obfuscated code & install hooks

Look for code that decodes-then-executes, phones home, or runs during install.

```bash
# Install-time hooks (a common supply-chain foothold) — check root and any workspace package.json:
git grep -nE "\"(pre|post)?install\"[[:space:]]*:|\"prepare\"[[:space:]]*:|\"prepublish(Only)?\"[[:space:]]*:" -- 'package.json' '**/package.json'
# Obfuscation / decode-then-run:
git grep -nE "Buffer\.from\([^)]*base64|atob\(|\\\\x[0-9a-f]{2}|fromCharCode|eval\(.*(atob|Buffer)" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Unexpected outbound network / curl|bash in scripts:
git grep -nE "curl .*\| *(ba)?sh|wget .*\| *(ba)?sh|https?://[^ '\"]+" -- 'package.json' '*.js' '*.ts' '*.cjs' '*.sh' | head
```

- **FINDING (HIGH):** an `install` / `postinstall` / `prepare` script that downloads or executes
  remote code; base64 / hex-decoded strings passed to `eval` / `Function`; outbound calls sending
  repo / secret data to an unknown host.
- **FINDING (INFO):** hard-coded external URLs — list them so a human can confirm each is expected
  (API endpoints, docs) and not exfiltration.
- **PASS:** no install hooks that fetch / execute; no decode-then-run; outbound hosts all expected.
- Also sanity-check recent history (`git log -p -n 50 -- package.json`) for unexpected additions to
  build / install scripts.

## 26. Path traversal and unchecked file paths

A file path or archive entry name built from untrusted input (route params, query params, request
body, upload filenames, zip/tar member names) lets an attacker read, overwrite, or delete files
outside the intended directory when `..`, absolute paths, or symbolic links are not blocked.

```bash
# Filesystem operations and static file sends:
git grep -nE "fs\.(readFile|writeFile|appendFile|unlink|rm|rmdir|rename|copyFile|createReadStream|createWriteStream|open)|sendFile\(|path\.(join|resolve)\(" -- '*.js' '*.ts' '*.cjs' '*.mjs'
# Archive extraction (zip slip / tar traversal):
git grep -nE "unzip|adm-zip|jszip|yauzl|tar\.x|tar\.extract|extractAllTo|createUnzip" -- '*.js' '*.ts' '*.cjs' '*.mjs'
```

- **Verify root containment after canonical resolution.** Joining or resolving a caller-supplied
  path must resolve against a fixed root (`path.resolve(baseDir, input)`) and confirm the result
  starts with `baseDir + path.sep` (or equals `baseDir`), rejecting absolute paths, null bytes, and
  symlink escapes (`fs.realpath` where symlinks can exist).
- **Check archive extraction entry by entry.** Extracting a zip or tar archive must verify each
  entry's resolved destination stays inside the extraction root before writing.
- **FINDING (HIGH):** user-controlled input or an archive entry reaches a filesystem operation or
  `sendFile` without canonical root containment verification, allowing `..`, absolute paths, or
  symlink escapes.
- **FINDING (MEDIUM):** path validation strips `..` with naive string replacement instead of
  canonical resolution plus root-prefix verification.
- **PASS:** every caller-influenced path and archive entry resolves inside a fixed root directory
  and rejects traversal.
- **N/A:** the repository performs no filesystem access or archive extraction using caller input.

## 27. Cross-site scripting (XSS)

Untrusted or stored input rendered into HTML, SVG, Markdown, or the DOM without escaping or
allow-list sanitization allows script execution in a victim's browser. Inspect both server-rendered
HTML/SVG responses and frontend templates when present in the repository.

```bash
# Unescaped DOM / framework sinks and raw template interpolation:
git grep -nE "dangerouslySetInnerHTML|v-html|innerHTML|outerHTML|insertAdjacentHTML|document\.write\(|<%-|\{\{\{" -- '*.js' '*.ts' '*.cjs' '*.mjs' '*.vue' '*.jsx' '*.tsx' '*.ejs' '*.hbs'
# Pug unescaped interpolation:
git grep -nE "!=|!\{" -- '*.pug'
# Raw HTML responses, Markdown/SVG rendering, and dynamic href/src:
git grep -nE "Content-Type['\"]?[[:space:]]*[:=,][[:space:]]*['\"]text/html|image/svg\+xml|marked\(|markdown-it|showdown|DOMPurify|sanitizeHtml|javascript:" -- '*.js' '*.ts' '*.cjs' '*.mjs' '*.vue' '*.jsx' '*.tsx'
```

- **Trace every HTML sink back to its data source.** Static build-time HTML or output passed through
  a maintained allow-list sanitizer (such as DOMPurify with default safe config) is acceptable;
  untrusted request or database values flowing straight into `v-html`, `dangerouslySetInnerHTML`,
  `innerHTML`, raw HTML template strings, or unsanitized Markdown/SVG are not.
- **Check dynamic URLs.** User-supplied values bound to `href`, `src`, or `action` must enforce an
  allow-list of safe schemes (`http:`, `https:`, `mailto:`) and reject `javascript:` or `data:`.
- **FINDING (HIGH):** untrusted or stored input flows into an unescaped HTML/DOM sink, raw HTML or
  SVG response, unsanitized Markdown renderer, or unvalidated `href`/`src` allowing `javascript:`
  URLs.
- **FINDING (MEDIUM):** an HTML sink relies on ad-hoc regex stripping or an overly permissive
  sanitizer config instead of a maintained allow-list sanitizer or framework auto-escaping.
- **PASS:** user-derived values rely on framework auto-escaping or verified allow-list sanitization,
  and dynamic URL schemes are allow-listed.
- **N/A:** JSON/GraphQL-only backend returning no HTML/SVG and holding no frontend templates (state
  so explicitly).
