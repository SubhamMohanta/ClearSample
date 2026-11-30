# Architecture

ClearSample's backend is a **modular monolith**: one application, one
database, but organised into feature modules with clear boundaries. It is
simpler to run and reason about than microservices, and a module can be
extracted later if that ever becomes necessary.

Stack: Next.js (App Router, Route Handlers), TypeScript, PostgreSQL, Prisma,
Auth.js, bcrypt, Zod, Vitest.

## Folder structure

```
src/
  app/api/                  HTTP layer: one route.ts per URL
    auth/[...nextauth]/     Auth.js sign-in / sign-out endpoints
    v1/                     Versioned application API
  modules/                  Business logic, one folder per feature
    auth/                   Registration, password hashing, session guards
    users/  profiles/  genres/  samples/
    licensing/              Requests, offers, licenses, state machine
    disputes/               Disputes raised by participants, decided by admins
    verification/  admin/  audit/  health/
  lib/                      Shared infrastructure (no business rules)
    env.ts                  Environment validation
    prisma.ts               Database client
    auth.ts                 Auth.js configuration
    errors.ts               Typed application errors
    api-response.ts         Response envelope
    api-handler.ts          Error-to-response conversion
    request.ts              Body / query / id parsing
    pagination.ts  rate-limit.ts  logger.ts  storage.ts
  generated/prisma/         Generated database client (not in git)
prisma/                     schema.prisma, migrations/, seed.ts
tests/                      unit/, integration/, helpers/, setup/
docs/                       This documentation and openapi.yaml
```

Inside a module the files follow one pattern:

| File              | Responsibility                                                   |
|-------------------|------------------------------------------------------------------|
| `x.schemas.ts`    | Zod schemas: what input is acceptable                            |
| `x.service.ts`    | Business rules: who may do what, in which order                  |
| `x.repository.ts` | Database queries, and which columns may leave the server         |

## How a request flows

Example: `PATCH /api/v1/licensing-requests/:id/status`

```
HTTP request
  │
  ▼
route.ts                    parse the id, call the guard, read + validate the body
  │  requireRole(...)        who is calling? (session cookie -> user from database)
  │  readJsonBody(schema)    is the input well-formed?
  ▼
licensing.service.ts        is this allowed? (ownership, state machine, verification)
  │
  ▼
licensing.repository.ts     run the queries inside one transaction
  │
  ▼
PostgreSQL
```

The response travels back the same way. If any layer throws, the
`withErrorHandling` wrapper around the route converts the error into the
standard JSON error envelope. Route handlers contain no business rules, and
services contain no HTTP code, which is why the services can be tested
directly.

## Database design

Full definitions are in [`prisma/schema.prisma`](../prisma/schema.prisma).

```
User ──1:1── ProducerProfile ──1:N── LicensingRequest ──1:N── Offer
  │                 │  N:M                 │  N:1         └─1:1── License
  │               Genre ──1:N── Sample ────┘
  │                               │ N:1
  └──1:1── RightsHolderProfile ───┘
                 │ 1:N
           RightsVerification            AuditLog (N:1 User, optional)
```

### Relationships

| Relationship                               | Type | How it is enforced                                    |
|--------------------------------------------|------|-------------------------------------------------------|
| User - ProducerProfile                     | 1:1  | `producer_profiles.user_id` is a unique foreign key   |
| User - RightsHolderProfile                 | 1:1  | `rights_holder_profiles.user_id` is a unique foreign key |
| RightsHolderProfile - RightsVerification   | 1:N  | foreign key `rights_holder_id`                        |
| RightsHolderProfile - Sample               | 1:N  | foreign key `rights_holder_id`                        |
| Genre - Sample                             | 1:N  | foreign key `genre_id`                                |
| ProducerProfile - Genre (preferred genres) | N:M  | join table created by Prisma                          |
| ProducerProfile - Sample                   | N:M  | through `LicensingRequest`, which carries the data    |
| LicensingRequest - Offer                   | 1:N  | foreign key `licensing_request_id`                    |
| LicensingRequest - License                 | 1:1  | `licenses.licensing_request_id` is unique             |
| LicensingRequest - Dispute                 | 1:N  | foreign key `licensing_request_id`                    |
| User - Dispute (raised by, resolved by)    | 1:N  | foreign keys `raised_by_id`, `resolved_by_id`         |
| User - AuditLog                            | 1:N  | optional foreign key `actor_id`                       |

Every table has a UUID primary key (`id`).

### Unique constraints

`users.email`, `genres.name`, `genres.slug`, `producer_profiles.user_id`,
`rights_holder_profiles.user_id`, `licenses.licensing_request_id`.

Emails are stored lower-case, so the unique constraint is case-insensitive in
practice.

### Indexes

Chosen for the queries the API actually runs:

- `samples (status, created_at)` - the default catalogue listing
- `samples (genre_id)`, `(bpm)`, `(price_minor)`, `(rights_holder_id)` - filters
- `licensing_requests (producer_id, created_at)`, `(sample_id)`, `(status)`
- `offers (licensing_request_id, created_at)` - negotiation history
- `rights_verifications (status, submitted_at)` - the admin review queue
- `audit_logs (entity_type, entity_id)`, `(actor_id)`, `(created_at)`
- `users (role)`, `(account_status)` - admin filters

### Design decisions

- **Roles vs profiles.** `User` holds what every account has (login, role,
  status). Role-specific data lives in separate profile tables, so a producer
  row has no empty rights-holder columns and vice versa (normalisation).
- **Money as integers.** Prices are stored in minor units (`price_minor`).
  Floating-point numbers cannot represent 0.1 exactly, and rounding errors in
  money are unacceptable.
- **Genre as a table.** Free-text genres drift ("Hip-Hop", "hip hop"). A
  lookup table keeps them consistent and makes filtering reliable.
- **Verification history.** `RightsVerification` is a separate table with one
  row per submission, so a rejection and a later resubmission are both kept.
  The profile's `verification_status` is the current summary.
- **License snapshot.** `License` copies the agreed price and terms instead of
  pointing at the sample's current values. Later edits to the sample must not
  change what was agreed.
- **Offers are immutable.** A new offer supersedes the previous one. Nothing
  is edited, so the negotiation history is complete.
- **Soft delete for samples.** A deleted sample keeps its row (`deleted_at`),
  because requests and licenses refer to it.
- **Audit log without foreign keys to the target.** `entity_type` +
  `entity_id` describe what was acted on. The log entry survives even if the
  target is removed, and one table can log every kind of entity.
- **Rights type.** A sample records whether the claim covers the master, the
  publishing, or both, because those can belong to different parties.

### Transactions

Whenever several rows must change together, the service uses one database
transaction, so a failure leaves nothing half-done:

- registration: user + profile + audit entry
- approval: request status + accepted offer + license + audit entries
- new offer: request status + superseded offer + new offer + audit entry
- verification review: submission + profile status + audit entry
- dispute decision: dispute + (optionally) license revocation + audit entries
- account suspension, sample changes: the change + audit entry

Status changes also use **optimistic concurrency**: the update only applies
`WHERE status = <the status we read>`. If two requests race (one approves, one
cancels), the second finds that the status changed and gets a 409. A test
fires two approvals at once and checks that exactly one license exists.

## Authentication

1. The client posts email and password to `/api/auth/callback/credentials`.
2. Auth.js calls `verifyCredentials`, which looks the user up and compares the
   password with the stored bcrypt hash.
3. On success Auth.js issues a session token (an encrypted JWT containing the
   user id) in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` over HTTPS.
4. On later requests the browser sends the cookie. `auth()` decrypts it with
   `AUTH_SECRET`; a forged or edited cookie fails to decrypt.
5. `requireUser()` then **loads the user from the database**. The role and
   account status always come from there, never from the cookie or the
   request. A suspension or role change therefore applies on the very next
   request.

Passwords are hashed with bcrypt (cost 12). The hash never leaves the server:
every query that returns a user uses `publicUserSelect`, which does not
include it.

## Authorization

Three layers, all on the server:

1. **Guards** in the route: `requireUser()`, `requireRole("ADMIN")`, ...
2. **Ownership checks** in the service: the sample must belong to the caller,
   the caller must be a participant of the licensing request.
3. **Business rules** in the service: the state machine, verified-only
   publishing and approval.

When someone asks for a private resource that is not theirs (a draft sample,
someone else's licensing request), the answer is `404`, not `403`, so that the
existence of the resource is not revealed.

## The licensing state machine

`src/modules/licensing/state-machine.ts` is a table of allowed moves and who
may make each one. It has no database or HTTP code, so it is tested as plain
logic. The service asks it before every change; clients can never set an
arbitrary status. The table is reproduced in [api.md](api.md#licensing).

Key guarantees:

- A producer cannot approve their own request or their own counteroffer. The
  only approval a producer can trigger is accepting an offer written by the
  rights holder.
- Approval requires a rights holder verified by an admin.
- Nothing is approved by silence: unanswered requests expire.
- Terminal states (approved, rejected, cancelled, expired) cannot be left.

## Legal safeguards in the code

| Product rule                                         | Where it is enforced                                             |
|------------------------------------------------------|------------------------------------------------------------------|
| Never auto-verify ownership                          | Only `reviewVerification` (admin route) sets `VERIFIED`          |
| Never present unverified claims as verified          | Every sample and request response includes `verificationStatus`; only verified holders can publish |
| Decisions need an authorised human                   | Every approval is an explicit authenticated action, recorded in the audit log with the actor |
| No response is not permission                        | Requests expire; there is no auto-approval path                  |
| An approved status is not proof of ownership         | `legalNotice` on request responses; stated in the API docs       |
| Master and publishing rights can differ              | `rightsType` on every sample                                     |

## Security measures

| Risk                              | Measure                                                              |
|-----------------------------------|----------------------------------------------------------------------|
| Invalid or malicious input        | Zod validation of every body, query and id                           |
| Mass assignment                   | `strictObject` schemas reject unknown fields                         |
| Stolen database                   | bcrypt password hashes                                               |
| Account enumeration at login      | Identical failure for all causes; constant bcrypt work               |
| Password guessing                 | Rate limits on sign-in and registration                              |
| SQL injection                     | Prisma parameterised queries; the only raw query is `SELECT 1`       |
| Insecure direct object references | Ownership checks in services; 404 for other people's private data    |
| Privilege escalation              | Role read from the database on every request; no API to change roles |
| CSRF                              | SameSite cookies, JSON-only bodies, Auth.js CSRF tokens              |
| Oversized requests                | 100 KB body limit enforced while reading                             |
| Information leaks in errors       | Unknown errors return a generic 500; details only in server logs     |
| Misconfiguration                  | Environment validated at startup                                     |
| Clickjacking, MIME sniffing       | Security headers in `next.config.ts`                                 |
| Repudiation                       | Append-only audit log written in the same transaction as the action  |

## Known limitations and remaining risks

This backend is **not** claimed to be fully secure or production-ready.

- **Rate limiting is in memory.** Counters are per process and reset on
  restart. With several instances, or on serverless hosting, the effective
  limit is much weaker. Production needs a shared store or a proxy-level
  limiter. The client IP comes from `x-forwarded-for`, which is only
  trustworthy behind a proxy that sets it.
- **No email service.** Email addresses are not verified, there is no password
  reset, and registration reveals whether an email is already registered.
- **No account lockout or multi-factor authentication.**
- **Sessions cannot be revoked individually.** They are stateless JWTs valid
  for 7 days. Suspension works immediately (the status is checked per
  request), but "sign out everywhere" does not exist.
- **Duplicate open requests** are prevented by a check inside a transaction,
  not by a database constraint. Two perfectly simultaneous submissions could
  both pass. A partial unique index would close this gap.
- **Expiry is lazy.** Overdue requests are marked expired when any licensing
  endpoint is next called, not by a scheduled job.
- **No file uploads.** Audio and evidence files, previews, waveforms and
  fingerprinting are not implemented. Only the storage interface
  (`src/lib/storage.ts`) and the reference columns exist.
- **License documents are plain text**, generated on request from the license
  record. They are not signed, and there is no PDF. Amounts are formatted
  assuming a currency with two decimal places.
- **Dispute handling is basic.** A participant raises a dispute and an admin
  decides it, optionally revoking the license. There is no evidence upload,
  no discussion thread and no notification to the other party.
- **Suspicious-activity monitoring is manual.** Admins have the audit log and
  the dispute queue; nothing flags unusual behaviour automatically.
- **No Content-Security-Policy yet.** It should be added with the frontend.
- **No CORS configuration.** The API is same-origin only, which is correct
  until an external client exists.
- **Search is a simple case-insensitive substring match.** It will not scale
  to a large catalogue; PostgreSQL full-text search is the next step.
- **Dependencies.** `npm audit` reports a high-severity advisory in `effect`,
  a library used only by the Prisma command-line tool, not by the running
  application. `embedded-postgres` and `next-auth` v5 are published as beta
  releases. Prisma logs a `pg` driver deprecation warning during
  transactions; it comes from Prisma's own code.
- **No linting or CI pipeline** is set up yet.

## Prepared for later

- **Audio:** `FileStorage` interface plus file reference and metadata columns
  on `Sample`.
- **AI assistant:** all catalogue and licensing logic is reachable through
  service functions that take the acting user as an argument
  (`listSamples(viewer, query)`, `getLicensingRequest(actor, id)`). An
  assistant would call these same functions, so it would be subject to exactly
  the same authentication, authorization and business rules, and could never
  make ownership or clearance decisions on its own.
