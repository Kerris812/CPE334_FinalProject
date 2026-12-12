# Sprint 3 revised scope and implementation plan

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Objective and scope change

Deliver Customer signup, own profile/password, private Customer history, Manager account management and a transactional Manager activity log as additive extensions to the implemented Sprint 1/2 application. Preserve the existing queue workflow, API foundation and visual system. This plan records verification and outstanding work. Production release requires separate approval.

The user's 10 December request is the scope authority for this revision. [Source reconciliation](specification.md#1-change-authority-and-source-reconciliation) distinguishes title labels Issue 14–18 from actual GitHub #23/#24/#25/#77/#78. Former F-11–F-14 and their prior scheduling/acceptance/test register are deferred for this sprint; recover the old package from Git when considering that future work. Do not combine their old estimates with this plan or silently assume #25 remains the release issue: its current body is Customer history.

GitHub #22 still requests advanced queue features. The team must record the scope replacement and any course/TA acceptance before claiming final course scope completion. This task does not modify that issue, close anything or rewrite Sprint 1/2 history. No course approval is inferred from the user's local-document request.

## Baseline and protected boundaries

- Restoration branch `docs/sprint-3-contracts`, source HEAD `22e19cd70b648b646aab809cdeaa7f89f63d2a2a`; initially clean. Only Sprint 3 docs differ from integrated Sprint 2 `5216fa157ff9f23265d05ea65697765b46890f56`.
- Application inventory: React 19/TypeScript/Vite → Express 5/Prisma 6 → PostgreSQL; existing Argon2id sessions/roles/isActive, queue history timestamps, original A/B assignments and shared UI.
- Keep F-01–F-10, two dedicated counters, original lock protocols and public exact allowlists. Account code uses existing user-row lock compatibility without adding queue locks or altering FIFO/ETA/lifecycle algorithms.
- Login/session integration may add deleted-user checks and atomic session insertion; current login DTO/cookie/expiry and valid seeded credentials remain. Avoid claiming no shared authentication change will ever be needed.
- UI uses existing tokens/components/typography and narrow scoped layouts. No redesign or new CSS framework.
- Issue #23 is implemented and verified locally. The [candidate report](issue-23-verification.md) records its test evidence and pending acceptance and release work.

## Feature packages and sequencing

| Order | Actual issue | Package / key deliverables | Dependencies | Estimated person-hours |
| --- | --- | --- | --- | ---: |
| 0 | All five | Review contracts, reconcile #22, agree account validation/security/audit semantics and baseline | Current implementation inspection; independent teammate review | 3–4 |
| 1 | #77 + #78 | Shared additive schema, Manager provisioning, account versions, deleted checks, account audit transaction helper and session security protocol | Reviewed contracts; populated migration fixtures | 5–7 |
| 2 | #23 | Public signup API/UI, distributed limiter, concurrent uniqueness and new-customer journey | Shared account validation and limiter migration | 4–6 |
| 3 | #24 | Own profile, header synchronization, password change, all-session revocation and login races | Account version/session protocol; explicit three-role routing | 4–6 |
| 4 | #25 | Owner terminal-history query/date/cursor and independent UI | Existing terminal data; shared query/cursor validation | 3–5 |
| 5 | #77 + #78 | Manager CRUD/search/filter/paging/confirmations, atomic activity and read-only log UI | Shared schema/auth/audit; do not release unaudited Manager writes | 8–12 |
| 6 | All five / baseline | Full regression, style/accessibility/UAT, load, build/CI, migration/recovery rehearsal and final evidence | Integrated candidate | 8–12 |

Planning total **35–52 person-hours**, plus **4–6 hours contingency**. This is an estimate, not measured work or a completion promise. Signup/profile/history can be developed as separate slices after their common data contracts; coordinate shared schema/auth/routing edits with one integration owner. No ownership, assignee or teammate availability is invented here.

Recommended integration sequence: contracts → shared migration/security/audit foundation → tested signup/profile/history slices → Manager commands with audit together → Manager list/activity UI → full candidate verification. #77's “Issue 5” dependency is #78. No production Manager account mutation may ship without transactional activity coverage.

### Issue #23 migration sequencing

The original package order put the broader #77/#78 foundation first. The approved signup implementation applied the minimum signup foundation in migration 0004 before that package. It adds accountVersion default zero, nullable deletedAt with account-state checks, and database rate buckets with a composite key and expiry index. Existing lowercase unique email and migrations 0001–0003 are preserved. Fresh and populated migration, repeat seed, local restart and local artifact replacement passed. [Migration](../../server/prisma/migrations/0004_customer_signup_foundation/migration.sql) · [Verification](issue-23-verification.md#implementation-and-migration-sequence)

The remaining #77/#78 schema, audit and security work stays in the respective packages. Coordinate follow-on migrations and release sequencing with the team, including compatibility of writers at cutover and backup/recovery. Teammate review, independent UAT, #22 scope reconciliation and any required course/TA approval remain pending.

### Issue #24 migration sequencing

Migration 0005 adds the MANAGER enum value and Issue #24 supplies Manager self-service routing and session enforcement. Controlled Manager provisioning and management stay with #77. Transactional account activity stays with #78. Apply both additive migrations before launching the updated API. [Issue #24 verification](issue-24-verification.md)

## Dates and capacity gate

Historical final target is **13 December 2026**. This revision is dated **10 December**, leaving three calendar days and no verified team capacity. The old 10 December feature-finish/11 December freeze dates are obsolete assumptions, not a feasible commitment for the added scope. Confirm remaining hours/availability and scope/course reconciliation immediately; if the estimate does not fit, revise milestone or scope explicitly rather than weakening security, migration or regression gates.

Proposed checkpoints, contingent on real capacity: 10 December contract review/shared foundation; 11–12 December complete tested vertical slices and integrate continuously; 13 December final corrections/verification/submission only if gates pass. These are risk-bearing targets, not evidence or guaranteed delivery. Do not reserve all verification for the final day or assert that documentation constitutes working Sprint 3 progress.

## Integration and release gates

1. Independent review of contracts and recorded handling of #22/previous roadmap; no invented TA approval.
2. Actual additive migrations and populated-data comparisons; old migrations immutable; seed/Manager command idempotent and non-destructive.
3. Feature tests and all 40 acceptance criteria mapped to real implementation/evidence; 46 planned test designs implemented as needed without mirror-only tests or weakened baseline assertions.
4. Existing unit/API/database/UI/E2E, typecheck and builds pass on the exact candidate; preserve separate counts and blocked/failed/skipped disposition.
5. Verify session/password/login races, active-Customer management versus join, audit rollback, private DTOs, new role boundaries and public shape preservation with real PostgreSQL.
6. Before/after existing-page style/typography evidence; six-width new-page checks, keyboard/contrast and independent UAT defect/retest record.
7. Measure original NFR-08 (p95≤800 ms join/read/call, 20 concurrent users, 1,000 historical entries) on a documented environment with account/history load; record new-route latency and bounded queries separately.
8. Identify release SHA, images/migrations, backups/recovery, CI and human review. Deployment is separate from this documentation request and requires its own existing authorization/approval process.

## Deployment compatibility planning

Later implementation must exclude incompatible old writers at cutover: an old binary does not know deletedAt/MANAGER/account versions or audit requirements and could create stale sessions or render Managers incorrectly. Coordinate enum migration transaction boundaries with PostgreSQL enum usage rules, release matching client/server, validate backups and test restoration on disposable data. No traffic rollback is assumed to undo enum/schema/account/session changes. Existing schema/records must not be reset to make deployment pass. Do not expose setup or limiter secrets in logs or evidence.

## Completion definition

The revised sprint is complete only when the five issue scopes, retained foundation, 40 acceptance criteria, 46 test-design obligations, independent review and required release/submission evidence are actually satisfied or explicitly dispositioned with reviewer approval. Deferred F-11–F-14 are not counted as delivered. Issues #23, #24 and #25 are locally verified and await independent acceptance. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending. Integrated and hosted release gates remain pending.
