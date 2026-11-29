# Sprint 3 software test specification

> Current Phase 3 package: [acceptance coverage](acceptance-coverage.md), [requirements traceability](requirements-traceability.md), [remaining work and documentation review](remaining-work.md). Earlier phase statements below are historical records; all new product implementation and verification remain pending.

**Draft v0.2 — Phase 2 — 29 November 2026. Pending teammate review. Test designs only; no executable Sprint 3 test file is created.**

[Engineering specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Sprint 2 STS](../sprint-2/tests.md) · [Plan](sprint-plan.md)

## Execution setup and evidence

All 55 cases below have implementation status **PLANNED**, execution **NOT RUN**, actual result **NOT AVAILABLE**, tested version **NOT APPLICABLE**, acceptance **NOT ACCEPTED**. Expected outputs are design oracles, not observations. Documentation baseline `051db41a8f925a255212efaa02860654197f2c36` is not a tested Sprint 3 application version. No new test pass, measured latency, UI screenshot, migration or workflow execution is claimed. Historical Sprint 2 evidence retains its own exact SHA and is not transferred here.

Use isolated local PostgreSQL databases with production-equivalent approved migrations, never production data. Fixtures: Queue R/Counter R (parties1–4), Queue S/Counter S (5–8), A/B assigned to both via four persisted pairs, R-only and unassigned operators, distinct customers, active/expired/revoked/inactive sessions and owner/foreign contexts. Each test gets isolated synthetic identities/data; do not share mutable queues or cleanup across concurrent tests. Run DB-mutating scenarios serially or in separate databases, then verify complete-suite ordering/fixture isolation. FK cleanup order: notifications/control audits/entry events before entries, then test sessions/assignments/users as appropriate; do not delete maintained baseline seeds. Use valid migrations/fixtures rather than disabling constraints; constraint-rejection probes run in rolled-back transactions on disposable databases.

Inject server clocks for transition/ETA/report/worker boundaries; use millisecond arithmetic and PostgreSQL repeatable-read snapshots. For concurrency use separate connections, explicit first-writer/snapshot barriers, inspect persisted audit/lock order and release every barrier in finally. Do not infer commit order from HTTP completion order. For workers, use deterministic tick/failure/crash controls and assert outbound delivery calls zero; no arbitrary sleeps/timeouts/retries as a defect substitute. Worker scheduling tests advance a controlled clock to due boundaries. UI tests wait for real documented responses/authoritative rendered identity, not animations or fixed sleeps. Pause workers only when a read-only assertion needs absence of independent worker writes; never mistake worker side effects for GET side effects.

P0 is release blocking; P1 identifies UI refinements that still require execution/acceptance, not optional silent skips. A combined-level case must retain separate actual evidence for each level; one unit pass cannot satisfy its API/E2E/manual clauses. Later implementation must record test file, command, environment, source/merge-candidate SHA, actual count/pass/fail/skip, traces/logs and evidence reference. Any inaccessible environment or unexecuted clause remains NOT RUN, not passed. This Markdown is not an executable test artifact.

Fixture **RF-1** and its hand-calculated expectations are normative in F-13 of specification.md. S/P abbreviations in ordering fixtures mean STANDARD/PRIORITY. Each case explicitly lists expected API/database/UI outcomes; “not applicable” identifies a layer without execution rather than inventing an observation.

## Planned cases

### S3-TEST-01 — FIFO default and compatibility oracle

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-01 |
| Existing requirement IDs | FR-18/17; BR-01/22; NFR-05 |
| Objective | FIFO default and compatibility oracle |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | Fresh migrated queues and an assigned A session; Counter R free. |
| Test data | WAITING R sequences 3 STANDARD, 7 PRIORITY, 9 STANDARD; unrelated lower terminal row and S entries; five valid 8-minute R samples. |
| Execution steps | Inspect defaults; read desk and each own entry; call using new preview. Repeat on equivalent fresh fixtures with legacy empty/counter-only forms and with four samples. |
| Expected API | 200 reads/call; head sequence 3; third ETA 16 minutes with five samples, 20 with four; additive fields present; call response remains Sprint 2 shape. |
| Expected database state | FIFO, version 0, streak 0, STANDARD backfill; call changes only sequence 3 to CALLED with dedicated R and one actor event; classes do not affect order. |
| Expected UI | Own ranks 1/2/3; FIFO explanation; no priority self-control. |
| Cleanup | Remove fixture entries/events and sessions in FK order; restore counters and clock. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-02 — Priority authority and stored target resolution

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-02 |
| Existing requirement IDs | FR-03/18; BR-11/27/28; NFR-01 |
| Objective | Priority authority and stored target resolution |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | A/B assigned R/S, R-only, unassigned, customer, expired/revoked/inactive and anonymous sessions. |
| Test data | R and S WAITING targets; policy/class commands; guessed foreign entry/queue IDs. |
| Execution steps | Run both command routes as every actor; allow B after A configured; revoke assignment and repeat in same session; attempt join with priorityClass. |
| Expected API | Authorized 200; anonymous/expired/revoked/inactive 401; wrong role 403; nonassignment 403 QUEUE_ACCESS_DENIED; unknown entry 404; join priority field 422. |
| Expected database state | Only permitted queue/version/class/control event changes; denied requests leave every row/counter/event unchanged; recipient/customer never comes from body. |
| Expected UI | Only current assigned operator controls available; customers see own position, never staff controls. |
| Cleanup | Restore assignments/users, remove created audits/entries/sessions; verify no global seed mutation. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-03 — Strict configuration validation and boundaries

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-02, S3-F11-AC-05 |
| Existing requirement IDs | FR-18/22; BR-22; NFR-15 |
| Objective | Strict configuration validation and boundaries |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | Authorized operator, WAITING R entry, configuration version 0. |
| Test data | Each enum invalid/lowercase; reasons missing/blank/1/200/201 code points including astral chars, CR/LF/Cc; version 0, 01, -1, numeric, exponent, max and overflow; unknown fields, null/array, duplicate property raw JSON. |
| Execution steps | Submit each invalid case against a fresh snapshot; accept trimmed 1/200-code-point reasons; seed max version and try same-value then effective edit. Also malformed JSON, wrong Origin/content type and oversize body. |
| Expected API | 422 linked fields for strict validation; 400 malformed, 403 Origin, 413 size, 415 content type; max no-op 200, effective max 409 CONFIGURATION_VERSION_EXHAUSTED. |
| Expected database state | Invalid calls write nothing; valid edits store trimmed reason once with version increment and exact snapshots; no truncation/inexact bigint. |
| Expected UI | Errors linked/focused; draft reason retained; no manual version entry. |
| Cleanup | Restore max version fixture and remove valid audits; no bypass of immutable entry constraints. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-04 — Deterministic priority simulation and persisted first step

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-03 |
| Existing requirement IDs | FR-18; BR-01/22 |
| Objective | Deterministic priority simulation and persisted first step |
| Level / priority | Unit + PostgreSQL integration / P0 |
| Preconditions | PRIORITY queue, immutable unique sequences, no active reservation. |
| Test data | 1:S,2:P,3:P,4:P,5:S; initial streak 0 and 2; one-class and empty variants; S means STANDARD/P means PRIORITY. |
| Execution steps | Simulate complete order repeatedly without mutation; compare head/rank; commit first call on fresh fixture then inspect streak; finish and select again. |
| Expected API | Desk order at streak 0 is 2,3,1,4,5; streak 2 is 1,2,3,5,4; successful call 200. |
| Expected database state | Pure simulation writes nothing; only first removal streak persists per committed call; class ties use sequence, not joinedAt/id/browser order. |
| Expected UI | Waiting list/head follow returned order without renumbering. |
| Cleanup | Reset policy/streak/entries/events; release occupancy through valid fixture teardown. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-05 — Bounded fairness under sustained priority arrivals

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-04, S3-F11-AC-03 |
| Existing requirement IDs | FR-18; BR-22 |
| Objective | Bounded fairness under sustained priority arrivals |
| Level / priority | Unit + PostgreSQL integration / P0 |
| Preconditions | PRIORITY, standard target remains WAITING, no policy/class resets and continuous successful service progress. |
| Test data | For k=0,1,4 older STANDARD entries, continuously add later PRIORITY entries and later STANDARD entries; initial streak 0/1/2. |
| Execution steps | For each k advance valid call/start/complete cycles and inject arrivals between calls; count selections before target; separately pause without claiming time bound. |
| Expected API | Calls 200 when eligible; non-OPEN call 409. No wall-clock fairness promise. |
| Expected database state | Target selected after at most 3k+2 others; no later standard overtakes; no status changes while paused; persisted streak matches each call. |
| Expected UI | Policy explanation states bounded priority turns and estimates may change. |
| Cleanup | Delete generated history/events and restore state/streak; reset injected clocks. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-06 — Policy and streak reset matrix

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-03, S3-F11-AC-12 |
| Existing requirement IDs | FR-18; BR-22 |
| Objective | Policy and streak reset matrix |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | PRIORITY R with streak 2 and mixed waiters; versions known. |
| Test data | Effective PRIORITY→FIFO→PRIORITY, same-policy no-op, empty queue, priority-only calls and subsequent standard arrival. |
| Execution steps | Change policy with current version; retry same policy; apply state/class/cancel/join/complete/no-show operations separately; verify reset/nonreset; drain and refill queue. |
| Expected API | 200 changes/no-op with changed boolean; no-op stale version 409; expected guarded lifecycle outcomes. |
| Expected database state | Effective policy change resets streak 0; FIFO call stays0; no-op/state/class/other lifecycle changes do not reset; priority-only streak saturates2 and survives empty queue; stored classes retained. |
| Expected UI | Current policy updates only after authoritative refresh; active service not preempted. |
| Cleanup | Remove audits and lifecycle fixtures; restore versions/policy in isolated database. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-07 — Configuration audit atomicity and current no-op

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-05 |
| Existing requirement IDs | FR-12/18/24; NFR-13 |
| Objective | Configuration audit atomicity and current no-op |
| Level / priority | PostgreSQL API + fault injection / P0 |
| Preconditions | A configures R, B currently assigned; scoped audit-insert fault available. |
| Test data | Policy and class changes with padded reason, same-value current/stale version; frozen server time T. |
| Execution steps | Perform effective edit as B and inspect audit; submit current no-op and stale no-op; inject audit failure for each route on fresh fixtures. |
| Expected API | 200 changed true then false; stale 409 CONFIGURATION_CHANGED; injected failure 500 INTERNAL_ERROR with no exception text. |
| Expected database state | Exactly one actual B/time T/before/after/reason/resulting version control event per change; no-op adds none; fault rolls back policy/class/version/streak; no fake QueueEvent. |
| Expected UI | Success/no-change and safe error messages; refresh before next edit. |
| Cleanup | Remove injection in finally; delete control audits and reset fixture versions/clock. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-08 — Policy/configuration versus call serialization

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-06 |
| Existing requirement IDs | FR-09/18; BR-16/22; NFR-05 |
| Objective | Policy/configuration versus call serialization |
| Level / priority | PostgreSQL concurrent API / P0 |
| Preconditions | Two sessions and database connections, mixed WAITING list, R idle. |
| Test data | A preview version 0/FIFO head; B changes to PRIORITY; first-writer barriers for both lock orders; two config editors at same version. |
| Execution steps | Force policy commit before call then reverse on fresh fixture; race editors; observe queue lock/audit order independent of HTTP completion order. |
| Expected API | Policy-first: previewed call 409 CONFIGURATION_CHANGED; call-first: 200 old valid head then policy 200; two editors exactly one effective200 and one409. |
| Expected database state | No stale overwrite/double call; version increments once per config edit; streak/event match order; one occupancy at most. |
| Expected UI | Conflict invalidates old confirmation and triggers fresh read, no replay. |
| Cleanup | Release barriers/fault hooks in finally; delete isolated race data and restore assignments. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-09 — Class edit and cancellation versus preview

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-06, S3-F11-AC-09 |
| Existing requirement IDs | FR-13/18; BR-16/18/22 |
| Objective | Class edit and cancellation versus preview |
| Level / priority | PostgreSQL concurrent API / P0 |
| Preconditions | Authorized A/B and owner; mixed WAITING entries with captured head/version. |
| Test data | Class change/call races, cancellation of expected head; both commit orders; old preview after cancellation with matching config version. |
| Execution steps | Force class-first and call-first; force owner cancel-first/call-first; refresh and resubmit only manually. |
| Expected API | Class-first changes version so call 409; call-first class edit 409 INVALID_TRANSITION; cancelled head with otherwise current version gives QUEUE_HEAD_CHANGED; loser cancellation INVALID_TRANSITION. |
| Expected database state | One legal transition per entry; no class change to CALLED/terminal; cancellation does not advance config version/streak; immutable number retained. |
| Expected UI | Removed row/control handled with focus fallback; no automatic action replay. |
| Cleanup | Teardown hooks/connections and owner/operator entries/events in isolated scope. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-10 — Priority cannot bypass guard or dedicated capacity

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-07 |
| Existing requirement IDs | FR-03/09/16/18; BR-02/07/11/20/22 |
| Objective | Priority cannot bypass guard or dedicated capacity |
| Level / priority | PostgreSQL API + concurrency / P0 |
| Preconditions | Priority head in R, S independently serviceable; R assigned/foreign-counter variants. |
| Test data | R PAUSED/CLOSED, missing Counter R, occupied R CALLED/SERVING, ineligible S counter, empty queue with/without preview and two simultaneous callers. |
| Execution steps | Call new/legacy forms under each guard; hold R counter lock and call S; race A/B with same preview. |
| Expected API | QUEUE_NOT_OPEN precedes version; COUNTER_ACCESS_DENIED or SERVICE_SLOT_BUSY as documented; missing automatic counter 500 INTERNAL_ERROR; empty unpreviewed 409 QUEUE_EMPTY versus previewed 409 QUEUE_HEAD_CHANGED; exactly one call 200 under same-queue contention; S succeeds independently. |
| Expected database state | No denied mutation/streak change; combined active≤1 per queue/counter; only correct dedicated FK; S has its own event/occupant. |
| Expected UI | Disabled reasons match state/capacity; no counter choice allowing S for R. |
| Cleanup | Release locks; remove all occupancy fixtures without altering baseline dedicated relationships. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-11 — Effective position and unchanged ETA arithmetic

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-08 |
| Existing requirement IDs | FR-07/17/18; BR-21/22 |
| Objective | Effective position and unchanged ETA arithmetic |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | All positions observable through separate owning sessions; frozen asOf. |
| Test data | Ordering example 1:S,2:P,3:P,4:P,5:S; five 8-minute completions; four-sample fallback; >20 samples with equal completion times and invalid/future/other-queue rows. |
| Execution steps | Compare own latest/detail and desk ranks; exercise free/SERVING/CALLED availability at 299999/300000/300001ms; non-OPEN/missing counter/non-WAITING variants; simulate mean fractional milliseconds and final ceil. |
| Expected API | 200; priority ranks follow shared list; third rank ETA16 with 8-minute mean or20 fallback when free; CALLED fallback at2min gives13min for rank1, threshold gives10; null semantics exact. |
| Expected database state | Reads write nothing; filter valid samples before most20 cap, deterministic ID tie; elapsed clamped; no occupancy change at threshold; S ignored. |
| Expected UI | Own position and labelled approximate ETA; null not 0, no other-party classes. |
| Cleanup | Reset read clock/history and remove fixture sessions/entries; do not mutate estimator production code in this phase. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-12 — Numbering, active entry and history invariants

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-09 |
| Existing requirement IDs | FR-06/16/18; BR-04/05/07/20/26 |
| Objective | Numbering, active entry and history invariants |
| Level / priority | PostgreSQL integration + API / P0 |
| Preconditions | WAITING, CALLED, SERVING and terminal R/S fixtures plus immutable-number constraints. |
| Test data | Priority edits and policy toggles; same customer simultaneous R/S join; attempted direct sequence/displayNumber changes. |
| Execution steps | Reorder and call; attempt class edits for every non-WAITING status; race same-owner joins with legal party sizes; attempt prohibited number updates in isolated transactions. |
| Expected API | Non-WAITING edit 409; duplicate join exactly one 201 / one 409 DUPLICATE_ACTIVE_ENTRY; legal calls200. |
| Expected database state | IDs/sequence/displayNumber unchanged; database trigger blocks renumbering; historical links retained; no extra active customer/queue/counter entry. |
| Expected UI | Displayed queue number unchanged despite rank change. |
| Cleanup | Rollback direct-constraint probes and teardown only created customers/history. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-13 — Priority populated migration and restart

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-10 |
| Existing requirement IDs | FR-18/24; NFR-06 |
| Objective | Priority populated migration and restart |
| Level / priority | PostgreSQL migration + restart / P0 |
| Preconditions | Disposable clone of populated Sprint2 schema and separate new empty database. |
| Test data | Existing users/sessions/assignments/sequences/active/terminal rows; post-migration PRIORITY/streak 2/version>0/audits. |
| Execution steps | Apply future additive migration on both; repeat seed twice; snapshot baseline data; restart API on same database and read/call with current preview. |
| Expected API | 200 persisted reads/call with same session subject to expiry; no startup reseeding/reset. |
| Expected database state | Old rows STANDARD/FIFO/version 0/streak 0; existing constraints/links/numbers/timestamps intact; configured state/classes/streak/audit survive; new call follows persisted streak. |
| Expected UI | Restored policy/list reflected after load, no invented defaults. |
| Cleanup | Drop only disposable migration databases after evidence; stop test processes; never production DB. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-14 — Operator priority interactions and resource races

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-11 |
| Existing requirement IDs | FR-18/22; NFR-09/10/15 |
| Objective | Operator priority interactions and resource races |
| Level / priority | Frontend UI + Playwright / P1 |
| Preconditions | Mocked states and real isolated A/B/customer contexts; six maintained widths. |
| Test data | Loading/empty/missing additive fields, validation, 401/403/409/500, slow old reads, double-clicks and focus removal. |
| Execution steps | Keyboard edit policy/class, dismiss/confirm, race poll with write, revoke scope; view customer own rank; check aligned centred action labels and mobile stacking. |
| Expected API | Exactly one intendedPOST; new call sends counter/head/version from same snapshot; refresh reads only; denied data removed. |
| Expected database state | If E2E, committed audit/value agrees with rendered result; UI-only mock has no DB expectation beyond no unintended calls. |
| Expected UI | All specified states/reasons/focus/errors work; no stale overwrite, customer controls or refresh shaking. |
| Cleanup | Unmount, restore timers/network mocks/viewport and sessions; remove E2E fixtures. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-15 — Existing waiting set immediately reorders

| Field | Contract |
| --- | --- |
| Related feature | F-11 |
| Related AC | S3-F11-AC-12, S3-F11-AC-08 |
| Existing requirement IDs | FR-17/18; BR-05/22 |
| Objective | Existing waiting set immediately reorders |
| Level / priority | PostgreSQL API + Playwright / P0 |
| Preconditions | Existing mixed waiting set and separate active R reservation; several owners view their own entry. |
| Test data | FIFO→PRIORITY while active, class edit while FIFO then enable; policy/current version snapshots. |
| Execution steps | Change class/policy, refresh customer/desk after commit; finish active entry and inspect next preview; return FIFO. |
| Expected API | 200 changes/reads; effective order/ranks update immediately after authoritative snapshot; existing active remains until legal transition. |
| Expected database state | No renumber, no active preemption; classes persist through FIFO, policy switch resets streak only as specified. |
| Expected UI | Customer receives updated own policy/rank/ETA without other-party metadata; active card stable. |
| Cleanup | Remove all target fixtures and audits, reset clocks and browser contexts. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-16 — Availability transition table

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-01 |
| Existing requirement IDs | FR-19; BR-06/23 |
| Objective | Availability transition table |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | Assigned A/B with known configuration version for each fresh state. |
| Test data | All six distinct OPEN/PAUSED/CLOSED edges, plus invalid enum and current/stale same-state. |
| Execution steps | Run each transition from separate fixture, inspect response and next desk read; repeat same state at new then old version. |
| Expected API | Distinct200 changed=true; current no-op 200 changed=false; stale 409 CONFIGURATION_CHANGED; invalid enum 422. |
| Expected database state | Exactly one state audit/version increment for each effective change; streak and entries/counters untouched. |
| Expected UI | Selected state and intent text match returned configuration. |
| Cleanup | Delete control audit fixtures and restore queue state/version in isolated setup. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-17 — Availability permission and validation matrix

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-02 |
| Existing requirement IDs | FR-03/19/22; BR-11/28; NFR-01 |
| Objective | Availability permission and validation matrix |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | Sessions as common actor matrix, existing and guessed queue IDs. |
| Test data | Missing/extra fields, numeric/array/null state/reason/version, reason boundaries and malformed versions. |
| Execution steps | POST state as each role/scope then valid operator with invalid payloads; repeat after revocation/inactivation. |
| Expected API | 401/403/404 per API and 422 fields; authorized B may edit after A. Origin/JSON/size protections retained. |
| Expected database state | No denied/invalid state, version, audit, numbering or occupancy writes. |
| Expected UI | Role-only scoped controls and safe errors; no disclosure of guessed queue configuration. |
| Cleanup | Restore assignments/actors and remove sessions/fixtures. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-18 — Availability audit rollback and durable state

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-03 |
| Existing requirement IDs | FR-12/19/24; NFR-06/13 |
| Objective | Availability audit rollback and durable state |
| Level / priority | PostgreSQL API + fault/restart / P0 |
| Preconditions | Frozen T; B assigned; scoped QueueControlEvent insert failure injection. |
| Test data | OPEN R with waiting and active history, nonzero streak/version. |
| Execution steps | Fail PAUSED audit then inspect complete snapshot; remove fault, change successfully and restart API on same DB. |
| Expected API | Failed 500 safe error then 200; post-restart 200 PAUSED/version. |
| Expected database state | Failure no writes; success exactly B/timeT/OPEN→PAUSED/reason/version audit; entries and streak untouched; persisted state after restart. |
| Expected UI | PAUSED stable after reload, active card retained. |
| Cleanup | Remove fault in finally; stop/restart processes cleanly, delete isolated audits/data. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-19 — Unavailable queues block joins and all call forms

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-04 |
| Existing requirement IDs | FR-05/09/19; BR-06/23 |
| Objective | Unavailable queues block joins and all call forms |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | R PAUSED then CLOSED; idle dedicated R, priority/FIFO variants; owner with no active entry. |
| Test data | Party size1/4, valid expected head/version, legacy absent/empty/counter-only bodies. |
| Execution steps | Attempt join and each call form with valid authorization/content; snapshot lastSequence, events, streak and counter before/after. |
| Expected API | 409 QUEUE_NOT_OPEN for every guarded action; no timeout/retry workaround. |
| Expected database state | No new entry/sequence increment/audit/occupancy/streak change. |
| Expected UI | Join unavailable/no reroute; Call Next disabled with reason; stale successful-join assumptions not rendered. |
| Cleanup | Remove fixture data, restore state/policy, close sessions. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-20 — Existing lifecycle continuation during pause/closure

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-05 |
| Existing requirement IDs | FR-10/11/13/14/19; BR-18/19/23/26 |
| Objective | Existing lifecycle continuation during pause/closure |
| Level / priority | PostgreSQL API + Playwright / P0 |
| Preconditions | Fresh fixtures for each PAUSED/CLOSED continuation with historical numbers/counters. |
| Test data | WAITING owner/staff cancellation; CALLED start and no-show at299999/300000/300001ms; SERVING completion; terminal repeat attempts. |
| Execution steps | Apply state change then legal lifecycle requests including A→B handoff; advance clock alone; attempt illegal transitions. |
| Expected API | Legal200, early no-show409 NO_SHOW_TOO_EARLY, wrong-state 409 INVALID_TRANSITION; no time-only action. |
| Expected database state | WAITING preserved until cancel/call; exact audit actor and terminal timestamp; no counter released by state change; completion/no-show release occupancy only and retain link. |
| Expected UI | Start/complete/eligible no-show remain enabled by lifecycle rules, Call Next blocked. |
| Cleanup | Restore clock and teardown entry events/control audits/counters through isolated cleanup. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-21 — State changes serialize with intake and calls

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-06 |
| Existing requirement IDs | FR-05/09/19; BR-15/16/23; NFR-05 |
| Objective | State changes serialize with intake and calls |
| Level / priority | PostgreSQL concurrent API / P0 |
| Preconditions | Two sessions/connections, first-writer test barriers and known version. |
| Test data | OPEN→CLOSED versus join, versus call; two state changes with same expected version. |
| Execution steps | Force both lock acquisition orders for each pair; release and inspect persisted state/events; do not infer commit order from response arrival. |
| Expected API | Close-first join/call 409; action-first201/200 followed by close200; competing effective state edits one 200 / one 409 CONFIGURATION_CHANGED. |
| Expected database state | No admission after closed commit under queue lock; action-first entry preserved; exactly one config version/audit for editor winner. |
| Expected UI | Loser refreshes and requires new action; no auto retry. |
| Cleanup | Release barriers/connections and teardown fixture rows in finally. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-22 — Independent R/S availability and occupancy

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-07 |
| Existing requirement IDs | FR-16/19; BR-20/23 |
| Objective | Independent R/S availability and occupancy |
| Level / priority | PostgreSQL concurrent API / P0 |
| Preconditions | A/B assigned both queues; both dedicated counters present; S serving or idle variants. |
| Test data | Hold R queue lock while changing R state, S valid join/call/start/complete fixtures. |
| Execution steps | While R change is blocked operate S; then commit R PAUSED/CLOSED; compare complete S snapshot. |
| Expected API | S operations succeed according to own guards; R change 200; no shared-counter wait. |
| Expected database state | S state/version/ordering config not changed by R; S lifecycle only its intended rows/events; R occupancy preserved. |
| Expected UI | Only named R badge changes; S remains actionable. |
| Cleanup | Release locks and remove both queues synthetic history without changing dedicated relationships. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-23 — Availability effect on rank/ETA and reopen

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-08 |
| Existing requirement IDs | FR-17/19; BR-21/23 |
| Objective | Availability effect on rank/ETA and reopen |
| Level / priority | Unit + PostgreSQL API + UI / P0 |
| Preconditions | Own WAITING entry rank 3 under effective policy; both counters configured; non-WAITING variants. |
| Test data | OPEN fallback free ETA 20; PAUSED/CLOSED, reopen; SERVING/terminal owner rows. |
| Execution steps | Read latest/detail in each state, switch policy while paused and reread, then reopen and read again. |
| Expected API | 200; WAITING rank retained/reordered from effective list, ETA null unavailable then numeric on OPEN; non-WAITING both null. |
| Expected database state | Reads do not terminate/move records or release counter; only explicit config writes recorded. |
| Expected UI | Exact queueState message for own entry; position stays visible and unavailable ETA not 0; join list absence only generic unavailable. |
| Cleanup | Reset policy/state/clock and delete fixture entries/audits. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-24 — Availability UI states and stale response protection

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-09 |
| Existing requirement IDs | FR-19/22; NFR-09/10/15 |
| Objective | Availability UI states and stale response protection |
| Level / priority | Frontend UI + Playwright / P1 |
| Preconditions | Six viewports and role contexts; mock and real isolated state API. |
| Test data | Dialog/no-op, invalid reason, loading/empty/403/409/network; delayed OPEN read after committed CLOSED response. |
| Execution steps | Keyboard select/confirm/dismiss; mutate from other operator then submit old version; fire visibility/poll refresh; verify join mapping. |
| Expected API | OnePOST per confirm, version from snapshot, no mutation on poll or dismissal; fresh GET after conflict. |
| Expected database state | E2E state/audit agrees; client-only checks use API call assertions, not fabricated persistence. |
| Expected UI | No stale OPEN overwrite, no reroute, focus restored, existing active actions retained and labelled; restricted queue cleared. |
| Cleanup | Restore mocks/clocks/viewports, close contexts and delete E2E fixtures. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-25 — Availability additive migration and seed preservation

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-03, S3-F12-AC-05 |
| Existing requirement IDs | FR-19/24; NFR-06 |
| Objective | Availability additive migration and seed preservation |
| Level / priority | PostgreSQL migration + restart / P0 |
| Preconditions | Populated isolated Sprint2 clone with queues already PAUSED/CLOSED. |
| Test data | WAITING/CALLED/SERVING/terminal rows, immutable numbers, sessions, four assignments and dedicated links. |
| Execution steps | Migrate additively, seed twice, compare row fields/constraints; restart and attempt unavailable intake then valid continuation. |
| Expected API | Unavailable 409; valid existing service200 after restart; session behavior retained. |
| Expected database state | No state reopen/reset, no entry/history/sequence loss; new config defaults correct; constraints still enforce capacity/immutability. |
| Expected UI | Reload displays persisted state, not seed defaults. |
| Cleanup | Drop disposable clone only after snapshots; never reset production database. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-26 — Shared configuration version and no-op conflicts

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-01, S3-F12-AC-06 |
| Existing requirement IDs | FR-18/19; NFR-15 |
| Objective | Shared configuration version and no-op conflicts |
| Level / priority | PostgreSQL API + concurrency / P0 |
| Preconditions | R version 5; policy/class/state editors have same snapshot. |
| Test data | Current-state no-op, stale same-state after class/policy change, zero-padded version, maximum version. |
| Execution steps | Change class or policy to version 6 then submit old state no-op; submit current no-op; compare audits; exercise maximum effective edit. |
| Expected API | Stale409 even if requested state already current; current 200 changed=false; invalid version 422; exhausted effective 409. |
| Expected database state | No-op never audit/increment; unrelated config edit protects against stale overwrite; no integer overflow. |
| Expected UI | No-op submit disabled for normal UI; conflict refreshes whole config, not just state. |
| Cleanup | Remove config history in test scope and restore version bounds fixture. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-27 — Assignment revocation ordering and shared handoff

| Field | Contract |
| --- | --- |
| Related feature | F-12 |
| Related AC | S3-F12-AC-02, S3-F12-AC-06 |
| Existing requirement IDs | FR-03/19; BR-11/28; NFR-01 |
| Objective | Assignment revocation ordering and shared handoff |
| Level / priority | PostgreSQL concurrent API / P0 |
| Preconditions | A/B assigned R; separate revocation connection and transaction barrier. |
| Test data | A state command holds assignment; revoke before command versus after held authorization. |
| Execution steps | Force revocation commit before authorization: attempt command; force command authorization first: attempt revocation and observe held lock then commit. Repeat B handoff. |
| Expected API | Revoked-first 403; authorized-first command 200 with revocation serialized afterwards; subsequent reads/actions 403 or omitted scope; B valid 200. |
| Expected database state | No command authorized by stale middleware alone; actor is actual A/B, revocation not silently ignored. |
| Expected UI | After next read R disappears for revoked A and private data cleared. |
| Cleanup | Release barriers, restore persisted assignment pairs, remove test audits/sessions. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-28 — Report role and assigned scope matrix

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-01 |
| Existing requirement IDs | FR-03/20; BR-11/24/28; NFR-01 |
| Objective | Report role and assigned scope matrix |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | RF-1 with assigned-both, R-only, unassigned and common denied sessions. |
| Test data | Both report endpoints, omitted queue, explicit R/S/random UUID queue filter; same session after revocation. |
| Execution steps | GET each filter as each actor; revoke R then repeat; validate filters even with no assignments. |
| Expected API | 200 scoped totals/rows; no-assignment omitted scope zero/empty; explicit nonassigned UUID 403; wrong role 403 / session 401; invalid filter 422. |
| Expected database state | Read-only, no unauthorized row returned, queueIds match current snapshot assignments. |
| Expected UI | No reports navigation for customer; no-assignment state distinct; revoked data cleared. |
| Cleanup | Restore assignments and delete RF-1 synthetic data/sessions. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-29 — Bangkok calendar and half-open date boundaries

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-02 |
| Existing requirement IDs | FR-20/22; BR-24 |
| Objective | Bangkok calendar and half-open date boundaries |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | Frozen asOf=2026-11-29T03:00Z; RF-1 and added edge terminal rows. |
| Test data | Midnight28Nov+07 included, midnight29Nov excluded; leap2028-02-29 with later injected today; invalid2026-02-29/Feb30; 31/32-day ranges; min/max year; future date; one omitted date. |
| Execution steps | Request both report routes across boundary/filter cases, assert UTC bounds and counts; omit both dates around Bangkok midnight using server clock. |
| Expected API | 200 exact half-open normalization/default today; 422 invalid/oversize/future/partial dates with fields; no browser timezone dependency. |
| Expected database state | Terminal population matches exact UTC timestamps; no data writes. |
| Expected UI | Bangkok inclusive labels and normalized dates; invalid draft never relabels old result. |
| Cleanup | Reset injected clock and delete added boundary rows with RF-1. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-30 — Terminal timestamp cohorts and quality disclosure

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-03 |
| Existing requirement IDs | FR-12/20; BR-24 |
| Objective | Terminal timestamp cohorts and quality disclosure |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | RF-1 plus active rows and terminal row with joinedAt outside but terminalAt inside. |
| Test data | Different joined/updated/event times; matching terminal timestamps null or >asOf; all three status filters. |
| Execution steps | Query each filter and date; alter updatedAt/event timestamps in separate legal fixture setup, then compare totals. |
| Expected API | RF-1 total8, completed5/cancelled1/noShow2; J missing-terminal quality1; I excluded; only matching terminalAt defines inclusion. |
| Expected database state | Active/nonselected rows never count; timestamp-null quality is all-date scope not dated count; no timestamp repair or writes. |
| Expected UI | Explain terminal-date entry counts and all-date missing timestamp notice. |
| Cleanup | Remove synthetic history/events and restore fixture timestamp probes. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-31 — RF-1 hand-calculated metrics and weighted means

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-04 |
| Existing requirement IDs | FR-20; BR-24 |
| Objective | RF-1 hand-calculated metrics and weighted means |
| Level / priority | PostgreSQL integration + API / P0 |
| Preconditions | Exactly RF-1; A/B assigned both; deterministic asOf. |
| Test data | A–J values from specification; filters all, R, S, COMPLETED, NO_SHOW, CANCELLED. |
| Execution steps | Run summary and row APIs; independently compare each eligible duration/count and group mean; never derive oracle by reusing production aggregation. |
| Expected API | All totals8/5/1/2; wait3900000/6=650000; service1620000/4=405000; R means825000/460000; S300000/240000; COMPLETED wait600000; NO_SHOW900000/null; CANCELLEDnull/null. |
| Expected database state | No writes; sample counts6/4, invalidwait1/invalidservice1, quality1; overall uses summed samples, not mean of means. |
| Expected UI | Cards show returned values/sample counts and exact accessible ms; no browser guessed totals. |
| Cleanup | Delete RF-1 fixture rows/events after capturing expected/actual comparison. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-32 — Invalid, zero, fractional and empty duration samples

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-05, S3-F13-AC-04 |
| Existing requirement IDs | FR-20/22; BR-24 |
| Objective | Invalid, zero, fractional and empty duration samples |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | Isolated report cohort with constraints-compatible legacy timestamp fixtures. |
| Test data | Missing/reversed/zero called/joined/serving/completed pairs, called after terminal; millisecond samples1/2 with mean1.5; submillisecond timestamp truncation; no samples/cohort/scope. |
| Execution steps | Query cohorts/statuses independently; check count eligibility separate from duration; verify truncation-before-subtraction and final .5-up rounding. |
| Expected API | Counted terminal rows retained; invalid sample counts exact, meansnull at 0 samples; valid1/2 mean 2 ms; no NaN/infinity or fabricated0mean. |
| Expected database state | Read-only; no legacy row rewritten to make sample valid. |
| Expected UI | Null displays unavailable/0 samples; positive tiny mean displays <0.01min and exact ms accessible. |
| Cleanup | Rollback invalid-history setup and remove all synthetic sample rows. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-33 — Repeatable-read aggregation and deterministic groups

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-06 |
| Existing requirement IDs | FR-20; BR-24; NFR-13 |
| Objective | Repeatable-read aggregation and deterministic groups |
| Level / priority | PostgreSQL concurrent integration / P0 |
| Preconditions | Report transaction barrier after snapshot; another connection completes/cancels an entry. |
| Test data | Unequal queue sample sizes and S/R insert order; simultaneous terminal transition. |
| Execution steps | Hold report snapshot while mutation commits; finish total/perqueue queries; run new report snapshot afterwards; compare code ordering and weighted sums. |
| Expected API | First200 internally consistent old snapshot, next 200 includes committed entry; queues ordered R then S regardless insertion order. |
| Expected database state | No mixed total/group populations, no blocking queue writes from report row locks, no report writes. |
| Expected UI | Whole summary replaced with asOf; rows/summary separate snapshot times disclosed. |
| Cleanup | Release barriers and delete concurrent lifecycle fixtures and report data. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-34 — Terminal row keyset pagination and bounded limits

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-07 |
| Existing requirement IDs | FR-20/22; BR-24 |
| Objective | Terminal row keyset pagination and bounded limits |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | At least105 eligible terminal rows in assigned R/S with timestamp ties and known UUID order. |
| Test data | limit1/25/100, terminalAtDESC/idDESC ties; first/next/exhausted pages; delayed concurrent insertion. |
| Execution steps | Follow returned cursor; inspect exact response keys; compare union of stable fixture rows without duplicates; refresh page1 after insert. |
| Expected API | 200 limits/hasMore/cursor exact, final cursor null; no active/unassigned/private fields; live pages may require refresh for new rows. |
| Expected database state | Only scoped terminal cohort read; bounded limit+1 query, no OFFSET drift or writes. |
| Expected UI | Next/back-to-first work without fabricated total pages; all columns accessible at mobile widths. |
| Cleanup | Delete >105 fixtures/events and clear cursors/browser state. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-35 — Report interaction states and filter race recovery

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-08 |
| Existing requirement IDs | FR-20/22; NFR-09/10/15 |
| Objective | Report interaction states and filter race recovery |
| Level / priority | Frontend UI + Playwright / P1 |
| Preconditions | Operator reports route, six widths, delayed summary/rows and authorized scope. |
| Test data | Loading/empty/invalid draft/success/500/403/401, reverse response order for different filters, row failure after summary success. |
| Execution steps | Keyboard apply dates/queue/status, page then change filter, refresh; revoke scope; return visibility; inspect network polling behavior. |
| Expected API | Applied query exact, cursor reset after filter change; no 10-second report poll or writes; older filter response discarded. |
| Expected database state | E2E query returns authorized persisted totals; mocks explicitly remain frontend-only. |
| Expected UI | Correct cards/nulls/quality labels; old data stays labelled old filter if validation fails; scope cleared; summary survives independent row error; no overflow/focus loss. |
| Cleanup | Reset mocks/time/viewport, close contexts and remove E2E datasets. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-36 — Report exact privacy allowlist and no public expansion

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-09 |
| Existing requirement IDs | FR-08/20; BR-10/12/24; NFR-04 |
| Objective | Report exact privacy allowlist and no public expansion |
| Level / priority | PostgreSQL API + UI / P0 |
| Preconditions | RF-1 with distinctive synthetic actor/customer names/email/reasons to detect leakage. |
| Test data | Summary/entry response keys and existing anonymous public responses before/after report calls. |
| Execution steps | Assert exact DTO keysets and inspect rendered table/network/log captures; try unsupported customerId/actorId/reason filters. |
| Expected API | Only allowlisted schemas; unsupported filters422; public exact five root/three item fields retained; no personal/staff details. |
| Expected database state | Reports never change rows/events/public projection or ETA sample history. |
| Expected UI | No hidden/export columns with identity or audit reasons; only approved queue numbers/status/durations. |
| Cleanup | Remove synthetic sensitive markers and captured sanitized fixtures; never store actual secrets. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-37 — Report query bounds and operational latency measurement

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-10 |
| Existing requirement IDs | FR-20; NFR-08 |
| Objective | Report query bounds and operational latency measurement |
| Level / priority | PostgreSQL query-plan + performance / P0 |
| Preconditions | Documented isolated reference environment and future implementation; 1000+ historical rows with both queues. |
| Test data | 31-day maximum range, 100-row page, assigned-scope and missing-terminal counts; concurrent worker baseline/on variants. |
| Execution steps | Capture EXPLAIN ANALYZE on representative queries and actual report latency separately; run maintained join/read/call load with20 concurrent users, correctness counters and raw output. |
| Expected API | All report responses correct/bounded; join/read/call measured p95 ≤800 ms independently per operation under documented protocol; no fabricated report SLA. |
| Expected database state | Indexes/predicates and bounded page verified; no correctness/capacity/number/privacy violation under concurrent report load. |
| Expected UI | Report loading/refresh stable at observed latency, no fake timeout success. |
| Cleanup | Stop load/worker and drop only isolated performance data after retaining sanitized real evidence. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-38 — Report filters and cursor negative matrix

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-02, S3-F13-AC-07 |
| Existing requirement IDs | FR-20/22; BR-24 |
| Objective | Report filters and cursor negative matrix |
| Level / priority | Unit + PostgreSQL API / P0 |
| Preconditions | Valid report cursor from scoped R response and assigned actor. |
| Test data | Active/lowercase/CSV/repeated status; unknown/repeated query; malformed UUID; limit0/101/01/fraction; cursor malformed/base64/wrong kind/version/hash/UUID/time/extra props/oversize. |
| Execution steps | Submit each case; reuse cursor with changed status/date/scope; revoke R then reuse; change limit only as allowed. |
| Expected API | 422 with safe field errors; explicit revoked scope 403 first; limit-only change 200; no silent fallback/broadened scope. |
| Expected database state | No writes and no out-of-scope disclosure even if cursor decoded/altered by client. |
| Expected UI | Invalid cursor offers first-page refresh and retains valid applied filters. |
| Cleanup | Clear cursors and synthetic rows, restore assignment scope. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-39 — Read-only reports, restart and live page semantics

| Field | Contract |
| --- | --- |
| Related feature | F-13 |
| Related AC | S3-F13-AC-06, S3-F13-AC-09 |
| Existing requirement IDs | FR-20/24; BR-24; NFR-06 |
| Objective | Read-only reports, restart and live page semantics |
| Level / priority | PostgreSQL integration + restart / P0 |
| Preconditions | RF-1 and no worker/schema-changing process during read-only assertion. |
| Test data | Before/after full DB hashes for lifecycle/control/notification tables; repeat report GET and API restart. |
| Execution steps | Repeat identical filters with frozen time, restart API, repeat; compare data excluding request metadata; inspect no writes; then commit a new eligible terminal row and refresh. |
| Expected API | 200 deterministic values across restart; later asOf includes only committed new row; live pages not claimed snapshot export. |
| Expected database state | No report-created audit/notifications/events/updatedAt mutations; persisted timestamps are source of truth. |
| Expected UI | Updated/asOf labels truthful; refresh entire summary, never aggregate browser pages. |
| Cleanup | Delete RF-1/new row, stop test processes and reset read clock. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-40 — Notification source event and recipient matrix

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-01 |
| Existing requirement IDs | FR-12/21; BR-17/25/27 |
| Objective | Notification source event and recipient matrix |
| Level / priority | PostgreSQL API + worker integration / P0 |
| Preconditions | New eligible writer cutover, worker controllable, separate owned entries per lifecycle transition. |
| Test data | CALLED/COMPLETED/CANCELLED customer and operator/NO_SHOW at threshold; JOINED/STARTED and rejected/early/foreign actions. |
| Execution steps | Perform each legal/illegal action, inspect committed event eligibility, then tick projector/simulator; fetch history as owner. |
| Expected API | Existing lifecycle responses unchanged200/201 or documented rejection; owner history 200; no notification success promise in lifecycle response. |
| Expected database state | Exactly one eligible event per approved committed transition, recipient entry owner even staff cancel; none for rejection/JOINED/STARTED/config; lifecycle state correct. |
| Expected UI | Fixed type/number text with explicit simulation; no staff reason. |
| Cleanup | Remove worker hooks and generated notifications/events/entries; restore clock. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-41 — Eligibility cutover without historical flood

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-02 |
| Existing requirement IDs | FR-21/24; BR-25 |
| Objective | Eligibility cutover without historical flood |
| Level / priority | PostgreSQL migration + integration / P0 |
| Preconditions | Populated baseline with historical events and active CALLED/SERVING entries before cutover. |
| Test data | All old event types, new post-cutover eligible transitions of pre-existing entries, omitted flag false default. |
| Execution steps | Apply future migration, tick worker, then complete/cancel/no-show eligible fixtures through new writer; tick again; inspect eligibility immutability. |
| Expected API | History initially empty for old events, then contains only new qualifying events; lifecycle responses unchanged. |
| Expected database state | Old flags=false, no old projections; eligible active-before-cutover future transition=true; direct flag edit rejected; no timestamp-cursor backfill assumption. |
| Expected UI | History never claims old events were delivered; empty state truthful. |
| Cleanup | Drop disposable cutover database after retaining snapshots; remove direct-edit probes. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-42 — Concurrent deduplication and projection crash windows

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-03 |
| Existing requirement IDs | FR-21; BR-17/25; NFR-05/06 |
| Objective | Concurrent deduplication and projection crash windows |
| Level / priority | PostgreSQL concurrent worker integration / P0 |
| Preconditions | Two worker instances/connections; one valid eligible committed source; injected crash points. |
| Test data | Duplicate event scans, before projection commit, after projection commit/before simulation, after simulation commit. |
| Execution steps | Race workers; crash/restart at each point on fresh fixtures; repeat scans and GETs; intercept all outbound delivery adapters/network. |
| Expected API | Owner GET 200 with at most one item per source; no external SMS/email/push request. |
| Expected database state | Unique source/owner/type and FK invariants; before commit rollback rediscovered; after commit row reused; SIMULATED never duplicated or replayed. |
| Expected UI | One message with persisted status; not duplicated by repeated refresh. |
| Cleanup | Stop workers/release locks/remove crash injection in finally; delete notification before source rows. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-43 — Lifecycle success isolated from notification failures

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-04 |
| Existing requirement IDs | FR-12/21; BR-17/25; NFR-13 |
| Objective | Lifecycle success isolated from notification failures |
| Level / priority | PostgreSQL API + fault injection / P0 |
| Preconditions | Fault hooks scoped separately to lifecycle event insert, projection insert and simulation operation. |
| Test data | Eligible CALLED/COMPLETED/CANCELLED/NO_SHOW fresh fixtures, occupied dedicated history. |
| Execution steps | Commit lifecycle with projector unavailable; fail projection then delivery; compare lifecycle/counter/event; separately fail mandatory lifecycle audit before commit. |
| Expected API | Projection/delivery faults do not alter lifecycle 200; audit insert fault 500 with full lifecycle rollback; history reflects only persisted state. |
| Expected database state | Committed event remains recoverable when no notification row; service state/counter retained as committed; no partial notification; mandatory audit fault rolls back eligibility with transition. |
| Expected UI | Actual service status remains authoritative; simulation failure does not present service failure. |
| Cleanup | Restore each fault in finally, teardown state and notification/source rows. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-44 — Exact simulated retry schedule and terminal states

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-05 |
| Existing requirement IDs | FR-21; BR-25; NFR-15 |
| Objective | Exact simulated retry schedule and terminal states |
| Level / priority | Unit + PostgreSQL worker integration / P0 |
| Preconditions | Controllable worker clock and deterministic simulator success/failure hook; PENDING attempts 0 due T. |
| Test data | Failures 1..5, success on attempt 1/3/5, before/equal/after due-time, already SIMULATED/FAILED variants. |
| Execution steps | Tick due rows at T, T+5 s, +15 s, +35 s, +75 s for five failures; tick just before due; retry ticks after terminal; inspect timestamps and safe errors. |
| Expected API | History 200 exposes only PENDING/SIMULATED/FAILED and simulatedAt; no retry POST exists. |
| Expected database state | Attempts 1–4 next +5/10/20/40 seconds respectively, attempt 5 FAILED no next, no sixth attempt; success sets simulatedAt and clears error/next; transaction failure does not count uncommitted attempt. |
| Expected UI | Correct pending/failed/simulated labels, never delivered/read or customer retry. |
| Cleanup | Reset simulator/clock and delete terminal/pending fixtures; no real network invocation. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-45 — Restart recovery and late-commit event discovery

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-06 |
| Existing requirement IDs | FR-21/24; NFR-06 |
| Objective | Restart recovery and late-commit event discovery |
| Level / priority | PostgreSQL worker restart + concurrency / P0 |
| Preconditions | Worker stopped; committed unprojected eligible source, due pending row, future pending row and terminal rows. |
| Test data | Source transaction starts early with earlier occurredAt but commits after later sources already projected. |
| Execution steps | Restart worker, run controlled ticks; commit delayed source; scan again; crash during delivery transaction and restart. |
| Expected API | History 200 eventually includes all committed eligible sources; future due row not processed early. |
| Expected database state | Anti-join scan finds late earlier timestamp; no high-water loss, no duplicate, due state survives, terminal rows not replayed; rolled-back attempt retried. |
| Expected UI | History updates on own refresh/poll without queue state regression. |
| Cleanup | Release transaction barriers, stop workers and remove recovered source/notification data. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-46 — Owner-only notification scope and privacy

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-07 |
| Existing requirement IDs | FR-07/21; BR-10/12/25/27; NFR-01/04 |
| Objective | Owner-only notification scope and privacy |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | Two customers with old/new entries, assigned/unassigned operators, common denied sessions. |
| Test data | Own all/entry filters; foreign/missing/malformed entry filter, recipientId query, distinctive audit reason/name/contact markers. |
| Execution steps | GET history/filter as each actor; assert exact item/root keys and existing public board allowlists; rejoin then requestall history. |
| Expected API | Own200 including old entries, foreign/missing/malformed entry404, operators 403 / session 401; recipientId unknown 422; no private leakage. |
| Expected database state | No ownership override/read mark/delivery writes; recipient resolved from source entry owner. |
| Expected UI | Private panel only, no actor/reason/phone/source/recipient IDs; terminal history retained after rejoin. |
| Cleanup | Delete marker fixtures and sessions; sanitize any diagnostic artifacts. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-47 — Notification keyset history and GET side-effect freedom

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-08 |
| Existing requirement IDs | FR-21/22; BR-25 |
| Objective | Notification keyset history and GET side-effect freedom |
| Level / priority | PostgreSQL API / P0 |
| Preconditions | 105 own notifications plus foreign rows with timestamp ties, worker paused. |
| Test data | Limits1/25/100, cursor hash/kind/version/length errors, all vs current entry filter; late projected oldevent. |
| Execution steps | Page history, assert occurredAt DESC / id DESC and exact keys; GET repeatedly with full DB snapshot; change filters/cursor and refresh page1 after late insert. |
| Expected API | 200 bounded pages, next cursor rules; invalid cursor/limit/query 422; changed filter hash422; no GET delivery effect. |
| Expected database state | No duplicate stable rows/out-of-scope rows/read updates; GET does not create/project/deliver; late old event discoverable on refresh per live-page semantics. |
| Expected UI | First-page refresh and pagination correct, no false total count or browser-generated messages. |
| Cleanup | Restore worker state; remove all notifications before their source events/entries. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-48 — Notification independent UI resource and message states

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-09 |
| Existing requirement IDs | FR-21/22; NFR-09/10/15 |
| Objective | Notification independent UI resource and message states |
| Level / priority | Frontend UI + Playwright / P1 |
| Preconditions | Customer My queue panel; old terminal/new active entry; independent queue/history mocks and real E2E fixture. |
| Test data | Each type/status, no current entry, empty/loading/network/401/403/404/422; delayed old queue/history reads; visible 10-second poll/later page. |
| Execution steps | Open/filter/page/refresh, rejoin while old reads pending, hide/show page; verify statuses/fixed messages and keyboard at six widths. |
| Expected API | Own GET only, no simulation/retryPOST; first page poll every 10 seconds/visibility, later page manual latest; obsolete generation discarded. |
| Expected database state | E2E messages reflect persisted notifications; no write from browser/history GET, new active entry remains authoritative. |
| Expected UI | Explicit demonstration/no SMS/email; null simulated time not fabricated; no repeated wholelist announcements; one panel failure does not replace queue. |
| Cleanup | Unmount/reset mocks/timers/viewport, close contexts and remove E2E fixtures. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-49 — Notification migration constraints and immutable snapshots

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-10, S3-F14-AC-03 |
| Existing requirement IDs | FR-21/24; NFR-06 |
| Objective | Notification migration constraints and immutable snapshots |
| Level / priority | PostgreSQL migration + integration / P0 |
| Preconditions | Empty and populated disposable database; proposed notification constraints implemented later. |
| Test data | Duplicate source/type/owner, mismatched entry/recipient, wrong type/ineligible event, illegal status/attempt/time combinations; existing historical data. |
| Execution steps | Migrate/seed twice, insert valid notification via worker; probe invalid writes in rolled-back transactions; restart then read. |
| Expected API | Valid own history 200 persisted; invalid probes fail DB constraint/transaction, never become visible. |
| Expected database state | All baseline history intact; snapshots/source/type/recipient immutable; dedup/FKs/attempt/status constraints hold; repeatseed no reset. |
| Expected UI | Persisted message numbers/statuses survive reload without inferred delivery. |
| Cleanup | Rollback every probe and drop only disposable databases after evidence. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-50 — Worker batching and poison-source isolation

| Field | Contract |
| --- | --- |
| Related feature | F-14 |
| Related AC | S3-F14-AC-10, S3-F14-AC-06 |
| Existing requirement IDs | FR-21/24; BR-25; NFR-15 |
| Objective | Worker batching and poison-source isolation |
| Level / priority | PostgreSQL worker integration + fault injection / P0 |
| Preconditions | Controllable tick and two instances; 205 eligible sources and205 due PENDING; one corrupt/failing source/row via isolated fault hook, then a full first batch of 100 failing sources with valid later candidates. |
| Test data | Batch 100 cap, oldest source/time-ID order within cyclic traversal, wrap/restart discovery, due order, projection failure, safe log capture. |
| Execution steps | Tick and count claimed/projected/delivered per phase; inject per-record fault, verify later records proceed; recover fault then restart; assert loop single-flight. |
| Expected API | Queue APIs remain responsive/correct; owner history 200 for valid records; no external network delivery. |
| Expected database state | ≤100 sources plus≤100 due rows per tick per worker; poison record retried/disclosed not marked successful; valid work progresses even past a full failing first batch through cyclic wrap, late commits remain discoverable, no queue locks or overlapping local loop. |
| Expected UI | Queue service usable while history lags; no fake success or technical error payload. |
| Cleanup | Stop workers and remove fault hooks/log capture/large fixtures; resetloop clock. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-51 — Combined additive migration, persistence and old-writer release gate

| Field | Contract |
| --- | --- |
| Related feature | Shared |
| Related AC | S3-F11-AC-10, S3-F12-AC-03, S3-F12-AC-05, S3-F13-AC-09, S3-F14-AC-02, S3-F14-AC-06, S3-F14-AC-10 |
| Existing requirement IDs | FR-24; NFR-06/11/14 |
| Objective | Combined additive migration, persistence and old-writer release gate |
| Level / priority | PostgreSQL migration + restart/release rehearsal / P0 |
| Preconditions | Disposable baseline clone with all maintained records, backed-up synthetic snapshot; no production access. |
| Test data | Combined approved additive extensions, repeated seed, session expiry clock, pending notifications, active R/S, priority config. |
| Execution steps | Migrate clean/populated DBs; compare baseline snapshots/constraints; restart API/worker; rehearse compatible restore and old-writer exclusion checks on isolated infrastructure; record unresolved deployment gate separately. |
| Expected API | Existing/new reads and legal actions correct after restart, no unauthorized access; actual deployment not claimed by local restart. |
| Expected database state | Numbers/assignments/terminal counter history/config/audits/notifications persist; seed does not reopen/reset; old priority-unaware writers excluded before enabling policy/eligible cutover. |
| Expected UI | Rehydrated states agree with DB; missingold server fields safely disable new controls. |
| Cleanup | Stop rehearsal processes, remove only isolated DB/resources; retain sanitized actual evidence if later executed. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-52 — Full F-01–F-14 regression and lifecycle rejoin

| Field | Contract |
| --- | --- |
| Related feature | Shared |
| Related AC | S3-F11-AC-01, S3-F11-AC-07, S3-F11-AC-09, S3-F12-AC-04, S3-F12-AC-05, S3-F13-AC-09, S3-F14-AC-01, S3-F14-AC-04 |
| Existing requirement IDs | FR-01–24; BR-01–28; NFR-12 |
| Objective | Full F-01–F-14 regression and lifecycle rejoin |
| Level / priority | Unit/API/PostgreSQL/UI/Playwright + type/build / P0 |
| Preconditions | Future integrated candidate, isolated PostgreSQL, maintained fixtures/test scripts and exact source SHA. |
| Test data | All retained Sprint1/Lab7/Sprint2 cases including S2-TEST-26 full customer/staff cancel/no-show/rejoin and dedicated counter/ETA/privacy. |
| Execution steps | Run all retained suites, new focused cases, backend type check and production builds; record counts/failures/skips/version; synchronize rejoin with actual201/new WAITING identity; retain traces on failure. |
| Expected API | Mandatory contracts pass only when actually executed; no skips/weakened assertions/retries hiding failure; no claim this planned row is evidence. |
| Expected database state | Atomic legal lifecycle, immutable unique rejoin number, old terminal history intact, no duplicate active/counter association regression. |
| Expected UI | Existing flows/branding/layout and new controls coexist; no stale terminal data after rejoin. |
| Cleanup | Use maintained fixture cleanup percase, verify no cross-test data; stop all isolated services. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-53 — New surface security and exact data disclosure review

| Field | Contract |
| --- | --- |
| Related feature | Shared |
| Related AC | S3-F11-AC-02, S3-F11-AC-07, S3-F11-AC-11, S3-F12-AC-02, S3-F13-AC-01, S3-F13-AC-09, S3-F14-AC-07, S3-F14-AC-08 |
| Existing requirement IDs | FR-01/02/03/07/08/22; BR-10/11/12/13/14/27/28; NFR-01–04/07/11/13 |
| Objective | New surface security and exact data disclosure review |
| Level / priority | API + security review / P0 |
| Preconditions | Futurecandidate and complete new/modified route inventory; synthetic accounts only. |
| Test data | Anonymous/wrong role/expired/revoked/inactive/foreign/nonassigned, bad Origin/content/oversize, cursor tampering, safe errors/logs. |
| Execution steps | Exercise every route directly bypassing UI; review session storage/hash/expiry and authorization precedence; inspect DTO allowlists/logs/config for secrets; retain sanitized proof and unresolved items. |
| Expected API | Exact401/403/404/422 contract, no SQL/stack/secrets/identity leak; POST cross-origin denied, public allowlists unchanged. |
| Expected database state | Denied requests no changes; reads no side effects; actual actor and safe audit retained; password/session mechanism unchanged. |
| Expected UI | No restricted data retained afterauth loss or scope changes, messages safe and actionable. |
| Cleanup | Revoke test sessions, remove synthetic markers and restore access settings; never copy production secrets. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-54 — Responsive, keyboard, contrast and UAT review

| Field | Contract |
| --- | --- |
| Related feature | Shared |
| Related AC | S3-F11-AC-11, S3-F12-AC-09, S3-F13-AC-08, S3-F14-AC-09 |
| Existing requirement IDs | FR-22; NFR-09/10/15 |
| Objective | Responsive, keyboard, contrast and UAT review |
| Level / priority | Playwright + manual accessibility/UAT / P0 |
| Preconditions | Future complete feature UI and independent teammate reviewer; known browser/OS/assistive technology; synthetic data. |
| Test data | All four feature loading/empty/success/validation/conflict/auth/network states at320/360/768/1024/1280/1440; dialogs/longlabels/reduced motion. |
| Execution steps | Navigate keyboard only, inspect focus/restoration/readout/error links; measure contrast/control targets; test text zoom/long content; execute user tasks with teammate and retest defects. Record actual screenshots/measurements. |
| Expected API | Only intended requests; no accidental double submit or refresh mutation; scopes enforced despite UI. |
| Expected database state | Real E2E DB agrees with actions; manual visual checks do not substitute for transactional tests. |
| Expected UI | No overflow; ≥44 px targets; required contrast; centered wrapped labels/aligned rows; no shaking; usable semantic tables/history and announcements; record any failure honestly. |
| Cleanup | Restore viewport/accessibility settings, close sessions and delete UAT synthetic data. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

### S3-TEST-55 — Final performance, worker impact and reproducible evidence gate

| Field | Contract |
| --- | --- |
| Related feature | Shared |
| Related AC | S3-F11-AC-07, S3-F11-AC-08, S3-F12-AC-06, S3-F12-AC-07, S3-F13-AC-10, S3-F14-AC-04, S3-F14-AC-10 |
| Existing requirement IDs | NFR-05/06/08/12/14; XR-02/04/05/08 |
| Objective | Final performance, worker impact and reproducible evidence gate |
| Level / priority | Performance + integrated release verification / P0 |
| Preconditions | Exactfuture candidate with documented Node/PostgreSQL/timezone/browser/hardware/tool versions; isolated1000 historical-entry dataset. |
| Test data | 20 concurrent users join/read/call; report worst valid range; notification backlog/worker failures; R/S contention and safe unique synthetic customers. |
| Execution steps | Run documented warmed/measured load with/without report/worker activity, record per operation raw latencies/p95 and integrity counts; rerun actual candidateCI/build/regression and separately authorized deployment/persistence gates; disclose any unexecuted gate. |
| Expected API | Join/read/call each p95 ≤800 ms under originalNFR-08 and no correctness violation; record report latency separately without invented threshold; realCI result only after workflow completes. |
| Expected database state | No duplicate sequence/active/occupancy, no service rollback from simulation failure; durable state verified at actual version; local run not claimed production proof. |
| Expected UI | Actions remain understandable during load; stale/loading states and privacy enforced. |
| Cleanup | Stop load/workers and delete only isolated dataset/resources; preserve sanitized raw results and exact version metadata. |
| Implementation status | PLANNED — actual test file NOT CREATED |
| Execution status | NOT RUN |
| Actual result | NOT AVAILABLE |
| Tested version | NOT APPLICABLE |
| Acceptance / evidence | NOT ACCEPTED / NOT AVAILABLE |

## Planned coverage and review boundary

F-11: cases01–15 plus shared51–55. F-12:16–27 plus shared51–55. F-13:28–39 plus shared51–55. F-14:40–50 plus shared51–55. These are **55 unique planned designs covering 41 proposed AC**, not 55 implemented tests, a coverage percentage or execution evidence. Where a case has several variants or levels, later executable test counts may differ and must be reported honestly.

Feature-specific DoD is in specification.md. Whole-project traceability, actual implementation/test-file mappings, acceptance-coverage and remaining-work matrices belong to separately authorized Phase 3. This phase stops at complete draft contracts. Outstanding approvals D3-01–05, all production work, executable tests, measurements, deployment and final human acceptance remain pending.
