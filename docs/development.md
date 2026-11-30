# Local development

Everything runs on your own machine with free, open-source tools. No cloud
account, paid service or API key is needed.

## Requirements

- Node.js 24 or newer (`node --version`)
- npm (ships with Node.js)

You do **not** need to install PostgreSQL or Docker. The project uses the
`embedded-postgres` package, which downloads the real PostgreSQL binaries into
`node_modules` and runs them as a normal process.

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

Then, in one terminal, start the database and leave it running:

```bash
npm run db:start
```

In a second terminal:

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
| `DATABASE_URL`  | yes      | PostgreSQL connection string. `db:start` creates a server matching it.  |
| `AUTH_SECRET`   | yes      | Encrypts session cookies. At least 32 characters.                       |
| `AUTH_URL`      | prod     | Public URL of the app, when not auto-detected by the host.              |
| `BCRYPT_ROUNDS` | no       | Password hashing cost, default 12.                                      |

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
| `npm run db:start`         | Start the local PostgreSQL server (Ctrl+C to stop)        |
| `npm run db:migrate`       | Create and apply a migration after editing the schema     |
| `npm run db:deploy`        | Apply existing migrations                                 |
| `npm run db:seed`          | Insert development data                                   |
| `npm run db:generate`      | Regenerate the Prisma client                              |
| `npm test`                 | Unit tests (fast, no database)                            |
| `npm run test:integration` | Integration tests against a temporary PostgreSQL server   |
| `npm run test:all`         | Both                                                      |

## Testing

- **Unit tests** (`tests/unit`) cover pure logic: the licensing state machine,
  validation, the rate limiter, error handling. They need no database.
- **Integration tests** (`tests/integration`) call the real route handlers
  against a real PostgreSQL server. That server is created in a temporary
  folder on port 54329 before the run and deleted afterwards, so the tests
  cannot touch your development data.

In most integration tests the Auth.js session lookup is replaced by a helper,
`loginAs(user)`. Everything after "who is logged in" is real: the user is
loaded from the database and every role and ownership check runs as in
production. The sign-in itself is tested separately with the real Auth.js in
`tests/integration/login-flow.test.ts`: CSRF token, password check, the
encrypted session cookie, a tampered cookie, and sign-out.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and every push to
`main`: typecheck, unit tests, integration tests, then a production build. It
needs no secrets. The integration tests start their own temporary PostgreSQL,
as they do locally. Results appear in the **Checks** tab of a pull request.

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

## Using a different PostgreSQL

If you install PostgreSQL or Docker later, point `DATABASE_URL` at that server
and skip `npm run db:start`. Nothing else changes.

## Troubleshooting

- **`Invalid environment configuration`** - a variable in `.env` is missing or
  wrong. The message names it.
- **Health endpoint returns 503** - the database is not running. Start it with
  `npm run db:start`.
- **Port 5433 is busy** - an earlier database process is still running. Stop
  it, or change the port in `DATABASE_URL` (delete `.data/` to start fresh;
  this erases local data).
- **`Cannot find module '@/generated/prisma/client'`** - run `npm run db:generate`.
