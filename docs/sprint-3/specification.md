# Sprint 3 engineering specification

> Current Phase 3 package: [acceptance coverage](acceptance-coverage.md), [requirements traceability](requirements-traceability.md), [remaining work and documentation review](remaining-work.md). Earlier phase statements below are historical records; all new product implementation and verification remain pending.

**Draft v0.2 — Phase 2 — 29 November 2026 (Asia/Bangkok). Pending teammate review.**

[Plan](sprint-plan.md) · [API](api-spec.md) · [UI](ui-spec.md) · [STS](tests.md) · [Sprint 2 specification](../sprint-2/specification.md)

Documentation baseline: `051db41a8f925a255212efaa02860654197f2c36`; application baseline and historical evidence limits remain those recorded in the plan. This document proposes contracts, not implemented behavior. Every new acceptance criterion below is **PLANNED / NOT RUN / NOT ACCEPTED**. No production code, migration or executable test is supplied. F-11–F-14 are existing inventory IDs; `S3-F11-AC-*` through `S3-F14-AC-*` and `S3-TEST-*` are new proposed Sprint 3 identifiers, not historical requirements or results.

## Part A — Software requirements specification

### Scope and maintained baseline

Implement later, after approval: F-11 priority, F-12 queue availability, F-13 reports and F-14 simulated notifications under issues [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) and [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24). Issue [#22](https://github.com/Kerris812/CPE334_FinalProject/issues/22) owns these drafts; [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) owns integrated hardening/release. The original requirement inventory is in [Sprint 1 Part A](../sprint-1/specification.md). No new baseline FR, BR or NFR is invented.

Retain Queue R for parties 1–4 and only Counter R; Queue S for 5–8 and only Counter S. Both operators use persisted assignments to both queues, with no exclusive actor ownership. Maintain at most one combined CALLED/SERVING entry per queue and counter, independent R/S progress, immutable queue numbers, customer duplicate-active protection, customer ownership, actual-actor audit and atomic transitions. Preserve WAITING-only cancellation, staff reason rules, inclusive 300000 ms manual CALLED-only no-show, terminal immutability and historical counter associations. Time alone never terminates an entry. [CR-L7-01](../lab7/system-sds-revision.md) and the [approved dedicated design](../sprint-2/issue-19-design-decision.md) supersede old C1/C2 examples.

Sessions, role/assignment checks, public allowlists, authoritative polling, conflict recovery and the Issue #21 clock/rejoin corrections remain. Default FIFO results must be identical to Sprint 2. A new configurable rule is an explicit proposed BR-01 extension under FR-18/BR-22, never a blanket removal of FIFO. No extra counter, role, external notification provider, browser-authoritative aggregation or unrelated visual redesign is proposed.

### Requirement mapping and acceptance index

| Feature | Existing primary requirements | Supporting requirements | New acceptance criteria | Planned STS |
| --- | --- | --- | --- | --- |
| F-11 | FR-18; BR-22 | FR-03/09/12/17/22/24; BR-01/02/05/07/11/16/20/21/28; NFR-01/05/06/12/13/15 | S3-F11-AC-01–12 | S3-TEST-01–15, 51–55 |
| F-12 | FR-19; BR-06/23 | FR-03/05/09–14/16/22/24; BR-07/11/17/18/19/20/26/28; NFR-01/05/06/13/15 | S3-F12-AC-01–09 | S3-TEST-16–27, 51–55 |
| F-13 | FR-20; BR-24 | FR-03/12/22; BR-10/11/12/28; NFR-01/04/08/12/13/15 | S3-F13-AC-01–10 | S3-TEST-28–39, 51–55 |
| F-14 | FR-21; BR-25 | FR-07/12/22/24; BR-10/12/17/26/27; NFR-01/04/06/12/15 | S3-F14-AC-01–10 | S3-TEST-40–50, 51–55 |

The numbered AC in Part E are normative proposed behavior. The [STS](tests.md) maps every AC to detailed planned cases; the Phase 3 acceptance matrix and whole-project traceability are outside this phase.

## Part B — Feature inventory

| ID/title | Business objective | Dependency and scope |
| --- | --- | --- |
| F-11 Priority Queue Policy | Let staff give documented priority without losing deterministic order or starving standard parties. | F-05/F-09/F-10 and F-12 shared configuration transactions; per queue, two classes, FIFO default. |
| F-12 Queue Availability Management | Stop intake/calling during a pause or closure while preserving customer records and safe completion. | Existing state guards and dedicated capacity; add authorized commands, audit and UI. |
| F-13 Service Reports and Analytics | Give assigned operators reproducible totals and duration samples for operational review. | Persisted lifecycle timestamps; reads only, no customer identity export. |
| F-14 Simulated Notifications | Demonstrate durable private lifecycle messages without actual external delivery. | Existing committed entry events, additive eligibility and persisted projection; independent of service success. |

## Part C — System-level SDS

### Proposed System SDS v3.0

```mermaid
flowchart LR
  C[Existing customer React views] --> API[Existing Express session and role guards]
  O[Existing operator desk] --> API
  P[Existing public board] --> PUB[Existing public allowlist routes]
  O --> RU[Proposed report view]
  RU --> API
  C --> NU[Proposed private notification panel]
  NU --> API
  API --> BASE[Existing lifecycle and ownership services]
  API --> CFG[Proposed configuration and effective ordering]
  API --> REPORT[Proposed PostgreSQL reporting]
  API --> NH[Proposed owner notification history]
  BASE --> DB[(Existing PostgreSQL plus proposed additive extensions)]
  CFG --> DB
  REPORT --> DB
  NH --> DB
  PUB --> DB
  WORK[Proposed in-process notification reconciler] --> DB
```

Keep the current modular monolith and same-origin `/api/v1`; no broker, provider or new deployment service. API and UI shapes are in their companion documents. Names below are proposed logical models, not files or migrations already created.

### Proposed data extensions v3.0

```mermaid
erDiagram
  Queue ||--o{ QueueEntry : "existing entries"
  Queue ||--o{ QueueControlEvent : "proposed configuration audit"
  User ||--o{ QueueControlEvent : "existing actor, proposed relation"
  QueueEntry ||--o{ QueueEvent : "existing lifecycle audit"
  QueueEvent ||--o| Notification : "proposed eligible projection"
  User ||--o{ Notification : "proposed recipient"
  QueueEntry ||--o{ Notification : "proposed private history"
  Queue {
    uuid id PK
    enum state "existing"
    enum orderingPolicy "proposed FIFO default"
    bigint configurationVersion "proposed 0 default"
    smallint priorityStreak "proposed 0..2"
  }
  QueueEntry {
    uuid id PK
    bigint sequence "existing immutable"
    enum priorityClass "proposed STANDARD default"
  }
  QueueEvent {
    uuid id PK
    boolean notificationEligible "proposed false default"
  }
  QueueControlEvent {
    uuid id PK
    uuid queueId FK
    uuid actorId FK
    uuid entryId "nullable FK"
    enum kind
    bigint version
    json before
    json after
    string reason
    timestamptz occurredAt
  }
  Notification {
    uuid id PK
    uuid sourceEventId FK
    uuid entryId FK
    uuid recipientId FK
    enum type
    enum deliveryStatus
    smallint attempts
    timestamptz nextAttemptAt "nullable"
    timestamptz simulatedAt "nullable"
  }
```

| Proposed field/model | Exact persistence and integrity rule |
| --- | --- |
| Queue.orderingPolicy | Enum FIFO or PRIORITY, non-null FIFO default for all existing/new queues. |
| Queue.configurationVersion | Nonnegative bigint, initially 0; increment exactly once per effective policy, availability or entry-priority edit, never on a no-op, join, cancellation or call. JSON decimal string avoids JS integer loss. Reject writes at bigint maximum safely with 409 CONFIGURATION_VERSION_EXHAUSTED. |
| Queue.priorityStreak | Integer 0–2, initially 0; durable scheduling state defined in F-11. Calls update it atomically; state changes do not reset it. |
| QueueEntry.priorityClass | Enum STANDARD or PRIORITY, non-null STANDARD default/backfill. Staff may change only WAITING entries; join cannot set it. The assigned operator may set either class for any WAITING party at staff discretion, recorded by reason; no external eligibility proof, identity/age/disability inference or sensitive evidence is required or stored. |
| QueueControlEvent | Append-only UUID record; required queue, current operator actor, reason, server UTC time, kind POLICY_CHANGED / STATE_CHANGED / PRIORITY_CHANGED, resulting version. Unique `(queueId,version)`; FK restrict deletion. POLICY snapshots exactly `{orderingPolicy,priorityStreak}`, STATE `{state}`, PRIORITY `{entryId,priorityClass}`; entryId required only for PRIORITY. Version is sequential for configuration changes, not lifecycle events. Do not fake a QueueEntry/QueueEvent for queue configuration. |
| QueueEvent.notificationEligible | Boolean false default and false backfill for all existing events. Only new successful CALLED/COMPLETED/CANCELLED/NO_SHOW event writers explicitly set true after release cutover. Existing JOINED/STARTED and all historical rows stay false. Immutable after insert. |
| Notification identity | UUID; sourceEventId, entryId and recipientId required restrict-delete FKs. Source entry and owner must match, event eligibility/type must match. Enforce in projection transaction and persistence constraint/trigger. Unique `(sourceEventId,recipientId,type)`; source event identifies one type and owner. |
| Notification content | Type CALLED / COMPLETED / CANCELLED / NO_SHOW; immutable displayNumber snapshot and queueCode snapshot from entry; occurredAt copied from event; createdAt server time. No actor, staff reason, customer name/email, phone or free-form message payload. Message is a fixed template by type, see UI. |
| Notification delivery | PENDING / SIMULATED / FAILED; attempts 0–5; nextAttemptAt; lastAttemptAt; simulatedAt; lastErrorCode null or SIMULATION_FAILED; updatedAt. All UTC timestamptz. PENDING initially attempts 0 and nextAttemptAt=createdAt. SIMULATED requires simulatedAt, nextAttemptAt null and error null. FAILED requires attempts=5, nextAttemptAt/simulatedAt null and safe error code. No real delivery fields. |
| Proposed indexes | WAITING order lookup `(queueId,status,priorityClass,sequence)` retaining existing indexes/constraints; control events `(queueId,version)`; report partial terminal timestamp indexes per COMPLETED/CANCELLED/NO_SHOW including queueId; notification `(recipientId,occurredAt DESC,id DESC)`, unique source key and due PENDING `(nextAttemptAt,id)`; eligible QueueEvent partial index `(occurredAt,id) WHERE notificationEligible=true`. Validate query plans later on representative data. |

Future additive migration must preserve all original columns, immutable-number triggers, queue/counter/customer partial uniqueness and composite counter FK. Populated backfill, clean migration, repeated non-destructive seed and restart tests are required. Do not reset queue states/sequences on seed. Rolling out eligible writers requires excluding incompatible old application revisions and jobs; deployment/rollback is a later authorized release operation. Old code ignoring policy could violate ordering, so mixed writers are not supported once PRIORITY is enabled.

### Transaction and read consistency

Maintain existing locks: customer-owned join/cancel acquires customer then queue; operator writes acquire queue, revalidate active operator and hold current assignment through commit, then dedicated counter when needed. New config/priority writes use the same queue lock and authorization protocol; they never lock a customer after queue. Assignment removal must serialize against that held assignment. Read entry-to-queue once to locate lock, then re-read entry/status inside it. Resolve queue and owner from storage, never trusted request fields. Retain database constraints as the last integrity boundary.

Within the lock: authorize → validate target and body → check expected configuration version → validate legal change/status → update and append control audit atomically. No-op with current version returns unchanged 200 and no audit/version bump. A stale no-op still returns 409 CONFIGURATION_CHANGED. Failed audit inserts roll back every field/version. Configuration errors reveal no data outside authorized scope.

Call-next remains authorize → OPEN → dedicated eligibility/occupancy → optional configuration version → expected head/empty. The head is calculated using the locked current policy/streak/classes. Selection, CALLED timestamp, reservation, streak and lifecycle event commit together. A provided stale version returns CONFIGURATION_CHANGED even if the same head remains; a matching version with changed head returns QUEUE_HEAD_CHANGED. Busy/unavailable guards retain precedence. Legacy request compatibility is detailed in API.

Dashboard/desk, customer position/ETA, reports and notification-history pages each read one PostgreSQL repeatable-read snapshot with one server as-of. Assigned scope is read in that snapshot; revocation committed before snapshot denies/removes scope, and the next read must not retain it. Cross-page report/history snapshots can change between requests; each response labels asOf and the UI replaces a whole result, never sums pages from different snapshots as authoritative totals.

## Part D — Change and approval record

| Proposed decision | Rationale and approval needed |
| --- | --- |
| D3-01: per-queue FIFO/PRIORITY, staff-assigned STANDARD/PRIORITY, two-call fairness | Original FR-18 does not specify scope, categories or starvation bound. Approve these concrete semantics and BR-01 extension before implementation. No customer self-priority or new eligibility workflow. |
| D3-02: one version shared by state/policy/priority edits | Prevent lost concurrent operator updates; durable streak is scheduling state rather than configuration. Approve API additions and no-op behavior. |
| D3-03: any distinct availability transition | PAUSED is temporary interruption; CLOSED is end-of-session intake/calling closure. Both preserve records and allow existing service to finish; neither resets the day or numbering. |
| D3-04: terminal-event report cohorts, Bangkok dates, 31-day maximum | Makes totals auditable without mixing join-date and completion-date populations. Approve numeric units, duration denominators and report limits. |
| D3-05: eligible-event cutover and separate in-process simulation | Avoid old-history notification flood and isolate delivery failures. Approve no historical backfill, finite retries and no operator retry/history API. |

All D3 decisions remain **PENDING TEAMMATE REVIEW**, including proposals carried from Phase 1. User review/commit of Phase 1 is not asserted to approve every business decision. This phase does not change earlier contracts in place or claim later remote-main code has been reconciled.

## Part E — Feature-level SDS

### F-11 — Priority Queue Policy

**Objective / requirements / actors:** FR-18 and BR-22 with mappings in Part A. Assigned active operators configure their queues and set a WAITING party's class with a mandatory reason. Customers only see their own effective position/ETA and a non-identifying policy explanation. Public board receives no policy/class data. Preconditions: authenticated authorized actor, stored target queue/entry, valid expected version and reason; calling also requires OPEN and idle dedicated capacity.

**Effective ordering algorithm v3.0:** FIFO selects all WAITING entries by immutable sequence ASC and ignores stored classes. PRIORITY simulates the following until the waiting set is empty, starting from the queue's persisted streak `s`:

1. If both classes have entries and `s < 2`, remove the lowest-sequence PRIORITY and set `s=min(2,s+1)`.
2. If both exist and `s=2`, remove the lowest-sequence STANDARD and set `s=0`.
3. If only STANDARD exists, remove its lowest sequence and set `s=0`. If only PRIORITY exists, remove its lowest sequence and set `s=min(2,s+1)`.

The simulated list is the one authoritative waiting order for head preview, dashboard list, customer rank and ETA. Simulation never writes. A committed PRIORITY call persists the `s` after its first removal only; future predictions are conditional on no new arrivals/edits. A FIFO call leaves streak 0. Successful policy change in either direction resets streak 0; same-policy no-op does not. Availability changes, joins, priority edits, cancellations, service completion and no-show do not reset streak. Empty queues retain streak until a policy change or next call; this prevents emptiness/priority-only traffic from granting extra priority bursts. Previously stored classes survive switching FIFO and back. Changing a class never changes sequence, number or an active entry.

For a standard party with `k` older STANDARD parties, at most `3k+2` other successful selections precede it under PRIORITY, assuming it remains WAITING and progress continues: at most two priority selections before each standard selection, with later standard parties unable to overtake. Closed/paused service or no calls provides no time bound; operators repeatedly reclassifying parties or resetting policy can defeat this bound, so audit/review is required. No automatic aging or policy changes are proposed.

Example: sequences `1:S, 2:P, 3:P, 4:P, 5:S`, initial streak 0 → `2,3,1,4,5`. At streak 2 → `1,2,3,5,4`. Equal class always sequence ASC. Cancellation of the preview or any edit requires a fresh preview before retry; conflicts never replay calls automatically.

**Rank and ETA:** WAITING position is the one-based effective-list index in one snapshot, including non-OPEN queues. Preserve Sprint 2 history filtering before cap: same-queue COMPLETED, completedAt≤asOf, present serving/completed, positive duration; order completedAt DESC / ID ASC, take most recent 20; use mean only with at least five valid samples, otherwise D=600000 ms. Free availability A=0; SERVING A=max(0,D−elapsed); CALLED A=D+max(0,300000−elapsed); elapsed=max(0,asOf−timestamp), legacy missing timestamp gives zero elapsed. ETA=ceil((A+(position−1)D)/60000), round only once. Non-OPEN/missing own counter retains position and null ETA; non-WAITING gives both null. Other queue has no effect. Explain that priority and new arrivals can change estimates. API/UI additions expose no other party's identity or class to customers.

**Workflow / postconditions:** operator reads config/list, selects policy or party class, supplies reason and confirms; server locks/revalidates version, persists edit+actual-actor audit, then UI refreshes authoritative list. No-op returns current state. Alternative stale edit/called party/revoked scope fails without writes. On call, the locked head and streak advance once. No active reservation is preempted.

```mermaid
sequenceDiagram
  title Priority selection v3.0 - proposed ordering inside existing lifecycle
  participant O as Existing operator UI
  participant A as Existing guarded call API
  participant Q as Proposed effective-order service
  participant D as PostgreSQL
  O->>A: call-next(counterId, expectedEntryId, expectedConfigurationVersion)
  A->>D: Lock queue; revalidate assignment; lock dedicated counter
  A->>Q: Current OPEN state, idle capacity, policy, streak, WAITING entries
  Q-->>A: Effective head and next streak
  alt matching preview and version
    A->>D: Atomic CALLED, counter, streak and eligible lifecycle event
    D-->>A: Commit
    A-->>O: 200 OperatorEntry
  else stale or unavailable
    A-->>O: 409; no writes; refresh
  end
```

| Acceptance criterion | Required outcome |
| --- | --- |
| S3-F11-AC-01 | Existing/new queues default FIFO; same inputs produce identical baseline FIFO selection and estimates despite classes. |
| S3-F11-AC-02 | Only assigned active operators change per-queue policy/class; customer join cannot set priority; enums, reason and version validate. |
| S3-F11-AC-03 | PRIORITY uses the exact deterministic simulation, equal-class sequence tie-break and two-call fairness/reset rules. |
| S3-F11-AC-04 | A standard waiter obeys the stated selection bound under its assumptions; no claim of wall-clock or administrative-reset fairness. |
| S3-F11-AC-05 | Policy/class edits atomically persist before/after, reason, actual actor/time/version; current no-op adds nothing, failed audit rolls back. |
| S3-F11-AC-06 | Concurrent config/call/class/cancel requests serialize; stale version/head is rejected without double selection or lost edits. |
| S3-F11-AC-07 | Priority never bypasses OPEN, assignment, dedicated eligibility or queue/counter capacity; R/S remain independent. |
| S3-F11-AC-08 | All read projections use the same snapshot effective order and unchanged ETA duration/availability arithmetic. |
| S3-F11-AC-09 | Reordering preserves immutable numbers, active reservations, terminal history and duplicate-active protection. |
| S3-F11-AC-10 | Policy/classes/streak/version/audit survive restart and additive migration; historical entries backfill STANDARD without renumbering. |
| S3-F11-AC-11 | Operator controls show effective policy/order and recover from conflicts/auth/errors; customer own explanation/position is private and accessible. |
| S3-F11-AC-12 | Changes affect existing WAITING entries immediately after commit, never CALLED/SERVING, and FIFO toggles/reset semantics match this contract. |

**Feature DoD (all unchecked):** approved D3-01/02 and AC; additive constraints/backfill; one shared ordering oracle; API and private UI; tests 01–15 and shared gates 51–55 actually executed with versions; preserved FIFO/capacity/privacy; teammate review and recorded acceptance. Risks: administrative fairness resets, divergent rank/selection, stale previews and mixed old writers. Proposed changes span DB/domain/API/private UI/tests; no change to auth mechanism, counter architecture, public DTO or real messaging infrastructure.

### F-12 — Queue Availability Management

**Objective / requirements / actors:** FR-19, BR-06/23 with Part A mappings. Assigned active operators change the stored target queue. Customers cannot change availability. Preconditions: current assignment, existing queue, exact expected version, valid reason/state. MAIN: read → choose distinct target → explain/confirm → lock/auth/version → commit state+audit → refresh. Alternatives: current-version same state returns unchanged 200; stale same state conflicts; invalid enum 422; denied scope 403; no partial change. Postcondition is persisted state with all prior records/capacity preserved.

| From | Permitted target | Operational meaning |
| --- | --- | --- |
| OPEN | PAUSED, CLOSED | Stop new joins and calls immediately on commit. |
| PAUSED | OPEN, CLOSED | Resume or close intake/calling. |
| CLOSED | OPEN, PAUSED | Explicit reopen or prepare paused service; never reset entries/numbers. |
| Any state | Same state | Current-version no-op, no audit/version increment; stale version still conflicts. |

```mermaid
stateDiagram-v2
  direction LR
  state "OPEN (existing enum)" as OPEN
  state "PAUSED (existing enum)" as PAUSED
  state "CLOSED (existing enum)" as CLOSED
  OPEN --> PAUSED: proposed authorized versioned command
  OPEN --> CLOSED: proposed authorized versioned command
  PAUSED --> OPEN: proposed authorized versioned command
  PAUSED --> CLOSED: proposed authorized versioned command
  CLOSED --> OPEN: proposed authorized versioned command
  CLOSED --> PAUSED: proposed authorized versioned command
```

**Availability workflow v3.0:** PAUSED means temporary interruption, CLOSED means intake/calling closed until explicit staff change. Both block joins and new calls with QUEUE_NOT_OPEN, preserve all WAITING and CALLED/SERVING entries, numbering, timestamps and counter links. CALLED may start-service or eligible manual no-show; SERVING may complete; owner/staff WAITING cancellation remains legal. No automatic release/cancellation/no-show and no return-to-WAITING edge. Policy/class configuration remains possible while unavailable, with normal guards. Queue-specific locks serialize state edits against joins/calls; whichever commits first defines the legal outcome. Other queue's state/progress remains untouched. Customer GET /queues already lists only OPEN; own WAITING detail gains queueState to explain retained position/null ETA. Returning OPEN makes subsequent snapshot estimates available normally.

| Acceptance criterion | Required outcome |
| --- | --- |
| S3-F12-AC-01 | All six distinct transitions and same-state no-op obey the transition table and version rules. |
| S3-F12-AC-02 | Current assignment/active session/role and strict body validation guard every state command; no queue guessing grants access. |
| S3-F12-AC-03 | State, version and exact actual-actor before/after audit commit together, rollback together and survive restart. |
| S3-F12-AC-04 | PAUSED/CLOSED reject new joins and calls, including priority/legacy call forms, with no sequence/event/occupancy writes. |
| S3-F12-AC-05 | Existing WAITING/CALLED/SERVING rows and immutable numbers persist; allowed start/complete/cancel/manual no-show remain intact. |
| S3-F12-AC-06 | Concurrent change/join/call and two state edits serialize predictably; no stale overwrite or post-close call slips through. |
| S3-F12-AC-07 | Changing R never changes S, releases its counter or blocks independent S progress. |
| S3-F12-AC-08 | Non-OPEN WAITING retains effective position with null ETA; reopening restores estimates; non-WAITING retains null position/ETA. |
| S3-F12-AC-09 | Operators/customers see accurate availability and recover via authoritative refresh; controls and status are accessible across maintained widths. |

**Feature DoD (all unchecked):** D3-02/03 approved, six transition/no-op/error cases implemented, audited versioned commands/UI, real tests 16–27 and shared gates 51–55 with restart/race results, retained termination/capacity tests and reviewed acceptance. Risks: mistaking baseline guards for management, stale operator state, accidental blanket lifecycle blocking. DB/config service/API/private UI change later; no new lifecycle states, no queue/counter reassignment, no public response expansion, no auth replacement.

### F-13 — Service Reports and Analytics

**Objective / requirements / actors:** FR-20/BR-24; supporting mappings Part A. OPERATOR only, scoped to current persisted assignments. CUSTOMER/anonymous have no reporting access. No user/counter/actor filter or customer identity export. A reports page uses summary and paginated terminal-entry rows for the same explicit filters. Default dates are the server's current Bangkok calendar date, fixed by a returned asOf; see API for defaults. No changes to lifecycle write behavior or ETA sampling.

**Metric contract v3.0:** `fromDate` and `toDate` are real Gregorian `YYYY-MM-DD` Bangkok dates, both inclusive; normalize to `[fromDate 00:00:00+07:00, day-after-toDate 00:00:00+07:00)` UTC. Range 1–31 days inclusive. UTC timestamps are stored/output; UI labels Bangkok. Restrict accepted dates to 2000-01-01–2099-12-31, toDate not after server Bangkok today; future event timestamps beyond asOf are excluded even if corrupt data falls in the date window. Exclude missing terminal timestamps and return excluded counts as defined below, rather than substituting joinedAt/updatedAt.

Allowed statuses are COMPLETED, CANCELLED, NO_SHOW; omitted status means all three, one supplied status limits the entire population including count and duration denominators. Queue filter omitted means all assigned queues; explicitly unassigned queue is 403, not a silently empty result. No assignments returns 200 zero summary/empty queue and row lists. Validate requested filters even with empty scope. A row belongs if its current immutable terminal status is selected and that status's own completedAt/cancelledAt/noShowAt is in the half-open window and ≤asOf. WAITING/CALLED/SERVING never count. Counts are entry counts, not party-size guest totals or event counts.

| Metric | Exact calculation and inclusion |
| --- | --- |
| completedCount/cancelledCount/noShowCount | Count eligible terminal cohort by corresponding status, using that status's terminal timestamp. Nonselected statuses count 0. totalCount is their sum. |
| waitingSampleCount / averageWaitingDurationMs | Within the selected cohort, only COMPLETED and NO_SHOW with calledAt/joinedAt present, joinedAt≤calledAt≤terminalAt and calledAt−joinedAt>0. Sample is calledAt−joinedAt. CANCELLED never has a wait sample; do not interpret cancellation dwell as waiting-to-call. |
| serviceSampleCount / averageServiceDurationMs | Within selected COMPLETED cohort only: calledAt/servingAt/completedAt present, joinedAt≤calledAt≤servingAt<completedAt; sample completedAt−servingAt>0. |
| invalidWaitingSampleCount | Selected eligible COMPLETED/NO_SHOW rows that fail the wait sample predicate (including zero duration). |
| invalidServiceSampleCount | Selected eligible COMPLETED rows that fail the service predicate. |
| missingTerminalTimestampCount | Selected terminal statuses within authorized queue scope with null matching terminal timestamp, regardless of requested dates because they cannot be assigned a date. Explicitly labelled all-date data-quality count; excluded from totalCount, rows and means. |
| Averages and groups | PostgreSQL integer millisecond sample durations, numeric SUM/COUNT; round final mean to nearest integer millisecond, .5 upward, never round samples first. No samples → null average with sampleCount 0; counts always 0 or positive integers. Overall means use summed samples/counts, never mean of queue means. Include every selected authorized queue in code ASC order, even zero rows. |

Use epoch differences at millisecond precision (truncate submillisecond stored timestamp precision for each timestamp before subtraction); SQL numeric arithmetic avoids floating overflow. API counts/durations must fit JS safe integers, otherwise fail 500 safely rather than emit imprecise totals. Invalid non-null timestamps still allow counts if terminal timestamp is eligible, but invalidate relevant duration sample. Averages describe the selected terminal population, not all joins or live wait forecasts. Per-row waiting/service durations use the identical predicates, null when invalid/inapplicable.

**Synthetic fixture RF-1 (not execution evidence):** all dates below 28 November 2026, Bangkok; each entry is a different customer, sequences/numbers immutable. asOf=2026-11-29T03:00:00.000Z; filter 2026-11-28..2026-11-28, all assigned queues/statuses. R/S historical terminal counter links are retained where applicable.

| Row | Queue/status | Joined / called / serving / terminal Bangkok | Expected wait ms / service ms |
| --- | --- | --- | --- |
| A | R COMPLETED | 09:00 / 09:10 / 09:12 / 09:20 | 600000 / 480000 |
| B | R COMPLETED | 10:00 / 10:20 / 10:21 / 10:31 | 1200000 / 600000 |
| C | R CANCELLED | 11:00 / null / null / 11:05 | null / null |
| D | R NO_SHOW | 12:00 / 12:15 / null / 12:20 | 900000 / null |
| E | S COMPLETED | 13:00 / 13:05 / 13:06 / 13:10 | 300000 / 240000 |
| F | S COMPLETED legacy | 14:00 / 14:05 / null / 14:20 | 300000 / null |
| G | S NO_SHOW legacy | 15:00 / null / null / 15:10 | null / null |
| H | R COMPLETED boundary | 27 Nov 23:40 / 23:50 / 23:55 / 28 Nov 00:00 | 600000 / 300000 |
| I | R COMPLETED boundary | 28 Nov 23:40 / 23:50 / 23:55 / 29 Nov 00:00 | excluded (upper boundary) |
| J | R CANCELLED legacy | 28 Nov 16:00 / null / null / null | excluded; missing-terminal quality count 1 |

Hand calculations: UTC interval is `[2026-11-27T17:00:00.000Z,2026-11-28T17:00:00.000Z)`. Included A–H = 8 rows: completed 5, cancelled 1, no-show 2. Wait samples A/B/D/E/F/H sum 3900000 / 6 = **650000 ms**; invalid wait G=1. Service samples A/B/E/H sum 1620000 / 4 = **405000 ms**; invalid service F=1. R: totals 5 (3 completed/1 cancelled/1 no-show), wait 3300000/4=825000, service 1380000/3=460000. S: totals 3 (2/0/1), wait 600000/2=300000, service 240000/1=240000. Missing terminal count R=1/S=0. COMPLETED-only: total 5, wait 3000000/5=600000, service 405000; NO_SHOW-only: total 2, wait 900000/1=900000, service null; CANCELLED-only: total 1, both means null. Empty date/scope has zero totals and null means (quality count remains all-date scoped). No values above are measured results.

```mermaid
flowchart LR
  titleNode[Reporting data flow v3.0 - proposed]
  F[Operator filters] --> G[Existing session plus current assignment scope]
  G --> V[Proposed strict dates and terminal status validation]
  V --> SQL[Repeatable-read PostgreSQL cohort and numeric aggregates]
  E[(Existing QueueEntry timestamps)] --> SQL
  SQL --> S[Summary and per-queue metrics]
  SQL --> T[Deterministic keyset terminal rows]
  S --> UI[Proposed cards and semantic table]
  T --> UI
```

**Workflow:** choose dates/queue/status and Apply; backend validates, snapshots scope and computes; UI replaces complete summary, labels filters/asOf and loads first row page. Alternative invalid filter shows 422 fields without replacing prior labelled result; revoked scope clears restricted data; empty is a successful zero result. Row pagination orders terminalAt DESC then UUID DESC, stable tie-break within the snapshot. Changing filters resets cursor. Summary and row APIs may have different asOf: UI displays each and never treats their combination as a transactionally identical export.

| Acceptance criterion | Required outcome |
| --- | --- |
| S3-F13-AC-01 | Only active assigned operators obtain reporting for their current queue scope; explicit foreign scope denied; no assignments yields zeros. |
| S3-F13-AC-02 | Valid Bangkok dates normalize half-open UTC bounds; calendar/31-day/future and strict queue/status/query rules validate with field errors. |
| S3-F13-AC-03 | Terminal counts use exact per-status inclusion timestamp, never joined/updated/event time; missing terminal timestamps are disclosed separately. |
| S3-F13-AC-04 | Wait/service eligibility, integer sample arithmetic, denominators and rounded means match metric definitions and RF-1. |
| S3-F13-AC-05 | Empty/inapplicable/invalid samples yield explicit zero counts/null means, not NaN, fabricated zero-duration averages or errors. |
| S3-F13-AC-06 | PostgreSQL authoritative aggregate/per-queue/overall values use one snapshot, correct weighted means and deterministic ordering. |
| S3-F13-AC-07 | Row pagination is bounded, ordered terminalAt DESC/ID DESC, filter-bound, excludes out-of-scope/active rows and exposes only approved fields. |
| S3-F13-AC-08 | Date/queue/status filters and safe cards/table provide loading/empty/success/error/conflict-scope recovery, keyboard and responsive behavior. |
| S3-F13-AC-09 | Reporting is read-only/private, contains no customer/actor/contact/reason/session data and does not change public board or ETA rules. |
| S3-F13-AC-10 | Reporting uses bounded queries/index review; final candidate retains measured original NFR-08 join/read/call gate and records report latency separately. |

**Feature DoD (all unchecked):** D3-04 approved, exact SQL/DTO/filters/UI and RF-1 fixtures, tests 28–39 plus shared 51–55 executed with real artifacts, query plan and performance measurements, privacy/scope review and acceptance. Risks: ambiguous cohorts, average-of-averages, timezone edges, missing legacy timestamps and pagination during live changes. Proposed API/service/UI/index additions only; no lifecycle status/timestamp rewriting, no browser-authoritative computation, no chart/export/external analytics dependency.

### F-14 — Simulated Notifications

**Objective / requirements / actors:** FR-21/BR-25 and Part A mappings. The owning CUSTOMER reads its persisted history. Operators have no notification-history or retry API, including for assigned customers; they continue seeing lifecycle state in the desk. Public board has no message/recipient/delivery metadata. The worker is an internal application responsibility, not a session role or HTTP endpoint.

| Type | Committed source | Recipient / fixed meaning |
| --- | --- | --- |
| CALLED | WAITING→CALLED, eventType CALLED | Entry owner: queue number called; return to the desk. |
| COMPLETED | SERVING→COMPLETED, eventType COMPLETED | Entry owner: service completed. |
| CANCELLED | WAITING→CANCELLED, eventType CANCELLED, either actor | Entry owner: queue entry cancelled. No staff reason/actor shown. |
| NO_SHOW | CALLED→NO_SHOW, eventType NO_SHOW, manual eligible action only | Entry owner: entry marked no-show. |

No JOINED/STARTED/policy/state/class notification is supported. No time-only notification, external SMS/email/browser push or permission prompt. At cutover, existing events backfill false; future successful approved source event writers set `notificationEligible=true` in the **same existing lifecycle audit transaction**. That mandatory audit/eligibility write retains baseline rollback semantics. Projection and simulated-delivery failures happen later and cannot roll back the committed entry/counter/event. Incompatible old writers must be excluded at release; historical events are not retrospectively eligible. An entry active before cutover can receive messages for subsequent eligible transitions.

**Reconciler and retry v3.0:** start one internal worker loop per API process after database readiness; immediately scan then every 5 seconds while idle; no overlapping loop in one process. Multiple instances are safe through row locks/uniqueness. Each tick processes at most 100 eligible source events lacking a notification, in occurredAt/ID ASC order within the cyclic traversal described below, followed by at most 100 due PENDING notifications ordered nextAttemptAt/ID ASC. Use short separate transactions and SKIP LOCKED; never hold lifecycle queue locks. Source scan repeatedly anti-joins all eligible events, not a high-water timestamp cursor that could miss late commits. Projection transaction locks source, validates immutable type/owner, inserts one PENDING row with fixed snapshots and commits. A projection failure leaves source discoverable, creates no partial row; log safe source ID/code only and retry next tick. A failing source is isolated per record so it cannot abort the rest of the batch. Use a non-durable cyclic traversal of unprojected candidates across ticks, wrapping to the oldest candidate on exhaustion; it is only a fairness aid, never a permanent eligibility cutoff. Thus a full first batch of failing sources does not permanently starve later valid sources, and late commits are revisited after wrap or restart. Diagnose integrity failures for later repair without marking delivery successful.

Delivery transaction locks one due PENDING row, increments attempts, sets lastAttemptAt and either marks SIMULATED with simulatedAt or records SIMULATION_FAILED. Failure attempts 1–4 schedule nextAttemptAt at lastAttemptAt + 5, 10, 20, 40 seconds respectively; attempt 5 marks FAILED with no nextAttemptAt. No attempts before due time, no sixth attempt, no automatic terminal reset. SIMULATED means the application persisted a simulation, never that a person received/read a message. The simulator makes **zero external delivery calls**. Unexpected transaction failure rolls back attempt changes and leaves the row retryable; worker failure leaves lifecycle success untouched. Restart rediscovers source gaps and due PENDING rows; it never duplicates SIMULATED/FAILED rows. No user-triggered retry or read/unread tracking in this scope; repairing terminal failures is a later reviewed maintenance action. Retention is indefinite for this course release; no deletion/purge feature.

```mermaid
sequenceDiagram
  title Simulated notification workflow v3.0 - proposed asynchronous projection
  participant L as Existing lifecycle service plus eligibility flag
  participant D as PostgreSQL
  participant W as Proposed internal reconciler
  participant C as Owner history UI
  L->>D: Atomic entry/counter/event eligible=true
  D-->>L: Commit lifecycle independently
  W->>D: Lock eligible unprojected event; insert unique PENDING
  W->>D: Lock due row; persist simulation or retry state
  Note over W,D: No external provider; failures remain retryable/FAILED
  C->>D: Through guarded API, own paginated history snapshot
  D-->>C: Persisted status, fixed message data; no staff details
```

**Workflow/postconditions:** customer opens My queue notification panel, GETs own history even after rejoin, sees type/number/time and explicitly simulated status; refresh/poll updates after worker persistence. Empty history says no simulated notifications; projection lag is allowed and cannot hide/undo actual queue state. No new historical-entry navigation is proposed; any existing detail API request still enforces backend ownership. Foreign entry filter returns 404 without existence disclosure; operators 403. UI read-only; GET never projects/delivers/acknowledges. Successful lifecycle returns immediately with its existing response, without notification promise or synchronous delivery wait.

| Acceptance criterion | Required outcome |
| --- | --- |
| S3-F14-AC-01 | Only the four approved successful lifecycle events are eligible, with entry owner as recipient; rejected actions create none. |
| S3-F14-AC-02 | Eligibility cutover excludes historical/JOINED/STARTED/config events; future transitions of old active entries remain eligible. |
| S3-F14-AC-03 | One durable immutable source/owner/type projection exists under duplicates, concurrent workers and crashes; no external delivery occurs. |
| S3-F14-AC-04 | Projection/delivery errors do not undo committed lifecycle state/counter/audit, while baseline lifecycle-audit failure still rolls back its transaction. |
| S3-F14-AC-05 | PENDING→SIMULATED or bounded retry→FAILED follows exact attempt/due-time/terminal rules with safe errors and no false success. |
| S3-F14-AC-06 | Restart/late commits recover missing projections/due work without a lossy cursor, duplicate messages or terminal replay. |
| S3-F14-AC-07 | History is owner-only across all owned entries; anonymous/operators/foreign filters are denied and no public/staff data leaks. |
| S3-F14-AC-08 | Read-only history uses bounded deterministic filter-bound pagination and explicit persisted timestamps/status; GET causes no writes. |
| S3-F14-AC-09 | Private UI shows fixed messages and simulated/pending/failed/empty/error states accessibly; polling cannot overwrite newer queue state. |
| S3-F14-AC-10 | Additive data/eligibility constraints, migration/seed and restart preserve audit/history; worker batches/faults cannot block other valid work. |

**Feature DoD (all unchecked):** D3-05 approved, eligibility/additive model/projector/simulator/history and UI implemented later, tests 40–50 and shared 51–55 executed with crash/fault/privacy evidence, no external network delivery verified, teammate review/acceptance. Risks: poison events, old writers, crash windows and users confusing simulation with delivery. Proposed DB/event eligibility/domain worker/API/private UI changes; no third-party dependencies, messaging credentials, broker, new public fields or synchronous notification dependency in service success.

## Part F — Requirements traceability and regression

Phase 2 provides the Part A feature mappings and [detailed STS](tests.md), not the Phase 3 full acceptance matrix. Retain genuine earlier test results only at their tested version; the historical 380-test Sprint 2 result is not evidence of this draft or current SHA. New acceptance files, executable tests, measurements and approvals remain pending.

### Common Sprint 3 Definition of Done — all pending

- Teammates approve D3-01–05, requirements, diagrams, API/UI/STS; any approved change is reconciled across all four contracts and later Phase 3 coverage.
- All four feature DoD and every new AC have actual implementation, tests, exact tested version and accepted evidence; full F-01–F-14 mandatory regression has no undisclosed skip/failure.
- Run unit/API/PostgreSQL/UI/E2E, backend type check, production builds, authorization/CSRF/privacy/concurrency/fault/restart/populated migration/repeated seed checks on isolated data. Keep actual RED/GREEN evidence, not planned expectations as results.
- Measure NFR-08 p95≤800 ms join/read/call with 20 concurrent users and 1000 historical entries on documented hardware/data; record reporting/worker impact separately. Perform six-width keyboard/focus/contrast/assistive-technology review and UAT/retests.
- Under separately authorized #25 release work, verify reproducibility, secrets/config, actual CI, deployment safeguards, durable database/redeploy/restore and compatible rollback; record exact candidate/revision/image and independent review. Do not infer deployment from health/CI/auth success.
- Complete Phase 3 traceability/remaining work and final report/video by the plan's 13 December target, respecting 1–11 December examinations. Documentation alone does not satisfy Deliverable 2's mandatory working Sprint 3 progress.

Documentation review outcomes are recorded in the Phase 2 handoff. No item above is checked as satisfied, and no source/test/measurement evidence is fabricated.

### Phase 2 documentation review record

The four draft files were checked for unique AC/test definitions, defined references, complete per-case metadata, API example JSON syntax, Markdown table structure, relative links/anchors, draft status and authorization/data consistency. All 41 AC map to at least one of the 55 planned cases; all new cases explicitly retain PLANNED / NOT RUN / NOT AVAILABLE / NOT APPLICABLE / NOT ACCEPTED metadata. The six versioned Mermaid diagrams received a textual review; no Mermaid renderer was available and no visual-render validation is claimed.

Review reconciled configuration-version/no-op precedence, legacy missing-counter errors, notification-history navigation scope, report fixture arithmetic and worker traversal past failing source batches. The preserved Phase 1 plan is a historical phase record, not an assertion that these Phase 2 files are absent. D3-01–05 still require teammate approval; current-main reconciliation, Phase 3 matrices, implementation, executable tests, all measured/manual checks and release acceptance remain pending. No application test or benchmark was executed.
