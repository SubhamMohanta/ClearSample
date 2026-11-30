# ClearSample

The transparent sample clearance marketplace for independent music creators.

ClearSample connects music producers with rights holders: producers browse a
catalogue of samples and request licenses, rights holders list their samples
and negotiate, and administrators verify ownership claims. This repository
contains the backend API.

> ClearSample records a licensing workflow. It does not give legal advice and
> does not independently confirm who owns any rights.

## Quick start

Requires Node.js 24+. PostgreSQL is run for you; no install needed.

```bash
npm install
cp .env.example .env        # then set AUTH_SECRET, see docs/development.md
npm run db:start            # terminal 1: local PostgreSQL, leave running
npm run db:deploy           # terminal 2: create the tables
npm run db:seed             #             optional sample data
npm run dev                 #             API on http://localhost:3000
```

```bash
curl http://localhost:3000/api/v1/health
npm run test:all
```

## Documentation

- [Local development](docs/development.md) - setup, commands, testing, troubleshooting
- [API reference](docs/api.md) - endpoints, examples, roles, errors
- [OpenAPI specification](docs/openapi.yaml)
- [Architecture](docs/architecture.md) - structure, database design, security, known limitations

## Stack

Next.js (App Router) · TypeScript · PostgreSQL · Prisma · Auth.js · Zod · Vitest
