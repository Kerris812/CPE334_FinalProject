# Issue #20 implementation and verification

29 November 2026 (Asia/Bangkok) · `feature/20-dashboard-waiting-estimation` · Local verification

[Engineering specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Approved counter design](issue-19-design-decision.md)

## Objective, baseline and scope

F-08 gives operators one dashboard for all assigned queues. F-10 gives customers their private FIFO position and an approximate time until call. The tested implementation is **`4ef2b6c6d2614f3cdb22a5e2af3ac47c4c4721e1`**, starting from Sprint 2 baseline `03323195eb2bee40285db2e57dc582ced67ce552`. Phase 7 tested an archive of the implementation SHA. Phase 8 changes this report and the four Sprint 2 contracts.

Counter R serves Queue R, and Counter S serves Queue S. Each queue and counter allow one CALLED or SERVING entry. Assigned operators A and B can manage either queue, including taking over service started by the other operator. R and S can serve independently at the same time. Completion and no-show release active occupancy and retain the historical counter association. Issue #20 introduced no schema or migration changes. [Issue #19 decision](issue-19-design-decision.md) · [Issue #19 verification](issue-19-verification.md)

## Acceptance criteria and components

| Criterion | Locally verified outcome | Test IDs |
| --- | --- | --- |
| S2-F08-AC-01 | The dashboard lists only assigned queues and counters, their full FIFO waiting lists, exact WAITING counts and active occupancy. Same-session revocation removes the affected queue and counter and denies actions without writes. | S2-TEST-09 |
| S2-F08-AC-02 | Lifecycle controls reflect server state. Actions obtain a fresh snapshot, conflicts require a new action, and loading, empty, error, keyboard and responsive states are covered. | S2-TEST-10/11 |
| S2-F10-AC-01 | Private WAITING rank and ETA match fixed-clock fixtures for free and occupied counters, sampling and fallback, overruns and unavailable capacity. | S2-TEST-21/22 |
| S2-F10-AC-02 | Owners and authorized operators see labelled estimates that refresh after lifecycle changes. Non-WAITING entries omit numeric estimates in the UI, and foreign/public reads expose no private rank or ETA. | S2-TEST-23/24/26 |

- [Dashboard read service](../../server/src/operator/dashboard.ts) serves `GET /api/v1/operator/dashboard` under the existing session and OPERATOR guards. One repeatable-read transaction returns `asOf`, queues ordered by code and their dedicated counters ordered by code. WAITING rows follow immutable sequence, and terminal rows contribute neither to occupancy nor to waiting count. An operator with no assignments gets empty arrays. [Route registration](../../server/src/app.ts)
- [Customer read service](../../server/src/queues/service.ts) uses the authenticated customer ID for latest and detail reads. Foreign and missing entries share a 404 response. The private DTO adds explicit nullable cancellation/no-show timestamps, position and wait minutes. Join, desk and lifecycle endpoints keep their established behavior. [Customer routes](../../server/src/queues/routes.ts)
- [Snapshot estimator inputs](../../server/src/queues/wait-snapshot.ts) filter history in the transaction and pass the accepted server as-of time and occupancy to the [pure estimator](../../server/src/queues/estimate.ts). Public board responses retain the legacy scalars and the allowlisted active-entry projection. [Public projection](../../server/src/public-board/dto.ts)
- [Operator dashboard](../../client/src/OperatorDesk.tsx) submits the displayed head and automatically selected dedicated counter. [Customer view](../../client/src/CustomerQueues.tsx) uses the returned position and ETA without a browser calculation. [Refresh resource](../../client/src/useQueueResource.ts) coordinates reads, and [termination controls](../../client/src/components/TerminationControl.tsx) reuse the existing lifecycle endpoints.

## ETA calculation

Position is one plus the number of earlier WAITING entries in the same queue. The server selects up to 20 valid same-queue COMPLETED records with `completedAt <= asOf`, ordered by `completedAt DESC, id ASC`. A sample is `completedAt − servingAt` in milliseconds with both timestamps present and positive duration. Filter before applying the cap. Let `D` be the arithmetic mean of those durations when five or more are valid, or `600,000 ms` otherwise.

| Counter state | Availability `A` |
| --- | --- |
| AVAILABLE | `0` |
| SERVING | `max(0, D − elapsedSinceServing)` |
| CALLED | `D + max(0, 300,000 − elapsedSinceCall)` |

Elapsed time is clamped at zero and defaults to zero for a missing legacy timestamp. Calculate `ceil((A + (position − 1) × D) / 60,000)`. The target queue uses its own history and its own counter. Non-OPEN queues or missing counters retain WAITING position with null ETA. Other entries return null for both fields.

| Example | ETA |
| --- | ---: |
| Waiting head with free dedicated counter | 0 minutes |
| Position 3 with free dedicated counter and fallback | 20 minutes |
| Position 3 with free dedicated counter and five valid eight-minute completions | 16 minutes |
| Waiting head with fallback and a SERVING entry four minutes into service | 6 minutes |
| Waiting head with fallback and a CALLED entry two minutes after call | 13 minutes |
| Same CALLED fixture at the five-minute boundary, before a committed no-show | 10 minutes |
| SERVING has overrun fallback duration with no earlier waiters | 0 minutes, with the counter still occupied |
| Queue R free and Queue S occupied, for the head of R | 0 minutes |

A zero estimate displays “Less than 1 minute.” The no-show threshold enables a manual action. Only a committed no-show or completion releases occupancy.

## Refresh, conflicts and accessibility

The operator dashboard and My queue poll every 10 seconds while visible and refresh immediately on visibility return. The resource shares one in-flight read and discards polls superseded by an action refresh. An accepted response supplies its displayed snapshot or receipt time. Successful, conflicting and uncertain actions trigger a fresh read. The client never replays a mutation. A 401 clears private state and returns to sign-in. A 403 on an action refreshes authorized scope. Changed heads and targets require a new click or confirmation. A valid staff cancellation reason can be retained when the same target is still eligible.

Chromium verified dashboard and customer layouts at 320, 360, 768, 1024, 1280 and 1440 CSS px without page overflow. It checked visible keyboard focus, labelled dialogs, Tab containment, Escape restoration, focus recovery when an action disappears, and reduced motion. The stale-head browser journey observed HTTP 409, displayed the newly read head, and observed HTTP 200 only after a second click. Screen-reader audio was not tested.

## Phase 0–7 history and RED/GREEN evidence

Phase 1 and 2 RED results describe intentional requirement failures. The focused case counts overlap with their corresponding full suites.

| Phase | Work and recorded local result | Commit or baseline |
| --- | --- | --- |
| 0 | Verified isolated PostgreSQL 16, generated Prisma and applied all three existing migrations. Baseline 10 unit, 170 API, 6 database, 91 UI and 35 browser tests passed, for 312 total. | `0332319` |
| 1 | Added 26 API/UI requirement tests. RED had 17 API failures and 7 UI failures. The two existing terminal DTO cases passed, along with all 261 pre-existing API/UI cases. | `f60c744` |
| 2 | Estimator stub RED had 20 expected assertion failures and 5 passes. GREEN had 25 focused and 35 full unit passes. Type check and server build passed. | `bde96d7` |
| 3 | Dashboard and customer APIs brought all 19 original API requirements to GREEN. Added one completion/ETA integration case. Focused API reached 20, full API 190, unit 35 and database 6. Type check and server build passed. | `d48dbbc` |
| 4 | Unified dashboard, counter controls and responsive browser evidence. Full UI had 93 passes and 5 expected failures deferred to Phases 5–6. Chromium passed 35. | `8c1f665` |
| 5 | Customer wait panel and authoritative post-join read. All four F-10 UI cases passed. Full UI had 97 passes and one deferred visibility failure. Chromium passed 36 after adding the real customer journey. | `032119e` |
| 6 | Safe refresh, conflict recovery and keyboard focus. The unchanged visibility-return requirement passed. Final runs reported 108 UI and 38 browser passes. | `4ef2b6c` |
| 7 | Full regression from the committed archive. All 377 automated tests and 15 mapped integration scenarios passed. No separate commit was needed. | `4ef2b6c6d2614f3cdb22a5e2af3ac47c4c4721e1` |

## Final local regression

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Server unit | 35 | 0 | 0 |
| PostgreSQL API | 190 | 0 | 0 |
| Database migration and integrity | 6 | 0 | 0 |
| Client UI | 108 | 0 | 0 |
| Playwright | 38 | 0 | 0 |
| **Total automated tests** | **377** | **0** | **0** |

**Integration scenarios — 15/15 passed.** These are mappings to executed tests and do not add to the automated total. Prisma validation, TypeScript checking, server and client production builds, and worktree and implementation-range whitespace checks all passed.

The regression run preserved Sprint 1 authentication and role checks, party-size routing, immutable numbering, duplicate prevention and persistence. It exercised Lab 6 WAITING-only public counts and Lab 7 shared assignment, independent R/S operation and actual-actor handoff. Issue #18 cancellation validation, rollback and no-show boundaries at 299,999, 300,000 and 300,001 ms passed. Issue #19 counter linkage, persistence, per-queue and per-counter constraints, concurrent calls and audit rollback passed. See `07-regression/traceability.tsv` for the complete scenario-to-test mapping and `07-regression/migration-preservation.json` for the database preservation result.

## Reproducible verification

The recorded run used Node 24.14.0, npm 11.9.0, PostgreSQL 16.15 and Playwright Chromium. The verification script requires installed client/server dependencies, a generated Prisma client, Chromium and the PostgreSQL 16 CLI. It archives the tested SHA and provisions a fresh loopback-only PostgreSQL cluster with separate API and browser databases and synthetic accounts. It checks the three existing migration records and stops the cluster on exit.

From the repository root, use the Phase 8 replay wrapper to verify the implementation SHA while the documentation changes are present.

```bash
bash "$HOME/CPE334-evidence/issue20/08-documentation/verify-implementation.sh" \
  "$(mktemp -d /tmp/cpe334-issue20-regression-review.XXXXXX)"
```

The original Phase 7 command log and script are `07-regression/commands.txt` and `07-regression/verify.sh`. The script runs `npm --prefix server run test:unit`, `test:api`, `test:database`, `typecheck` and `build`, along with `npm --prefix client run test:ui`, `test:e2e` and `build`. It also runs `prisma validate --schema=server/prisma/schema.prisma` with the isolated database URL and checks whitespace against the working tree and the full implementation range.

## Evidence index

Evidence paths are relative to `$HOME/CPE334-evidence/issue20/`. The evidence is local. This repository report records results and references without bundling raw logs, credentials, database files or images.

| Phase | Available evidence |
| --- | --- |
| 0 · `00-baseline/` | `results.tsv`, `api.log`, `playwright.log`, `git-before.txt`, `git-after.txt`, `migration-preservation.json` |
| 1 · `01-red-tests/` | `api-focused.log`, `ui-focused.log`, `api-full.log`, `ui-full.log`, `results.tsv` |
| 2 · `02-eta/` | `estimate.red.ts`, `red.log`, `green-estimator.log`, `unit.log`, `results.tsv` |
| 3 · `03-api/` | `api-focused.log`, `api-full.log`, `database.log`, `migration-preservation.json`, `results.tsv` |
| 4 · `04-dashboard/` | `ui-focused.log`, `playwright.log`, `regression-changes.txt`, `results.tsv`, `screenshots/dashboard-fifo-320.png`, `screenshots/dashboard-fifo-1280.png` |
| 5 · `05-customer/` | `ui-focused.log`, `playwright.log`, `traceability.txt`, `results.tsv`, `screenshots/customer-waiting-320.png`, `screenshots/customer-waiting-1280.png` |
| 6 · `06-refresh/` | `ui-full.log`, `playwright.log`, `conflict-recovery.json`, `layout-accessibility.json`, `screenshots/refresh-keyboard-dialog.png`, `results.tsv` |
| 7 · `07-regression/` | `commands.txt`, `results.tsv`, `unit.log`, `api-full.log`, `database.log`, `ui-full.log`, `playwright.log`, `prisma-validation.log`, `server-typecheck.log`, `server-build.log`, `client-build.log`, `traceability.tsv`, `database-preflight.txt`, `browser-db-check.log`, `migration-preservation.json`, `readiness.txt` |
| 8 · `08-documentation/` | `evidence-index.tsv`, `documentation-checks.log`, `verify-implementation.sh` |

The screenshot references above are available automated Chromium captures. Independently supplied manual screenshots were outside this documentation review.

## Release readiness

The local regression gate passed at the tested implementation SHA. Remote GitHub CI, production deployment and production smoke testing remain unverified. Screen-reader audio was not tested in Phase 6 or Phase 7. Teammate review and PR approval remain pending. Final integration and release belong to Issue #21.
