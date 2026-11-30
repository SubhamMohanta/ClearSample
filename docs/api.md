# API reference

The machine-readable version of this document is [openapi.yaml](openapi.yaml).
Paste it into <https://editor.swagger.io> for an interactive view.

## Conventions

**Base URL:** `http://localhost:3000` in development.

**Response envelope.** Every `/api/v1` endpoint answers in one of two shapes:

```json
{ "success": true, "data": { }, "meta": { } }
```

```json
{ "success": false, "error": { "code": "NOT_FOUND", "message": "Sample not found." } }
```

`meta` appears on lists and holds pagination. `error.code` is stable and meant
for programs; `error.message` is meant for people. Validation errors add
`error.details`, a list of `{ "field", "message" }`.

**Request bodies** must be JSON with the header `Content-Type: application/json`
and at most 100 KB. Unknown properties are rejected, not ignored.

**Money** is an integer in minor units: `49900` means ₹499.00.

**IDs** are UUIDs.

**Pagination:** `?page=1&pageSize=20` (maximum page size 50). Lists return:

```json
"meta": { "page": 1, "pageSize": 20, "total": 57, "totalPages": 3 }
```

## Error codes

| HTTP | `error.code`             | Meaning                                                          |
|------|--------------------------|------------------------------------------------------------------|
| 400  | `VALIDATION_ERROR`       | Missing or malformed input                                       |
| 401  | `UNAUTHORIZED`           | Not signed in                                                    |
| 403  | `FORBIDDEN`              | Signed in but not allowed (role, ownership, suspended)           |
| 404  | `NOT_FOUND`              | Does not exist, or you may not know that it exists               |
| 409  | `CONFLICT`               | Duplicate, or not possible in the current state                  |
| 413  | `PAYLOAD_TOO_LARGE`      | Body over 100 KB                                                 |
| 415  | `UNSUPPORTED_MEDIA_TYPE` | Body not sent as JSON                                            |
| 429  | `RATE_LIMITED`           | Too many attempts; see `details.retryAfterSeconds`               |
| 500  | `INTERNAL_ERROR`         | Unexpected server error (details are logged, never returned)     |
| 503  | `SERVICE_UNAVAILABLE`    | Database unreachable (health endpoint)                           |

## Authentication

Sessions are cookie based and handled by Auth.js.

| Step     | Request                                                                                          |
|----------|--------------------------------------------------------------------------------------------------|
| Register | `POST /api/v1/auth/register` (JSON)                                                              |
| Sign in  | `GET /api/auth/csrf`, then `POST /api/auth/callback/credentials` (form: csrfToken, email, password) |
| Who am I | `GET /api/v1/auth/session`                                                                       |
| Sign out | `POST /api/auth/signout` (form: csrfToken)                                                       |

The Auth.js endpoints live under `/api/auth` rather than `/api/v1` because
that is where the library and its client helpers expect them. A frontend would
normally call `signIn("credentials", ...)` from `next-auth/react` instead of
building these requests by hand.

A failed sign-in never reveals whether the email exists. Sign-in and
registration are limited to 10 attempts per 15 minutes per IP address.

**Email verification is not implemented.** There is no email service, so
`emailVerifiedAt` is always `null` and nothing depends on it.

## Endpoints

Roles: **P** producer, **RH** rights holder, **A** admin, **any** signed in,
**public** no sign-in needed.

### Health and auth

| Method | Path                    | Who    | Description                              |
|--------|-------------------------|--------|------------------------------------------|
| GET    | `/api/v1/health`        | public | App and database status (200 or 503)     |
| POST   | `/api/v1/auth/register` | public | Create a P or RH account                 |
| GET    | `/api/v1/auth/session`  | public | Signed-in user or `null`                 |

Register:

```json
{
  "name": "Asha Rao",
  "email": "asha@example.com",
  "password": "a-long-enough-password",
  "role": "PRODUCER"
}
```

Response `201`:

```json
{
  "success": true,
  "data": {
    "id": "86157c1a-7469-4d49-9737-b80ae8010e0d",
    "name": "Asha Rao",
    "email": "asha@example.com",
    "role": "PRODUCER",
    "accountStatus": "ACTIVE",
    "emailVerifiedAt": null,
    "createdAt": "2026-11-26T06:05:51.788Z"
  }
}
```

`role` may only be `PRODUCER` or `RIGHTS_HOLDER`. Passwords need at least 10
characters (and at most 72 bytes, a bcrypt limit).

### Users and profiles

| Method | Path                  | Who   | Description                                   |
|--------|-----------------------|-------|-----------------------------------------------|
| GET    | `/api/v1/users/me`    | any   | Own account                                   |
| PATCH  | `/api/v1/users/me`    | any   | Change own `name` (nothing else)              |
| GET    | `/api/v1/profiles/me` | P, RH | Own marketplace profile                       |
| PATCH  | `/api/v1/profiles/me` | P, RH | Update own profile                            |

Producer profile update: `displayName`, `biography`, `preferredGenreIds`.
Rights-holder profile update: `organizationName`, `biography`.
`role`, `email`, `accountStatus` and `verificationStatus` cannot be changed here.

### Catalogue

| Method | Path                   | Who        | Description                                  |
|--------|------------------------|------------|----------------------------------------------|
| GET    | `/api/v1/genres`       | public     | List genres                                  |
| GET    | `/api/v1/samples`      | public     | Browse, search, filter, sort, paginate       |
| POST   | `/api/v1/samples`      | RH         | Create a sample                              |
| GET    | `/api/v1/samples/:id`  | public     | One sample (drafts: owner and admins only)   |
| PATCH  | `/api/v1/samples/:id`  | RH (owner) | Update                                       |
| DELETE | `/api/v1/samples/:id`  | RH (owner) | Soft delete                                  |

List query parameters: `q`, `genre` (slug), `minBpm`, `maxBpm`, `key`,
`minPrice`, `maxPrice`, `status`, `mine`, `sort` (`newest`, `oldest`,
`price_asc`, `price_desc`, `bpm_asc`, `bpm_desc`, `title`), `page`, `pageSize`.

```
GET /api/v1/samples?genre=house&minBpm=120&maxBpm=130&maxPrice=50000&sort=price_asc
```

Visitors and producers only ever get `PUBLISHED` samples. `mine=true` (rights
holders) lists the caller's own samples in any status.

Create:

```json
{
  "title": "Sunday Rhodes Loop",
  "description": "Four-bar electric piano loop, recorded to tape.",
  "genreId": "5b0d2c0e-7f0a-4f43-9a55-0c8f3d6f1a11",
  "bpm": 88,
  "musicalKey": "D minor",
  "mood": "mellow",
  "rightsType": "MASTER_AND_PUBLISHING",
  "priceMinor": 75000,
  "licensingConditions": "Non-exclusive use in one released track. Credit required.",
  "status": "DRAFT"
}
```

Only a **verified** rights holder can set `status` to `PUBLISHED`. Every
sample response includes `rightsHolder.verificationStatus`.

Audio uploads are not implemented: `previewFileReference` and
`audioFileReference` are always `null` for now and cannot be set by clients.

### Licensing

| Method | Path                                    | Who               | Description                          |
|--------|-----------------------------------------|-------------------|--------------------------------------|
| POST   | `/api/v1/licensing-requests`            | P                 | Request a license                    |
| GET    | `/api/v1/licensing-requests`            | any               | Own requests (admin: all)            |
| GET    | `/api/v1/licensing-requests/:id`        | participants, A   | One request, with its license if any |
| PATCH  | `/api/v1/licensing-requests/:id/status` | participants      | Review, approve, reject, cancel      |
| GET    | `/api/v1/licensing-requests/:id/offers` | participants, A   | Negotiation history                  |
| POST   | `/api/v1/offers`                        | participants      | Offer or counteroffer                |

"Participants" are the producer who sent the request and the rights holder who
owns the sample. Anyone else gets `404`.

Create a request:

```json
{
  "sampleId": "96475c95-5ea9-4789-bb47-921cfb663bf2",
  "intendedUsage": "Chorus loop in a streaming single.",
  "projectDescription": "Independent EP planned for next quarter.",
  "requestedLicenseType": "NON_EXCLUSIVE",
  "proposedPriceMinor": 30000
}
```

Change status:

```json
{ "status": "UNDER_REVIEW" }
```

Make an offer:

```json
{
  "licensingRequestId": "374ea25c-c04c-4387-865f-bb7cd1761b41",
  "amountMinor": 36000,
  "terms": "Non-exclusive, one single, credit required."
}
```

Allowed moves:

| From              | To                | Who           | How                    |
|-------------------|-------------------|---------------|------------------------|
| `PENDING`         | `UNDER_REVIEW`    | rights holder | status                 |
| `UNDER_REVIEW`    | `APPROVED`        | rights holder | status                 |
| `UNDER_REVIEW`    | `OFFER_SENT`      | rights holder | offer                  |
| `OFFER_SENT`      | `COUNTER_OFFERED` | producer      | offer                  |
| `OFFER_SENT`      | `APPROVED`        | producer      | status (accepts offer) |
| `COUNTER_OFFERED` | `OFFER_SENT`      | rights holder | offer                  |
| `COUNTER_OFFERED` | `APPROVED`        | rights holder | status (accepts offer) |
| any open status   | `REJECTED`        | rights holder | status                 |
| any open status   | `CANCELLED`       | producer      | status                 |
| any open status   | `EXPIRED`         | system        | 30 days without action |

A move that does not exist returns `409`; a move that belongs to the other
party returns `403`. A producer can never approve their own request or their
own counteroffer.

On approval the response includes the license:

```json
"license": {
  "id": "62664632-4f03-4cd5-b158-6f64369ff109",
  "agreedPriceMinor": 36000,
  "currency": "INR",
  "licenseType": "NON_EXCLUSIVE",
  "licenseTerms": "Non-exclusive, one single, credit required.",
  "status": "ACTIVE",
  "documentReference": null,
  "issuedAt": "2026-11-26T06:06:58.350Z"
}
```

Single-request responses also carry a `legalNotice` string. The license record
documents what the two parties agreed on the platform; it is not legal advice
and not proof of ownership.

**License document.** Once a request is approved, either participant (or an
admin) can download the record as a text file:

```
GET /api/v1/licensing-requests/:id/license-document
```

It answers `404` until a license exists. This is the only endpoint whose
success response is a file (`text/plain`) instead of the JSON envelope. The
document is generated from the license record on each request, so
`documentReference` stays `null`.

### Disputes

| Method | Path                           | Who          | Description                                    |
|--------|--------------------------------|--------------|------------------------------------------------|
| POST   | `/api/v1/disputes`             | participants | Raise a dispute about a licensing request      |
| GET    | `/api/v1/disputes`             | any          | Disputes about own requests (admin: all)       |
| PATCH  | `/api/v1/admin/disputes/:id`   | A            | Start review, resolve or dismiss               |

Raise:

```json
{
  "licensingRequestId": "374ea25c-c04c-4387-865f-bb7cd1761b41",
  "reason": "The other party does not appear to control the master recording they listed."
}
```

Each person can have one open dispute per request. Both participants can see
every dispute about their request.

Admin decision (`resolutionNotes` is required to close a dispute):

```json
{
  "status": "RESOLVED",
  "resolutionNotes": "The rights holder could not show ownership.",
  "revokeLicense": true
}
```

`status` is `UNDER_REVIEW`, `RESOLVED` or `DISMISSED`. `revokeLicense` is
optional, only allowed with `RESOLVED`, and sets the license to `REVOKED`.
A closed dispute cannot be changed; a new one can be raised.

### Rights verification

| Method | Path                       | Who | Description                        |
|--------|----------------------------|-----|------------------------------------|
| POST   | `/api/v1/verification`     | RH  | Submit evidence for admin review   |
| GET    | `/api/v1/verification/me`  | RH  | Own status and past submissions    |

```json
{ "evidenceDescription": "We own the master recordings; registration numbers on request." }
```

One submission can be pending at a time. Evidence file upload is not
implemented yet.

### Admin

| Method | Path                                 | Who | Description                          |
|--------|--------------------------------------|-----|--------------------------------------|
| GET    | `/api/v1/admin/users`                | A   | List users (`role`, `status`, `q`)   |
| PATCH  | `/api/v1/admin/users/:id/status`     | A   | Suspend or reactivate                |
| GET    | `/api/v1/admin/verifications`        | A   | Review queue (`status`)              |
| PATCH  | `/api/v1/admin/verifications/:id`    | A   | Approve or reject                    |
| GET    | `/api/v1/admin/audit-logs`           | A   | Audit trail (`entityType`, `entityId`, `actorId`, `action`) |

Suspend:

```json
{ "accountStatus": "SUSPENDED", "reason": "Fraud report." }
```

Review a verification (notes are required for a rejection):

```json
{ "decision": "REJECTED", "reviewNotes": "The evidence does not identify the recordings." }
```

## Changes from the original endpoint plan

- Added `GET /api/v1/genres`, because samples reference genres by id.
- Added `PATCH /api/v1/admin/users/:id/status` and
  `GET /api/v1/admin/audit-logs`, for the "suspend accounts" and "inspect
  audit logs" admin requirements.
- Added `/api/v1/disputes` and `PATCH /api/v1/admin/disputes/:id`, for the
  "review disputes" admin requirement.
- Added `GET /api/v1/licensing-requests/:id/license-document`, so producers
  can obtain documentation for approved licenses.
- Added `GET /`, a signpost that lists the main endpoints.
- Sign-in and sign-out use the Auth.js paths under `/api/auth`.
