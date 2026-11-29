# Sprint 2 release verification

**Local branch verification, not a deployed or human-accepted release.** Named phase evidence lives under `artifacts/evidence/issue21/`. Final local verification passed at `2483285ae20a3c922b76900a20251c4fca4bccd9`; pending human/cloud work is not passed.

The integrated application implements F01–F10, with persisted shared A/B assignments to R/S, party1–4 at R and5–8 at S, one combined CALLED/SERVING slot per queue and dedicated counter, immutable numbering, transactional actual-actor audit, historical terminal linkage, owner/staff cancellation, inclusive300000ms manual no-show, unified dashboard and private server-side position/ETA. Public projection retains four scalars plus exact allowlisted activeEntries. No Sprint3 domain features are included.

## Environment and migrations

Local Node24.14/npm11.9/PostgreSQL17/Chromium/Docker29.9.3; CI targets Node22/PostgreSQL16. Lockfiles retained; Docker builds install via npm ci. Test setup creates a fresh loopback-only cluster and separate disposable API/browser databases with random synthetic account credentials, and stops its cluster on exit. It never resets operational data. Source is archived at the tested commit so historical screenshots are not overwritten. Migration tests use their own uniquely named databases with explicit `_test` guard.

Migrations:0001_foundation (users/sessions/queues/assignments/entries/events and active-customer/queue uniqueness);0002_immutable_queue_sequence (number identity trigger);0003_service_counters (transactional dedicated backfill, composite FK, state CHECK and counter unique index). Populated migration snapshots/digests, seed twice, invalid legacy rollback, real lock races, actual API process restart and separate PostgreSQL process restart passed in phase3. Before/after digest evidence is not a sensitive row export or production migration rehearsal.

## Reproduction

With installed matching client/server dependencies, generated Prisma client, Chromium, PostgreSQL CLI/CREATEDB and Docker running:

```bash
bash -n scripts/verify-sprint2.sh
bash scripts/verify-sprint2.sh "$PWD"
```

Set `VERIFY_SHA` for a specific commit and optional `ISSUE21_PG_PORT`, `E2E_API_PORT`, `E2E_WEB_PORT` for free local ports. Script defaults55492/3463/5493. It archives that commit and logs each exact command/exit independently, including all suites, Prisma/types/builds and three Docker packages. Any nonzero check fails the aggregate. It requires no production secrets and publishes no images. It does not create a merge candidate or certify cloud safety.

## Actual staged execution

| Phase / version | Actual outcome | Evidence |
| --- | --- | --- |
| 0 c26122f |35unit,190API,6DB,107UI+1failure,38browser; unchanged UI repeat108passes | phase0 logs/report; failure retained |
| 2 33c61a7 |35unit/190API passed,0failed/skipped | phase2/report.json |
| 3 base2610c07 plus test changes, commit eeb310b |192API/6DB passed,0failed/skipped; typecheck; populated preservation and real PostgreSQL restart matched | phase3/report.json and before/after digests |
| 4 eeb310b |107UI passed/1failed,38Chromium passed,0skipped; six widths and real screenshots | phase4/report.json/screenshots |
| 5 RED92a60a9, fix0cbddf0 |1expected regression failure; then5focused/109UI passed and production build | phase5/report.json/logs |
| 6 package source0cbddf0 plus workflow/docs changes, commit8ba712b |3Docker builds, YAML parse, temporary containers health/proxy/public/Prisma passed after startup retry | phase6/report.json/logs |
| 7 `2483285ae20a3c922b76900a20251c4fca4bccd9` |35unit+192API+6DB+109UI+38Chromium = **380passed,0failed,0skipped**; Prisma/types/builds/three Docker packages all passed | [Phase7 report](../../artifacts/evidence/issue21/phase7/report.json), logs/results/screenshots |

Repeated tests are not added to distinct totals. API coverage includes authenticated/foreign/role/assignment/expiry/revocation, routing/type/FIFO/numbering, lifecycle/threshold/rollback/concurrency, snapshot dashboard/ETA and exact public privacy assertions. Unit arithmetic and real PostgreSQL fixtures are complementary; source-linked matrix scopes every acceptance claim. API restart is different from database restart, both distinct from CloudSQL redeploy.

Browser evidence covers maintained customer lifecycle, shared A/B handoff, independent R/S, cancellation/no-show/ETA, stale-head409 recovery, private/public views and source-driven six-width layouts. UI tests cover visible-only polling/visibility-return, single-flight stale-response suppression, no mutation replay, pending gates and auth/scope recovery. Keyboard/dialog focus,44px dashboard controls and reduced motion were automated; human screen-reader audio, independent teammate acceptance and exhaustive manual device coverage remain unexecuted.

B1 was a stale eligibility render across snapshot replacement: old clock lived in state until an effect. Deterministic RED captures every render, then the fix derives current server time during render and uses timer state only for rerendering. Existing assertions retained. G1/G2 gained distinct-session and controlled-lock tests without weakening contracts. No other production redesign occurred.

## Release decision

Updated CI has not run remotely because no push is authorized. Old c26122f green CI is historical. No actual main merge candidate was created/tested, no new tag published, no GCP deployed SHA/backup/recovery/writer-exclusion evidence, and no teammate approval was invented. The [runbook](deployment-runbook.md) blocks migration with incompatible old writers; reviewed manual CD is a gate, not proof. [Readiness](release-readiness.md) and [Deliverable2 preparation](deliverable-2-preparation.md) enumerate missing evidence and planned Sprint3 obligations. Issue21 remains unreleased until those external gates are satisfied.

Final exact-command ledger: [results.tsv](../../artifacts/evidence/issue21/phase7/results.tsv). All14 commands exited0. Cluster shutdown was captured. Final evidence/documentation-only commits after `2483285ae20a3c922b76900a20251c4fca4bccd9` do not change production/test/workflow code; the tested source remains that exact archived commit. Full human/candidate/production gates remain open.

## Rejoin E2E release regression

The release-candidate S2-TEST-26 helper raced an existing historical navigation link against a pending join. The unchanged test reproduced9passes/1failure over10runs; a controlled post-NO_SHOW diagnostic showed the new page reading the prior terminal before commit while a later independent read returned the new WAITING entry. The correction waits for HTTP201 and the newly returned number/WAITING before navigating; production code, timeouts, polling and retries are unchanged. Additional assertions preserve all four rejoin identities, terminal states, counter history and latest/audit linkage.

At `cc7dad6`, targeted verification passed1/1, repetition10/10 and the unchanged full browser suite38/38. Full unit35/API192/database6/UI109/browser38 =380distinct passes,0failures/skips; backend typecheck and both production builds passed under Node22/PostgreSQL16/UTC. Repeats are separate executions, not extra tests. [Defect verification and limitations](../../artifacts/evidence/issue21/rejoin-regression/phase4/verification-summary.txt), [actual results](../../artifacts/evidence/issue21/rejoin-regression/phase4/report.json) and [proposed PR description](../../artifacts/evidence/issue21/rejoin-regression/phase4/pr-description.txt) are retained. New GitHub CI and review remain pending; nothing was pushed or deployed.
