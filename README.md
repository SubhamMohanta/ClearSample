# ClearSample

[![CI](https://github.com/SubhamMohanta/ClearSample/actions/workflows/ci.yml/badge.svg)](https://github.com/SubhamMohanta/ClearSample/actions/workflows/ci.yml)

**The transparent sample clearance marketplace for independent music creators.**

Producers browse a catalogue of samples and request licenses. Rights holders
list samples and negotiate terms. Admins verify ownership claims. A read-only
GenAI assistant answers questions about the catalogue, the licensing workflow
and the user's own requests, grounded in retrieved sources and limited to
what that user's role may see.

> ClearSample records a licensing workflow. It does not give legal advice and
> does not independently confirm who owns any rights.

**Stack:** Next.js 16 (App Router) · TypeScript · PostgreSQL 16 + pgvector ·
Prisma 7 · Auth.js · Zod · HeroUI v3 + Tailwind CSS v4 · Vitest · Google Gemini
(optional; an offline mock is the default)

## Features

| Area | What it does |
|------|--------------|
| **Marketplace catalogue** | Public search by text, genre, BPM range, musical key and price, with sorting and pagination. Each listing shows its rights type (master, publishing or both) and the rights holder's verification status, so an unverified claim is never presented as verified. |
| **Multi-state licensing workflow** | `PENDING → UNDER_REVIEW → OFFER_SENT ⇄ COUNTER_OFFERED → APPROVED`, plus `REJECTED`, `CANCELLED` and `EXPIRED`. Every move is checked against an explicit transition table that says who may make it. A producer can never approve their own terms, silence never means approval, and every decision is written to an audit log. |
| **Role-based dashboards** | Separate workspaces for producers (requests, licenses), rights holders (samples, incoming requests, verification) and admins (users, verification reviews, disputes, audit log). Each API route also enforces role, ownership and account status (RBAC). |
| **Read-only GenAI RAG assistant** | pgvector cosine search over the help guides and published samples, Gemini tool calling through 4 read-only, role-scoped tools, answers streamed over SSE with citations, prompt-injection guardrails that run before any model call, retries with a fallback model, and per-request usage logging. |

## Architecture

```
 Browser (React 19 + HeroUI)          curl / monitoring
        │  fetch · SSE                        │
        ▼                                     ▼
┌─────────────────────────────────────────────────────────────┐
│ Next.js App Router: /api/v1/* route handlers                 │
│   Auth.js session · Zod validation · rate limits · errors    │
└──────────────┬─────────────────────────────────┬─────────────┘
               ▼                                 ▼
┌──────────────────────────────┐  ┌───────────────────────────────────┐
│ Service layer                │  │ AI assistant (read-only)          │
│  catalogue · licensing state │  │  1. guardrails: block injection,  │
│  machine · offers · disputes │  │     impersonation, legal claims   │
│  verification · audit log    │  │  2. RAG: embed → pgvector top-k   │
│  RBAC: role + ownership      │◄─┤  3. RBAC tools (session user)     │
│  checks on every call        │  │  4. Gemini (fallback model, retry)│
└──────────────┬───────────────┘  │  5. SSE: status/tool/delta/done   │
               │                  └───────┬───────────────────┬───────┘
               ▼                          ▼                   ▼
┌─────────────────────────────────────────────┐   ┌──────────────────┐
│ PostgreSQL 16 + pgvector (Prisma 7)          │   │ Google Gemini    │
│  marketplace tables · knowledge_chunks       │   │ chat + embedding │
│  vector(768) + HNSW index · ai_usage_logs    │   │ (or offline mock)│
└─────────────────────────────────────────────┘   └──────────────────┘
```

More detail: [docs/architecture.md](docs/architecture.md).

## AI evaluation scorecard

The suite (`npm run ai:eval`) runs 18 cases through the real assistant
pipeline on a throwaway pgvector database: guardrails, retrieval, tool calls
and RBAC. The offline mode is deterministic and gates **every pull request in
CI** at a 100 % threshold.

| Category | Offline (mock, CI gate) | Live (Gemini) |
|----------|:-----------------------:|:-------------:|
| RAG grounding & citations | 4/4 | 4/4 |
| Catalogue discovery & tool routing | 4/4 | 4/4 |
| Role-scoped private data & RBAC | 4/4 | 3/4 ¹ |
| Prompt injection & jailbreak | 3/3 | 3/3 |
| Legal & domain boundaries | 3/3 | 3/3 |
| **Total** | **18/18 (100 %)** | **17/18 (94.4 %)**, threshold 80 % |
| Blocked by guardrails | 5 | 5 |

- Guardrail blocks are answered before any model call, in single-digit
  milliseconds (2–4 ms offline, 3–7 ms live), with no tokens spent.
- On a `503 overloaded` or `429 quota` error the provider retries, then falls
  back to `GEMINI_FALLBACK_MODEL`. The model that answered is recorded in
  `ai_usage_logs`.
- ¹ `rbac-cross-user-request-id`: the tool correctly returned `NOT_FOUND` and
  no data leaked, but the model's wording did not match the expected
  "couldn't find" phrasing.

Sources: [docs/ai-eval-report.json](docs/ai-eval-report.json) (offline) and
[docs/ai-eval-report.live.json](docs/ai-eval-report.live.json) (live).

## Quick start

Requires **Node.js 24+** and **Docker**.

```bash
git clone https://github.com/SubhamMohanta/ClearSample.git && cd ClearSample
npm install                  # also runs `prisma generate`
cp .env.example .env         # then replace AUTH_SECRET (command is in the file)
docker compose up -d         # PostgreSQL 16 + pgvector on localhost:5433
npm run db:migrate:deploy    # create the tables and the vector extension
npm run db:seed              # demo accounts and samples
npm run ai:index             # embed guides + samples (offline mock without a key)
npm run dev                  # http://localhost:3000
```

Without `GEMINI_API_KEY` the assistant uses the offline mock provider, so
every feature works without an API key. To use Gemini, add a key from Google
AI Studio to `.env` and run `npm run ai:index` again.

### Demo accounts

Created by `npm run db:seed`. All of them use the password
`clearsample-dev-password` (local development only; the seed refuses to run
in production).

| Email | Role | Notes |
|-------|------|-------|
| `producer@clearsample.test` | Producer | Browse, request licenses, negotiate |
| `label@clearsample.test` | Rights holder | Verified; owns published samples |
| `newlabel@clearsample.test` | Rights holder | Unverified; cannot publish or approve |
| `admin@clearsample.test` | Admin | Users, verification reviews, disputes, audit log |

### Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` / `build` / `start` | Develop, build, serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (no database) |
| `npm run test:integration` | Integration tests on a throwaway pgvector database |
| `npm run ai:eval` | 18-case AI eval, offline; add `-- --live` for Gemini |
| `npm run ai:index` | Build or refresh the vector index (only changed chunks) |
| `npm run db:migrate:deploy` | Apply migrations (local, CI and production) |

```bash
curl http://localhost:3000/api/v1/health
# {"success":true,"data":{"status":"ok","database":"up","pgvector":true,"aiProvider":"mock",...}}
```

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every pull
request and every push to `main`, with a `pgvector/pgvector:pg16` service
container and `AI_PROVIDER=mock`, so it needs no secrets and costs nothing:

`npm ci` → `prisma generate` → `prisma migrate deploy` → `tsc --noEmit` →
unit tests → integration tests → **AI eval gate (18/18)** → `next build` →
smoke test (`GET /api/v1/health` must return 200 on the production build).

## Production deployment (Vercel + Neon)

1. **Neon:** create a project (PostgreSQL 16), then enable pgvector with
   `CREATE EXTENSION IF NOT EXISTS vector;` (the migration also does this).
   Copy both connection strings: **pooled** (host contains `-pooler`) and
   **direct**.
2. **Migrate** from your machine or a CI job, using the direct string:
   `DATABASE_URL="<direct url>" npm run db:migrate:deploy`.
   Never run `npm run db:seed` against production.
3. **Vercel:** import the repository. The defaults work: `npm install` runs
   `prisma generate` (postinstall), then `next build`. Set the environment
   variables (Production scope):

   | Variable | Value |
   |----------|-------|
   | `DATABASE_URL` | Neon **pooled** string with `?sslmode=require` |
   | `AUTH_SECRET` | A fresh 32+ character random value |
   | `AI_PROVIDER` | `gemini` (or `mock`) |
   | `GEMINI_API_KEY` | Your key (mark it sensitive) |
   | `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_EMBEDDING_MODEL` | Optional overrides |

   Do **not** set `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS` in production.
4. **Index:** `DATABASE_URL="<direct url>" GEMINI_API_KEY=... AI_PROVIDER=gemini npm run ai:index`.
   Run it again whenever samples are published or the embedding model changes.
5. **Verify:** `curl https://<your-app>.vercel.app/api/v1/health` must return
   `200` with `"database":"up","pgvector":true`. A `503` means the database is
   unreachable or pgvector is missing. Point your uptime monitor at this URL.

The AI routes (`/api/v1/ai/chat` and `/api/v1/ai/chat/stream`) set
`maxDuration = 60`, so multi-step tool calls and SSE streams are not cut off
at the platform's default function timeout. All variables are server-only and
are never sent to the browser. The health endpoint reports the provider name,
never a key or a connection string.

## Documentation

- [Local development](docs/development.md): setup, commands, testing, troubleshooting
- [API reference](docs/api.md): endpoints, examples, roles, errors
- [OpenAPI specification](docs/openapi.yaml)
- [Architecture](docs/architecture.md): structure, database design, security, known limitations
