# Issue #23 Phase 4 verification

Run on 10 December 2026, Asia/Bangkok. The [candidate record](candidate.txt) identifies the tested working tree by a [766-file SHA-256 manifest](candidate-manifest.sha256), with generated Phase 4 evidence excluded. Every listed input matched the isolated checkout before execution. The unchanged Git HEAD identifies the base commit. Checks used synthetic configuration and [separate disposable PostgreSQL databases](database-isolation.txt). Browser suites ran in an isolated source copy to preserve the Sprint 1–3 screenshots and historical evidence.

## Full regression

| Configured command | Phase 0 passed | Phase 4 passed | Failed | Skipped | Output |
| --- | ---: | ---: | ---: | ---: | --- |
| `npm --prefix server run typecheck` | — | — | — | — | [Exit 0](regression/server-typecheck.txt) |
| `npm --prefix server run test:unit` | 35 | 35 | 0 | 0 | [Unit](regression/server-unit.txt) |
| `npm --prefix server run test:api` | 192 | 231 | 0 | 0 | [API](regression/server-api.txt) |
| `npm --prefix server run test:database` | 6 | 7 | 0 | 0 | [Database](regression/server-database.txt) |
| `npm --prefix client run test:ui` | 109 | 121 | 0 | 0 | [UI](regression/client-ui.txt) |
| `npm --prefix client run test:e2e` | 38 | 41 | 0 | 0 | [Playwright](regression/client-e2e.txt) |
| `npm --prefix server run build` | — | — | — | — | [Exit 0](regression/server-build.txt) |
| `npm --prefix client run build` | — | — | — | — | [Exit 0](regression/client-build.txt) |

All eight commands exited zero. The five suites passed 435 tests, 55 more than Phase 0. The only new case in Phase 4 is the complete signup-to-queue journey. The existing signup migration test gained repeated-seed preservation and constraint assertions; its case count stayed the same. [Command status](regression/regression-status.txt)

## F-15 acceptance traceability

| Criterion | Test design | Automated evidence |
| --- | --- | --- |
| S3-F15-AC-01 | S3-ACC-TEST-01 | Active Customer, exact 201 identity, version zero, and no session or operational side effects. [API](regression/server-api.txt) |
| S3-F15-AC-02 | S3-ACC-TEST-02, S3-ACC-TEST-03 | Boundary and allowlist validation, normalized and deleted-email conflicts, legacy login, and one persisted account across the two-app race. [API](regression/server-api.txt) |
| S3-F15-AC-03 | S3-ACC-TEST-04 | Argon2id verification, safe DTOs and errors, and credential privacy in captured app output. [API](regression/server-api.txt) |
| S3-F15-AC-04 | S3-ACC-TEST-05 | Shared atomic five-attempt budget, UTC rollover, Retry-After, trusted peer handling, fail-closed behavior, and bounded cleanup. The browser journey also verified that signup charged the database limiter. [API](regression/server-api.txt) · [Journey HTTP and database evidence](journey/journey-http.json) |
| S3-F15-AC-05 | S3-ACC-TEST-06 | Registration navigation, session restore, UI validation and errors, one-time confirmation, and six-width accessibility checks. [UI](regression/client-ui.txt) · [Browser](regression/client-e2e.txt) |
| S3-F15-AC-06 | S3-ACC-TEST-07 | New Customer registration and login, Queue R completion, Queue S cancellation and rejoin, private-entry denial and public-board allowlists. [First execution](journey/journey-first.txt) · [Journey HTTP and database evidence](journey/journey-http.json) |

The journey passed on its first execution without product changes. Its first command was `npm --prefix client run test:e2e -- sprint3-registration.spec.ts --grep S3-ACC-TEST-07`. Automated verification covers all six F-15 criteria. Independent teammate acceptance and UAT remain pending.

## Migration, persistence, and local redeployment

Fresh disposable databases applied migrations 0001–0004. On the populated Sprint 2 fixture, migration 0004 preserved eight users, one session, two queues, two counters, four assignments, six entries spanning every status, and six queue audit events. Two subsequent seed runs preserved that state. Database checks exercised existing lowercase-email and queue invariants alongside the new account and rate-bucket constraints. No email normalization backfill was needed because the prior migration already enforces lowercase unique emails. [Fresh migration](migration/fresh-migration.txt) · [Fresh seed](migration/fresh-seed.txt) · [Populated fixture](migration/populated-migration.json)

From the isolated server directory, `node scripts/verify-signup-phase4.mjs restart <disposable-cluster-directory>` ran the built API, registered and signed in a Customer, joined Queue R, stopped the API, restarted the same PostgreSQL cluster, and launched the API from a separate copy of the local build. The original session authenticated and the same private WAITING entry, join audit and rate bucket persisted. [Restart result](restart.json)

## Load measurement

From the isolated server directory, `node scripts/verify-signup-phase4.mjs load` ran 18 Customer and two Operator workers against 1,000 historical completed entries. Five separate registration probes overlapped that workload. Each Customer joined, read private status, and waited for completion before starting the next visit. The two Operators served their configured test queues, and database assertions verified FIFO ordering, queue numbers, dedicated counters, terminal state and event counts for all 144 new visits.

| Operation | Samples | p95 |
| --- | ---: | ---: |
| Queue join | 144 | 28.44 ms |
| Private entry read | 516 | 5.64 ms |
| Operator call | 144 | 7.65 ms |
| Registration probes | 5 | 46.30 ms |

Nearest-rank p95 includes the full loopback HTTP response and JSON parse. The measured join, read and call p95s met the 800 ms target on the Apple M4 reference machine. This run covers the Issue #23 candidate with registration traffic. Integrated history-query load, independent review, hosted CI, and release measurements remain pending. [Environment](environment.txt) · [Raw metrics](performance.json)

## Shared gates and outstanding review

- **S3-ACC-TEST-41–43:** Existing authentication, ownership, role guards, queue behavior, 20-way join/call conflicts, public DTOs and signup credential privacy passed. Future role and account endpoints remain with their planned issues.
- **S3-ACC-TEST-44:** Fresh and populated migrations, database constraints, local restart and local artifact redeployment passed. Cloud Run cutover and recovery remain pending.
- **S3-ACC-TEST-45:** Existing typography and queue UI regression passed, along with six-width signup layout, keyboard and contrast checks. Independent UAT remains pending.
- **S3-ACC-TEST-46:** Local builds and isolated load measurements passed. Hosted CI, final integrated load and release evidence remain pending.

Cloud Run readiness requires verification of the live trusted-proxy chain and shared protected limiter configuration. No Cloud Run deployment was performed.
