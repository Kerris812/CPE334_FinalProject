# Issue #23 verification and release review

## Cloud Run deployment follow-up — 13 December 2026

The supplied production diagnostics confirmed missing rate secret/mode (503), working PostgreSQL admission after configuring direct mode, and one shared proxy identity across three networks. A local deployment correction adds authenticated `cloud-run-lb` identity while preserving all direct/proxy and signup business rules. Its API run passed 299 tests (including 19 limiter cases), with 35 unit and 7 deployment-guard tests passing; backend types/build and isolated Nginx header-stripping/TLS checks also passed. Hosted acceptance remains pending. See [security design, commands, costs and remaining hosted acceptance](registration-cloud-run.md). This follow-up does not turn historical local results into hosted verification and does not reset production buckets.


## Follow-up in Issue #24

The approved CR/LF compatibility fix now rejects CR and LF in newly registered and newly changed passwords. Existing login and current-password API verification remain compatible with legacy values. The verification below remains the historical Issue #23 record. [Resolution and RED/GREEN evidence](issue-24-verification.md#issue-23-password-compatibility)

## Status and tested candidate

F-15 (S3-FR-01) Customer self-signup is **implemented and verified by local automated tests**. Manual UAT results for the user-confirmed scenarios are recorded below. Independent teammate acceptance and production verification are still pending. Issues #24, #25, #77 and #78 remain planned. [Issue #23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) · [Requirements](specification.md#6-f-15--customer-self-signup-s3-fr-01-23)

Phase 4 ran on 10 December 2026 in Asia/Bangkok. The tested branch was `feature/23-customer-signup` at base HEAD `3a004f43ed83bbca5146f56934a6e8df1826e27b`. The candidate included uncommitted implementation and tests. The SHA-256 of its 766-file working-tree manifest was `cffbbf1b9a85e490ac8d1de93fd484324e5efff562238c75b991a75456b721e8`. The manifest records the original documentation inputs and excludes generated Phase 4 evidence. This final review updates documentation and evidence only. That manifest remains the historical Phase 4 record. The clock-consistency follow-up has its own regression-input manifest and verification results. [Candidate record](../../artifacts/evidence/issue23/phase4/candidate.txt) · [Manifest](../../artifacts/evidence/issue23/phase4/candidate-manifest.sha256) · [Local environment](../../artifacts/evidence/issue23/phase4/environment.txt)

## Implementation and migration sequence

- `POST /api/v1/auth/register` accepts exactly display name, email, password and password confirmation. Server validation trims display name and normalizes email, validates field and Unicode boundaries, and preserves the submitted password for Argon2id. It creates an active Customer at account version zero. The `201` identity contains only ID, display name and role. Signup creates no session, cookie, assignment, queue entry or Manager activity. Database uniqueness reserves normalized emails, including soft-deleted accounts, and concurrent duplicate inserts yield one success and a safe `409 EMAIL_UNAVAILABLE`. [Registration](../../server/src/auth/registration.ts) · [API contract](api-spec.md#endpoint-inventory)
- Origin and content-type checks and JSON parsing precede mandatory throttling. Field validation and hashing follow it. PostgreSQL atomically enforces five attempts per trusted source IP per fixed 15-minute UTC window across instances. One PostgreSQL statement timestamp determines the bucket, cleanup cutoff and Retry-After. Validation and duplicate failures consume budget once request checks pass. A scope and normalized source IP are HMAC-SHA-256 keyed with a shared protected secret. The indexed cleanup removes up to 100 buckets older than 24 hours per attempt. Limit responses include `429 RATE_LIMITED` and `Retry-After`. Configuration, source resolution or limiter database failure gives a safe `503 SERVICE_UNAVAILABLE`. Direct mode uses the socket peer. Proxy mode requires a configured trusted immediate peer and walks the trusted forwarding suffix from right to left. [Route](../../server/src/auth/auth.ts) · [Limiter](../../server/src/auth/account-rate-limiter.ts) · [Source resolution](../../server/src/auth/registration-rate-limit.ts)
- `/register` uses the existing authentication card and stays available to anonymous visitors after session restoration. Customers and Operators with existing sessions go to their respective homes. The UI links validation errors, focuses Email on a conflict, honors the retry delay, prevents repeated submission, and requires deliberate retry after an error. It clears secret fields and uses a one-time Sign in confirmation after `201`. [Registration UI](../../client/src/Register.tsx) · [App routing](../../client/src/App.tsx) · [UI contract](ui-spec.md#f-15--registration)
- The approved signup implementation took only its needed schema ahead of the broader #77/#78 foundation. Migration `0004_customer_signup_foundation` adds `account_version` defaulting to zero, nullable `deleted_at`, account-state checks and the rate-bucket table with a composite primary key and cleanup index. It reuses the existing lowercase unique-email constraint without rewriting email addresses or changing migrations 0001–0003. The deleted-email case uses a test fixture. Manager role, provisioning, soft-delete actions, activity and wider session changes remain in their respective future issues. The team still needs to coordinate later migrations and approve release sequencing. [Migration 0004](../../server/prisma/migrations/0004_customer_signup_foundation/migration.sql) · [Sprint plan](sprint-plan.md#issue-23-migration-sequencing)

## Execution history

| Phase | RED or first execution | Verified outcome |
| --- | --- | --- |
| 0 · Baseline | Baseline checks on the base tree | Eight checks passed. The five suites reported 380 passed, 0 failed, 0 skipped. An initial sandbox shared-memory restriction was resolved with a disposable loopback cluster. |
| 1 · Persistence and API | API run had 26 failed and 194 passed. The focused migration run failed its one signup assertion, with six cases outside the filter. | Full API 220 passed and database 7 passed. With 35 unit tests, the server total was 262. The interim broader GREEN run exposed reused seed credentials and a seed query that read new columns in the historical fixture. A fresh database and a narrower seed query resolved those issues. |
| 2 · Distributed limiter | All 11 focused cases failed. The unlimited route admitted all 12 parallel signup requests. | All 11 focused cases passed. Two instances admitted exactly five parallel attempts, performed five hashes and rejected seven attempts. The full API passed 231 tests, bringing the server total to 273. |
| 3 · UI | 12 new UI cases and two browser cases failed on missing registration behavior. | UI 121 passed and browser 40 passed. With 231 API tests, the Phase 3 verification suites totaled 392. Real API 201 and 409 exercised the browser flow. A test-only TypeScript selector mismatch was corrected and the build passed. |
| 4 · Customer journey | The new journey passed on its first execution. | All eight configured checks passed on the candidate. The five suites reported 435 passed, 0 failed and 0 skipped. |

[Sanitized Phase 0–3 excerpts](../../artifacts/evidence/issue23/phase-0-to-3-excerpts.txt) · [First journey run](../../artifacts/evidence/issue23/phase4/journey/journey-first.txt) · [Final command status and outputs](../../artifacts/evidence/issue23/phase4/regression)

| Configured check | Phase 0 | Phase 4 |
| --- | ---: | ---: |
| `npm --prefix server run typecheck` | Passed | Passed |
| `npm --prefix server run test:unit` | 35 passed | 35 passed |
| `npm --prefix server run test:api` | 192 passed | 231 passed |
| `npm --prefix server run test:database` | 6 passed | 7 passed |
| `npm --prefix client run test:ui` | 109 passed | 121 passed |
| `npm --prefix client run test:e2e` | 38 passed | 41 passed |
| `npm --prefix server run build` | Passed | Passed |
| `npm --prefix client run build` | Passed | Passed |
| **Total tests** | **380** | **435** |

## F-15 acceptance traceability

All rows below passed locally on the Phase 4 candidate. The clock follow-up reran the configured checks. The user-confirmed manual UAT scenarios are recorded separately from these automated mappings. Independent teammate acceptance remains pending.

| Criterion | Test design | Actual verification |
| --- | --- | --- |
| S3-F15-AC-01 | [S3-ACC-TEST-01](tests.md#s3-acc-test-01) | Active Customer at version zero, exact identity and no session or operational side effects. [API test](../../server/tests/api/sprint3-registration.test.ts) |
| S3-F15-AC-02 | [S3-ACC-TEST-02](tests.md#s3-acc-test-02), [S3-ACC-TEST-03](tests.md#s3-acc-test-03) | Field boundaries and allowlist, normalized and deleted-email conflicts, legacy login and one persisted row in the two-app duplicate race. [API tests](../../server/tests/api/sprint3-registration.test.ts) |
| S3-F15-AC-03 | [S3-ACC-TEST-04](tests.md#s3-acc-test-04) | Exact safe outputs, Argon2id verification, and credential privacy assertions. [API test](../../server/tests/api/sprint3-registration.test.ts) |
| S3-F15-AC-04 | [S3-ACC-TEST-05](tests.md#s3-acc-test-05) | Distributed budget, retry boundary, trusted source handling, fail-closed errors, cleanup and privacy. [Limiter tests](../../server/tests/api/sprint3-registration-rate-limit.test.ts) |
| S3-F15-AC-05 | [S3-ACC-TEST-06](tests.md#s3-acc-test-06) | Registration navigation, session restore, error states, confirmation, six-width and keyboard checks. [UI tests](../../client/tests/ui/sprint3-registration.test.tsx) · [Browser tests](../../client/tests/e2e/sprint3-registration.spec.ts) |
| S3-F15-AC-06 | [S3-ACC-TEST-07](tests.md#s3-acc-test-07) | Signup, sign-in and private status, R service completion, S cancellation and rejoin, authorization and public privacy. [Journey evidence](../../artifacts/evidence/issue23/phase4/journey/journey-http.json) |

The customer joined R with a party of four and completed its operator lifecycle at `R-0001`. They then joined S with five, cancelled `S-0001`, and rejoined with eight at `S-0002`. The test asserted wrong-queue `422`, duplicate-active `409`, forbidden customer-as-operator `403`, foreign-entry `404`, actual audit actors and exact public-board allowlists. [Journey screenshots](../../artifacts/evidence/issue23/phase4/journey)

## Confirmed manual UAT

The user confirmed manual passes for Customer registration, sign-in, queue joining, cancellation, rejoining, Operator service completion, invalid-input validation, duplicate-email rejection, and case-insensitive email uniqueness. These are user-reported results. The report has no separate manual run artifact, browser/viewport record or reviewer sign-off for this session. Manual throttling, cross-customer access, restart, accessibility, and password CR/LF behavior were unconfirmed in that account of UAT and have no manual pass recorded. Automated evidence remains separate.


## Migration, accessibility and local performance

- Migration 0004 applied fresh and to a populated Sprint 2 fixture with eight users, one session, two queues, two counters, four assignments, six entries spanning all statuses and six audit events. Two seed reruns preserved the snapshot. Existing lowercase-email, queue-number and active-entry constraints remained effective. A local PostgreSQL restart and API relaunch from a separate copy of the same build preserved the active session, private WAITING entry, join event and limiter bucket. [Fresh migration](../../artifacts/evidence/issue23/phase4/migration/fresh-migration.txt) · [Populated fixture](../../artifacts/evidence/issue23/phase4/migration/populated-migration.json) · [Local restart](../../artifacts/evidence/issue23/phase4/restart.json)
- Chromium checked the form at [320](../../artifacts/evidence/issue23/phase3/register-320.png), [360](../../artifacts/evidence/issue23/phase3/register-360.png), [768](../../artifacts/evidence/issue23/phase3/register-768.png), [1024](../../artifacts/evidence/issue23/phase3/register-1024.png), [1280](../../artifacts/evidence/issue23/phase3/register-1280.png) and [1440](../../artifacts/evidence/issue23/phase3/register-1440.png) CSS px. Automated checks covered horizontal fit, text and control contrast, 44×44 px targets, labels, and keyboard focus with linked validation. [Validation screenshot](../../artifacts/evidence/issue23/phase3/register-validation-320.png) · [Confirmation screenshot](../../artifacts/evidence/issue23/phase3/register-confirmation.png)
- The Apple M4 loopback workload ran 18 Customers and two Operators against 1,000 historical visits, with five overlapping registration probes. Nearest-rank p95 was **28.44 ms** for join (144 samples), **5.64 ms** for private read (516), and **7.65 ms** for call (144), below the local 800 ms target. Registration p95 was **46.30 ms** (five samples). The workload asserted FIFO, queue numbers, dedicated counters, terminal state and audit counts across 144 completed visits. [Performance output](../../artifacts/evidence/issue23/phase4/performance.json) · [Verification harness](../../server/scripts/verify-signup-phase4.mjs)

## PostgreSQL clock follow-up

The test sent five attempts through one app and a sixth through another app whose injected clock was a year ahead. Before the change, the sixth request reached field validation and returned `422`; the expected result was `429`. After the change, the unmodified PostgreSQL admission SQL returned `429` with a retry delay bounded by database observations and only one persisted budget. Exact boundary and retention fixtures exercise the same SQL with its clock expression controlled in the test only. All 12 limiter cases passed. [RED excerpt](../../artifacts/evidence/issue23/clock-review/clock-red.txt) · [GREEN log](../../artifacts/evidence/issue23/clock-review/clock-green-final.txt)

The eight configured checks passed on the follow-up candidate. Unit 35, API 232, database 7, UI 121 and E2E 41 total **436 passed, 0 failed, 0 skipped**. Server typecheck and both builds passed. Verification used separate disposable PostgreSQL databases and an isolated browser checkout. Historical Phase 4 performance and restart observations are retained as results of that earlier candidate. [Command results](../../artifacts/evidence/issue23/clock-review/status.txt) · [Follow-up candidate](../../artifacts/evidence/issue23/clock-review/candidate.txt) · [Follow-up manifest](../../artifacts/evidence/issue23/clock-review/candidate-manifest.sha256)

## Final review findings

| Severity | Finding and disposition |
| --- | --- |
| Medium | **Password line-break compatibility.** Direct API registration accepts a password containing CR/LF. The browser's single-line password inputs strip line breaks. A read-only check using the real registration function with an in-memory data sink and a DOM password input confirmed that the stored Argon2id hash verifies the original value and rejects the browser value. An API-created Customer with such a password can be unable to sign in through the browser. The proposed clarification is to reject CR and LF in newly set passwords and return a password field validation error at signup, preserving every other supported character exactly and keeping existing login validation. Approval is pending, so password behavior remains unchanged. [Server validation](../../server/src/auth/registration.ts#L26) · [Registration input](../../client/src/Register.tsx#L133) · [Sign-in input](../../client/src/App.tsx#L65) |
| Resolved locally | **Replica clock skew at limiter boundaries.** One PostgreSQL statement timestamp now controls admission, cleanup and retry delay for all replicas sharing the database. A new real-PostgreSQL case verifies a shared budget under two divergent application clocks. Hosted proxy and secret configuration still require verification. [Limiter clock](../../server/src/auth/account-rate-limiter.ts) · [Regression case](../../server/tests/api/sprint3-registration-rate-limit.test.ts) |
| Release blocker | **Live trusted ingress and secret wiring are unverified.** The repository config specifies forwarding and permits a fail-closed setup. Production proxy peers, ingress routes and shared secret provisioning require live verification. [Proxy middleware](../../server/src/auth/registration-rate-limit.ts) · [Cloud Run template](../../client/nginx.cloudrun.conf.template) · [Deploy workflow](../../.github/workflows/deploy.yml) |

The diff review found mandatory limiter wiring with no residual test bypass, exact signup field allowlisting, safe unique-conflict translation, no credential output or session at signup, additive migration scope, and no changes to released migrations or queue business rules. Existing authentication, authorization and queue paths passed the retained tests. The original documentation review did not change product files. The follow-up changes limiter timing and adds clock regression coverage.

## Release blockers and evidence disposition

1. Verify the live Cloud Run ingress, forwarding chain and direct backend access paths. Provision one protected limiter secret and a shared PostgreSQL backend across replicas. Validate rollout and rotation on the actual environment.
2. Approve the password contract clarification, implement it with RED/GREEN coverage, and rerun verification on that candidate. The PostgreSQL clock finding is resolved locally.
3. Obtain independent teammate review and record any additional UAT required for F-15. Reconcile the Sprint 3 replacement scope with the older #22 roadmap and record any required course/TA approval.
4. Verify hosted performance, the integrated history-query workload, hosted CI and release cutover/recovery. The rehearsal above was local.

The evidence set retains 18 distinct screenshots, final regression records, and selected sanitized Phase 0–3 runner excerpts. The duplicate opening journey screenshot was byte-identical to the original 360 px signup screenshot, which is retained. Visual inspection and a credential-pattern scan found no exposed credentials, session cookies, tokens or protected configuration values. The evidence set excludes raw environment files, database dumps, browser traces and stack context from the earlier runs. Sprint 1 and Sprint 2 evidence remains unchanged. [Original 360 px signup screenshot](../../artifacts/evidence/issue23/phase3/register-360.png) [Evidence directory](../../artifacts/evidence/issue23) · [Phase 4 check record](../../artifacts/evidence/issue23/phase4/verification.md)
