# Sprint 3 requirements traceability

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Version and interpretation

Inspected local source: `22e19cd70b648b646aab809cdeaa7f89f63d2a2a`; application code equals integrated Sprint 2 `5216fa157ff9f23265d05ea65697765b46890f56`. Only documentation is revised. Source requirement definitions remain in [Sprint 1 specification](../sprint-1/specification.md), interpreted through [Lab 7 maintenance](../lab7/README.md), [Sprint 2 specification](../sprint-2/specification.md) and [dedicated-counter decision](../sprint-2/issue-19-design-decision.md). Do not restore obsolete exclusive A/R and B/S assignment or shared-counter examples from historical text.

S3-FR-01–05 are local additions, not renumbered baseline FR-01–24. F-15–F-19 avoid repurposing historical F-11–F-14. Use the linked candidate evidence for local Issue #23 verification. Historical execution evidence remains attached to its original tested version. The actual source/issue discrepancy and deferred scope are documented in [specification](specification.md#1-change-authority-and-source-reconciliation).

## New requirements through acceptance and tests

Criterion wording is in the [acceptance register](acceptance-coverage.md). S3-FR-01 / F-15 is implemented and S3-ACC-TEST-01–07 passed locally. Independent acceptance and production verification are pending. S3-FR-02 / F16 is implemented and locally verified within the Issue #24 scope. Independent acceptance and execution of the future Manager commands remain pending. S3-FR-03 / F17 has local automated evidence on the original and corrective candidates. Confirmed manual scenarios are recorded against the earlier candidate. Independent acceptance, corrective-candidate manual retest and outstanding manual scenarios remain pending. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix) S3-FR-04–05 remain planned. [Issue #25 verification](issue-25-verification.md) The verification reports record actual paths, evidence and candidate identity. [Issue #23 verification](issue-23-verification.md#f-15-acceptance-traceability) · [Issue #24 verification](issue-24-verification.md)

| Requirement | Feature / actual issue | Criterion | Planned test designs |
| --- | --- | --- | --- |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-01 | [S3-ACC-TEST-01](tests.md#s3-acc-test-01) |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-02 | [S3-ACC-TEST-02](tests.md#s3-acc-test-02), [S3-ACC-TEST-03](tests.md#s3-acc-test-03) |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-03 | [S3-ACC-TEST-04](tests.md#s3-acc-test-04) |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-04 | [S3-ACC-TEST-05](tests.md#s3-acc-test-05) |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-05 | [S3-ACC-TEST-06](tests.md#s3-acc-test-06) |
| S3-FR-01 | F-15 / [#23](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | S3-F15-AC-06 | [S3-ACC-TEST-07](tests.md#s3-acc-test-07) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-01 | [S3-ACC-TEST-08](tests.md#s3-acc-test-08) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-02 | [S3-ACC-TEST-09](tests.md#s3-acc-test-09), [S3-ACC-TEST-10](tests.md#s3-acc-test-10) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-03 | [S3-ACC-TEST-11](tests.md#s3-acc-test-11) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-04 | [S3-ACC-TEST-12](tests.md#s3-acc-test-12) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-05 | [S3-ACC-TEST-13](tests.md#s3-acc-test-13) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-06 | [S3-ACC-TEST-14](tests.md#s3-acc-test-14) |
| S3-FR-02 | F-16 / [#24](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | S3-F16-AC-07 | [S3-ACC-TEST-15](tests.md#s3-acc-test-15) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-01 | [S3-ACC-TEST-16](tests.md#s3-acc-test-16) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-02 | [S3-ACC-TEST-17](tests.md#s3-acc-test-17) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-03 | [S3-ACC-TEST-18](tests.md#s3-acc-test-18), [S3-ACC-TEST-19](tests.md#s3-acc-test-19) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-04 | [S3-ACC-TEST-20](tests.md#s3-acc-test-20) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-05 | [S3-ACC-TEST-21](tests.md#s3-acc-test-21) |
| S3-FR-03 | F-17 / [#25](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | S3-F17-AC-06 | [S3-ACC-TEST-22](tests.md#s3-acc-test-22) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-01 | [S3-ACC-TEST-23](tests.md#s3-acc-test-23) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-02 | [S3-ACC-TEST-24](tests.md#s3-acc-test-24) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-03 | [S3-ACC-TEST-25](tests.md#s3-acc-test-25) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-04 | [S3-ACC-TEST-26](tests.md#s3-acc-test-26), [S3-ACC-TEST-27](tests.md#s3-acc-test-27) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-05 | [S3-ACC-TEST-28](tests.md#s3-acc-test-28) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-06 | [S3-ACC-TEST-29](tests.md#s3-acc-test-29) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-07 | [S3-ACC-TEST-30](tests.md#s3-acc-test-30) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-08 | [S3-ACC-TEST-31](tests.md#s3-acc-test-31), [S3-ACC-TEST-32](tests.md#s3-acc-test-32) |
| S3-FR-04 | F-18 / [#77](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | S3-F18-AC-09 | [S3-ACC-TEST-33](tests.md#s3-acc-test-33), [S3-ACC-TEST-34](tests.md#s3-acc-test-34) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-01 | [S3-ACC-TEST-35](tests.md#s3-acc-test-35) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-02 | [S3-ACC-TEST-36](tests.md#s3-acc-test-36) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-03 | [S3-ACC-TEST-37](tests.md#s3-acc-test-37) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-04 | [S3-ACC-TEST-38](tests.md#s3-acc-test-38) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-05 | [S3-ACC-TEST-39](tests.md#s3-acc-test-39) |
| S3-FR-05 | F-19 / [#78](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | S3-F19-AC-06 | [S3-ACC-TEST-40](tests.md#s3-acc-test-40) |

## Baseline FR coverage (all 24 retained identifiers)

Original wording below is historical inventory, not a new implementation claim. “Retain” means rerun the relevant existing suites plus the linked shared gates; “Defer” means the former planned feature is excluded from this revised sprint and is not falsely marked complete.

| Baseline requirement | Original inventory wording | Current disposition / planned verification |
| --- | --- | --- |
| FR-01 | Authenticate seeded users, return current identity, and revoke session on logout. | Retain login/logout/me; extend explicit identity to Manager and own-account security events — [S3-ACC-TEST-41](tests.md#s3-acc-test-41) |
| FR-02 | Enforce `CUSTOMER` / `OPERATOR` permissions on backend for every protected route. | Retain strict Customer/Operator boundaries; add separate Manager role — [S3-ACC-TEST-41](tests.md#s3-acc-test-41) |
| FR-03 | Persist operator-to-queue assignments and restrict operations to assigned queues. | Retain current stored assignments/handoff; create new Operator assignments explicitly — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-04 | Reproducibly seed demo accounts, two restaurant queues R/S and their designated assignments. | Retain original accounts and all four maintained assignments; add separate controlled Manager command — [S3-ACC-TEST-44](tests.md#s3-acc-test-44) |
| FR-05 | Let an authenticated customer join an `OPEN` queue with a validated party size. | Retain join/OPEN/routing and active-user recheck — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-06 | Allocate a unique human-readable queue number and prevent a second active customer entry. | Retain sequence uniqueness and one-active-entry protection — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-07 | Let a customer retrieve their own latest/current detailed queue entry and status. | Retain latest/detail behavior; history is a separate read — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-08 | Supply a public queue board response with explicitly whitelisted, non-private information. | Retain exact public fields — [S3-ACC-TEST-43](tests.md#s3-acc-test-43) |
| FR-09 | Allow an authorized operator to call the oldest eligible `WAITING` entry. | Retain FIFO call — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-10 | Allow an authorized operator to start service for a `CALLED` entry. | Retain CALLED-only start — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-11 | Allow an authorized operator to complete a `SERVING` entry. | Retain SERVING-only completion — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-12 | Persist entry lifecycle timestamps and transition audit events. | Retain timestamps and lifecycle audit; account audit separate — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-13 | Let a customer/operator cancel eligible entries, following role-specific rules. | Retain WAITING-only owner/staff cancellation — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-14 | Let an assigned operator mark a sufficiently overdue `CALLED` entry as no-show. | Retain manual inclusive 300,000 ms CALLED no-show — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-15 | Provide a useful assigned-queue operator dashboard. | Retain dashboard payload/refresh — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-16 | Support R/S independent queues in Sprint 1; multiple service counters with correct scoped assignment remain Sprint 2. | Retain dedicated R/R and S/S counters and independent queues — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-17 | Display a labelled estimated wait time from documented historical/queue data. | Retain ETA formula/sample/null semantics — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| FR-18 | Allow a documented, configurable priority policy. | Defer F-11 priority; FIFO unchanged; NO IMPLEMENTATION / NO ACCEPTANCE |
| FR-19 | Allow authorized pause/open/close of queues with enforced operations policy. | Defer F-12 management; existing OPEN guards retained; NO IMPLEMENTATION / NO ACCEPTANCE |
| FR-20 | Provide aggregate service summaries by date, queue and status. | Defer F-13 aggregate reports; customer history is not this requirement; NO IMPLEMENTATION / NO ACCEPTANCE |
| FR-21 | Show simulated notification events without sending external messages. | Defer F-14 simulated notifications; no worker/messages; NO IMPLEMENTATION / NO ACCEPTANCE |
| FR-22 | Provide safe validation, empty/loading/error states, conflict recovery and resilient operations. | Retain safe UX and extend to new pages; conflict tests also across feature cases — [S3-ACC-TEST-45](tests.md#s3-acc-test-45) |
| FR-23 | Provide an unauthenticated `GET /health` endpoint exposing service health, not secrets. | Retain implemented health output, including existing service field — [S3-ACC-TEST-43](tests.md#s3-acc-test-43) |
| FR-24 | Provide reproducible DB migrations/seed and durable persisted data. | Retain reproducible setup/persistence; additive account migration — [S3-ACC-TEST-44](tests.md#s3-acc-test-44) |

## Baseline BR coverage (all 28 retained identifiers)

| Rule | Original inventory wording | Current disposition / planned verification |
| --- | --- | --- |
| BR-01 | Ordinary queue service order is FIFO by assigned `sequence` ascending. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-02 | Only `WAITING` entries are eligible to call and only when queue is `OPEN` and no active service exists. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-03 | Party size must be an integer between 1 and 8 inclusive; new joins require R for 1–4 and S for 5–8. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-04 | Each customer has at most one `WAITING`, `CALLED`, or `SERVING` entry across all queues. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-05 | Every entry has unique queue-scoped sequence and globally unique formatted `displayNumber`. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-06 | Join and call are rejected when the queue is not `OPEN`. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-07 | A queue has at most one `CALLED` or `SERVING` entry in Sprint 1. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-08 | Sprint 1 legal chain is `WAITING → CALLED → SERVING → COMPLETED` only. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-09 | Customers cannot call, start or complete service, regardless of frontend visibility. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-10 | A customer cannot see another customer's private entry; foreign entry ID returns 404 without details. | Retain ownership/session-derived identities/public privacy; extend private account/history checks — [S3-ACC-TEST-41](tests.md#s3-acc-test-41), [S3-ACC-TEST-43](tests.md#s3-acc-test-43) |
| BR-11 | An operator may inspect or change private queue entries only when assigned that queue. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-12 | Anonymous board never returns names, IDs, party sizes, email, private timestamps or complete entry records. | Retain ownership/session-derived identities/public privacy; extend private account/history checks — [S3-ACC-TEST-41](tests.md#s3-acc-test-41), [S3-ACC-TEST-43](tests.md#s3-acc-test-43) |
| BR-13 | Revoked/expired sessions fail protected calls; unknown account and wrong password receive the same safe error. | Retain auth/session/password baseline; add security-event revocation — [S3-ACC-TEST-41](tests.md#s3-acc-test-41) |
| BR-14 | Account passwords are hashed using Argon2id, never saved or logged as plaintext. | Retain auth/session/password baseline; add security-event revocation — [S3-ACC-TEST-41](tests.md#s3-acc-test-41) |
| BR-15 | Join/number allocation and duplicate-active invariant hold under simultaneous HTTP requests. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-16 | Simultaneous operator call requests cannot call two entries or skip the FIFO head. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-17 | Successful creation and every permitted status transition produce a durable history event. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-18 | Customer cancellation applies only to own `WAITING` entry; assigned operators cancel `WAITING` entries with a reason. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-19 | No-show permitted only after 5 minutes in `CALLED` and only for assigned operators. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-20 | Each counter may serve at most one entry and a call reserves an available counter. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-21 | ETA is labelled an estimate, is nonnegative and never shown as guaranteed service time. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-22 | Priority ordering has explicit tie-break and cannot bypass capacity or authorization. | Deferred with F-11; no new passing evidence |
| BR-23 | Paused/closed queues reject joins and new calls; in-progress service may complete. | Existing unavailable-queue join/call guards retained; management deferred — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-24 | Reports aggregate persisted authorized data, not browser-side guesses. | Deferred with F-13; no new passing evidence |
| BR-25 | Notification placeholders create no actual external network message. | Deferred with F-14; no new passing evidence |
| BR-26 | `COMPLETED`, `CANCELLED` and `NO_SHOW` are terminal states and cannot reenter active flow. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |
| BR-27 | The server derives `customerId` from session, not a client-supplied identity. | Retain ownership/session-derived identities/public privacy; extend private account/history checks — [S3-ACC-TEST-41](tests.md#s3-acc-test-41), [S3-ACC-TEST-43](tests.md#s3-acc-test-43) |
| BR-28 | An operator may not manage a queue merely by guessing/changing a queue ID. | Retain maintained Sprint 2/Lab 7 semantics; account/history paths cannot rewrite queue behavior — [S3-ACC-TEST-42](tests.md#s3-acc-test-42) |

## Baseline NFR coverage (all 15 retained identifiers)

| Requirement | Original measurable obligation | Current planned verification |
| --- | --- | --- |
| NFR-01 | 100% of protected API endpoints reject anonymous requests (401), disallowed roles (403), and private cross-customer access (404). | [S3-ACC-TEST-41](tests.md#s3-acc-test-41); Signup and existing route regression passed locally. Future private account routes remain pending. |
| NFR-02 | Session expiry at 8 h absolute; logout immediately invalidates token even if cookie is replayed. | [S3-ACC-TEST-41](tests.md#s3-acc-test-41); Existing expiry and logout regression passed locally. |
| NFR-03 | No plaintext password persisted or logged; stored hashes verify with Argon2id. | [S3-ACC-TEST-04](tests.md#s3-acc-test-04), [S3-ACC-TEST-11](tests.md#s3-acc-test-11), [S3-ACC-TEST-37](tests.md#s3-acc-test-37), [S3-ACC-TEST-43](tests.md#s3-acc-test-43); Signup privacy passed locally. Password change and Manager audit checks remain pending. |
| NFR-04 | Public board JSON includes only allowlisted fields; zero private fields in serialized response. | [S3-ACC-TEST-43](tests.md#s3-acc-test-43); Exact public-board projection passed locally. |
| NFR-05 | For 20 concurrent join attempts by one user: at most one active entry; for parallel unique customers: all allocated numbers distinct. For simultaneous calls: at most one in active service per queue. | [S3-ACC-TEST-03](tests.md#s3-acc-test-03), [S3-ACC-TEST-31](tests.md#s3-acc-test-31), [S3-ACC-TEST-42](tests.md#s3-acc-test-42); Local database concurrency regression passed. Future Manager races remain pending. |
| NFR-06 | Migrations/seed repeat cleanly and saved entry remains after API restart (same durable DB). | [S3-ACC-TEST-23](tests.md#s3-acc-test-23), [S3-ACC-TEST-44](tests.md#s3-acc-test-44); Signup migration, seed and local restart passed. Manager setup remains pending. |
| NFR-07 | `GET /health` returns 200 and `{status:"ok"}` when app ready, no secrets/credentials. | [S3-ACC-TEST-43](tests.md#s3-acc-test-43); Existing health output passed locally. |
| NFR-08 | p95 API latency ≤ 800 ms for join/read/call under 20 concurrent simulated users and 1,000 historical entries on a documented reference environment; no correctness violations. | [S3-ACC-TEST-46](tests.md#s3-acc-test-46); Local signup and integrated history workloads met the target. Hosted measurements remain pending. [Issue #25 workload](issue-25-verification.md#local-performance) |
| NFR-09 | At 360 px wide, customer flow has no horizontal scroll; all principal controls ≥ 44×44 CSS px. | [S3-ACC-TEST-45](tests.md#s3-acc-test-45); Local registration and maintained UI checks passed. |
| NFR-10 | User-facing text contrast at least 4.5:1 for normal text and 3:1 for large text; 3:1 for essential graphical controls. Keyboard operable, visible focus and form errors linked to fields. | [S3-ACC-TEST-45](tests.md#s3-acc-test-45); Local registration contrast, labels and keyboard checks passed. Independent UAT remains pending. |
| NFR-11 | No committed production secrets; all deploy-specific values from documented environment variables. | [S3-ACC-TEST-23](tests.md#s3-acc-test-23), [S3-ACC-TEST-43](tests.md#s3-acc-test-43), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); Signup code and evidence reviewed locally. Hosted secret provisioning remains pending. |
| NFR-12 | All BR-01–BR-17 and key access cases have linked planned automated tests; no required tests silently skipped. | [S3-ACC-TEST-41](tests.md#s3-acc-test-41), [S3-ACC-TEST-42](tests.md#s3-acc-test-42), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); All configured local suites passed with no skips. Integrated release gates remain pending. |
| NFR-13 | Every accepted lifecycle transition retains actor, type, timestamp and entry; errors omit secret data. | [S3-ACC-TEST-35](tests.md#s3-acc-test-35), [S3-ACC-TEST-36](tests.md#s3-acc-test-36), [S3-ACC-TEST-42](tests.md#s3-acc-test-42), [S3-ACC-TEST-43](tests.md#s3-acc-test-43); Existing queue audit and signup journey passed locally. Future transactional Manager audit remains pending. |
| NFR-14 | Application can be containerized, deploys via main release pipeline and retains DB state across redeploy. | [S3-ACC-TEST-44](tests.md#s3-acc-test-44), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); Local artifact redeployment and persistence verified. Container and Cloud Run deployment remain pending. |
| NFR-15 | After conflict, client displays an actionable safe error and refreshes authoritative state; no duplicate action from accidental double submit. | [S3-ACC-TEST-06](tests.md#s3-acc-test-06), [S3-ACC-TEST-14](tests.md#s3-acc-test-14), [S3-ACC-TEST-22](tests.md#s3-acc-test-22), [S3-ACC-TEST-33](tests.md#s3-acc-test-33), [S3-ACC-TEST-34](tests.md#s3-acc-test-34), [S3-ACC-TEST-40](tests.md#s3-acc-test-40), [S3-ACC-TEST-45](tests.md#s3-acc-test-45); Signup and maintained workflow checks passed locally. Future feature checks remain pending. |

## Engineering responsibilities (XR-01–08)

| Responsibility | Preserved purpose | Current work / planned gate |
| --- | --- | --- |
| XR-01 | Shared safe API conventions, validation, error/empty/loading UX, responsive design and accessibility. | [S3-ACC-TEST-45](tests.md#s3-acc-test-45); historical approval/review/deployment is not reasserted |
| XR-02 | Automated unit/API/UI/E2E tests, AC/TEST mapping and meaningful TDD history. | [S3-ACC-TEST-41](tests.md#s3-acc-test-41), [S3-ACC-TEST-42](tests.md#s3-acc-test-42), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); historical approval/review/deployment is not reasserted |
| XR-03 | GitHub Issues/board, feature branches, reviewed PRs, sprint staging/main release and tags. | [S3-ACC-TEST-46](tests.md#s3-acc-test-46); historical approval/review/deployment is not reasserted |
| XR-04 | Env isolation, health check, migrations, seed, restart proof, no committed secrets. | [S3-ACC-TEST-44](tests.md#s3-acc-test-44); historical approval/review/deployment is not reasserted |
| XR-05 | Containerization, required CI gate, GCP and release deployment. | [S3-ACC-TEST-44](tests.md#s3-acc-test-44), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); historical approval/review/deployment is not reasserted |
| XR-06 | Independent UAT, defect reports, fix + retest. | [S3-ACC-TEST-45](tests.md#s3-acc-test-45); historical approval/review/deployment is not reasserted |
| XR-07 | Instructor-approved maintenance change, changed failing test, regression and metrics. | [S3-ACC-TEST-42](tests.md#s3-acc-test-42); historical approval/review/deployment is not reasserted |
| XR-08 | Final integrated hardening, usability/security regression and demo. | [S3-ACC-TEST-45](tests.md#s3-acc-test-45), [S3-ACC-TEST-46](tests.md#s3-acc-test-46); historical approval/review/deployment is not reasserted |

## Source implementation and evidence anchors

Existing code requiring preservation: [auth](../../server/src/auth/auth.ts), [session](../../server/src/auth/session.ts), [guards](../../server/src/authorization/guards.ts), [join/private reads](../../server/src/queues/service.ts), [operator service](../../server/src/operator/service.ts), [termination](../../server/src/lifecycle/termination.ts), [ETA](../../server/src/queues/estimate.ts), [dashboard](../../server/src/operator/dashboard.ts), [public DTO](../../server/src/public-board/dto.ts), [schema](../../server/prisma/schema.prisma), [seed](../../server/prisma/seed.ts), [React routes](../../client/src/App.tsx), [refresh](../../client/src/useQueueResource.ts), [UI components](../../client/src/components/ui.tsx) and [typography](../../client/src/styles/typography.css).

Actual signup test references and planned future paths are identified in [STS](tests.md). Issue #23 local execution, load and persistence evidence is linked in its [verification report](issue-23-verification.md). Historical release evidence remains in [Sprint 2 verification](../sprint-2/release-verification.md) at its original tested version. Final acceptance also requires independent review and reconciliation of the older #22 course scope.
