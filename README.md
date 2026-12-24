# Feastora — Server

**Luxury & Elegant Catering Service Management Platform — REST API.**

[![Express](https://img.shields.io/badge/Express-5-black)](https://expressjs.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-green)](https://mongoosejs.com)
[![Node](https://img.shields.io/badge/Node-%E2%89%A520.19-brightgreen)](https://nodejs.org)

> **Live URL:** _to be added after deployment_ (see
> `feastora-docs/deployment-plan.md`)

---

## Purpose

Express API backing the Feastora catering platform: catalog, bookings, payments,
analytics, and AI assistance, with JWT + role-based authorization. The frontend
is [`feastora-client`](../feastora-client).

The project is the Feastora rebrand of the assignment
_"CaterPro – Catering Service Management Platform"_ — functionality is preserved
exactly.

## Status

**Stage 1 (foundation) complete.** Business endpoints arrive in later stages per
[`feastora-docs/development-roadmap.md`](../feastora-docs/development-roadmap.md).

**Implemented so far**

- Express 5 + strict TypeScript (ESM) with a layered module structure
  (`routes → controller → service`) — business logic kept out of controllers
- zod-validated environment with fail-fast startup reporting
- MongoDB connection lifecycle (production: fail fast · development: start
  degraded and report it on the health endpoint)
- `helmet`, CORS allowlist from env, 1 MB body limits
- Global 404 + error handlers producing one uniform JSON envelope
- `AppError`, `asyncHandler`, `sendSuccess/sendError`, timestamped logger
- `GET /api/v1/health` (liveness + database state)
- Graceful shutdown (SIGINT/SIGTERM)
- ESLint (flat config) + Prettier + strict compiler flags

## Planned modules

auth · users/profiles · categories · packages (+ inline menu items) · bookings ·
payments (Stripe) · analytics (MongoDB aggregations) · ai (Gemini) — see
[`feastora-docs/api-documentation.md`](../feastora-docs/api-documentation.md).

## Tech stack & npm packages

| Area         | Packages                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| Server       | `express`, `cors`, `helmet`                                                                          |
| Database     | `mongoose`                                                                                           |
| Validation   | `zod`                                                                                                |
| Config       | `dotenv`                                                                                             |
| Dev/quality  | `typescript`, `tsx`, `eslint`, `typescript-eslint`, `eslint-config-prettier`, `prettier`, `@types/*` |
| Later stages | `better-auth` (JWT verification), `stripe`, `@google/genai` _(planned)_                              |

## Getting started

```powershell
# 1. Install dependencies
npm install

# 2. Configure environment
Copy-Item .env.example .env     # then adjust values if needed

# 3. Start the dev API (http://localhost:5000)
npm run dev
```

The API boots **without** MongoDB in development (health reports
`status: "degraded"` and a background timer keeps retrying), so a slow or
unreachable database never keeps the server from starting.

**Prerequisites:** Node.js ≥ 20.19. MongoDB is optional for booting in
development (the health endpoint then reports `status: "degraded"`), but
required for real data work — use a local MongoDB or MongoDB Atlas.

## Scripts

| Command                           | Description                                       |
| --------------------------------- | ------------------------------------------------- |
| `npm run dev`                     | Run with hot reload (`tsx watch`)                 |
| `npm run build`                   | Clean `dist/` then compile (`tsc`)                |
| `npm start`                       | Run the compiled build (rebuilds first if stale)  |
| `npm run typecheck`               | `tsc --noEmit` (strict)                           |
| `npm run lint`                    | ESLint over the whole project                     |
| `npm run format` / `format:check` | Prettier write / verify                           |

## Environment variables

Defined in [`.env.example`](.env.example) — copy to `.env` (never committed).

| Variable         | Purpose                                 | Default                 |
| ---------------- | --------------------------------------- | ----------------------- |
| `NODE_ENV`       | `development` \| `test` \| `production` | `development`           |
| `PORT`           | API port                                | `5000`                  |
| `MONGODB_URI`    | MongoDB connection string (secret)      | local `feastoraDB` db   |
| `CORS_ORIGINS`   | Comma-separated allowed origins         | `http://localhost:3000` |
| `BETTER_AUTH_URL`| Client origin (JWT issuer + JWKS base)  | `http://localhost:3000` |
| `MAX_HTTP_HEADER_SIZE` | Request-header ceiling in bytes    | `131072` (128 KiB)      |

Later stages add `BETTER_AUTH_SECRET`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, Google OAuth credentials — all
secrets, all env-only (`GATE-3`).

## API quick reference

```http
GET /                 → API banner (version info)
GET /api/v1/health    → { status: ok|degraded, environment, database, uptimeSeconds, timestamp }
```

Envelope used by every endpoint:

```jsonc
{ "success": true,  "message": "OK", "data": {} }
{ "success": false, "message": "…", "error": { "code": "…", "details": [] } }
```

Full endpoint inventory:
[`feastora-docs/api-documentation.md`](../feastora-docs/api-documentation.md).

## Project structure

```
src/
├── server.ts                 # bootstrap: env → db → listen → graceful shutdown
├── app.ts                    # middleware + router assembly only
├── config/                   # env, cors, payment provider, database lifecycle
├── auth/                     # JWT session core + RBAC matrix (Stage 2)
├── middlewares/              # not-found, error-handler, authenticate,
│                             # authorize, validate, rate-limit (Stage 2+)
├── modules/<feature>/        # routes · controller · service · repository · validation
│                             # (payments also holds stripe.service.ts)
├── types/                    # cross-module types + Express augmentation
└── utils/                    # AppError, asyncHandler, logger, api-response,
                              # not-implemented (501 stubs until stages land)
tests/                        # unit / integration / factories (runner from Stage 2)
```

## Documentation

Shared documentation set:
[`feastora-docs/README.md`](../feastora-docs/README.md) — start with
[`project-overview.md`](../feastora-docs/project-overview.md) and
[`system-architecture.md`](../feastora-docs/system-architecture.md).

## License

Private project — all rights reserved.
