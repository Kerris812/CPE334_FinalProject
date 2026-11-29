# Sprint 2 engineering specification

> **Issue #19 scope revision:** [Approved dedicated-counter design](issue-19-design-decision.md) governs current counter capacity and linkage. Part D preserves the earlier proposal as historical context.

> NaiCha · CPE334 Theme 9 · 28 November 2026 (Asia/Bangkok) · Sprint 2 Engineering Contracts · Target `sprint-2`

[API](api-spec.md) · [UI](ui-spec.md) · [STS](tests.md) · [Issue #17](https://github.com/Kerris812/CPE334_FinalProject/issues/17)

**Current acceptance record:** [Issue #21 coverage matrix](acceptance-coverage.md). Phase 1 reconciles contracts against implementation baseline `c26122ffa0a2b2b0e5b21efcbd779a51e3caf46f`; it does not confer acceptance, teammate approval or release readiness. Original feature identifiers are retained: F-02 is authorization/setup, F-03 is joining, and F-04 combines private status and the public board.

## Part A — Software requirements specification

### Scope and maintained baseline

F-06 through F-10 extend the existing React, Express and PostgreSQL system. Preserve authentication, server roles and queue assignments, shared A/B access to R and S, cross-operator handoff, OPEN-only joins/calls, R for parties 1–4 and S for 5–8, FIFO by immutable per-queue sequence, one active entry per customer across both queues, unique immutable display numbers, transactional persistence and actual-actor auditing. Own-entry reads remain private. The anonymous board retains its legacy scalar fields and WAITING-only count. The board also lists active entries using public-safe fields. Queue administration, priority, reporting, notifications, reservations, counter administration and automatic no-show processing are outside this increment.

| FR | Required outcome |
| --- | --- |
| FR-08 | Preserve the privacy-safe anonymous board and WAITING-only count. Include an additive active-entry list with only display number, counter label and service state. |
| FR-13 | Owner or assigned operator may cancel WAITING. Persist cancellation time, actor and operator reason atomically. |
| FR-14 | Assigned operator may manually mark an overdue CALLED entry NO_SHOW and release its counter atomically. |
| FR-15 | See and act on all assigned queues in one dashboard, with independent waiting counts, all active entries and counter state. |
| FR-16 | Keep independent R/S queue ordering and persist compatible counter assignments. Allow simultaneous service across R and S with one active entry per queue and dedicated counter. |
| FR-17 | Show private WAITING position and a capacity-aware, clearly labelled ETA, plus next-waiting ETA on the authorized operator dashboard. |
| FR-09–12 | Call reserves a counter. Start preserves it, complete releases it, and each lifecycle mutation is audited as the authenticated actor. |
| FR-22/24 | Refresh and recover safely from stale/conflicting data. Migrate and provision reproducibly and preserve durable state. |

| Rule | Sprint 2 contract |
| --- | --- |
| BR-01/02/06 | Call the lowest sequence currently WAITING in the selected OPEN queue. No priority or cross-queue FIFO. |
| BR-04/05 | WAITING, CALLED and SERVING are active for customer uniqueness. All three terminal states permit another join subject to normal rules. |
| BR-07 / BR-20 | Each queue and its dedicated counter hold at most one combined CALLED or SERVING entry. Counter R serves R and Counter S serves S. Call reserves the counter and start retains it. Complete and no-show release occupancy while retaining the historical counter association. WAITING and CANCELLED hold no counter. |
| BR-08/26 | Legal service and termination edges are exactly those in the diagram. COMPLETED, CANCELLED and NO_SHOW are immutable terminal states. |
| BR-09–14/28 | Existing role, assignment, session, origin and privacy checks apply on the server. A customer can act only on their own entry. An operator must have current assignment to the target queue and the counter must be eligible for that queue. Handoff does not depend on past actors. |
| BR-16/17 | Guard source status and occupancy in the transaction. Every successful edge adds exactly one event with actual actor, from/to, entry and server occurrence time. Failures leave entry, occupancy and events intact. |
| BR-18 | Cancel only WAITING. Operator reason is required, trimmed, single-line, 1–200 Unicode code points with no control characters. Customer submits no reason. |
| BR-19 | Manual no-show only from CALLED with non-null calledAt and server action time at least 300,000 ms later, inclusive. Starting service ends eligibility. Crossing the threshold permits a manual action and leaves the counter occupied until an authorized release commits. |
| BR-21 | A numeric ETA is a non-negative estimate of time until call, provided only for WAITING when queue and counter capacity permit calculation. |

```mermaid
stateDiagram-v2
  [*] --> WAITING: join
  WAITING --> CALLED: assigned operator reserves counter
  CALLED --> SERVING: assigned operator starts
  SERVING --> COMPLETED: assigned operator completes and releases
  WAITING --> CANCELLED: owner or assigned operator cancels
  CALLED --> NO_SHOW: assigned operator at or after threshold releases
  COMPLETED --> [*]
  CANCELLED --> [*]
  NO_SHOW --> [*]
```

| Permission | Customer | Assigned operator | Other operator | Anonymous |
| --- | --- | --- | --- | --- |
| Own entry/position/ETA | Own only | Denied | Denied | Denied |
| Cancel WAITING | Own only | Target queue, reason required | Denied for unassigned queue | Denied |
| Call/start/complete/manual no-show | Denied | Target queue and eligible counter | Denied for unassigned queue | Denied |
| Dashboard | Denied | Assigned queues and eligible counters | Own scope, or empty | Denied |
| Public board | Public projection | Public projection | Public projection | Public projection |

NFR-01/04/13 preserve identity and least-privilege DTOs, safe error messages and durable auditing. NFR-05/06 require no invariant violations under concurrent writes, restart or migration and rollback on audit failure. Preserve the original **NFR-08 performance target**: p95 API latency at most 800 ms for join/read/call under 20 concurrent simulated users and 1,000 historical entries on a documented reference environment. It remains allocated to Sprint 3 and unmeasured here; ETA determinism is BR-21 / S2-F10-AC-01, not a replacement for NFR-08. NFR-09 retains the 360 px mobile and principal-control minimum 44×44 CSS px obligations; Sprint 2 additionally requires no horizontal page scroll at 320 CSS px. NFR-10 retains contrast thresholds (4.5:1 normal text, 3:1 large text and essential graphical controls), keyboard operation, visible focus and associated errors. NFR-14 requires gated deploy and persistence verification. NFR-15 requires a fresh snapshot after writes/conflicts before enabling affected controls. Dependencies include CR-L7-01 provisioning, PostgreSQL row locks and constraints, existing session/origin middleware, and a controlled migration window. Full NFR coverage and unexecuted manual measurements are tracked in the [coverage matrix](acceptance-coverage.md).

### Numbered acceptance criteria

| Criterion | Observable result |
| --- | --- |
| S2-F06-AC-01 | Owner cancellation returns CANCELLED, persists one actor/time event and permits a fresh join with a new number. Operator cancellation does the same with a persisted trimmed reason. |
| S2-F06-AC-02 | Foreign, wrong-role, unassigned, invalid-reason, CALLED, SERVING and terminal requests fail with the API codes and leave state/events unchanged. A call/cancel race permits at most one transition of that entry. |
| S2-F07-AC-01 | Server rejects at +299,999 ms and accepts fresh CALLED fixtures at +300,000 and +300,001 ms. Success adds one actual-actor event and releases only its counter. |
| S2-F07-AC-02 | Unauthorized, wrong-state, missing-call-time and repeated requests produce no writes. Start/no-show race commits one edge. Passage of time alone changes no persisted state. |
| S2-F08-AC-01 | One dashboard shows all assigned queues, WAITING-only totals, all active entries and accurate occupancy. Unassigned queues and private occupant details stay hidden. Revoking one assignment removes that queue from subsequent reads and denies actions from the same session. |
| S2-F08-AC-02 | Counters and lifecycle controls reflect server state. Success and conflicts refresh the snapshot. Loading, empty, error, responsive and keyboard paths follow UI specification. |
| S2-F09-AC-01 | R and S can be served concurrently at their dedicated counters. Either assigned operator can finish the other's service. Each queue board lists up to one active entry using the public field allowlist. |
| S2-F09-AC-02 | Competing calls to one queue have a single winner. Calls in each queue use its lowest WAITING sequence and can proceed independently across R and S. PostgreSQL rejects duplicate occupancy, invalid linkage and active status without a counter. An audit insert failure rolls back a call and its reservation. |
| S2-F09-AC-03 | Complete releases only its counter. Assignment, eligibility, numbering and audit history survive restart, migration and repeat seed. An invalid backfill fails without partial changes. An audit insert failure during completion leaves the counter occupied. |
| S2-F09-AC-04 | Unassigned queue and ineligible counter requests are rejected without writes. Closed/paused queues reject new calls. A counter cannot serve another queue. |
| S2-F10-AC-01 | WAITING position and ETA match the documented formula for deterministic data, including fallback, occupied and free dedicated capacity, overrun and unavailable cases. |
| S2-F10-AC-02 | Customer and operator views show labelled estimates and refresh after cancel, call, no-show and complete. Non-WAITING/empty views omit numeric estimates. Foreign and public reads expose no ETA inputs. |

## Part B — Feature inventory

| Feature | Requirements | Dependencies | Baseline or target |
| --- | --- | --- | --- |
| F-01 Authentication | FR-01 | Users, sessions | Maintained release behavior |
| F-02 Authorization, setup, health | FR-02–04/23/24 | F-01, DB | Maintained with CR-L7-01 shared assignments, F-09 extends seed |
| F-03 Join and numbering | FR-05/06 | F-01/02 | Maintained, terminal cancellations/no-shows allow rejoin |
| F-04 Private status and public board | FR-07/08 | F-01–03 | Maintained privacy, F-10 adds private fields, F-09 orders the public scalar deterministically and adds an active-entry list |
| F-05 Service lifecycle | FR-09–12 | F-01–04 | Lab 7 handoff maintained, capacity and action projections revised under F-09 |
| F-06 Cancellation | FR-13 | F-03/05 | Implemented in #18; baseline execution and acceptance limits in [#21](acceptance-coverage.md) |
| F-07 Manual no-show | FR-14 | F-05/09 | Implemented in #18/#19; baseline execution and acceptance limits in [#21](acceptance-coverage.md) |
| F-08 Dashboard | FR-15/22 | F-05–07/09 | Implemented and locally verified in [#20](issue-20-verification.md) |
| F-09 Counters | FR-16/24 | F-02/05 | Implemented in #19 using dedicated R/S counters; [#21 acceptance pending](acceptance-coverage.md) |
| F-10 Waiting experience | FR-17 | F-04/05/08/09 | Implemented and locally verified in [#20](issue-20-verification.md) |

## Part C — System-level SDS

Existing flow is React/Vite → Express API (session and role middleware, queue/entry ownership or assignment guards) → queue/operator/public services → Prisma and PostgreSQL. Queue writers lock the queue, join also locks the customer first, and PostgreSQL partial indexes enforce one service slot per queue and per dedicated counter. The compatible desk retains its scalar active entry and adds the counter and a zero-or-one active-entry list. The unified dashboard and board use repeatable-read snapshots. See [Sprint 1 Part C](../sprint-1/specification.md) and [Lab 7 system SDS](../lab7/system-sds-revision.md).

```mermaid
flowchart LR
  C[React CustomerQueues] --> API[Express API]
  O[React OperatorDesk] --> API
  B[React PublicQueueBoard] --> P[Public projection]
  API --> G[Session role ownership and assignment guards]
  G --> M[Queue and lifecycle commands]
  G --> V[Customer view and dashboard with ETA]
  M --> DB[(Prisma and PostgreSQL)]
  V --> DB
  P --> DB
```

```mermaid
erDiagram
  USER ||--o{ OPERATOR_QUEUE_ASSIGNMENT : assigned
  QUEUE ||--o{ OPERATOR_QUEUE_ASSIGNMENT : scoped
  USER ||--o{ QUEUE_ENTRY : joins
  QUEUE ||--o{ QUEUE_ENTRY : orders
  QUEUE ||--o{ SERVICE_COUNTER : has
  SERVICE_COUNTER o|--o{ QUEUE_ENTRY : associated_with
  QUEUE_ENTRY ||--o{ QUEUE_EVENT : logs
  USER o|--o{ QUEUE_EVENT : acts
```

**Persistence.** Each counter stores its queue ID. A composite foreign key from the entry’s counter and queue IDs enforces queue linkage. The existing queue-level partial unique index and the active-counter partial unique index limit CALLED/SERVING occupancy. Completion and no-show retain the entry’s counter link as history. Audit events store the actual actor and transition. The existing immutable sequence, display number and active-customer uniqueness rules still apply. See the [approved dedicated-counter design](issue-19-design-decision.md).

**Writer isolation.** Lifecycle commands lock the stored entry’s queue, recheck the actor and current assignment, and hold that assignment through commit. Customer join and cancellation take the customer lock before the queue lock. Call then locks the queue’s dedicated counter, checks capacity, and re-reads the FIFO head. Start, completion and no-show validate the stored counter under lock. Commands commit state, timestamps and the audit event together. R and S can proceed independently. A stale preview cannot skip the FIFO head.

**Read isolation.** Dashboard, private entry with ETA, desk and public board each use a repeatable-read snapshot. The dashboard and customer estimator take one server as-of timestamp per snapshot. The dashboard reads current assignments and omits out-of-scope queues and counters. The public count is WAITING-only. Its active list has up to one item in the requested queue with only display number, configured counter label and service state. The UI keeps compatibility with scalar-only board responses.

**Migration and rollout.** Issue #19 introduced the transactional `0003_service_counters` migration after the unchanged foundation and immutable-number migrations. Backfill active R→R and S→S, preserve users/sessions/assignments/entries/events/sequences and reject invalid active data atomically. Repeat provisioning must preserve compatible IDs and history. Issue #20 adds no migration. Old call writers that omit counter linkage are incompatible after 0003: exclude every old write path and drain in-flight writers before applying it, then validate the compatible application before reopening writes. Cloud Run traffic at 0% alone does not exclude tagged/direct revision URLs or jobs. Do not roll back to an incompatible application or assume traffic rollback reverses schema/data changes. The current migrate-before-backend-update CD workflow is release-blocking until its controlled rollout and recovery procedure is verified. The [coverage matrix](acceptance-coverage.md) records this open gate; [Issue #19 verification](issue-19-verification.md) retains historical evidence. Issue #21 owns final integration and release.

**Unaffected components.** Authentication endpoints, session storage, role model, party routing, queue codes, join endpoint contract, queue numbering trigger, health endpoint and legacy public board fields are reused.

## Part D — Change and approval record

The rows and impact notes below record the Issue #17 proposal **at that earlier baseline**, including its then-planned scope and verification status. They are historical, not current executable requirements. The linked [Issue #19 decision](issue-19-design-decision.md) superseded its shared-counter configuration. The current architecture retains the queue service-slot limit and adds dedicated counter occupancy; C1/C2 eligibility, simultaneous service twice within one queue, a counter picker and shared-capacity ETA are obsolete. Current execution and unresolved review/release gates are in [Issue #21 coverage](acceptance-coverage.md).

| Evidence / decision | Finding and status |
| --- | --- |
| Starting tree | Clean `feature/17-sprint2-engineering-contracts` at `1a44362ba238b03af65a55028ff685231f79b52a`, matching local `sprint-2`, `main` and their remote-tracking refs. |
| Sprint 1 | `v0.1.0` resolves to `f5b47ba99d3b7864460f3a27bbf85306a9fb67ad` (PR #30 release). `sprint1-uat-baseline` resolves to `fc178ed639619e3e74a37724a0373e990839a0e8`. Historical Lab 7 notes also reference `92125c4` for Lab 6. Formal Sprint 1/Lab 6 acceptance remains unverified. [Release verification](../sprint-1/release-verification.md) · [Lab 7 version record](../lab7/README.md#2-version-record-and-verification-limits) |
| Lab 5 | §31 records gated automated CD run 44569135629 for `fc178ed`, with deployment and smoke verification. §32 leaves before/after record and session continuity, recovery and screenshot evidence pending. Serving revision/digest and current deployment were not independently verified here. |
| Lab 6 | `1f2bc81` intentional defect and `af2e357` correction appear in isolated Lab 6 history at `478212e`. The correction commit is outside HEAD ancestry. HEAD independently has the correct WAITING-only count and API regression assertions in `server/tests/api/public-board.test.ts`. Current Sprint 2 execution is pending. |
| CR-L7-01 | [Lab 7 revision 1.1.0](../lab7/README.md) records TA Prapatsorn Sangrod's approval on 23 November 2026. Source approval attachment and teammate contract sign-off remain unverified. `1bd6d75` contracts, `332dffb` shared provisioning, `75a1ff3` maintenance tip and `1a44362` integration establish maintained repository state. [Phase 2 evidence](../../artifacts/evidence/lab7/phase2/phase2-summary.txt) records historical working-tree runs, including 23 focused API, 123 total API, 79 UI and two handoff E2E passes. Those runs do not verify HEAD, deployment or Sprint 2. |
| Previous F-09 | Sprint 1 D-07/D-26, FR-16 and feature inventory deferred persistent multiple counters per queue to Sprint 2. Issue nickname “multiple queues” describes scope already delivered for R/S. |
| Revised F-09 | Explicitly replace Lab 7's queue slot with counter occupancy so one operator's active service does not block a second operator with an eligible free counter. Preserve R/S and handoff. |
| Counter configuration | Two shared counters in total across the restaurant, C1/Counter 1 and C2/Counter 2. Both are eligible for both R and S, and either queue can use both at once. A/B may choose either free counter for an assigned queue and hand off service to one another. No fixed operator-to-counter ownership. |
| Public projection | Keep legacy scalars and WAITING-only counts. The additive activeEntries array displays simultaneous service while limiting each item to display number, counter label and service state. |
| UX, ETA and API decisions | The contract selects the Part E ETA parameters and shared-capacity approximation, the BR-18 cancellation reason rules, and the backward-compatible call, desk and board API projections. See Parts C/E and the companion specifications. |
| Sprint 2 review | Both teammates must review and sign off on Issue #17 before feature implementation. Sign-off is pending. |

**Impact and observed differences.** The existing schema contains terminal values and timestamps but the transition helper exposes only the service chain. There is no counter table, cancellation/no-show command, customer position or ETA. Desk reads one active entry and UI blocks all further calls until it clears. Public board currently does a scalar active lookup without ordering, safe under the single-slot invariant. Update D-07/D-26, FR-07–17/22/24, BR-07/08/16/17/19–21/26/28 and affected NFR evidence. Replace queue-idle and one-winner-per-queue assumptions in L7-FR-02/04/07, L7-PR-01/03, L7-AC-07/11 and impacted Sprint 1/Lab 7 cases in Part F. Preserve separate queue order, shared assignments and actual actor. Change operator service, projections, lifecycle helper, Prisma/migration/seed and operator/customer UI in implementation issues. The legacy board shows only the lowest-sequence active entry, so simultaneous service can be hidden from customers. The array shows all active numbers in the requested queue while keeping the scalar selection rule. BR-12 still prohibits customer identities, private IDs, audit actors and reasons.

**Issue routing.** [#17 contracts](https://github.com/Kerris812/CPE334_FinalProject/issues/17), [#18 F-06/F-07](https://github.com/Kerris812/CPE334_FinalProject/issues/18), [#19 F-09](https://github.com/Kerris812/CPE334_FinalProject/issues/19), [#20 F-08/F-10](https://github.com/Kerris812/CPE334_FinalProject/issues/20), [#21 integration and release](https://github.com/Kerris812/CPE334_FinalProject/issues/21). #18 may design cancellation independently, but integrate no-show release with #19 before merging the end-to-end feature. #20 consumes both contracts. #21 records executed commands, SHAs, evidence and release approval. No separate tracked Sprint 2 contract directory was present before this work.

## Part E — Feature-level SDS

All commands use the identity, transaction, error handling and atomic audit conventions in [Part C](#part-c--system-level-sds) and the [API](api-spec.md). All features are done when their linked acceptance cases, affected baseline regressions and implementation review are recorded in #21.

### F-06 — Cancellation management

**Requirements and actors.** FR-13, BR-04/08/10/11/16–18/26. Customer owns the stored entry. Operator is scoped to its stored queue and must enter a reason. Target must be WAITING.

**Success and side effects.** Confirm in the private customer view or dashboard, then POST the role-specific cancellation route. Lock customer and queue in join order for an owner request, or lock queue and hold operator scope for a staff request. Re-read WAITING, set CANCELLED and cancelledAt and insert CANCELLED event with the actual actor, previous state and trimmed reason for staff. Customer event reason is null. No occupancy is implicated. Return updated entry and refresh. New joins obtain a new number through the existing path.

**Alternatives.** Denial, invalid reason, stale state and repeat use the documented errors. A call/cancel race resolves under the queue lock, with no write from a failed edge. Audit failure rolls back cancellation. Keep the reason private in audit storage and render UI input as plain text.

**Dependencies and completion.** F-03/F-05 entry ownership, state and audit. S2-F06-AC-01/02. Done when both role-specific controls and routes demonstrate rejoin, invalid-state handling and audit rollback.

### F-07 — Manual no-show

**Requirements and actors.** FR-14, BR-07/08/11/16/17/19/20/26. Assigned operator acts on a CALLED entry with a stored counter. The same counter may have been reserved by another operator.

**Success and side effects.** Dashboard computes the earliest action time from calledAt and asks for confirmation. POST no-show. Lock queue then stored counter, check state and sample the server action clock after locks. Compare elapsed time at millisecond precision using the same timestamp for noShowAt and the event. Atomically write NO_SHOW and the actual-actor event. The terminal state releases occupancy and preserves the historical counter link. Refresh all dashboard counters and customer status.

**Alternatives.** A missing calledAt is an invalid transition. Before threshold return NO_SHOW_TOO_EARLY. A repeat, simultaneous start or wrong source status returns INVALID_TRANSITION for the losing edge. Expiry enables a manual action, with no automatic write or release. Refuse inconsistent stored occupancy as an internal invariant failure.

**Dependencies and completion.** F-05 audit/state and F-09 occupancy. S2-F07-AC-01/02. Done when the boundary, race, isolation and handoff audit cases are verified.

### F-08 — Unified operator dashboard

**Requirements and actors.** FR-15/22, BR-07/11/16/18–20/28. Authenticated operator can load assigned queues and eligible counters. No assignments yields a successful empty snapshot.

**Workflow.** Read the dashboard and display all assigned queue sections. Show the complete FIFO waiting list, exact WAITING count, next-waiting ETA, and dedicated counter state with the active entry, if any. Call Next automatically uses that queue’s sole counter and submits its ID with the displayed FIFO head ID. Start and Complete target the stored active entry, and any assigned operator can take over. Cancel any WAITING row with a reason and confirm no-show on an eligible CALLED row. After each action, refresh the entire assigned dashboard.

**Data and failure.** Read assignments, counters, entries and history in one repeatable-read transaction. An operator with no assignments gets empty arrays. A revoked assignment removes the queue and its counter from the next read using the same session and denies further actions on that queue. Commands reuse F-05/06/07/09. Stale previews, conflicts and uncertain writes require a fresh read and a new action. See the [UI contract](ui-spec.md).

**Dependencies and completion.** F-05–07, F-09, and the F-10 estimator. S2-F08-AC-01/02. Done when A/B can use one accessible dashboard on both screen sizes and scoped, stale and empty states are tested.

### F-09 — Service counters

**Requirements and actors.** FR-09–12/16/24, BR-01/02/06/07/11/16/17/20/28. An assigned operator may call the WAITING head of an OPEN queue when its dedicated counter is free. Counter R serves Queue R and Counter S serves Queue S.

```mermaid
sequenceDiagram
  participant O as Operator
  participant A as API
  participant D as PostgreSQL
  O->>A: POST call-next with counter and expected head
  A->>D: Begin, lock queue, recheck assignment and OPEN
  A->>D: Lock eligible counter and read occupancy and FIFO head
  alt Free counter and matching head
    A->>D: Set CALLED and counter, insert actor event, commit
    A-->>O: 200 updated entry
  else Denied, busy, empty or stale head
    A->>D: Roll back
    A-->>O: Scoped error
  end
```

**Lifecycle.** Start retains the dedicated counter. Complete and no-show release active occupancy while retaining the terminal entry’s historical counter link. Legacy calls without a counter ID resolve the queue’s dedicated counter. Independent R/S reservations can proceed concurrently, and competing calls within a queue serialize before reading the FIFO head.

**UI and failure.** The dashboard automatically uses the assigned queue’s dedicated counter. The server makes the final eligibility and availability determination and UI refreshes on conflict. All database writes, migration and provisioning follow Part C.

**Dependencies and completion.** F-02 scope and seed, F-05 lifecycle, #19 migration before combined F-07 release. S2-F09-AC-01–04. Done when invariants, same-queue concurrency, independent R/S service, migration and restart are verified.

### F-10 — Customer waiting experience

**Requirements and actors.** FR-07/15/17, BR-01/10/11/12/21. Owner reads own entry, operator reads next WAITING ETA per assigned queue, public projection stays restricted. Estimate indicates elapsed time until call from server as-of, measured in rounded-up whole minutes.

**Deterministic estimator.** Use one server as-of time per snapshot. A WAITING entry’s position is one plus the number of lower-sequence WAITING entries in the same queue. For queue duration `D` in milliseconds, select up to 20 valid same-queue COMPLETED rows with `completedAt <= asOf`, ordered by `completedAt DESC, id ASC`. Both timestamps must be present and `completedAt − servingAt` must be positive at millisecond precision. Filter before applying the cap. Use the arithmetic mean with at least five valid samples and `600,000 ms` otherwise.

| Dedicated counter state | Availability `A` in milliseconds |
| --- | --- |
| AVAILABLE | `0` |
| SERVING | `max(0, D − elapsedSinceServing)` |
| CALLED | `D + max(0, 300,000 − elapsedSinceCall)` |

Elapsed time is `max(0, asOf − timestamp)`, or zero if a legacy timestamp is missing. The ETA for an OPEN queue with a dedicated counter is `ceil((A + (position − 1) × D) / 60,000)`. Round only the final result. A non-OPEN queue or missing dedicated counter preserves position with null ETA. Non-WAITING entries return null for both fields. Other queues’ waiters, history and occupancy have no effect.

With fallback duration, a free head has ETA 0 and a third waiter has ETA 20 minutes. Five valid eight-minute samples give that third waiter 16 minutes. A SERVING entry four minutes into a ten-minute cycle leaves the head six minutes. A CALLED entry after two minutes gives the head 13 minutes, falling to 10 at the five-minute boundary. A counter can remain occupied at a zero-minute SERVING overrun. The no-show threshold enables the manual action. Occupancy changes only when a qualifying terminal transition commits.

**Refresh and failure.** Calculate estimates on the server for customer latest/detail and the dashboard’s next WAITING entry. Re-read immediately after customer join/cancel and operator actions on the dashboard. The visible status and dashboard views poll every 10 seconds and refresh on visibility return. The browser displays the returned estimate without a countdown. Foreign reads return 404 and public reads have no estimate, rank, or calculation inputs.

**Dependencies and completion.** F-04 ownership, F-09 capacity and F-08 projection. S2-F10-AC-01/02. Done when deterministic fixtures and real customer/operator journeys cover the calculation, refresh and privacy.

## Part F — Requirements traceability and regression

Feature criteria below use the full IDs from Part A. Every S2-TEST ID resolves to the [STS](tests.md). Issue #17 owns the contracts and #21 owns integrated execution for every row.

| Feature | FR | BR | Acceptance criterion | Design | API / UI | Test IDs | Implementation issue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-06 | FR-13 | BR-04/17/18 | S2-F06-AC-01 | Owner/staff command and audit | Both cancel routes, confirm and rejoin | S2-TEST-01, S2-TEST-02, S2-TEST-26 | #18 |
| F-06 | FR-13 | BR-08/10/11/16/18/26 | S2-F06-AC-02 | Scope guards, validation and lock | Both cancel routes, reason field | S2-TEST-03, S2-TEST-04, S2-TEST-05 | #18 |
| F-07 | FR-14 | BR-07/17/19/20 | S2-F07-AC-01 | Clock and release | No-show, countdown | S2-TEST-06, S2-TEST-26 | #18, #19 |
| F-07 | FR-14 | BR-08/11/16/19/26 | S2-F07-AC-02 | Guarded lifecycle | No-show, start-service | S2-TEST-07, S2-TEST-08 | #18, #19 |
| F-02/08 | FR-02/03/15 | BR-07/11/12/20/28 | S2-F08-AC-01 | Scoped snapshot and assignment recheck | Dashboard, desk and operator actions | S2-TEST-09 | #20 |
| F-08 | FR-15/22 | BR-16/18–20/28 | S2-F08-AC-02 | Resource controller and action dispatch | Dashboard and operator mutations | S2-TEST-10, S2-TEST-11 | #20 |
| F-04/05/09 | FR-08–12/16 | BR-01/02/07/12/17/20 | S2-F09-AC-01 | Reservation, lifecycle, public scalar and active list | Call-next, start-service, complete, board | S2-TEST-12, S2-TEST-24 | #19 |
| F-05/09 | FR-09/16 | BR-01/02/07/16/17/20 | S2-F09-AC-02 | Locks, preview, constraints and audit rollback | Call-next with automatic dedicated counter | S2-TEST-13, S2-TEST-14, S2-TEST-15, S2-TEST-16, S2-TEST-27 | #19 |
| F-09 | FR-11/16/24 | BR-05/07/17/20 | S2-F09-AC-03 | Completion, migration and provisioning | Desk, complete and dashboard | S2-TEST-17, S2-TEST-18, S2-TEST-27 | #19 |
| F-09 | FR-09/16 | BR-06/07/11/16/20/28 | S2-F09-AC-04 | Eligibility and OPEN guard | Call-next with automatic dedicated counter | S2-TEST-19, S2-TEST-20 | #19 |
| F-04/10 | FR-07/17 | BR-01/10/21 | S2-F10-AC-01 | Snapshot estimator | Customer reads and wait panel | S2-TEST-21, S2-TEST-22 | #20 |
| F-04/08/10 | FR-07/08/15/17/22 | BR-10–12/21 | S2-F10-AC-02 | Scoped projections and refresh | Customer reads, dashboard and board | S2-TEST-23, S2-TEST-24, S2-TEST-26 | #20 |

### Baseline traceability and changes to verification

Carry forward the original [Sprint 1 Part B matrix](../sprint-1/specification.md) and [Lab 7 STS traceability](../lab7/sts-revision.md), including original issue links and historical results. The table below identifies where Sprint 2 execution retains or revises those assertions. Existing DB fixture factories that directly insert active entries must assign eligible counters. Keep historical tests and evidence at their original commits.

| Feature / requirement | Prior criteria and tests | Sprint 2 verification |
| --- | --- | --- |
| F-01/02 · FR-01–04/23/24 · BR-09/11/13/14/28 | AC/TEST-001–015, L7-AC-01/12–15 and corresponding Lab 7 cases | Retain auth, role, true unassignment, health and repeat provisioning. Use shared A/B seed expectations. Carry forward L7-007 with S2-TEST-09, including revocation with a live session. Extend seed and restart with S2-TEST-17/18/25. |
| F-03 · FR-05/06 · BR-03–06/15/27 | AC/TEST-016–024, L7-AC-10/13/15 | Retain routing, joins, sequence and cross-queue duplicate prevention. Strengthen TEST-019/020 with a simultaneous R/S join by one customer in S2-TEST-25. Add cancellation rejoin in S2-TEST-01/02 and repeat join after NO_SHOW in S2-TEST-23. |
| F-04 · FR-07/08/22 · BR-10/12 | AC/TEST-025–031 | Retain owner/foreign access and the legacy public field allowlist. Verify the extended list against its separate allowlist in S2-TEST-24. Revise exact private DTO tests for additive nullable fields. Extend board occupancy and WAITING-only assertions with S2-TEST-23/24. |
| F-05 · FR-09–12 · BR-01/02/06/08/09/11/17/26/28 | AC/TEST-032/033/035–039/041–044; L7-AC-02–06/08/09/12–14 | Retain valid service order, terminal immutability, OPEN guard, distinct actors and FIFO. Supply compatible counters. Update operator desk mocks/journeys, replace queue-selector and 0/1 assertions with both queue sections and per-counter state. Add S2-TEST-10/11/12/19. |
| F-05/09 · FR-09/16 · BR-07/16/20 | AC/TEST-034/040, TEST-056, L7-AC-07/11 and L7-011/015 | Retain one winner when calls contend in the same queue. Test independent R/S calls and preserved FIFO under contention. S2-TEST-12–16/20. |
| F-05/08/09 · FR-11/12/15/16/22 | TEST-043/057, L7-005/010/018/019/020 | Keep handoff, audit atomicity and independent-queue lock checks. Use distinct counters for independent-queue tests. Replace selected-queue stale desk assumptions with scoped dashboard refresh and entry-specific controls. S2-TEST-08/10–12/17/27. S2-TEST-27 extends TEST-041 and L7-020 with rollback assertions for counter reservation and release. |

Affected executable suites include `operator-workflow.test.ts`, `party-routing.test.ts`, `lab7-regression.test.ts`, `queue-views.test.ts`, `public-board.test.ts`, operator desk and Lab 7 UI suites, and the operator workflow, party routing, Sprint 1 and Lab 7 browser journeys. Keep baseline unit routing and numbering assertions. Extend lifecycle unit fixtures for the new legal edges, and invert only the old assertion that those named edges are unavailable.

### Issue #17 review checklist

| Criterion | Review readiness |
| --- | --- |
| S2-AC-001 | Parts A–E and companion API/UI cover all five features. |
| S2-AC-002 | Shared Lab 7 scope and actual-actor handoff specified and carried into tests. |
| S2-AC-003 | Part D records the selected F-09 scope and rationale. |
| S2-AC-004 | Part A defines permissions, rules and state graph. |
| S2-AC-005 | Part F maps all feature acceptance criteria to planned STS cases. |
| S2-AC-006 | Part F carries forward Sprint 1 and Lab 7 traceability and records revisions. |
| S2-AC-007 | Contracts finalized for teammate review. Both teammates’ sign-off on Issue #17 is pending. |

Reviewers should check the historical Part D proposal against its superseding decision, walk through same-counter contention, same-head races and dedicated-counter ETA, and check the migration/rollback boundary against real deployment assumptions. The earlier prerequisite to obtain both teammates’ sign-off before implementation remains an unverified historical process obligation; implementation is now integrated and does not establish that approval. Record actual contract and implementation review in #21 before release. Git operations remain the user's responsibility.
