# Skills

*[日本語](./skills.ja.md)*

A catalog of every skill in this package, with a one- or two-line summary each.

Each skill lives at `kit/skills/<name>/`, directly under the skills directory, and that folder name is both the skill's `name:` and the folder name it is installed under. **Skill** below is therefore all you need: it is what you invoke as `/name`, what appears under `.claude/skills/` once installed, and where the source sits. The three-character prefix is the domain — see [the build convention](https://github.com/openreachtech/hora-skills-ort-renchan/blob/main/.claude/skills/build/SKILL.md) for the layout and the naming rules. Full guidance for a skill is in its own `SKILL.md`, and in the `references/` beside it where a skill needs one — a skill that fits in one file carries no `references/`, and each `SKILL.md` that has references says which of them settles what. Grouped by area below; an area is a heading of this catalog, never part of a skill's name.

### Database

| Skill | Summary |
| :-- | :-- |
| `hor-database-design` | The logical schema decisions made before writing a migration or model — normalization, status/category representation, column types, time storage, read scaling, versioning, history. |
| `hor-sequelize-migration` | Write renchan/Sequelize migrations — `createTable`, `addColumn`/`removeColumn`, `addIndex`, index naming, and whether to add a foreign-key column. |
| `hor-sequelize-model` | Write renchan/Sequelize model definitions — attributes, `createOptions`, associations, scopes, hooks, and how to wire a `MixinModel`. |
| `hor-sequelize-seeder` | Write renchan/Sequelize seeders — the master / dev-master / development split, the file skeleton, filename numbering, and per-file seed-id blocks. |
| `hor-sequelize-subquery` | Define named subqueries with `this.addSubquery` and consume them via `Model.subquery(name, params)`; filtering by a related table is a subquery, not a JOIN. |
| `hor-bank-id` | Allocate an exclusive, collision-free row-id prefix for a requester inside one backend repository, so two writers never pick the same explicit id in seeders and test fixtures. |

### GraphQL

| Skill | Summary |
| :-- | :-- |
| `hor-graphql-schema` | Author GraphQL SDL files for a renchan server — per-audience schemas, numbered per-domain files, custom scalars, and naming, nullability, enum and pagination conventions. |
| `hor-graphql-server-engine` | Implement a per-endpoint `*GraphqlServerEngine`: its URL, schema path, resolver directories, Share/Context DI, auth filter, middleware, scalars, error codes and WebSocket server limits. |
| `hor-query-resolver` | Write GraphQL Query resolvers extending `BaseQueryResolver` — pagination, association includes, domain-error throwing, and the actual-vs-stub pair. |
| `hor-mutation-resolver` | Implement GraphQL Mutation resolvers extending `BaseMutationResolver` — state-changing operations and the single transaction each runs in. |
| `hor-subscription-resolver` | Implement a GraphQL subscription resolver — declare the operation, scope its channel per subscriber, gate who may subscribe, and wire the publish side. |
| `hor-resolver-validator` | Implement `*InputValidator` classes for resolvers, extending `BaseInputValidator` and delegating value checks to `mentsu-value-inspector`. |
| `hor-resolver-share` | Implement the Share class — the per-process container of shared singletons handed to every resolver as `context.share` — and decide what belongs in Share versus Context. |
| `hor-stub-api` | Implement a stub resolver returning hardcoded, schema-accurate data with no DB access, so the frontend can develop against the API contract before the real backend exists. |

### REST

| Skill | Summary |
| :-- | :-- |
| `hor-restfulapi-architecture` | The REST layer of a renchan backend: the renderer architecture under `server/restfulapi/`, routes and versions, `render()`, response/error hashes, the auth filter, flushers, the credential a request carries (cookie, Bearer, IAP JWT, HMAC), and an application behind IAP. |

### Authentication

| Skill | Summary |
| :-- | :-- |
| `hor-cookie-authentication` | Password sign-in with cookie-based sessions for a renchan backend, per actor: the credential and token models, access plus rotating refresh tokens with reuse detection, the HttpOnly refresh cookie, and the signIn / signUp / signOut / renewAccessToken resolvers. |
| `hor-oidc-sign-in` | Sign an actor in through an external OpenID Connect provider: the authorization code flow with PKCE, state and nonce, ID token verification, and linking the provider's subject to an actor before the session opens. |

### Execution placement

| Skill | Summary |
| :-- | :-- |
| `hor-execution-placement-pattern` | Decide where processing belongs: a synchronous GraphQL/REST operation, or a background worker triggered from a handler, from a post-worker, or on a schedule. |
| `hor-post-worker` | Implement a post-worker: a hook firing after a resolver has resolved and the response has been sent, for side effects outside the API's main processing. |
| `hor-renchan-job-bullmq` | Write and wire background jobs with `@openreachtech/renchan-job-bullmq` — the Manifest / Worker / Dispatcher triple, repeatable jobs, enqueuing, progress publishing, concurrency and retries. |

### AI features

| Skill | Summary |
| :-- | :-- |
| `hor-ai-agent-structure` | Structure an app-side AI agent on `mentsu-agent-loop-core`: a `ProceduralAgentLoop` subclass plus per-step `BaseAgentAction` subclasses under `app/agents/<name>/`. |
| `hor-chat-agent-loop` | Build a chat assistant whose turn the model plans — planner, executor, loop monitor, responder — and draw the line between what code enforces and what the prompt decides. |
| `hor-agent-loop` | Build an LLM agent loop with the three `@openreachtech/mentsu-agent-loop` packages — the core iteration engine, a BullMQ job runner, and a GraphQL mutation plus progress subscription. |
| `hor-multi-llm-provider` | Support Claude / OpenAI / Gemini behind one abstraction: an abstract model processor, a base per vendor, a concrete class per model, a loader that picks one by model name, and an access route per way of reaching it (vendor API key, Vertex AI service account, Amazon Bedrock). |
| `hor-light-rag` | Add lightweight RAG for agent documents without a vector database — a vector-first / LLM-fallback ranker over stored `Document` rows, plus a MySQL n-gram fulltext keyword index. |
| `hor-ai-prompt-document-store` | Hold agent config, instructions, documents and tool schemas in the database rather than in code, assembling the runtime prompt at request time and versioning through backup tables. |

### Integration

| Skill | Summary |
| :-- | :-- |
| `hor-external-api-client` | Implement an external HTTP/REST API client with `@openreachtech/mentsu-rocket-client` — the Launcher / Payload / Capsule trio under `app/<serviceName>Client/`. |

### Types and constants

| Skill | Summary |
| :-- | :-- |
| `hor-type-interface` | Define `.d.ts` type interfaces, with model interfaces under `types/models/` (global `model`) and resolver Input/Result types in `types/graphql.d.ts` (global `graphql.<category>`). |
| `hor-constant-definition` | Define an application constant as two files: a CommonJS master under `constants/` (the source of truth) plus an ESM bridge under `app/constants/` that re-exports it. |

### Design patterns

| Skill | Summary |
| :-- | :-- |
| `hor-strategy-pattern` | Replace an else-if/switch dispatch chain with a base processor, one subclass per variant, and a bulk loader that auto-discovers subclasses and picks one by a dispatch getter. |

### Security

| Skill | Summary |
| :-- | :-- |
| `hor-security-audit` | Read-only, repo-wide security audit of a Node project, producing a findings list — injection, auth gaps, exposure, secrets, dependencies, CORS, rate limiting, PII, uploads. |

### Testing

| Skill | Summary |
| :-- | :-- |
| `hor-backend-testing` | Where a test file goes (`tests/__tests__` vs `tests/_orders`), how run order among DB-writing tests is guaranteed, how to run the suite, and the purity rules for tests and doubles. |
| `hor-build-e2e-test-environment` | Build, run and debug the hand-operated local E2E stack under `e2e/docker/` — its containers, the reverse-proxy edge where production has one, its seed set, and the `up`/`start`/`seed`/`clean`/`down` scripts. |

### Troubleshooting

| Skill | Summary |
| :-- | :-- |
| `hor-traps` | A symptom index: which skill to open when a request, a screen or a test run fails in a way that points at the application while the cause lies in the proxy, the environment file or the machine. |
---

## Installing them

```sh
npm install -D @openreachtech/hora-skills-ort-renchan
npx --no hora-skills-ort-renchan install
```

The [README](https://github.com/openreachtech/hora-skills-ort-renchan/blob/main/README.md) covers the `postinstall` hook, installing more than one domain into the same `.claude/skills/`, and keeping an installation current.

