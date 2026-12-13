# E2E isolation correction — 13 December 2026

Base: `2768f15` (merged native registration correction); branch `fix/e2e-test-isolation`. Results describe an uncommitted working tree, not a new release SHA. This task performed no commit, push, merge, GitHub CD dispatch, GCP access or production deployment/data change.

## Confirmed findings and reproduction boundary

The reported CI run had 37 passing and 12 failing browser tests. On this Mac, the unchanged earliest test passed individually and the unchanged full suite passed 49/49 in CI execution order. Therefore the exact timing/triggering request of the first CI failure was **not reproduced locally**, and a passing baseline is not presented as evidence that CI was healthy.

The following defects were established directly from the cleanup code and deterministic regressions:

1. `queue-fixture.clean()` deleted queue events only through entry customer ownership. An event referencing a fixture user as **actor** on another user's entry survived, and deleting that actor violated `queue_events_actor_id_fkey`. A regression failed on the original helper and passed after correction.
2. Account-activity actor/target references were not cleared before user removal. A second regression failed on the original helper with `account_activities_target_user_id_fkey` and passed after correction.
3. Cleanup consisted of separate committed statements, with queue sequence/state restoration at the end. Failure partway through left rows, service reservations and sequence state behind. A real PostgreSQL trigger failure now verifies that scoped cleanup rolls all its changes back.
4. Browser fixture cleanup could run before the default page/context was torn down, while one API process remained alive throughout the suite. A separate writer inserting audit after event deletion reproduces `queue_events_entry_id_fkey` when entry deletion follows. This establishes the unsafe interleaving, rather than claiming a specific unobserved CI HTTP request was identified.
5. One disposable database isolated a **run**, not its individual tests. Later tests assumed empty R/S queues, free counters and sequence zero. Existing partial snapshot restoration did not guarantee those assumptions after a preceding failure. Leftover active entries explain occupied slots, wrong next numbers, duplicate manually assigned display numbers and registration/history precondition failures. No independent production application defect was reproduced.
6. CI also prepared a second static browser database before invoking a runner that already created/migrated/seeded a UUID database. This was redundant, not evidence that two seeds modified the same database. CI now delegates the complete disposable database lifecycle to the runner.

## Isolation design

All 49 original tests import the same extended Playwright fixture. Test declarations and application `expect()` assertion counts were preserved. No test was skipped/removed, no retries were added, no test timeout was increased, and no CI gate/continue-on-error was changed.

- The isolated runner still validates `TEST_DATABASE_URL` separately from development and creates only its own UUID database. It supplies the generated `BROWSER_TEST_DATABASE` ownership marker and drops that exact database in `finally`, including failed runs. POSIX interruption signals target the owned npx/worker process group.
- One worker is retained and enforced. A new test API process is started for each individual test; Vite remains the suite-level frontend proxy. No production control endpoint or production application modification was added.
- Before a test, with no API writer active, the fixture clears only the guarded generated browser database and reseeds four synthetic accounts, OPEN R/S queues, their counters and assignments. It verifies both queues have sequence zero and the matching counters.
- The API uses the explicit test connection and a unique per-test PostgreSQL `application_name`. Its private IPC readiness message verifies the connected database and application name. A stale health endpoint cannot satisfy readiness, and a child loses its API lifetime when its owning worker disconnects.
- Cleanup first disables pending browser routing and closes all browser contexts, then terminates and awaits the owned API process. It also terminates any remaining PostgreSQL sessions bearing that exact API application name **inside the verified generated database**, with a bounded termination wait. This covers statements that might otherwise complete after Node exits. Whole-database cleanup refuses to proceed while owned API writers are still connected.
- The cleanup function is a test-scoped closure. A delayed `finally` from an earlier test cannot shut down a subsequent test's API. Existing body `finally` and `afterEach` DB cleanups explicitly await this barrier; automatic fixture teardown remains the final fallback after assertion/hook failures.
- Scoped cleanup is transactional: delete events referencing owned entries/queues **or actors**, account activities referencing actors **or targets**, entries, sessions, assignments, owned counters/queues, then users and queue snapshots. Foreign users are preserved. Whole-run fixture cleanup follows the same dependency order and also clears rate buckets. Fresh queues restore deterministic numbering without changing any immutable entry number.
- Fixture setup/cleanup validates `current_database()`, rather than trusting an unrelated safe-looking environment variable. Whole browser cleanup additionally requires test mode and the runner's exact `browser_<32 hex>_test` name. No non-test database reset, truncate, FK disabling, production cascade or migration change was introduced.

## Actual verification

Local platform: macOS arm64; PostgreSQL reached only at the configured local test endpoint. Playwright 1.65.0. CI flags were `CI=true TZ=UTC`; `workers: 1`, default retries zero and default 30-second test timeout were retained. Alternate free ports 3301/5301 were used to avoid an existing development app. Ubuntu GitHub Actions itself was not rerun here.

| Check | Actual result |
| --- | --- |
| Original earliest E2E individually, before correction | 1 passed; CI race not reproduced |
| Original full E2E baseline | 49 passed, 52.3 seconds |
| Original cleanup helper regressions | 2 failed as expected (actor FK and activity FK) |
| Corrected earliest E2E individually | 1 passed |
| Affected E2E files together, final implementation | 19 passed, 30.4 seconds |
| Full suite, Node 24.14.0, run 1 | 49 passed, 1.5 minutes |
| Full suite, Node 24.14.0, run 2 | 49 passed, 1.3 minutes |
| Full suite, CI major Node 22.24.0, run 1 | **49 passed, 1.2 minutes** |
| Full suite, CI major Node 22.24.0, run 2 | **49 passed, 1.1 minutes** |
| Complete API suite, Node 24 and Node 22 | **334 passed**, 30 files, each run |
| Server unit suite, Node 24 and Node 22 | **42 passed**, 7 files, each run |
| Focused registration/security selection | **65 passed**, 269 intentionally unselected; full API run covered all cases |
| Frontend UI suite | **162 passed**, 22 files |
| Private Cloud Run registration helper | **6 passed** |
| Database migration/integrity suite | **8 passed**, 2 files |
| Preserved registration deployment guards | **7 passed** |
| Server typecheck/build and frontend typecheck/Vite build | Passed; frontend also built under Node 22 |
| API, local frontend and Cloud Run frontend Docker builds | All three passed |
| Recorded disposable database removal | **14 checked, 0 remaining**, including failed probes; no generated API/browser databases remained in the local catalog |

A separate, deliberately failing fault probe held a real join behind a PostgreSQL table lock, left S occupied/PAUSED at sequence 4, and populated a limiter bucket. The API was quiesced while the join was in flight; that join rolled back without advancing R. Automatic teardown removed all fixture users/data even in the failed worker, and the following test verified empty audit/entries/sessions/activities/buckets, four seeded users and OPEN R/S at sequence zero. Result: **one intentional failure and one recovery pass**, with no unexpected cleanup errors. This is not counted as a passing product test. Its manual template lives outside the discovered E2E directory; the unchanged product suite remains exactly 49 tests.

Commands used for the main repeated checks:

```bash
CI=true TZ=UTC E2E_API_PORT=3301 E2E_WEB_PORT=5301 npm --prefix client run test:e2e
CI=true TZ=UTC E2E_API_PORT=3301 E2E_WEB_PORT=5301 npm --prefix client run test:e2e
CI=true TZ=UTC E2E_API_PORT=3301 E2E_WEB_PORT=5301 npm exec --yes --package=node@22.24.0 -- npm --prefix client run test:e2e
CI=true TZ=UTC E2E_API_PORT=3301 E2E_WEB_PORT=5301 npm exec --yes --package=node@22.24.0 -- npm --prefix client run test:e2e
npm --prefix server run test:api
npm --prefix server run test:unit
npm --prefix client run test:ui
node --test client/proxy/registration-helper.test.mjs
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix client run build
npm --prefix server run test:database
```

Node 22 was obtained in a temporary npm cache; repository dependencies/lockfiles were unchanged. Logs remain under `/tmp/cpe334-e2e-*.log`; `/tmp/cpe334-e2e-database-cleanup-verification.json` records the local catalog absence check without URLs/passwords. Generated historical screenshots were restored to their original bytes and excluded from the implementation diff.

## Changed files and boundaries

- `client/tests/e2e/fixtures.ts`: test-scoped API, baseline and quiescence lifecycle.
- All 20 existing E2E specifications: shared fixture imports; cleanup barriers; FK-safe scoped cleanup where users are removed. Application assertions were retained.
- `client/playwright.config.ts`: keep one worker; fixture owns API instead of the suite-level webServer entry.
- `server/tests/support/fixture-cleanup.ts` and `queue-fixture.ts`: guarded, FK-complete atomic cleanup, explicit test datasource, owned-session controls.
- `server/scripts/e2e-server.ts` and `isolated-test-runner.ts`: verified test-only IPC startup/ownership and process-group interruption handling.
- New API/unit cleanup regressions; optional manual fault-probe template under `scripts/testing/`.
- `.github/workflows/ci.yml`: remove redundant static browser database preparation, preserve the CI gate; README and this report describe the lifecycle.

Production `server/src`, all six migrations/schema, native registration helper/Nginx/shared identity implementation and `.github/workflows/deploy.yml` have no changes in this correction.

## Readiness and limitations

**Ready for review and an actual GitHub CI rerun.** Four complete one-worker passes, including two under CI's Node major, support the correction. No application assertions were weakened to obtain green results. The precise first-request timing of CI #8 remains unobserved locally; GitHub's Ubuntu run must confirm that environment. The native managed-ingress security review/promotion decision is separate and unchanged.

This design intentionally supports one worker per generated database. Parallel browser execution would require independent worker/test databases and matching application lifetimes. Abrupt SIGKILL, machine failure or loss of PostgreSQL availability can prevent JavaScript `finally` cleanup; retain generated run names and inspect orphaned test databases in that case. Ordinary success, assertion failure and controlled failed-worker recovery were verified. Scoped cleanup does not claim to safely delete while arbitrary writers remain live; the browser barrier and writer guard are mandatory.

## Follow-up: remaining TEST-057 completion/refresh race

A later CI run passed 48/49 and failed only `party-routing.spec.ts` while expecting the customer's `COMPLETED` status. This was a separate cross-browser synchronization defect in the test, not another FK/cleanup failure.

`Promise.all(button.click())` waited for two clicks to be dispatched, not for the two asynchronous Complete Service POSTs to commit. The following customer refresh could therefore read `SERVING`. That valid older snapshot remained displayed until another refresh; the app's normal polling interval is ten seconds, beyond the assertion's default five-second wait.

The failure was reproduced individually under Node 22 with a temporary **750 ms delay before forwarding the two completion requests to the real API**. It failed at the same `COMPLETED` assertion, with the customer's captured state still `SERVING`. With the same injected latency, the corrected test passed (1/1, 5.2 seconds). The temporary delay was then removed; the final isolated test passed normally (1/1, 5.0 seconds).

The correction preserves parallel operator actions and all original customer/reload/audit/public-board assertions. It adds a completion barrier for each operator: wait for `Service completed.`, then the refreshed `No active service.` and `AVAILABLE` counter state. Only then refresh the customer pages. No fixed sleep, retry, longer timeout, application logic or deployment configuration is part of the final change.

The frontend typecheck/Vite build passed under Node 22. On base `fee4ee2` (PR #94 merged), both complete Node 22 one-worker runs passed **49/49 in 1.1 minutes each**, without retries. All five isolated browser databases (RED, delayed GREEN, final single test and two full runs) were confirmed absent afterward, including the failed reproduction. Logs are `/tmp/cpe334-party-routing-*.log`; the absence check is `/tmp/cpe334-party-routing-cleanup.json`. This follow-up remains uncommitted, without push or deployment. Only the test synchronization and this report changed; historical generated screenshots were restored.
