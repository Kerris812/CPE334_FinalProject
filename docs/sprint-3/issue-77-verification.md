# Issue #77 — Manager role and account management verification

11 December 2026, Asia/Bangkok. Branch `feature/26-manager-role`, based on `c3abff5` (the integrated signup/profile/history implementation). These results describe the uncommitted working-tree implementation; no commit, push, PR, CI run, production migration or deployment was performed. The [source manifest](../../artifacts/evidence/issue77/candidate.json) records the implementation/test file hashes.

## Implemented behavior

- Reuse the already implemented MANAGER enum, accountVersion, deletedAt, Argon2id validation and locked session issuance. Add a protected Manager namespace and `/manager/users` as the Manager home; My Profile remains available. Customer/Operator routes keep their existing behavior.
- Create/read/update/activate/deactivate/soft-delete Customer and Operator accounts, excluding Manager targets and role conversions. Email changes, deactivation and deletion atomically revoke every target session. Reactivation requires a new login.
- Add literal case-insensitive name/email search, role/status filters and server-side keyset pagination. Preserve PostgreSQL microseconds/UUID ordering and bind cursors to the Manager and normalized filters. Default lists exclude deleted accounts; the explicit Deleted filter returns read-only rows.
- Create Operators with explicit nonempty R/S assignments. `GET /manager/queues` provides the existing R/S IDs/codes/names for the create form; it is Manager-only and does not grant queue-operation access or queue administration.
- Reject Customer deactivation/deletion while WAITING/CALLED/SERVING, serializing against the existing join customer-row lock. Preserve queue entries, numbers, counters, assignments and lifecycle events. Another assigned Operator can finish service after an Operator loses access.
- Add controlled idempotent `account:create-manager` setup through ignored environment values. No public Manager creation, ordinary-seed credential reset, Manager-on-Manager administration or default password.
- Add migration `0006_manager_account_activity`: safe immutable account-change snapshots, actor/target foreign keys and indexes. Each effective Manager change and its audit record commit or roll back together; no-op/failed/self-profile actions do not create successful Manager-target events. This is necessary integration for #77's dependency on #78. The activity-list API/UI is still separate #78 work.
- Reuse the current shared components, tokens, typography, header menu and dialog styling. Existing queue/service algorithms, shared CSS rules, color tokens and typography definitions are unchanged. The root stylesheet only imports the new scoped Manager stylesheet.

## Local verification

All databases were isolated disposable PostgreSQL 17 databases ending in `_test`, on a temporary local instance. API regression and browser workflows used separate fresh databases. No development or production database was migrated. Recorded runner output is in [API log](../../artifacts/evidence/issue77/api.log), [database log](../../artifacts/evidence/issue77/database.log), [browser log](../../artifacts/evidence/issue77/browser.log), [UI log](../../artifacts/evidence/issue77/ui.log) and [client build log](../../artifacts/evidence/issue77/client-build.log).

| Check | Result |
| --- | --- |
| Server unit suite | 35 passed |
| Complete API suite | 282 passed, including 21 new Manager cases |
| Database/migration suite | 8 passed, including populated-data Manager migration/restart preservation |
| Complete UI suite | 152 passed, including seven new Manager cases |
| Complete Chromium E2E suite | 47 passed, including two new Manager workflows |
| Server typecheck and production build | Passed |
| Client TypeScript check and production build | Passed |
| Diff whitespace check | Passed |

Commands: `npm --prefix server run test:unit`, `npm --prefix server run test:api`, `npm --prefix server run test:database`, `npm --prefix client run test:ui -- --maxWorkers=1`, `npm --prefix client run test:e2e -- --output=<temporary evidence directory>`, `npm --prefix server run typecheck`, and both package `build` commands. Required test-database/demo-password/rate-limiter configuration used synthetic local values. Browser ports were 3047/5147. Tests require their normal PostgreSQL/Chromium prerequisites.

The original targeted run exposed a Prisma advisory-lock result type mismatch; the bootstrap now casts the void result to text. An initial full regression on the reused targeted-test database exposed queue-sequence pollution from the new fixtures. The fixtures now restore the original R/S sequences, and the recorded full API/browser regressions ran on fresh databases and passed. These intermediate failures were resolved, not ignored or hidden through weakened assertions. Existing browser suites regenerated historical evidence; those unrelated generated files were restored, and only #77 evidence is included here.

## Criterion coverage

| Criterion | Concrete verification |
| --- | --- |
| S3-F18-AC-01 | Controlled Manager bootstrap preserves an existing Manager and rejects conflicting Customer email; no public role creation |
| S3-F18-AC-02 | Direct API method/role matrix and frontend route checks; Manager denied customer/operator namespaces; Manager/missing/deleted target 404 |
| S3-F18-AC-03 | Strict creation fields, explicit valid R/S assignments, Operator login/scope, safe DTO and atomic audit |
| S3-F18-AC-04 | Name/email/version/no-op/max-version checks, session revocation and concurrent same-version one-winner behavior |
| S3-F18-AC-05 | Literal `%`/`_` handling, case-insensitive search, role/status filtering, tied/microsecond cursor traversal and filter/actor binding |
| S3-F18-AC-06 | Deactivate/reactivate tests, old-cookie/login denial and all three Customer active statuses |
| S3-F18-AC-07 | Soft deletion preserves entry/event/assignment FKs, rejects reactivation/email reuse, excludes normal list and revokes sessions |
| S3-F18-AC-08 | Real PostgreSQL lock-wait barriers test join-first and management-first deactivation/deletion; another Operator finishes handoff |
| S3-F18-AC-09 | UI tests and real browser create/edit/status/delete, cancel confirmation, duplicate-submit prevention, active-entry conflict, filters/pages and stale-response/access recovery |

Tests live in [Manager API tests](../../server/tests/api/sprint3-manager.test.ts), [migration test](../../server/tests/database/sprint3-manager-migration.test.ts), [Manager UI tests](../../client/tests/ui/sprint3-manager.test.tsx) and [browser tests](../../client/tests/e2e/sprint3-manager.spec.ts). Existing profile tests were updated only for the intended Manager landing/home link; their original profile/security assertions remain.

Audit fault injection verifies that failed insertion rolls back account creation, edits, version changes, session revocation and deletion. Actor/target identity and safe before/after snapshots remain unchanged after later account edits; credentials never enter the snapshots. This supplies storage/transaction evidence for S3-F19-AC-01–03, not acceptance of #78's read/filter/log UI criteria.

## UI evidence and boundaries

The new browser workflows checked six widths (320/360/768/1024/1280/1440), no page horizontal overflow and principal dialog controls at least 44 px high. Mobile and desktop captures were inspected: [mobile edit](../../artifacts/evidence/issue77/screenshots/manager-edit-mobile.png), [desktop edit](../../artifacts/evidence/issue77/screenshots/manager-edit-desktop.png), [deleted-account list](../../artifacts/evidence/issue77/screenshots/manager-deleted-desktop.png). The complete browser suite also passed existing visual-system, queue, board, handoff, signup, profile and history scenarios.

Independent manual UAT/assistive-technology review, final NFR-08 load measurement, container/hosted release verification, backup/restore and deployment remain pending. Local automated success is not independent acceptance or production proof. Existing original scope reconciliation with #22 remains a team/course responsibility.

## Local setup

Follow [README Manager provisioning](../../README.md#provisioning-a-manager): regenerate Prisma, apply migrations, set ignored MANAGER_EMAIL/MANAGER_DISPLAY_NAME/MANAGER_PASSWORD and run `npm --prefix server run account:create-manager`. No development account was created by this implementation task.
