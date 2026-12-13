# Nai Cha Restaurant Queue

A CPE334 restaurant queue and service management web application integrating Sprint 1–3. Customers can register, join and track queues, and review visit history. Operators manage restaurant service, while Managers administer Customer and Operator accounts and review account activity.

## File Structure

Selected files and directories from the current implementation:

```text
.
├── client/
│   ├── src/
│   │   ├── components/           Shared UI, icons and action controls
│   │   ├── styles/               Theme, buttons and page styles
│   │   ├── App.tsx               Routing, sessions and role access
│   │   ├── AppHeader.tsx         Shared header and account navigation
│   │   ├── Register.tsx          Customer self-signup
│   │   ├── CustomerQueues.tsx    Queue selection and joining
│   │   ├── CustomerHistory.tsx   Customer visit history
│   │   ├── QueueNumberDisplay.tsx Private queue status
│   │   ├── PublicQueueBoard.tsx  Anonymous queue display
│   │   ├── OperatorDesk.tsx      Operator dashboard
│   │   ├── ManagerUsers.tsx      Account administration
│   │   ├── ManagerActivity.tsx   Account activity log
│   │   ├── Profile.tsx           Personal information
│   │   └── PasswordChange.tsx    Password changes
│   ├── proxy/                  Private Cloud Run registration helper
│   ├── tests/
│   │   ├── ui/                  Component and interface tests
│   │   └── e2e/                 Playwright browser workflows
│   ├── playwright.config.ts     Browser servers and test configuration
│   ├── Dockerfile               Local Nginx frontend image
│   └── Dockerfile.cloudrun      Cloud Run frontend image
├── server/
│   ├── src/
│   │   ├── auth/                Authentication, signup and account settings
│   │   ├── authorization/       Role and ownership guards
│   │   ├── queues/              Queue rules, joining and estimates
│   │   ├── operator/            Dashboard and service transitions
│   │   ├── lifecycle/           Cancellation and no-show rules
│   │   ├── history/             Private Customer history
│   │   ├── manager/             Account administration and audit log
│   │   ├── public-board/        Public display projection
│   │   ├── infrastructure/      Database access and test guards
│   │   ├── http/                Query validation and safe errors
│   │   ├── app.ts               Express application and API routes
│   │   └── index.ts             Server startup
│   ├── prisma/
│   │   ├── schema.prisma        Database models
│   │   ├── migrations/          Committed schema migrations
│   │   └── seed.ts              Idempotent demo provisioning
│   ├── scripts/
│   │   ├── create-manager.ts    Controlled Manager provisioning
│   │   ├── seed.ts              Seed command entry point
│   │   ├── isolated-test-runner.ts Shared disposable-database runner
│   │   ├── test-api.ts          Isolated API test entry point
│   │   ├── test-e2e.ts          Isolated, seeded browser test entry point
│   │   └── e2e-server.ts        Fixture-owned test API startup
│   └── tests/                  Unit, API, database tests and fixtures
├── docs/
│   ├── sprint-1/               Foundation contracts and verification
│   ├── lab7/                   Shared-operator maintenance changes
│   ├── sprint-2/               Counter and waiting-time contracts
│   ├── sprint-3/               Account features, contracts and verification
│   ├── labs/                   Lab documentation and GCP setup guide
│   └── releases/               Release notes
├── shared/                     Canonical registration identity/request binding
├── scripts/                    Verification and isolated candidate tools
├── artifacts/evidence/         Test records and synthetic screenshots
├── .github/workflows/          CI and reviewed production deployment
├── Dockerfile                  Backend production image
└── docker-compose.yml          Local PostgreSQL, API and frontend stack
```

## Features and Roles

| Role | Available features |
| --- | --- |
| Visitor | View public R/S boards, register a Customer account and sign in. |
| Customer | Join an OPEN queue, track private status/position/approximate ETA, cancel an owned WAITING entry, and browse history with status/date filters and pagination. |
| Operator | Manage assigned queues: call, start and complete service, hand off between assigned operators, cancel WAITING entries with a reason, and mark eligible no-shows. |
| Manager | Search, filter and paginate Customer/Operator accounts; create, edit, activate, deactivate and soft-delete accounts; review account activity with identity/action/date filters and pagination. |
| All signed-in roles | Update their display name and change their password through My Profile. Password changes revoke existing sessions. |

Authentication uses Argon2id password hashes and cookie sessions with an eight-hour absolute lifetime. Backend checks enforce roles, ownership and assignments. Managers do not receive queue-operation permissions. Account mutations and their audit snapshots commit together; snapshots retain historical names/emails and exclude credentials. Customers with active queue entries cannot be deactivated or deleted.

| Queue | New party size | Dedicated counter | Seeded operators |
| --- | --- | --- | --- |
| R | 1–4 | Counter R | A and B |
| S | 5–8 | Counter S | A and B |

Each queue allows one combined CALLED/SERVING entry, and R/S operate independently. Customers can have only one active entry across both queues. FIFO numbers remain immutable, and terminal entries remain in history. Assigned Operators may mark a CALLED entry as a no-show after five minutes; elapsed time alone never changes its status.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js 22+, Express, TypeScript, Argon2id |
| Database | PostgreSQL, Prisma |
| Tests | Vitest, Supertest, React Testing Library, Playwright |
| Delivery | Docker, GitHub Actions, Google Cloud Run and Cloud SQL |

## Local Setup

Install Node.js 22+, npm and PostgreSQL. Run commands from the repository root. Copy environment files only on first setup:

```bash
npm --prefix server ci
npm --prefix client ci
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Create a development database and a separate test database ending in `_test`. Configure the following in the ignored `server/.env`:

- `DATABASE_URL`: development PostgreSQL connection.
- `TEST_DATABASE_URL`: separate test connection; its role needs CREATEDB for isolated test runs.
- `DEMO_CUSTOMER_PASSWORD` and `DEMO_OPERATOR_PASSWORD`: initial seeded credentials.
- `WEB_ORIGIN=http://127.0.0.1:5173` and `COOKIE_SECURE=false` for local development.
- `ACCOUNT_RATE_SECRET`: one random 32-byte secret encoded as 64 hex digits; generate it with `openssl rand -hex 32`.
- `ACCOUNT_RATE_IP_MODE=direct` for local testing. Browser requests through Vite share the proxy's loopback rate-limit budget.

Keep credentials out of Git, frontend configuration and test evidence. Initialize the development database:

```bash
npm --prefix server run db:generate
npm --prefix server run db:migrate
npm --prefix server run db:seed
```

The seed creates OPEN queues R/S, dedicated counters, Customer A/B (`customer.a@example.test`, `customer.b@example.test`) and Operator A/B (`operator.a@example.test`, `operator.b@example.test`), with both Operators assigned to R/S. Rerunning it preserves existing credentials, queue state and history. Changing an environment password does not reset an existing account.

Start the API and frontend in separate terminals:

```bash
npm --prefix server run dev
```

```bash
npm --prefix client run dev
```

Open **http://127.0.0.1:5173**. The API defaults to port **3000**; Vite proxies `/api/v1` and `/health`. Keep the browser hostname consistent with `WEB_ORIGIN`.

### Provisioning a Manager

Managers use the shared `users` table. Public registration and the ordinary seed never create Managers. After migrations, set `MANAGER_EMAIL`, `MANAGER_DISPLAY_NAME` and `MANAGER_PASSWORD` in `server/.env`, then run locally:

```bash
npm --prefix server run account:create-manager
```

Use an initial password of at least 15 characters within the application's 256-character sign-in limit. Rerunning the command preserves an existing Manager's credentials and activation status; an email belonging to another role is rejected. Remove the initial setup password when no longer needed. Production requires separate provisioning against its own database.

## Main Pages

| Page | Route |
| --- | --- |
| Sign in / Customer signup | `/login`, `/register` |
| Customer queues / current entry | `/queues`, `/my-queue` |
| Customer history | `/customer/history` |
| Operator dashboard | `/operator/desk` |
| Manager accounts / activity log | `/manager/users`, `/manager/activity` |
| My Profile | `/account/profile` |
| Public boards | `/board`, `/board/R`, `/board/S` |

## Testing and Builds

```bash
npm --prefix server run typecheck
npm --prefix server run test:unit
npm --prefix server run test:api
npm --prefix server run test:database
npm --prefix client run test:ui
npm --prefix server run build
npm --prefix client run build
```

API tests create a uniquely named database, apply migrations and clean up afterward, including failed runs. Browser tests additionally seed fresh R/S queues and accounts for every test, and own a separate test API process for each case. Browser requests and owned API database sessions stop before FK-safe cleanup; queues, counters and limiter state cannot carry over between cases. Keep the configured one-worker execution model. Both use `TEST_DATABASE_URL` as the administrative connection and preserve its existing data. Set the demo password variables before running; no manual reset of existing accounts is needed.

Install Chromium once and run browser workflows:

```bash
(cd client && npx playwright install chromium)
npm --prefix client run test:e2e
```

Keep test ports free (defaults: API **3000**, frontend **5173**) or set `E2E_API_PORT` and `E2E_WEB_PORT`. Pass Playwright options after `--`, for example `npm --prefix client run test:e2e -- --grep TEST-001`. Use the npm entry point to get automatic database isolation. See the [E2E isolation verification](docs/sprint-3/e2e-isolation-verification.md) for lifecycle details, repeated results and the optional fault probe.

Database migration tests create their own temporary databases and also require CREATEDB plus PostgreSQL CLI tools (`psql`). Never point test fixtures at development or production records. The historical [Sprint 2 verification procedure](docs/sprint-2/release-verification.md) documents `scripts/verify-sprint2.sh`; it is not a substitute for verifying the current release commit.

## Deployment and Verification

[Reviewed Production CD](.github/workflows/deploy.yml) runs CI, builds both images, applies committed migrations, updates existing Cloud Run services and performs smoke checks. Dispatch from `main` with a reviewed commit SHA, recoverable backup reference and confirmed exclusion of incompatible old writers. See the [GCP guide](docs/labs/lab-05/deployment.md) and [release support notes](docs/sprint-2/manual-release-support.md).

Store production credentials in Secret Manager. Configure the actual `WEB_ORIGIN`, secure cookies and one shared `ACCOUNT_RATE_SECRET` across API replicas. Local `direct` and explicitly trusted `proxy` modes remain supported. The native run.app correction uses `cloud-run-native`, a request-bound Google-signed frontend identity and the measured managed-ingress boundary, preserving existing URLs without a load balancer. CD pins `queue-database-url-sprint3:4` and `queue-account-rate-secret:1`. Read the [security assumptions, candidate verification and release gate](docs/sprint-3/registration-cloud-run.md) before promotion; runtime observations are not a permanent Google IP-provenance guarantee. Missing/invalid identity settings fail closed with 503. The workflow does not automatically provision Managers.

The local Manager command imports source files absent from the production image. A production setup job must invoke the compiled `dist/manager/bootstrap.js` function, or the command must be adapted for that image. Apply migrations first; never reset the production database. Traffic rollback does not undo schema changes.

Record the deployed SHA separately from the SHA used for local/CI tests. Test-only or documentation-only commits do not require redeployment; application, migration or runtime changes require release review and verification. Passing local tests does not replace hosted UAT and acceptance sign-off.

## Documentation and Scope

- **Sprint 3:** [Requirements](docs/sprint-3/specification.md), [API](docs/sprint-3/api-spec.md), [UI](docs/sprint-3/ui-spec.md), [tests](docs/sprint-3/tests.md), [acceptance coverage](docs/sprint-3/acceptance-coverage.md) and [verification/status](docs/sprint-3/remaining-work.md).
- **Foundations:** [Sprint 1](docs/sprint-1/specification.md), [Lab 7 maintenance](docs/lab7/README.md) and [Sprint 2](docs/sprint-2/specification.md).

Historical documents retain their original scope and evidence. Priority policy, queue availability administration, service reports and simulated notifications were deferred from the revised Sprint 3 scope and are not delivered features.
