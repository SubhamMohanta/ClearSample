# Local development

Everything runs on your own machine with free, open-source tools. No cloud
account or paid service is needed. The AI assistant works offline with a mock
provider; a free Gemini API key is optional (see "AI assistant" below).

## Requirements

- Node.js 24 or newer (`node --version`)
- npm (ships with Node.js)
- Docker, to run PostgreSQL 16 with the `pgvector` extension
  (`docker-compose.yml`, image `pgvector/pgvector:pg16`). The AI assistant's
  vector search needs `pgvector`, and the migrations enable it.

The older `npm run db:start` (the `embedded-postgres` package) still starts a
server, but its binaries do not include `pgvector`, so the migrations from
`add_ai_rag_and_usage_logs` onwards cannot be applied to it.

## First-time setup

```bash
# 1. Install dependencies (also generates the Prisma client)
npm install

# 2. Create your local environment file
cp .env.example .env
```

Open `.env` and replace the `AUTH_SECRET` placeholder with a random value:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Then start the database (it keeps running in the background):

```bash
docker compose up -d
docker compose ps   # wait until it says "healthy"
```

Then:

```bash
npm run db:deploy   # create the tables
npm run db:seed     # optional: sample accounts and data
npm run dev         # start the API on http://localhost:3000
```

Check that it works:

```bash
curl http://localhost:3000/api/v1/health
```

## Environment variables

| Variable        | Required | Purpose                                                                 |
|-----------------|----------|-------------------------------------------------------------------------|
| `DATABASE_URL`  | yes      | PostgreSQL connection string. The default matches `docker-compose.yml`. |
| `AUTH_SECRET`   | yes      | Encrypts session cookies. At least 32 characters.                       |
| `AUTH_URL`      | prod     | Public URL of the app, when not auto-detected by the host.              |
| `BCRYPT_ROUNDS` | no       | Password hashing cost, default 12.                                      |
| `AI_PROVIDER`   | no       | `gemini` or `mock`. Default: `gemini` if `GEMINI_API_KEY` is set, else `mock`. |
| `GEMINI_API_KEY`| no       | Server-only Gemini API key (free tier). Never prefix it `NEXT_PUBLIC_`. |
| `GEMINI_MODEL`  | no       | Chat model, default `gemini-4-hydrogen`.                                |
| `GEMINI_FALLBACK_MODEL` | no | Used when `GEMINI_MODEL` is overloaded or out of quota, default `gemini-3.5-flash-lite`. |
| `GEMINI_EMBEDDING_MODEL` | no | Embedding model, default `gemini-embedding-001` (768 dimensions). |

The app validates these at startup (`src/lib/env.ts`) and refuses to start
with a clear message when one is missing or malformed.

## Seeded accounts

`npm run db:seed` creates these accounts, all with the password
`clearsample-dev-password`:

| Email                         | Role                       |
|-------------------------------|----------------------------|
| `admin@clearsample.test`      | ADMIN                      |
| `producer@clearsample.test`   | PRODUCER                   |
| `label@clearsample.test`      | RIGHTS_HOLDER (verified)   |
| `newlabel@clearsample.test`   | RIGHTS_HOLDER (unverified) |

The seed script refuses to run when `NODE_ENV=production`. Admin accounts can
only be created this way (or directly in the database); the API never creates
admins.

## Commands

| Command                    | What it does                                              |
|----------------------------|-----------------------------------------------------------|
| `npm run dev`              | Start the development server                              |
| `npm run build`            | Production build (also type-checks)                       |
| `npm run typecheck`        | Type-check without building                               |
| `docker compose up -d`     | Start the local PostgreSQL + pgvector server              |
| `npm run ai:index`         | Build or refresh the AI assistant's vector index          |
| `npm run ai:eval`          | Score the AI assistant on 18 cases (needs Docker)         |
| `npm run db:migrate`       | Create and apply a migration after editing the schema     |
| `npm run db:deploy`        | Apply existing migrations                                 |
| `npm run db:seed`          | Insert development data                                   |
| `npm run db:generate`      | Regenerate the Prisma client                              |
| `npm test`                 | Unit tests (fast, no database)                            |
| `npm run test:integration` | Integration tests in a temporary database (needs Docker)  |
| `npm run test:all`         | Both                                                      |

## Testing

- **Unit tests** (`tests/unit`, `tests/ai/unit`) cover pure logic: the
  licensing state machine, validation, the rate limiter, error handling,
  vector maths and text chunking. They need no database.
- **Integration tests** (`tests/integration`, `tests/ai/integration`) call the
  real route handlers against a real PostgreSQL server with `pgvector`. Before
  the run a new, uniquely named database is created on the Docker server
  (`docker compose up -d`) and it is dropped afterwards, so the tests never
  touch your development database. To use another server, set
  `TEST_DATABASE_ADMIN_URL` (CI does).
- The AI tests always use the offline `MockAiProvider`: no network calls, no
  API key, no cost, even when a real key is set in `.env`.

In most integration tests the Auth.js session lookup is replaced by a helper,
`loginAs(user)`. Everything after "who is logged in" is real: the user is
loaded from the database and every role and ownership check runs as in
production. The sign-in itself is tested separately with the real Auth.js in
`tests/integration/login-flow.test.ts`: CSRF token, password check, the
encrypted session cookie, a tampered cookie, and sign-out.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to
`main`: typecheck, unit tests, integration tests, then a production build. It
needs no secrets. The integration tests run in a temporary database on a
`pgvector/pgvector:pg16` service container, as they do locally on Docker. Results appear in the **Checks** tab of a pull request.

GitHub Actions is free for public repositories. Private repositories get a
limited number of free minutes per month, and that allowance can change.

## Trying the API by hand

Sign-in uses Auth.js, which needs a CSRF token. With `curl`:

```bash
# Get a CSRF token and keep the cookies in a file
CSRF=$(curl -s -c jar.txt http://localhost:3000/api/auth/csrf | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')

# Sign in
curl -s -b jar.txt -c jar.txt -X POST http://localhost:3000/api/auth/callback/credentials \
  --data-urlencode "csrfToken=$CSRF" \
  --data-urlencode "email=producer@clearsample.test" \
  --data-urlencode "password=clearsample-dev-password"

# Call a protected endpoint
curl -s -b jar.txt http://localhost:3000/api/v1/users/me
```

`jar.txt` holds a session cookie; delete it when you are done.

## Changing the database schema

1. Edit `prisma/schema.prisma`.
2. With the database running: `npm run db:migrate -- --name describe_the_change`.
3. Commit the new folder in `prisma/migrations` together with the schema.

Never edit a migration that has already been applied elsewhere; add a new one.

The HNSW vector index on `knowledge_chunks.embedding` is created by raw SQL in
the `add_ai_rag_and_usage_logs` migration, because Prisma cannot describe it.
`prisma migrate dev` therefore proposes `DROP INDEX
"knowledge_chunks_embedding_hnsw_idx"` in every new migration: delete that
statement from the generated SQL before applying it (create the migration with
`--create-only`, edit, then run `npm run db:migrate` again).

## AI assistant

`POST /api/v1/ai/chat` answers questions about the catalogue and the licensing
workflow, grounded in help guides (`src/modules/ai/knowledge-base.ts`) and
published samples stored as vectors in `knowledge_chunks`. It is read-only and
gives workflow guidance, not legal advice. Every call is recorded in
`ai_usage_logs` (tokens, latency, tools, outcome; never the text).

Without `GEMINI_API_KEY` it uses an offline mock provider, which is enough to
develop and test everything. To use Gemini, create a free key in Google AI
Studio, put it in `.env` as `GEMINI_API_KEY=...`, and restart the server.

Build the vector index after setup, and again after changing the guides or
publishing samples (unchanged chunks are skipped, so re-running is cheap):

```bash
npm run ai:index
```

Switching between `mock` and `gemini` changes the embedding model, so run
`npm run ai:index` again after switching: vectors from different models are
never compared. Until the index exists, guide questions fall back to keyword
matching and sample search to the catalogue's filters.

Try it:

```bash
curl -s -X POST http://localhost:3000/api/v1/ai/chat \
  -H "content-type: application/json" \
  -d '{"message":"How does a counteroffer work?"}'
```

Add `-b jar.txt` (see above) to ask as a signed-in user, for example
`{"message":"Show my licensing requests"}`. Limits: 10 messages per minute
and 200 per day per user (per IP address for guests); a 429 also comes back
when Gemini's free quota is used up.

### Streaming and the chat drawer

`POST /api/v1/ai/chat/stream` takes the same body and answers with
Server-Sent Events: `status`, `tool_call`, `delta` (answer text), `citations`,
`done` (final answer, disclaimer, usage) or `error` (429 or 503). Closing the
connection cancels the run; it is logged as `ERROR` / `CLIENT_ABORTED`.

```bash
curl -N -X POST http://localhost:3000/api/v1/ai/chat/stream \
  -H "content-type: application/json" \
  -d '{"message":"Find soul samples around 90 BPM"}'
```

The "Ask AI" button on public pages and in every workspace opens a drawer
that uses this endpoint (`src/components/features/ai/`).

### Guardrails

`src/modules/ai/guardrails.ts` checks every message before the model sees it.
Prompt injection, requests for the system prompt, impersonation, requests to
change data ("approve this request") or to declare a sample legally cleared
are refused with an explanation, without calling the model, and logged as
`BLOCKED` / `GUARDRAIL_BLOCKED` with zero tokens. Answers are checked too: a
sentence that claims the assistant changed data or that a sample is legally
cleared is removed, and the non-legal-advice disclaimer is always attached.

### Evaluation

```bash
npm run ai:eval              # offline mock: deterministic, free, must pass 18/18
npm run ai:eval -- --live    # real Gemini (needs GEMINI_API_KEY), 2.5 s between cases
```

Each run creates a throwaway database on the Docker server, seeds a small
known world, indexes it, runs the 18 cases in `src/modules/ai/eval/cases.ts`
(RAG, discovery, role-based access, prompt injection, legal boundaries)
through the real pipeline, prints a scorecard and drops the database. The
offline run checks the pipeline (guardrails, tools, access rules, retrieval,
logging); the live run measures the real model. The full report goes to
`.eval-report.json` (not committed), a stable summary to
`docs/ai-eval-report.json` (`docs/ai-eval-report.live.json` for `--live`).
The process exits with code 1 below the threshold (`--threshold=0.9`; default
100% offline, 80% live).

## Using a different PostgreSQL

Point `DATABASE_URL` at any PostgreSQL 16+ server that has the `pgvector`
extension available. Nothing else changes.

## Troubleshooting

- **`Invalid environment configuration`** - a variable in `.env` is missing or
  wrong. The message names it.
- **Health endpoint returns 503** - the database is not running. Start it with
  `docker compose up -d`.
- **Port 5433 is busy** - another database (for example an old
  `npm run db:start`) is still running. Stop it, then
  `docker restart clearsample-postgres`, or change the port in `DATABASE_URL`.
- **`type "vector" does not exist`** when migrating - the server has no
  `pgvector`. Use the Docker container from `docker-compose.yml`.
- **AI answers are slow or return 503** - Gemini's free tier often answers
  "This model is currently experiencing high demand" (503). The provider
  retries twice (about 1 s, then 2.5 s), then switches to
  `GEMINI_FALLBACK_MODEL` for a minute. Outside production the exact upstream
  error is printed in the server terminal, prefixed `[ai:gemini]`, and the
  model that answered is in `ai_usage_logs.model`.
- **AI answers say the assistant is busy (429)** - Gemini's free quota or
  ClearSample's own limit was reached. Wait a minute and try again.
- **`Cannot find module '@/generated/prisma/client'`** - run `npm run db:generate`.
