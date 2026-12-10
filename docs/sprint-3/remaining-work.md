# Sprint 3 remaining work and review record

**Revision 0.3 — 10 December 2026, Asia/Bangkok. Requested scope revision; pending teammate review. Product implementation PLANNED; executable tests NOT CREATED / NOT RUN; acceptance NOT ACCEPTED.**

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Current status

This is a documentation-only scope revision requested on 10 December 2026. Local HEAD `22e19cd70b648b646aab809cdeaa7f89f63d2a2a` contains the implemented Sprint 2 application plus old Sprint 3 contracts. All five new issues are OPEN; none of their features is implemented at that inspected source. After this revision, product implementation remains PLANNED, executable tests NOT CREATED, execution NOT RUN, evidence NOT AVAILABLE and acceptance NOT ACCEPTED.

Only the eight existing `docs/sprint-3/*.md` files are revised. Sprint 1/2 documents, application code, migration history, test source, UI tokens/styles, README, workflows and remote GitHub issues are not changed. Documentation consistency checks do not constitute passing product tests or teammate/course approval.

## Source and issue corrections

| Requested label | Actual issue | Current remaining scope |
| --- | --- | --- |
| Issue 14 | [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | Customer signup |
| Issue 15 | [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | Own profile/password |
| Issue 16 | [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | Private Customer history |
| Issue 17 | [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | Manager role and account management |
| Issue 18 | [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | Manager activity |

The former links assigning priority/availability to #23, reports/notifications to #24 and final release to #25 are obsolete because the live issue bodies now describe account features. #77's copied “Issue 5” means #78. #22 still describes the former four-feature sprint and needs team/course reconciliation. Do not silently mark FR-18–21/BR-22–25 delivered; F-11–F-14, 41 old criteria and 55 old test designs are deferred/superseded for this sprint. Their original package remains in Git at the inspected HEAD.

## Implementation backlog

| Package | Required concrete work | Planned tests | Exit evidence still needed |
| --- | --- | --- | --- |
| Shared data/security | Add MANAGER/deletedAt/accountVersion/AccountActivity/rate buckets with additive migrations; input/cursor/date helpers; active/deleted checks; atomic login issuance; safe Manager bootstrap | S3-ACC-TEST-05/10/13/23/27/31/44 | Fresh+populated DB migration, no resets, real races/rollback, unchanged original sessions/assignments |
| F-15/#23 | Public/register route survives session restore; strict signup/customer-only API; distributed throttling; existing-styled form and success-to-login | S3-ACC-TEST-01–07 | API/UI/E2E, concurrent email uniqueness, rate limiter failure and new Customer journey |
| F-16/#24 | Own profile, optimistic name edits/header refresh, current-password verification, Argon2id update/all-session revoke, separate limiter | S3-ACC-TEST-08–15 | Role/ownership, password/session/login races, no operational record changes, accessible secret-clearing forms |
| F-17/#25 | Terminal owner query/exact DTO, legacy nulls, Bangkok filters, precise cursor pages, independent history UI | S3-ACC-TEST-16–22 | Private/read-only/date/tie/microsecond/cursor/restart and delayed-response UI results |
| F-18/#77 | Manager setup/routes/role matrix, create/edit/status/delete, Customer active-entry lock guard, assignments on creation, search/filter/paging UI | S3-ACC-TEST-23–34 | Backend authorization, no Manager inheritance/targeting, session revoke, history preservation, concurrent join and Operator handoff |
| F-19/#78 | Atomic Manager-change activity, safe immutable identity snapshots, private filters/pages and read-only UI | S3-ACC-TEST-35–40 | One event per effective change, rollback faults, no secrets, no-op/failed/self-change exclusion, persistence |
| Shared gates | Full foundation regression, privacy, additive migration, style/accessibility/UAT, performance/build/CI/release | S3-ACC-TEST-41–46 | Exact candidate SHA/commands/counts/artifacts, independent review and release disposition |

[Acceptance register](acceptance-coverage.md) maps all 40 criteria to 46 planned designs, and [STS](tests.md) provides preconditions/actions/results and proposed test paths. Those paths do not exist merely because they are planned here. As work completes, add actual paths, source/test SHA, result/evidence and reviewer disposition for every criterion; leave unexecuted items NOT RUN rather than guessing.

## Review decisions recorded by this contract

- Separate Manager role; only Customer/Operator targets, no Manager administration or role conversion. Initial bootstrap is controlled, no default credentials.
- Customer signup activates immediately, public role/status claims rejected. Email ownership verification/recovery is excluded; email remains reserved after deletion.
- Own profile edits display name only; email/role read-only. New passwords use a new-setting minimum without invalidating legacy passwords at login.
- Password change, Manager email edit and deactivate/delete revoke all sessions. Reactivation requires fresh sign-in. Login races recheck locked credentials/state.
- Soft delete preserves all FK-linked entries/events/assignments. Active Customers cannot be deactivated/deleted; no queue cancellation or counter release in account paths.
- Already authorized in-flight baseline queue work may finish; future auth checks see revoked sessions. Operator deactivation never erases actor history or prevents another assigned Operator from completing handoff.
- Name/email/status changes use explicit expectedVersion; account mutation and safe audit commit together. Failure/no-op/self-service changes produce no successful Manager-target event.
- Terminal history uses joinedAt/id order and status-specific outcome date filtering; legacy null outcome dates are explicit. Live cursor pagination is not a frozen export.
- Reuse existing UI tokens/components/layout conventions; new manual history/account/log reads do not alter existing ten-second queue polling or claim they poll.

These are concrete implementation contracts proposed for teammate review, not evidence of independent acceptance. User authorization to revise scope does not imply instructor approval of departing from #22.

## Remaining external decisions and risks

1. Team/course reviewer must reconcile the five-feature replacement with #22 and original roadmap. No issue mutation is performed here.
2. Confirm capacity against the historical 13 December deadline and [35–52 person-hour estimate](sprint-plan.md). No assignees or availability verified. Replan explicitly if capacity is insufficient.
3. During implementation, choose a compatible migration/app release sequence, PostgreSQL enum handling and validated backup/recovery; exclude every old incompatible writer. No physical deletion/reset or schema rollback assumption.
4. Configure trusted proxy/IP handling and protected limiter-key secret; verify multi-instance throttling. Do not use arbitrary client-forwarded headers or per-process counters as distributed proof.
5. Capture real populated-DB races, stable timestamp precision, rollback, UI comparisons, manual UAT, original NFR-08 load and final CI/deployment evidence. No historical result can substitute for these runs.

## Documentation verification record

Review covers actual GitHub issue number/title/body mapping, inspected local version, replacement/deferred scope, explicit three-role routing, private endpoint gates, account/session/audit transaction rules, no queue algorithm/schema changes, UI style reuse, additive migrations, 40 criteria/46 test designs and full baseline FR/BR/NFR/XR inventory traceability.

Local documentation checks passed: 314 relative links/anchors, 40 unique criteria mapped to 46 unique planned test designs, all 75 baseline FR/BR/NFR/XR identifiers, the five actual issue mappings, exactly eight changed paths under `docs/sprint-3/`, and `git diff --check`. These are documentation checks, not product test passes. No feature test, load test, browser session, migration, CI run or deployment is part of this documentation revision.

## Next implementation entry point

Obtain substantive teammate review of these concrete contracts, reconcile course scope, then implement shared data/security/audit helpers and tested vertical slices in the order in [sprint plan](sprint-plan.md). #77 and #78 must ship together for Manager writes. Completion requires observable acceptance results and preserved foundation/style on the final integrated candidate.
