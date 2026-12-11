# Sprint 3 remaining work and review record

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Current status

Issue #23 Customer signup is implemented. Its seven test designs and all eight configured regression checks passed locally on the Phase 4 working-tree candidate. User-confirmed manual UAT results are recorded in the verification report. Independent acceptance and production verification remain pending. Issue #24 self-service is implemented and locally verified. Customer and Operator manual UAT passed for the scenarios confirmed by the user. Issue #25 history and its contract-audit corrections are implemented and locally verified. Earlier Customer manual UAT results are recorded. Corrective-candidate manual retest, outstanding manual scenarios, independent acceptance and hosted verification remain pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending. [Issue #25 verification](issue-25-verification.md) [Issue #24 verification](issue-24-verification.md) [Issue #23 verification](issue-23-verification.md)

The original scope revision inspected `22e19cd70b648b646aab809cdeaa7f89f63d2a2a`. Signup was subsequently developed on base `3a004f43ed83bbca5146f56934a6e8df1826e27b`. Its local evidence identifies the tested working tree by manifest digest. [Candidate record](../../artifacts/evidence/issue23/phase4/candidate.txt)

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
| Shared data/security | Migration 0004 supplied accountVersion, nullable deletedAt and rate buckets for signup. Migration 0005 adds the MANAGER value. F16 adds active/deleted checks and atomic login issuance. F17 uses the existing history index and implements its date and cursor contracts. Migration 0006 and #77 add transactional AccountActivity storage, Manager bootstrap and protected account administration. | S3-ACC-TEST-05/10/13/23/27/31/44 | Signup fresh/populated DB and local restart passed. Future races, rollback, and integrated migration/cutover remain pending. |
| F-15/#23 | Implemented public registration, strict Customer-only API, distributed throttling, and success-to-login. | S3-ACC-TEST-01–07 | Passed locally. The approved password compatibility fix was implemented and locally verified under #24. User-confirmed manual UAT is recorded. Independent acceptance and production verification remain pending. [Evidence](issue-23-verification.md) |
| F-16/#24 | Own profile, optimistic name edits/header refresh, current-password verification, Argon2id update/all-session revoke, separate limiter | S3-ACC-TEST-08–15 | Local automated checks passed. Customer and Operator manual UAT results are recorded. Manager and multiple-session scenarios have automated evidence only. Independent acceptance, hosted verification and future Manager command races remain pending. [Manual UAT](issue-24-verification.md#manual-uat) |
| F-17/#25 | Terminal owner query/exact DTO, legacy nulls, Bangkok filters, precise cursor pages, independent history UI | S3-ACC-TEST-16–22 | Corrective automated, load and restart evidence is recorded. Independent acceptance, outstanding manual scenarios and hosted verification remain pending. [Evidence](issue-25-verification.md) |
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

## Original scope-document verification record

Review covers actual GitHub issue number/title/body mapping, inspected local version, replacement/deferred scope, explicit three-role routing, private endpoint gates, account/session/audit transaction rules, no queue algorithm/schema changes, UI style reuse, additive migrations, 40 criteria/46 test designs and full baseline FR/BR/NFR/XR inventory traceability.

Local documentation checks passed: 314 relative links/anchors, 40 unique criteria mapped to 46 unique planned test designs, all 75 baseline FR/BR/NFR/XR identifiers, the five actual issue mappings, exactly eight changed paths under `docs/sprint-3/`, and `git diff --check`. These are documentation checks, not product test passes. No feature test, load test, browser session, migration, CI run or deployment is part of this documentation revision.

## Next implementation entry point

For #23, disposition the review findings, obtain independent teammate review and UAT, and verify hosted ingress, shared secret configuration, performance and release cutover. Reconcile course scope with #22. Continue the remaining vertical slices in the [sprint plan](sprint-plan.md), using the [recorded signup migration sequence](sprint-plan.md#issue-23-migration-sequencing). #77 and #78 must ship together for Manager writes.
