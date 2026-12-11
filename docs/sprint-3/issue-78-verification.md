# Issue #78 — Manager activity log implementation and verification

11 December 2026, Asia/Bangkok. Branch `feature/27`, based on merged Manager implementation `71485ffacfb27a8b5d0a3c2f78d98aface805753`. This record describes the uncommitted working tree. No commit, push, PR, CI run or production deployment was performed. The [source manifest](../../artifacts/evidence/issue78/candidate.json) records implementation/test file hashes.

## Implemented behavior

- Add `GET /api/v1/manager/activity`, protected by the existing session and MANAGER namespace gates. Customers, Operators and anonymous/expired/revoked/inactive/deleted sessions cannot read the log. There is no log create/update/delete endpoint.
- Reuse #77's transactional account-change recording and `AccountActivity` schema. Account creation, profile edits, activation, deactivation and soft deletion each have one event per effective Manager change. Initial Operator assignments are included in creation snapshots. Failed, rolled-back, no-op, bootstrap and own-profile operations do not gain successful Manager-target records.
- Read immutable event-time Manager/target identity labels and safe before/after values, preserving history after account renaming, email edits and soft deletion. Explicit output allowlists strip unexpected JSON properties; malformed snapshot shapes fail safely without exposing arbitrary payloads. Passwords, hashes and session tokens are excluded.
- Filter by acting Manager UUID, target account UUID, action and paired inclusive Bangkok calendar dates. Omitted dates mean all activity; real dates are limited to 2000–2099, no future dates, at most 366 days. UTC bounds are half-open. Unknown well-formed UUIDs yield empty results; malformed/unknown/repeated query fields fail validation.
- Use a read-only repeatable-read transaction, deterministic `occurred_at DESC, id DESC` ordering and server-side keyset pagination. Default 25/max 100; cursor validation binds Manager, kind and normalized filters and preserves PostgreSQL microseconds. Reads never create, mark, mutate or delete events. Pages are live, not frozen exports; Refresh latest returns to page one.
- Add `/manager/activity`, links from Accounts and the account menu, and target-filtered links on account rows including deleted rows. All Managers/My actions/Specific Manager, target/action/date filters, readable expandable changes, R/S assignment labels, pagination and loading/empty/error/retry states use the existing visual system. Late filter/auth responses are discarded, and private data clears after access loss.

No migration, dependency, credential, queue algorithm or existing audit-writer change is needed. Existing color/typography tokens and shared CSS rules remain unchanged. The new CSS rules are scoped to activity details; Customer/Operator menu behavior is preserved.

## Acceptance mapping

| Criterion | Implementation and actual verification |
| --- | --- |
| S3-F19-AC-01 | Existing #77 writer reused; new API test performs the complete five-action account lifecycle and checks exactly five events, with no-op/stale/self-profile exclusions. Existing Manager assignment/audit tests also pass. |
| S3-F19-AC-02 | Audit insertion fault injection rejects the account change and leaves its status/version/session effects rolled back; existing #77 tests verify create/update/delete/revocation rollback. |
| S3-F19-AC-03 | Exact API field assertions, event-time identity checks after renaming/deletion, unexpected credential-key stripping and malformed-snapshot safe error. Browser confirms historical names and readable initial R/S assignments. |
| S3-F19-AC-04 | API role/session matrix and unsupported POST/PATCH/DELETE tests; response/no-store and unchanged stored-row assertions; UI and browser direct Customer denial. |
| S3-F19-AC-05 | Combined actor/target/action queries, uppercase UUID normalization, empty unknown IDs, Bangkok midnight microsecond boundaries, date/limit/query negatives, tied 27-row traversal and invalid/filter/actor/kind-bound cursor tests. |
| S3-F19-AC-06 | Separate real API child processes read identical persisted events before/after process restart; fresh client and browser reload/login preserve history. UI/browser cover filters/pages, loading/empty/errors/retry, delayed replies, logout and six widths. |

New tests: [API and process restart](../../server/tests/api/sprint3-activity.test.ts), [UI interactions](../../client/tests/ui/sprint3-activity.test.tsx), [real browser workflows](../../client/tests/e2e/sprint3-activity.spec.ts). New reader modules: [filters](../../server/src/manager/activity-filters.ts), [read service](../../server/src/manager/activity.ts), [React page](../../client/src/ManagerActivity.tsx). Existing #77 audit writing remains in [Manager service](../../server/src/manager/service.ts).

## Executed local checks

| Check | Result |
| --- | --- |
| Server unit suite | 35 passed |
| Complete API suite | 292 passed, including 10 activity cases and an actual API-process restart |
| Database/migration suite | 8 passed; no new migration introduced |
| Complete UI suite | 159 passed, including seven activity cases |
| Complete Chromium suite | 49 passed, including two activity workflows |
| Server typecheck and production build | Passed |
| Client TypeScript and production build | Passed |
| Diff whitespace / changed Markdown link checks | Passed |

Total: **543 passing tests**, no failures or skips in the final runs. Local PostgreSQL 17 test databases used the guarded `_test` suffix; API/browser runs used separate databases on a temporary instance. No development/production database was altered.

Commands: package `test:unit`, `test:api`, `test:database`, client `test:ui -- --maxWorkers=1`, full client `playwright test --output=<temporary evidence directory>`, server `typecheck`, and both production `build` commands. Browser API/web ports were 3048/5148. Test-database, demo-password and rate-limiter environment values were synthetic. Raw final output: [API](../../artifacts/evidence/issue78/api.log), [UI](../../artifacts/evidence/issue78/ui.log), [browser](../../artifacts/evidence/issue78/browser.log), [database](../../artifacts/evidence/issue78/database.log).

Intermediate UI assertions were corrected to distinguish identity text from duplicated values in the expandable snapshot and to focus the correct menu item before testing keyboard navigation. Final suites passed without weakening the identity, privacy or authorization assertions. Existing suites regenerated historical screenshots; those unrelated generated artifacts were restored and only #78 evidence is retained.

## Visual review and remaining gates

The activity workflow checked 320/360/768/1024/1280/1440 px layouts, no page horizontal overflow and principal controls at least 44 px high. [Mobile](../../artifacts/evidence/issue78/screenshots/activity-mobile.png) and [desktop](../../artifacts/evidence/issue78/screenshots/activity-desktop.png) captures were inspected. Existing typography/visual-system and queue/signup/profile/history/Manager workflows passed in the same full browser run.

Independent manual UAT, assistive-technology review, final load/performance measurement, hosted release/recovery and deployment remain pending. Local automated checks are not human acceptance or production proof. Production setup still requires the already documented migration 0006 and a provisioned Manager; this issue adds no migration or credential provisioning step.
