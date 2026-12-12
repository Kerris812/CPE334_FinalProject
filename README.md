# Nai Cha Restaurant Queue

## File Structure

```text
client/
├── src/                  React pages, components and styles
└── tests/                UI and Playwright browser tests
server/
├── src/                  Express API and domain services
├── prisma/               Schema, migrations and seed
└── tests/                Unit, API and database tests
docs/
├── sprint-1/             Historical baseline contracts and verification
├── lab7/                 Shared-operator maintenance requirements
├── sprint-2/             Current contracts, acceptance and release records
└── releases/             Release notes
scripts/                  Reproducible verification tools
artifacts/evidence/       Test logs and synthetic screenshots
.github/workflows/        CI and reviewed production deployment
```

## Project Overview

A CPE334 restaurant queue and service management application. The integrated Sprint 2 implementation covers F01–F10: authentication, authorization, joining, private status, public boards, service workflow, cancellation, manual no-show, shared dashboard, dedicated counters and estimated waiting time. PostgreSQL preserves queue numbers, sessions and audit history.

## Features

- **Authentication:** Argon2id passwords, cookie sessions, eight-hour expiry and backend role/ownership checks.
- **Customer:** Join an OPEN queue, receive an immutable FIFO number, view private position/approximate ETA and cancel an owned WAITING entry.
- **Operator:** A and B both manage R/S through one dashboard, with call/start/complete, cross-operator handoff and WAITING cancellation with a reason.
- **Manual no-show:** Assigned staff may mark CALLED entries after five minutes; time alone never changes status or frees capacity.
- **Public display:** Anonymous R/S boards show active numbers, counter labels, service state and WAITING-only counts, with ten-second visible polling.
- **Persistence and interface:** Transactional audit events, concurrency constraints, responsive layouts, keyboard controls and safe refresh/conflict handling.

| Queue | Party size | Dedicated counter | Operators |
| --- | --- | --- | --- |
| R | 1–4 | Counter R | A and B |
| S | 5–8 | Counter S | A and B |

Each queue/counter allows one combined CALLED/SERVING entry; R and S operate independently. Completion and no-show release occupancy while retaining historical counter links. Customers may have only one active entry across both queues.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js, Express, TypeScript, Argon2id |
| Database | PostgreSQL, Prisma |
| Testing | Vitest, Supertest, React Testing Library, Playwright |
| Delivery | Docker, GitHub Actions, Cloud Run and Cloud SQL |

## Running the Application

### Requirements and Initial Setup

Use Node.js 22+, npm and PostgreSQL. Run commands from the repository root:

```bash
npm --prefix server ci
npm --prefix client ci
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Create a development database and a separate disposable test database ending in `_test`. In `server/.env`, configure `DATABASE_URL`, `TEST_DATABASE_URL`, `DEMO_CUSTOMER_PASSWORD` and `DEMO_OPERATOR_PASSWORD`. Keep credentials out of Git and frontend configuration.

```bash
npm --prefix server run db:generate
npm --prefix server run db:migrate
npm --prefix server run db:seed
```

Seed preserves existing credentials and operational history. Changing an environment password does not rotate an existing account.

### Seeded accounts and queues

| Accounts | Emails | Password source / access |
| --- | --- | --- |
| Customer A/B | `customer.a@example.test`, `customer.b@example.test` | `DEMO_CUSTOMER_PASSWORD`; own entries |
| Operator A/B | `operator.a@example.test`, `operator.b@example.test` | `DEMO_OPERATOR_PASSWORD`; both R and S |

Fresh setup creates OPEN queues R/S, their dedicated counters and all four operator assignments. Existing queue numbers and history are preserved.

### Provisioning a Manager

Issue #77 adds account administration at `/manager/users`. Apply the latest additive migration and regenerate the Prisma client:

```bash
npm --prefix server run db:generate
npm --prefix server run db:migrate
```

Set `MANAGER_EMAIL`, `MANAGER_DISPLAY_NAME` and `MANAGER_PASSWORD` in your ignored `server/.env`. Use an initial password of at least 15 characters within the existing 256-character sign-in limit. Then run:

```bash
npm --prefix server run account:create-manager
```

This controlled command creates a Manager without changing the existing demo users, queue assignments or service history. Rerunning it preserves an existing Manager's credentials and status; an email belonging to another role is rejected. Ordinary seed and public registration do not create Managers. Remove the initial setup password from local configuration after provisioning if it is no longer needed.

Managers can search/filter/page Customer and Operator accounts, create accounts, edit names/emails, activate/deactivate and soft-delete. New Operators receive explicit R/S assignments. Manager access does not grant queue-operation permissions. Deactivation, deletion and email changes revoke sessions; Customers with active queue entries cannot be deactivated or deleted. Successful Manager changes and their audit snapshots commit together. Managers can open the read-only Activity log at `/manager/activity` from Accounts or their account menu, or choose View account activity for a specific account. Filters include Manager, target account, action and Bangkok date range, with server-side pagination. Historical names and emails remain visible after later edits or soft deletion; credentials are excluded. Issue #78 reuses migration 0006 and requires no additional migration.

### Starting the Server and Client

Run in separate terminals:

```bash
npm --prefix server run dev
npm --prefix client run dev
```

Open **http://127.0.0.1:5173**. Customer pages are `/queues` and `/my-queue`; operators use `/operator/desk`. Anonymous boards are `/board`, `/board/R` and `/board/S`.

The API defaults to port **3000**. Vite proxies `/api/v1` and `/health`; keep `WEB_ORIGIN` consistent with the browser hostname. Build with `npm --prefix server run build` and `npm --prefix client run build`.

### Registration rate limiter configuration

Use one randomly generated 32-byte secret encoded as 64 hex digits for `ACCOUNT_RATE_SECRET`. Store it in the ignored local server environment or the deployment's protected secret store. Every API replica must use the same secret and PostgreSQL database. Changing the secret starts new budgets, so coordinate rotation across replicas.

Set `ACCOUNT_RATE_IP_MODE=direct` only when clients connect directly to the API. This mode uses the socket peer and ignores forwarding headers. A local browser reaching the API through Vite shares the proxy's loopback budget in direct mode.

For a verified proxy path, set `ACCOUNT_RATE_IP_MODE=proxy` and list the exact trusted peer IP addresses in `ACCOUNT_RATE_TRUSTED_PROXIES` as comma-separated IPv4 or IPv6 literals. The immediate peer must be trusted. Each trusted proxy must append or replace forwarding data with the address it observed. The API walks `X-Forwarded-For` from right to left, stops at the first untrusted address, and ignores earlier entries. Missing or unusable source information gives a safe 503. Restrict access to the verified ingress and avoid broad peer allowlists or paths with unverified intermediaries.

The repository's Nginx templates append forwarding data. The Cloud Run deployment workflow updates images on existing services and does not establish their live ingress settings or trusted peer chain. Verify those settings, including direct backend access and forwarded-header handling, before enabling registration on Cloud Run. Missing or invalid limiter configuration gives a safe 503 and leaves existing application routes available.

## Running Tests

Quick checks:

```bash
npm --prefix server run test:unit
npm --prefix client run test:ui
npm --prefix server run typecheck
```

Complete unit/API/migration/UI/browser, build and Docker verification:

```bash
(cd client && npx playwright install chromium)
bash scripts/verify-sprint2.sh "$PWD"
```

The full script tests the **committed revision**, provisions separate disposable PostgreSQL databases and records results. It requires PostgreSQL CLI tools on PATH and Docker running. Direct migration tests require a disposable test role with CREATEDB. Never point test fixtures at development or production records. See [verification and reproduction details](docs/sprint-2/release-verification.md).

## Sprint 1 Documentation and Verification

Historical [requirements](docs/sprint-1/specification.md), [API](docs/sprint-1/api-spec.md), [UI](docs/sprint-1/ui-spec.md), [tests](docs/sprint-1/tests.md), [acceptance coverage](docs/sprint-1/acceptance-coverage.md) and [release verification](docs/sprint-1/release-verification.md) remain available. The [Lab 7 revisions](docs/lab7/README.md) document shared A/B queue access; original exclusive-assignment examples are historical.

## Current Sprint 2 release record

- [Requirements](docs/sprint-2/specification.md), [API](docs/sprint-2/api-spec.md), [UI](docs/sprint-2/ui-spec.md) and [test contracts](docs/sprint-2/tests.md).
- [Acceptance coverage](docs/sprint-2/acceptance-coverage.md) and [executed verification](docs/sprint-2/release-verification.md).
- [Release readiness](docs/sprint-2/release-readiness.md), [manual release support](docs/sprint-2/manual-release-support.md) and [GCP setup](docs/labs/lab-05/deployment.md).
- [Proposed v0.2.0 release notes](docs/releases/v0.2.0.md).

Production CD uses reviewed manual dispatch. Migration `0003_service_counters` requires excluding incompatible old writers before migration; traffic rollback does not undo schema changes. Actual release approval and deployment evidence are tracked separately from local test results.

Priority rules, queue administration, reporting and simulated notifications remain planned Sprint 3 work, not implemented features.
