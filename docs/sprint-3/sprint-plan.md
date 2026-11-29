# Sprint 3 engineering contracts and completion plan

> Current Phase 3 package: [acceptance coverage](acceptance-coverage.md), [requirements traceability](requirements-traceability.md), [remaining work and documentation review](remaining-work.md). Earlier phase statements below are historical records; all new product implementation and verification remain pending.

**Draft v0.1 — Phase 1 planning only — 29 November 2026, Asia/Bangkok. Pending teammate review and approval.**

Project: Nai Cha Restaurant Queue, CPE334 Software Engineering, Theme 9. Planning issue: [#22](https://github.com/Kerris812/CPE334_FinalProject/issues/22). Current branch: `docs/sprint-3-contracts`; intended integration branch: `sprint-3`. Final completion target: **13 December 2026**. Examination period: **1–11 December**.

No Sprint 3 production feature, migration, executable test or acceptance criterion is implemented or passed by this task. New work is **PLANNED / NOT RUN / NOT ACCEPTED**. Proposed decisions, dates and owners below are not approvals. Phase 2 contracts and Phase 3 traceability documents are not created in this phase.

## 1. Sprint objective and boundaries

Complete F-11–F-14 as small, coherent extensions to the existing modular application: configurable priority with FIFO by default, assigned-operator queue availability management, private PostgreSQL-derived service reports and persisted simulated notifications. Preserve F-01–F-10 and finish regression, security, performance, accessibility, reproducibility and safe deployment verification before the final report and demonstration.

Deliver a reviewed, identifiable final candidate integrating the existing application and all four approved Sprint 3 features. Aim to finish feature development by 10 December, freeze on 11 December and reserve 12–13 December for bounded corrections, final verification and submission. Do not schedule the main workflows for the last two days.

Excluded: extra queues/counters/service slots, exclusive operator ownership, new roles, table reservations, payments, automatic no-show, real SMS/email/push delivery, external analytics services and unrelated interface redesign. Charts are optional presentation only, not a substitute for correct report tables/metrics.

## 2. Inspected baseline and evidence limits

| Item | Observed state and interpretation |
| --- | --- |
| Local planning baseline | `5216fa157ff9f23265d05ea65697765b46890f56`, clean working tree at inspection, on `docs/sprint-3-contracts`. |
| Integration baseline | Public `sprint-3` pointed to that same SHA at inspection. PR [#73](https://github.com/Kerris812/CPE334_FinalProject/pull/73) merged Sprint 2 into `main` at this SHA, 29 November 2026, 11:49:48 UTC (18:49:48 Bangkok). This is integration evidence, not production or human UAT acceptance. |
| Later remote changes | Public `main` already pointed to `4e3a97978258561b7662666a9c6c2764c6413953`; `sprint-2` to `69271d468234531d5522872dcbe5f9fb95898fdc`. This plan inspects local `5216fa1`, not the uninspected newer main tree. The user must review relevant differences before choosing an implementation/release base. No fetch, merge or branch change was performed. |
| Genuine prior regression | [Rejoin regression report](../../artifacts/evidence/issue21/rejoin-regression/phase4/report.json) records exact tested source `cc7dad615f9320e4db2bf6857885898b7cfa7f09`: 35 unit, 192 API, 6 database, 109 UI and 38 E2E passes; 380 distinct tests, zero failures/skips. Targeted ten-repeat results are separate executions. These results are historical at that SHA, not a new run on `5216fa1` or Sprint 3. |
| Remote workflow observations | [CI run 46266599958](https://github.com/Kerris812/CPE334_FinalProject/actions/runs/46266599958) succeeded at later `4e3a979`, and [GCP authentication check 46266599983](https://github.com/Kerris812/CPE334_FinalProject/actions/runs/46266599983) succeeded at that SHA. Neither is deployment/persistence proof or test evidence for new Sprint 3 behavior. |
| Release acceptance | [Issue #21 verification](../sprint-2/release-verification.md) retains earlier local results and pending gates. No current serving revision, image digest, backup restore, deployment, independent UAT or teammate acceptance was verified here. Do not infer them from PR merge or successful authentication checks. |

### Sources of truth reviewed

| Source | Actual path and planning consequence |
| --- | --- |
| Original SRS, inventory and System-Level SDS | [Sprint 1 specification](../sprint-1/specification.md), Parts A/B/C/E: existing FR-01–24, BR-01–28, NFR-01–15, F-01–14 and XR-01–08. F-11–14 already exist; no new baseline requirement IDs are invented. |
| Sprint 1 interface/test contracts | [API](../sprint-1/api-spec.md), [UI](../sprint-1/ui-spec.md), [STS](../sprint-1/tests.md). Retain their valid contracts, interpreting obsolete assignment examples through Lab 7. |
| Maintained shared operators | [CR-L7-01 record](../lab7/README.md), [SRS](../lab7/srs-revision.md), [System SDS](../lab7/system-sds-revision.md), [STS](../lab7/sts-revision.md). Persist four assignments and actual-actor handoff, not exclusive A/R and B/S. |
| Current Sprint 2 contracts | [Specification](../sprint-2/specification.md), [API](../sprint-2/api-spec.md), [UI](../sprint-2/ui-spec.md), [STS](../sprint-2/tests.md), [acceptance coverage](../sprint-2/acceptance-coverage.md). Preserve ownership, state graph, conflict recovery and public allowlists. |
| Dedicated-counter authority | [Issue #19 decision](../sprint-2/issue-19-design-decision.md) supersedes historical multiple/shared-counter proposals without removing the queue-level capacity constraint. |
| Dashboard/ETA evidence | [Issue #20 verification](../sprint-2/issue-20-verification.md), [dashboard service](../../server/src/operator/dashboard.ts), [estimator](../../server/src/queues/estimate.ts), [snapshot adapter](../../server/src/queues/wait-snapshot.ts). Ordering changes must agree across selection, dashboard, position and ETA. |
| Existing schema/architecture | [Prisma schema](../../server/prisma/schema.prisma), [API registration](../../server/src/app.ts), [queue service](../../server/src/queues/service.ts), [operator service](../../server/src/operator/service.ts), [lifecycle service](../../server/src/lifecycle/termination.ts), [React routes](../../client/src/App.tsx), [customer UI](../../client/src/CustomerQueues.tsx), [dashboard UI](../../client/src/OperatorDesk.tsx), [refresh resource](../../client/src/useQueueResource.ts). |
| Release/reproducibility | [Release verification](../sprint-2/release-verification.md), [readiness](../sprint-2/release-readiness.md), [manual support](../sprint-2/manual-release-support.md), [verification script](../../scripts/verify-sprint2.sh), existing [CI](../../.github/workflows/ci.yml) and [CD](../../.github/workflows/deploy.yml). Inspection only; no workflow or script changes. |

### Existing capabilities versus missing functionality

The implementation is React/TypeScript/Vite → Express session/role/assignment/ownership guards → domain services/Prisma → PostgreSQL. Current dependencies are React 19, Express 5 and Prisma 6; older System SDS React 18/Bootstrap examples are historical, not a reason to change dependencies. Retain the modular monolith and same-origin `/api/v1` contract, without a broker or new external provider.

The schema already has `Queue.state` OPEN/PAUSED/CLOSED, entry lifecycle timestamps, users/sessions, assignments, dedicated counters and entry-bound audit events. Existing OPEN guards do **not** implement authorized queue-state management. There is no priority policy/rank field, general queue-configuration audit model, notification model, report service or Sprint 3 interface in the inspected code. `QueueEvent` requires an entry and entry status, so it cannot simply be reused for entry-independent configuration changes without an explicitly designed extension. Future data changes require reviewed additive migrations; none are made here.

## 3. Maintained architecture and compatibility gates

- Queue R accepts parties 1–4 and uses only Counter R; Queue S accepts 5–8 and uses only Counter S. There is one combined CALLED/SERVING entry per queue **and** counter. R and S remain independently usable simultaneously.
- Operator A and B access both queues through stored assignments; every action rechecks current scope. Handoff never depends on the previous actor. No new administrator role is assumed.
- Preserve immutable queue IDs, sequences and display numbers; one WAITING/CALLED/SERVING entry per customer across queues; current sessions, ownership and foreign-entry privacy; public projection allowlists and WAITING-only counts.
- Preserve legal lifecycle edges, WAITING-only owner/staff cancellation with validated staff reason, manual CALLED-only no-show at inclusive 300,000 ms, and immutable terminal states. Time alone changes no stored status. Completion/no-show release only occupancy and retain counter history, with legacy null terminal links allowed.
- Preserve transactional state/time/actual-actor audit and rollback, counter linkage constraints, customer-then-queue lock order where applicable, independent queue locking, restart preservation and non-destructive provisioning.
- FIFO is default. A priority policy may reorder only eligible WAITING entries under an approved explicit BR-01 extension; it cannot renumber entries, preempt CALLED/SERVING or bypass state, authorization or capacity.
- Preserve deterministic ETA sampling: up to 20 valid same-queue COMPLETED rows, completed no later than as-of, ordered completion DESC/ID ASC; positive millisecond service durations, filter before cap, mean when at least five samples or 600,000 ms fallback. Retain availability formulas, elapsed clamping, final upward minute rounding, null/non-WAITING behavior and other-queue isolation. Under FIFO, results must stay identical. Priority changes only the effective waiting order/rank after approval; its position/ETA interaction must be specified together before implementation.
- Maintain authoritative single-flight polling/visibility refresh, stale-response suppression, conflict recovery and no automatic mutation replay. Preserve the rejoin helper's HTTP 201/new-entry synchronization and the Issue #21 no-show clock correction.

## 4. Feature inventory and issue mapping

All GitHub issues below were read on 29 November 2026; all were open and had **no assignees**. Their checkbox lists are work requests, not completion evidence.

| Work | Existing requirement mappings | Issue | Planned outcome and dependency |
| --- | --- | --- | --- |
| Engineering contracts | FR-18–21/22/24; BR-22–25; NFR-12; XR-02/03 | [#22](https://github.com/Kerris812/CPE334_FinalProject/issues/22) | Approved four-feature SRS/SDS/API/UI/STS, decisions and traceability before coding; this phase supplies the plan only. |
| F-11 Priority Queue Policy | FR-18; BR-01/02/05/07/11/16/20/22/28; NFR-05/12/15 | [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | Configurable, audited deterministic priority with FIFO default; shared selection/rank/ETA ordering and stale-head validation. Depends on approved policy/fairness and configuration transaction design. |
| F-12 Queue Availability Management | FR-19; BR-06/11/23/28; NFR-01/06/13/15 | [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | Authorized persisted OPEN/PAUSED/CLOSED transitions, configuration audit, safe concurrent join/call and UI recovery. Existing guards alone are not completion. |
| F-13 Service Reports and Analytics | FR-20; BR-10/11/12/24/28; NFR-01/04/08/13 | [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | Assigned-queue date/status filters and deterministic PostgreSQL counts/durations, empty/error behavior and useful tables. Existing timestamps provide inputs; metric definitions need approval. |
| F-14 Simulated Notifications | FR-21; BR-10/12/17/25; NFR-01/06/15 | [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | Persisted, deduplicated lifecycle notifications/history for the owner, no external messaging and no corruption of valid lifecycle transactions. Depends on event/retry/restart/privacy design. |
| Final hardening/release | FR-01–24 as applicable; BR-01–28; NFR-01–15; XR-01–08 | [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | F-01–14 integration, real authorization/concurrency/persistence/security/accessibility/performance evidence, reviewed candidate and separately authorized deployment, report and video. |

Issue #22's actual title is “Sprint 3: Advanced Queue Management and Final System”; its body requests engineering contracts. Its capitalized `Docs/sprint-3/` paths conflict with the real lowercase `docs/` convention and this task: use **`docs/sprint-3/`**. Issues #22/#23/#25 mention multiple counters broadly; apply them to the approved two dedicated counters and independent R/S, not extra capacity or C1/C2 eligibility. No GitHub issue is edited here.

## 5. Proposed decision register for contract review

These are **recommendations pending review**, not approved rules or implementation. The precise API/data/AC/STS definitions belong to Phase 2; do not implement unresolved entries by assumption.

| Topic | Concrete planning proposal | Approval and verification needed |
| --- | --- | --- |
| Policy scope and authority | Per-queue FIFO or PRIORITY configuration, default FIFO; a currently assigned active operator changes only that queue. Customers cannot grant themselves priority. | Original FR-18/BR-22 do not choose global versus per-queue or priority source. Approve allowed values, staff reason/assignment validation and auditable concurrency/version checks. |
| Priority/fairness | Staff-controlled STANDARD/PRIORITY classes, equal-class sequence ASC. Recommend a bounded policy that serves the oldest STANDARD after at most two priority calls while both classes wait; preserve active reservations. | Approve fairness bound and durable scheduling state, reset/change semantics and a deterministic effective-order simulation for head, customer rank and ETA. This is not currently supported. Reject a design that changes head without matching rank/preview logic. |
| Configuration concurrency/audit | Serialize state/policy changes with the existing queue lock; require expected configuration version and actual actor/time/before/after/reason. Propose a queue-level audit record rather than a fake entry event. | Define additive data fields, no-op/conflict behavior, revocation ordering and transactional rollback; do not modify released migrations. |
| Availability transitions | Propose any change between distinct OPEN/PAUSED/CLOSED states for an assigned operator, with stale-write rejection. Both unavailable states block new joins/calls and retain WAITING/active records. Existing CALLED may start or be manually marked no-show; SERVING may complete; normal WAITING cancellation remains permitted. | Approve distinction in UI/operational intent, repeated/no-op state requests and exact error/status codes. No automatic cancellation or counter release. |
| Reporting boundaries | Authorized per-assigned-queue reports, Asia/Bangkok calendar dates translated to half-open UTC intervals. Count terminal outcomes by their own terminal timestamp; calculate wait/service averages from valid positive paired timestamps, expose denominator and null averages for no samples. | Approve exact fields, filter semantics, range limits, timestamp inclusion per metric, legacy null handling, ordering/pagination and hand-calculated fixtures; no customer identity or audit reason in aggregate reports. |
| Notification scope/isolation | Propose CALLED and terminal-outcome notifications for the entry owner, recorded as simulated, never sent externally. Materialize from committed durable lifecycle events with uniqueness on source event/recipient/type; a restart-safe reconciler retries independently after lifecycle commit. | Approve event list, backfill/cutover, record/status/error fields, retry bounds and catch-up schedule. Failed projection must not roll back an otherwise valid service transaction; private GETs remain read-only. No external broker/provider. |
| UI and compatibility | Extend existing operator/customer pages using current visual system; no unrelated redesign. Private reports/history get clear loading/empty/validation/conflict/auth states and visibility-aware refresh where useful. | Phase 2 must agree on endpoint/DTO additions and legacy compatibility, route locations, accessibility and public privacy; no code changes in planning. |

## 6. Work breakdown, sequencing and proposed ownership

Student identifiers below come from the [Lab 7 team record](../lab7/README.md). They are **proposed work owners only**, not GitHub assignments, confirmed availability or assertions of contribution. They are distinct from application Operators A/B.

| Package / priority | Proposed lead and reviewer | Work and dependency | Planning effort, combined person-hours |
| --- | --- | --- | ---: |
| #22 contracts / P0 | Both; each independently reviews the other's feature contracts | Phase 1 plan → authorized Phase 2 four contracts → authorized Phase 3 matrices/work schedule; resolve decision register before implementation | 6–8 |
| #23 F-12 vertical slice / P0 | 67070503456 lead; 67070503479 reviewer | State audit/data design, authorized API, existing-dashboard controls, migration/negative/race/restart tests. First meaningful Sprint 3 rule to implement/test after contract approval | 5–7 |
| #23 F-11 vertical slice / P0 | 67070503456 lead; 67070503479 reviewer | Shared effective-order function, persisted policy/fairness, configuration API/UI and rank/ETA/preview tests; integrate with F-12 version/lock design | 7–9 |
| #24 F-13 vertical slice / P0 | 67070503479 lead; 67070503456 reviewer | SQL aggregates and metric fixtures, assigned-scope API, filters/cards/tables and UI; can start from baseline timestamps while #23 progresses | 6–8 |
| #24 F-14 vertical slice / P0 | 67070503479 lead; 67070503456 reviewer | Durable projection/dedup/history with failure/restart/privacy tests and private UI; coordinate lifecycle event/cutover design with #23 | 5–7 |
| #25 system gates / P0 | Joint; 67070503456 coordinates security/concurrency, 67070503479 coordinates UI/reproduction | Integrate continuously, execute performance and full regression, migration/deployment/recovery rehearsal; independent review by the other member | 10–12 |
| Final submission / P0 | Joint | Complete traceability, UAT defect/retest register, captioned evidence, final report and demonstration script/video | 4–5 |

Total estimate **43–56 person-hours**, plus roughly **4–6 hours contingency**. These are planning estimates, not time measurements. Both feature lanes own their API/UI/tests end to end; neither waits until integration day to supply tests. Shared queue-service/schema/DTO changes need one coordinated owner per change, not conflicting parallel edits.

Critical path: #22 approval → shared configuration/audit and ordering decisions → #23 and #24 integration → #25 evidence/release. Reports can initially use existing timestamp fixtures; final aggregation/notification checks must rerun on the integrated schema. Configuration audit and notifications must not be conflated with the existing entry audit model.

## 7. Exam-aware target dates and capacity gate

All targets are proposed, subject to explicit phase authorization, teammate approval and actual exam schedules. Assume no more than **one focused hour per student per examination day** unless they confirm otherwise. The plan needs about 20 combined hours on 29–30 November, 20 on 1–10 December, 2 on 11 December, 12 on 12 December and 8 on 13 December: **62 combined hours maximum**. The early 20-hour assumption is demanding and unconfirmed; if unavailable, this schedule is at risk. Confirm available hours by 30 November and re-estimate against the 47–62-hour estimate including contingency. Do not silently drop mandatory features, testing or approvals to fit the deadline.

| Date (2026, Bangkok) | Proposed checkpoint and owner | Completion evidence required, not yet available |
| --- | --- | --- |
| 29 Nov | Both: Phase 1 baseline/plan review; identify missing Deliverable 2 evidence | Reviewed baseline, decision/owner/capacity questions. This document is not working Sprint 3 progress. |
| 30 Nov | Both: finish authorized #22 Phase 2/3 drafts, reconcile API/UI/data/tests, teammate review and baseline decision | Four complete contracts, AC/STS and coverage matrices, signed decisions; no implementation before approval |
| 1–3 Dec | Lead 67070503456: small F-12 vertical slice; lead 67070503479: report fixtures/aggregate slice | Real failing-first tests then implemented authorized state/audit/restart behavior and deterministic report results; bounded exam-time sessions |
| 4–6 Dec | F-12 reviewed/integrated; F-11 ordering/policy/rank/ETA slice; F-13 assigned report UI | First meaningful approved Sprint 3 workflow tested by 4 Dec target; all changes versioned and cross-reviewed |
| 7–9 Dec | Complete F-11/F-13; F-14 projection/privacy/retry/history UI; begin #25 security/load checks | New feature tests/negative cases, merged integration evidence and measured performance findings |
| 10 Dec | Both: core F-11–14 development complete target; full integrated rehearsal | All four workflows actually demonstrated, contracts reconciled, defects triaged; no unimplemented core workflow deferred to final weekend |
| 11 Dec | Light exam-period freeze/review only; agree exact release candidate and open blockers | Identifiable candidate, complete remaining-work register, no unreviewed late feature additions |
| 12 Dec | Both: bounded defect fixes, full regression, accessibility/UAT retest, safe deployment and persistence/recovery verification when authorized | Real test/build/CI outputs, approvals, deployed SHA/digests and persistence evidence, or explicit NO-GO |
| 13 Dec | Both: final release acceptance, report/video/navigation/evidence checks and submission | Reviewed/tagged identifiable final version and actual submission; no fabricated approvals, deployment or completion |

**Deliverable 2 timing gap:** the supplied checkpoint is 29 November and requires genuine implemented/tested Sprint 3 progress. This documentation-only task cannot satisfy it. The proposed first working slice on 1–4 December is a recovery target, not timely completion of the 29 November requirement. Record the gap honestly and ask the course staff about any permitted recovery; do not backdate evidence or claim a plan satisfies working progress.

## 8. Verification strategy and evidence ownership

All checks below are **PLANNED, NOT RUN** for Sprint 3. Historical 380-pass reports remain tied to their own SHA. No new AC/STS identifiers are assigned in Phase 1; Phase 2 will introduce clearly new, unique Sprint 3 identifiers, and Phase 3 will map each without overwriting TEST, L7 or S2 history.

| Area / priority | Planned verification | Existing source reference, not new implementation evidence |
| --- | --- | --- |
| F-11 / P0 | Pure ordering/fairness/tie fixtures; concurrent policy/call, stale preview, revoked scope, immutable numbering, customer rank and unchanged FIFO ETA oracle | `server/src/operator/service.ts`, `server/src/queues/estimate.ts`, `server/src/operator/dashboard.ts`; existing S2-TEST-12–22 and L7 FIFO/capacity regressions |
| F-12 / P0 | Transition/no-op/stale-version matrix; direct HTTP role/assignment checks; concurrent state/join/call; WAITING/active preservation, cancel/no-show/start/complete and restart/audit rollback | Existing OPEN guards and S2-TEST-03/06–09/19 are baseline coverage only, not implemented state management |
| F-13 / P0 | Hand-calculated PostgreSQL fixtures for terminal counts and wait/service means; midnight/timezone/date/status/queue boundaries, invalid filters, empty samples, restricted/unassigned scope and concurrent snapshot consistency | Existing entry timestamps and ownership/assignment middleware; no reporting test file yet |
| F-14 / P0 | One persisted simulated record per approved source event/recipient/type; transaction failure isolation, dedup/retry/restart catch-up, own/foreign history, no external-send requests and public privacy | Existing durable `QueueEvent` is input only, not a notification implementation |
| Security/persistence / P0 | Full protected-endpoint actor matrix, revoked/expired sessions, CSRF/origin, foreign IDs, allowlists, audit, no committed/logged secrets, additive populated migration and repeat seed; API restart versus database/redeploy distinguished | NFR-01–07/11/13/14, FR-24, current schema and historical Issue #21 records |
| UX/accessibility / P0 | Six maintained widths 320/360/768/1024/1280/1440; keyboard/visible focus/dialogs/announcements/errors, 44×44 controls, contrast 4.5:1 normal and 3:1 large/essential graphics, manual assistive-technology review | NFR-09/10/15; current visual system and resource refresh behavior |
| Performance / P0 release gate | Measure p95 at most 800 ms for join/read/call with 20 concurrent simulated users and 1,000 historical entries on documented hardware/data/software; assert no correctness violation and retain raw results | Original NFR-08 and #25, not ETA determinism. No load measurement has been performed here |
| Integration/reproducibility / P0 | Existing unit/API/database/UI/E2E, type checks, builds and packages plus new approved cases on isolated data; exact SHA and complete pass/fail/skip records, traces sanitized and fixture cleanup verified | Existing scripts and package manifests; new tests/harness changes require later implementation authorization |

Keep synthetic fixtures and evidence free of passwords, session cookies and sensitive exports. Test commits and local passes do not establish current CI, main candidate acceptance, independent UAT or production success. A failing mandatory check blocks release; document optional/deferred checks individually rather than using blanket completion.

## 9. Integration and release strategy

1. Obtain explicit approval of the complete #22 contracts and proposed decisions/owners. User manages branches, issue assignments, PRs and all Git writes; this task creates no GitHub objects.
2. Reconcile the inspected `sprint-3` baseline with newer main changes through human review. Retain original Sprint 2 release identity and history; do not silently substitute later versions for earlier results.
3. Implement approved #23/#24 slices through separate reviewed changes into `sprint-3`, with meaningful RED/GREEN and actual-actor/transaction/privacy regression. New AC remain unimplemented until real source and evidence exist.
4. Under #25, construct and verify the actual proposed final main merge candidate, full F-01–14 regression, security, performance, migration/persistence, accessibility and independent UAT/retests. Record exact parents/SHA/tree and real CI/reviewer evidence.
5. Review additive migration compatibility, recoverable backup/restore and exclusion of **all** incompatible old writers, including direct/tagged revisions, jobs and in-flight sessions. Zero default traffic alone is insufficient. Application traffic rollback does not reverse schema changes; recovery must use a compatible image or approved restore/reconciliation plan.
6. Production deployment requires separate explicit authorization, verified branch/environment protections and the existing reviewed deployment process. Then capture revision/image/SHA, authenticated smoke and durable record/session/history checks before reopening normal service.
7. Both students review actual final acceptance and limitations; the user merges/tags/submits the accepted version. Final version/tag is to be chosen after inspection, not asserted here. Keep final report, demo video and submitted SHA aligned.

## 10. Risks, inconsistencies and remaining work

| Risk or gap | Consequence / required action |
| --- | --- |
| Unapproved policy scope, priority source/fairness and position/ETA interpretation | Default FIFO must remain compatible; resolve the decision register in Phase 2 before developers implement divergent head/rank rules. Explicitly version the BR-01 extension instead of weakening baseline FIFO. |
| Configuration audit absent; entry events require an entry/status | Design a real queue-level audit/version model with additive migration; no fake queue entry/status to satisfy existing schema. |
| Notification failure isolation and retry/catch-up unspecified in baseline | Separate committed lifecycle success from projection retries; approve idempotency and cutover semantics before coding. |
| Date/count/duration definitions not yet contractual | Phase 2 must define every metric's inclusion timestamp, timezone boundary, valid denominator, null behavior and manually calculated expected examples. |
| Existing guards mistaken for F-12 completion | Explicitly distinguish baseline rejection behavior from missing commands, audit/version persistence and operator controls. |
| Old specification/framework/counter examples | Preserve history, use actual React 19/current styles and the approved dedicated-counter decision. No dependency/schema/code edits in #22 planning. |
| Newer main versus planning snapshot | Human diff/reconciliation before implementation; do not transfer test passes between SHAs or infer deployment from successful CI/authentication metadata. |
| Missing referenced documents | At inspection, `docs/sprint-2/deployment-runbook.md` and `docs/sprint-2/deliverable-2-preparation.md` referenced by earlier records were absent. Use existing manual support as context; #25 must restore/reconcile release documentation with approval. Do not create outside this task's allowed directory. |
| Unconfirmed team hours and dense exam period | Confirm availability/estimates on 30 Nov; escalate deadline risk and recovery options rather than silently cutting required F-11–14 or release gates. |
| Original NFR-08 and manual/security/deployment gaps | Schedule actual load, secret/log/accessibility/UAT and redeploy/persistence checks in #25; prior arithmetic/unit/health success is not proof. |
| Deliverable 2 working progress missing | Contracts/plans alone do not satisfy mandatory tested Sprint 3 progress; disclose the checkpoint gap and obtain course guidance. |

Remaining documentation after Phase 1: authorized Phase 2 `specification.md`, `api-spec.md`, `ui-spec.md`, `tests.md`; then authorized Phase 3 `acceptance-coverage.md`, `requirements-traceability.md`, `remaining-work.md` and a concise Part C status summary. These filenames are planned outputs, not existing links or completed contracts. Later work must cover every new AC/STS and all baseline FR/BR/important NFR, with truthful PLANNED/NOT RUN/NOT AVAILABLE/NOT APPLICABLE/NOT ACCEPTED values where no implementation or evidence exists.

## 11. Completion criteria and Phase 1 review

Sprint 3 completion requires all F-11–14 approved feature DoD and retained F-01–10 contracts, complete traceability, real passing mandatory checks with tested versions, measured NFR-08, security/concurrency/persistence and human accessibility/UAT evidence, reviewed integration, separately authorized safe deployment/recovery, and final report/demo submission by 13 December. **None of these new completion criteria is marked satisfied by this plan.**

Phase 1 documentation review: baseline SHA/branch, actual issues/assignees, source paths, existing requirement mappings, architecture preservation, dependencies, exam-aware schedule and unresolved decisions were checked. Review verified all 36 relative link targets, confirmed referenced FR/BR/NFR numbers against the existing inventories, found no trailing whitespace, and confirmed that this plan is the only newly created file with no tracked-file edits. No new Sprint 3 AC/test IDs are assigned in Phase 1. No application tests, benchmarks, deployment checks or Sprint 3 acceptance tests were run; no passing result or coverage percentage is claimed for this phase.

Recommended commit message for the user: `docs(#22): draft sprint 3 baseline and completion plan`.

**Phase 1 complete — waiting for user review. Phase 2 has not started.**
