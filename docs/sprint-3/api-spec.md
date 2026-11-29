# Sprint 3 API specification

> Current Phase 3 package: [acceptance coverage](acceptance-coverage.md), [requirements traceability](requirements-traceability.md), [remaining work and documentation review](remaining-work.md). Earlier phase statements below are historical records; all new product implementation and verification remain pending.

**Draft v0.2 — Phase 2 — 29 November 2026. Pending teammate review; all additions PLANNED, NOT IMPLEMENTED, NOT RUN.**

[Engineering specification](specification.md) · [UI](ui-spec.md) · [STS](tests.md) · [Sprint 2 API](../sprint-2/api-spec.md)

## Common contract

Paths are relative to `/api/v1`. Preserve session authentication, active-user/role guards, 8-hour absolute expiry/logout, HttpOnly/SameSite cookies and Secure in production. Private responses have `Cache-Control: no-store`. Identity/role precede body parsing; resolve stored queue/ownership and current assignment before disclosing domain conflicts. Report/history scope is checked within each read snapshot. New mutations require configured same Origin, JSON content type and a JSON object within the existing 16 KiB limit. Reject unknown body/query fields, arrays, null, repeated query keys, implicit type coercion and duplicate JSON properties in the new configuration commands. The latter requires deliberate strict parsing in later implementation, not a claim that existing Express parsing detects duplicates. Existing endpoints retain their documented parsing compatibility except explicit additions below.

Path IDs are UUIDs. Malformed/missing queue or entry paths use the maintained 404 behavior; query/body UUID errors are 422. Enums are exact uppercase ASCII values. JSON integer limits below require numbers, not strings. Versions are canonical decimal strings `0` or a nonzero digit followed by digits, ≤9223372036854775807; reject signs, leading zeroes, floats, exponent notation, numeric JSON versions and whitespace. All times are UTC ISO 8601 strings with millisecond precision; nullable fields are explicit. Counts and durations are safe nonnegative integers, averages integer or null. Success envelope `{"data":...}`; no error data is mixed into it.

```json
{"error":{"code":"VALIDATION_ERROR","message":"Check the supplied fields.","requestId":"<uuid>","details":{"fields":{"expectedConfigurationVersion":"Use the version from the latest queue snapshot."}}}}
```

| HTTP | Error codes / meaning for new endpoints |
| --- | --- |
| 400 | MALFORMED_JSON for invalid JSON syntax. Duplicate properties in new command bodies use 422 VALIDATION_ERROR with form field error. |
| 401 | UNAUTHENTICATED: absent/expired/revoked/inactive session. |
| 403 | FORBIDDEN: wrong role or invalid Origin. QUEUE_ACCESS_DENIED: explicit queue outside current operator assignment. |
| 404 | QUEUE_NOT_FOUND / ENTRY_NOT_FOUND; owner-filter foreign entry also ENTRY_NOT_FOUND, without existence disclosure. |
| 409 | CONFIGURATION_CHANGED, CONFIGURATION_VERSION_EXHAUSTED, INVALID_TRANSITION, CONCURRENT_UPDATE, or maintained call conflicts below. No partial writes. |
| 413 / 415 | PAYLOAD_TOO_LARGE / UNSUPPORTED_MEDIA_TYPE. |
| 422 | VALIDATION_ERROR, with `details.fields` containing only supplied field names or `form`, generic safe messages; includes malformed/cross-filter cursor. |
| 500 | INTERNAL_ERROR, no SQL, stack, staff reason, session, personal data or underlying exception. |

For CONFIGURATION_CHANGED allow only `details.currentConfigurationVersion` decimal string. The client must fetch a full new snapshot; no automatic retry with that version. Other errors have no additional details except maintained call/no-show allowlists. Reasons: trim outer Unicode whitespace, require 1–200 Unicode code points after trim, reject any CR/LF or Unicode control character (category Cc); no numeric/nonstring reason. Store trimmed reason only in control audit. Error messages never echo the reason. A lost successful response is ambiguous: refresh before any new deliberate submission. Do not replay a write on reconnect/poll/conflict.

## Existing versus proposed endpoints

| Method/path | Status / feature | Compatibility |
| --- | --- | --- |
| GET /operator/dashboard; GET /operator/queues/:queueId/desk | Existing, proposed F-11/F-12 additive projections | Retain all Sprint 2 fields; add configuration/priority fields below and use effective WAITING order. |
| POST /operator/queues/:queueId/call-next | Existing, proposed F-11 selection and optional version | Keep counter-only, `{}` and absent-body JSON exception; new UI supplies all preview fields. |
| GET /customer/entries/latest; GET /customer/entries/:entryId | Existing, proposed F-11/F-12 private read additions | Retain all fields; add queueState/orderingPolicy; effective rank/ETA replaces only FIFO-specific ordering when policy enabled. |
| GET /queues; POST /queues/:queueId/entries | Existing; unchanged shape | GET still lists OPEN only. Join `{partySize}` remains strict; priority fields rejected; default STANDARD. |
| POST /operator/queues/:queueId/policy | Proposed new F-11 | Assigned operator policy command. |
| POST /operator/entries/:entryId/priority | Proposed new F-11 | Assigned operator WAITING class command. |
| POST /operator/queues/:queueId/state | Proposed new F-12 | Assigned operator availability command. |
| GET /operator/reports/service-summary | Proposed new F-13 | Private assigned-scope aggregate. |
| GET /operator/reports/service-entries | Proposed new F-13 | Private assigned-scope paginated terminal rows. |
| GET /customer/notifications | Proposed new F-14 | Owner-only persisted simulated history. |

Existing cancel/no-show/start/complete/auth/health and public routes retain their method, request and response schemas. Internal event eligibility and queue ordering changes are specified, but no notification delivery endpoint, configuration-audit browser endpoint, operator notification history, external provider callback or user-triggered retry is introduced.

## Shared data schemas

| Schema | Required fields and semantics |
| --- | --- |
| QueueConfiguration | `queueId:UUID`, `state:OPEN\|PAUSED\|CLOSED`, `orderingPolicy:FIFO\|PRIORITY`, `configurationVersion:decimal string`, `priorityStreak:0\|1\|2`. Streak is private operator scheduling state. |
| ConfigurationResult | `configuration:QueueConfiguration`, `changed:boolean`; false only for authorized current-version no-op. |
| PriorityResult | ConfigurationResult plus `entry:{id:UUID,priorityClass:STANDARD\|PRIORITY}`. No customer ID or staff reason. |
| MetricSet | `completedCount,cancelledCount,noShowCount,totalCount,waitingSampleCount,serviceSampleCount,invalidWaitingSampleCount,invalidServiceSampleCount,missingTerminalTimestampCount`: integers; `averageWaitingDurationMs,averageServiceDurationMs`: integer or null. Missing-terminal count is all-date scoped quality information, not a date-window total. |
| ReportFilters | `fromDate,toDate:YYYY-MM-DD`, `timezone:"Asia/Bangkok"`, `startInclusive,endExclusive:UTC timestamp`, `queueIds:UUID[]` sorted by queue code, `status:COMPLETED\|CANCELLED\|NO_SHOW\|null`. Null status means all three. |
| ReportEntry | `id:UUID`, `queueCode:R\|S`, `displayNumber:string`, `status:COMPLETED\|CANCELLED\|NO_SHOW`, `terminalAt:timestamp`, `waitingDurationMs,serviceDurationMs:integer\|null`. No joinedAt/calledAt/servingAt, partySize, customerId, actor, reason, contact or counter ID. |
| NotificationItem | `id:UUID`, `entryId:UUID` owned by caller, `queueCode:R\|S`, `displayNumber:string`, `type:CALLED\|COMPLETED\|CANCELLED\|NO_SHOW`, `deliveryStatus:PENDING\|SIMULATED\|FAILED`, `occurredAt,createdAt:timestamp`, `simulatedAt:timestamp\|null`. No sourceEventId, recipientId, attempts, next attempt, error payload, actor/reason/contact or editable message. |
| Page | `limit:integer`, `hasMore:boolean`, `nextCursor:string\|null`. Fetch limit+1 to determine hasMore; nextCursor only when hasMore. No unbounded total-row query required. |

### New reads in existing projections

Dashboard queue rows add `configuration:QueueConfiguration`; each waitingEntries row adds `priorityClass`, with order exactly the effective simulation. Desk adds root `configuration`; `nextWaiting` adds `priorityClass` when non-null. Retain existing active entry and counter fields; no active-entry reordering or expanded counter eligibility. One repeatable-read snapshot supplies all configuration, occupancy, effective order and ETA values. Existing GET /operator/queues stays unchanged. Unassigned dashboard remains empty. Revoked assignment disappears/denies on the next snapshot.

Customer GETs add `queueState` and `orderingPolicy` for their own entry, including terminal entries; latest null stays null. Position/ETA are computed from effective order as defined in specification. Do not expose priorityClass/streak/version/other entries to customers. No change to the 201 join response: clients refresh latest/detail after success and synchronize new entry identity before navigating, retaining Issue #21 regression behavior.

```json
{"configuration":{"queueId":"20000000-0000-0000-0000-000000000001","state":"OPEN","orderingPolicy":"PRIORITY","configurationVersion":"2","priorityStreak":2}}
```

This is an additive projection fragment, not a replacement dashboard envelope. Errors/roles/path parameters/empty behavior for the existing reads remain as in Sprint 2.

## Operator configuration commands

All three POSTs use a locked transaction: resolve target queue, revalidate active OPERATOR and held persisted assignment, validate body/version, perform legal change, increment configurationVersion once, insert QueueControlEvent with actor/server UTC time/reason and exact before/after, commit. No-ops require valid reason and matching version but perform no writes/audit. Audit failure returns 500 with full rollback. QueueControlEvent is internal audit evidence; no public/private customer endpoint exposes it. A version at maximum permits a no-op but rejects an effective change with CONFIGURATION_VERSION_EXHAUSTED.

| Endpoint | Path/body | 200 response | Endpoint-specific errors and transaction checks |
| --- | --- | --- | --- |
| POST /operator/queues/:queueId/policy | queueId UUID; `{orderingPolicy,expectedConfigurationVersion,reason}`; policy FIFO or PRIORITY | ConfigurationResult; effective change resets priorityStreak=0, preserves classes | 404 missing queue; 403 wrong assignment; 422 invalid/unknown fields; 409 stale version/exhausted. Works in all availability states; same policy is no-op. |
| POST /operator/entries/:entryId/priority | entryId UUID; `{priorityClass,expectedConfigurationVersion,reason}`; class STANDARD or PRIORITY | PriorityResult; increments queue version for effective class change, leaves streak unchanged | 404 missing entry; 403 stored queue outside scope; 422 invalid fields; 409 stale version/exhausted or INVALID_TRANSITION for non-WAITING. Even same class on non-WAITING is INVALID_TRANSITION. |
| POST /operator/queues/:queueId/state | queueId UUID; `{state,expectedConfigurationVersion,reason}` | ConfigurationResult; exact six distinct transitions, retains streak/entries/counters | Common errors and version conflicts. Any valid distinct enum transition allowed. Does not start/complete/cancel/no-show entries. |

Example policy change; UUIDs are synthetic, current version 0 and free queue R. Request bodies in this document are exact JSON, without omitted required fields.

```http
POST /api/v1/operator/queues/20000000-0000-0000-0000-000000000001/policy
Content-Type: application/json
Origin: <configured web origin>

{"orderingPolicy":"PRIORITY","expectedConfigurationVersion":"0","reason":"Enable the reviewed priority policy"}
```

```json
{"data":{"configuration":{"queueId":"20000000-0000-0000-0000-000000000001","state":"OPEN","orderingPolicy":"PRIORITY","configurationVersion":"1","priorityStreak":0},"changed":true}}
```

```http
POST /api/v1/operator/entries/10000000-0000-0000-0000-000000000002/priority
Content-Type: application/json
Origin: <configured web origin>

{"priorityClass":"PRIORITY","expectedConfigurationVersion":"1","reason":"Staff approved priority for this party"}
```

```json
{"data":{"configuration":{"queueId":"20000000-0000-0000-0000-000000000001","state":"OPEN","orderingPolicy":"PRIORITY","configurationVersion":"2","priorityStreak":0},"entry":{"id":"10000000-0000-0000-0000-000000000002","priorityClass":"PRIORITY"},"changed":true}}
```

```http
POST /api/v1/operator/queues/20000000-0000-0000-0000-000000000001/state
Content-Type: application/json
Origin: <configured web origin>

{"state":"PAUSED","expectedConfigurationVersion":"2","reason":"Temporary intake interruption"}
```

```json
{"data":{"configuration":{"queueId":"20000000-0000-0000-0000-000000000001","state":"PAUSED","orderingPolicy":"PRIORITY","configurationVersion":"3","priorityStreak":0},"changed":true}}
```

Repeat the state request with expected version 3 → identical configuration, changed=false and no audit. Repeat with version 2 → below, no writes. All cases require a valid authorized session; examples do not supply credentials.

```json
{"error":{"code":"CONFIGURATION_CHANGED","message":"Queue configuration changed. Refresh before trying again.","requestId":"<uuid>","details":{"currentConfigurationVersion":"3"}}}
```

### Existing call-next revision

POST /operator/queues/:queueId/call-next accepts existing `{}`, absent body under JSON exception, `{counterId}`, or `{counterId,expectedEntryId}`. New optional `expectedConfigurationVersion` may appear **only with both** counterId and expectedEntryId; unknown fields remain invalid. New UI always sends all three. Version omission is a compatibility path, not permission to bypass current policy/state/capacity; legacy calls select the current effective head inside the lock. expectedEntryId alone or version without the two IDs →422. UUID validation and COUNTER_ACCESS_DENIED remain.

Guard order: session/role/assignment → OPEN (QUEUE_NOT_OPEN) → dedicated counter eligibility and queue/counter occupancy (COUNTER_ACCESS_DENIED / SERVICE_SLOT_BUSY; a missing configured counter for a legacy automatic selection is 500 INTERNAL_ERROR) → supplied version (CONFIGURATION_CHANGED) → expected head comparison (QUEUE_HEAD_CHANGED) or missing unpreviewed head (QUEUE_EMPTY). Counter/state conflicts are not replaced with a version conflict. Success 200 retains the exact Sprint 2 OperatorEntry fields; only internal selection/streak and eligible CALLED event change. No-op call is impossible. Failed event insertion rolls back reservation, status/time and streak.

```http
POST /api/v1/operator/queues/20000000-0000-0000-0000-000000000001/call-next
Content-Type: application/json
Origin: <configured web origin>

{"counterId":"30000000-0000-0000-0000-000000000001","expectedEntryId":"10000000-0000-0000-0000-000000000002","expectedConfigurationVersion":"2"}
```

```json
{"data":{"id":"10000000-0000-0000-0000-000000000002","displayNumber":"R-0002","partySize":2,"status":"CALLED","counterId":"30000000-0000-0000-0000-000000000001","calledAt":"2026-11-29T03:00:00.000Z","servingAt":null,"completedAt":null,"cancelledAt":null,"noShowAt":null}}
```

The example assumes OPEN/version 2, separately from the PAUSED state example. Calls never preempt active entries. Existing lifecycle actions continue while PAUSED/CLOSED as specified; their responses stay unchanged.

## Operator reports

Both new GETs require OPERATOR, validate filters and current assignment scope, then read one repeatable-read transaction without writes/locks on queues. Wrong-role 403, unauthenticated 401, explicit unassigned queue 403 QUEUE_ACCESS_DENIED; any well-formed UUID not in the assigned set (including a nonexistent UUID) yields 403 QUEUE_ACCESS_DENIED. Thus a queue filter does not reveal existence to an unassigned actor; these report queries do not return QUEUE_NOT_FOUND. No assignments with omitted queue filter is a successful empty scope. Other validation is 422; unexpected aggregation/overflow is safe 500.

| Query | Rules / defaults |
| --- | --- |
| fromDate, toDate | Both absent → server Bangkok today..today. Exactly one absent →422. Real YYYY-MM-DD dates in 2000-01-01..2099-12-31; from≤to≤server Bangkok today, inclusive length≤31. Return normalized half-open UTC bounds. |
| queueId | Optional UUID, exactly one currently assigned queue. Absent includes all current assignments sorted by queue code. No `all` token or CSV. |
| status | Optional exact COMPLETED, CANCELLED or NO_SHOW. Absent means all three; no active statuses, repeated values, CSV or lowercase. |
| limit (entries only) | Optional canonical decimal query string integer 1–100, default25. No sign/whitespace/leading zeroes/fractions. |
| cursor (entries only) | Optional opaque base64url ≤1024 ASCII chars, strict version/kind/filter binding below. Default first page. Summary rejects limit/cursor as unknown query. |

**Pagination format (server internal contract v1):** encode UTF-8 JSON `{v:1,kind:"service-entries"|"notifications",filtersHash,lastAt,lastId}` as unpadded base64url. Reject extra/missing properties, invalid encoding/date/UUID, unsupported version/kind or hash mismatch with 422 fields.cursor. `filtersHash` is lowercase hex SHA-256 of canonical JSON: reports `{fromDate,toDate,queueIds,status}` in that key order (IDs code-sorted); notifications `{customerId,entryId}` with null for omitted entry. It is a binding/checksum, not authorization; always reapply session scope and filters. lastAt is terminalAt or occurredAt UTC; lastId is row UUID. Next page uses `(timestamp,id) < (lastAt,lastId)` in PostgreSQL timestamp/UUID order. Limit may change between pages. Scope changes invalidate hash; explicitly revoked queue is denied first. Snapshot asOf is new per page; these are live pages, not an immutable export. Late committed/projected rows may require refreshing page one. No client-side aggregate from paginated rows is authoritative.

### GET /operator/reports/service-summary

Query: fromDate/toDate/queueId/status only. 200 data: `{asOf,filters:ReportFilters,totals:MetricSet,queues:[{queueId,queueCode,metrics:MetricSet}]}`. Include each selected queue even zero totals, code ASC. All dates, inclusion predicates, sample denominators, rounding and quality counts are normative in F-13; summary and perqueue use a single snapshot/numeric SQL aggregates.

```http
GET /api/v1/operator/reports/service-summary?fromDate=2026-11-28&toDate=2026-11-28&queueId=20000000-0000-0000-0000-000000000001&status=CANCELLED
```

```json
{"data":{"asOf":"2026-11-29T03:00:00.000Z","filters":{"fromDate":"2026-11-28","toDate":"2026-11-28","timezone":"Asia/Bangkok","startInclusive":"2026-11-27T17:00:00.000Z","endExclusive":"2026-11-28T17:00:00.000Z","queueIds":["20000000-0000-0000-0000-000000000001"],"status":"CANCELLED"},"totals":{"completedCount":0,"cancelledCount":1,"noShowCount":0,"totalCount":1,"waitingSampleCount":0,"serviceSampleCount":0,"invalidWaitingSampleCount":0,"invalidServiceSampleCount":0,"missingTerminalTimestampCount":1,"averageWaitingDurationMs":null,"averageServiceDurationMs":null},"queues":[{"queueId":"20000000-0000-0000-0000-000000000001","queueCode":"R","metrics":{"completedCount":0,"cancelledCount":1,"noShowCount":0,"totalCount":1,"waitingSampleCount":0,"serviceSampleCount":0,"invalidWaitingSampleCount":0,"invalidServiceSampleCount":0,"missingTerminalTimestampCount":1,"averageWaitingDurationMs":null,"averageServiceDurationMs":null}}]}}
```

RF-1 synthetic example, not measured data. Empty scope returns queueIds/queues empty and all zero/null MetricSet; missing-terminal quality count is zero for empty scope. An empty date cohort with assigned scope may still have an all-date quality count.

### GET /operator/reports/service-entries

Same normalized filters, plus limit/cursor. 200 data `{asOf,filters:ReportFilters,items:ReportEntry[],page:Page}`. Select identical terminal cohort; no row for missing timestamp. Perrow duration null is not excluded from terminal counts. Ordering terminalAt DESC/id DESC and predicate/index semantics match summary.

```http
GET /api/v1/operator/reports/service-entries?fromDate=2026-11-28&toDate=2026-11-28&queueId=20000000-0000-0000-0000-000000000001&status=CANCELLED&limit=25
```

```json
{"data":{"asOf":"2026-11-29T03:00:00.000Z","filters":{"fromDate":"2026-11-28","toDate":"2026-11-28","timezone":"Asia/Bangkok","startInclusive":"2026-11-27T17:00:00.000Z","endExclusive":"2026-11-28T17:00:00.000Z","queueIds":["20000000-0000-0000-0000-000000000001"],"status":"CANCELLED"},"items":[{"id":"10000000-0000-0000-0000-000000000003","queueCode":"R","displayNumber":"R-0003","status":"CANCELLED","terminalAt":"2026-11-28T04:05:00.000Z","waitingDurationMs":null,"serviceDurationMs":null}],"page":{"limit":25,"hasMore":false,"nextCursor":null}}}
```

Invalid example `fromDate=2026-02-30&toDate=2026-03-01` →422 VALIDATION_ERROR with details.fields.fromDate; 32-day range →details.fields.toDate; invalid status →details.fields.status. No query silently falls back. Report endpoints do not modify lifecycle/audit/history and never affect the existing public projection.

## Customer notification history

### GET /customer/notifications

CUSTOMER only; ownership always session-derived. Optional query `entryId:UUID`, `limit:1..100` default25, `cursor` as above; reject all other keys (including recipientId/status). entryId omitted includes every owned entry, including historical terminal entries after rejoin. Supplied missing/foreign/malformed UUID entry filter returns 404 ENTRY_NOT_FOUND, without data; valid ownership checked inside read snapshot. Wrong role, including assigned operators, 403 FORBIDDEN; no session 401. Invalid limit/cursor/unknown query 422. No source/work dispatch, read mark or delivery writes on GET.

200 data `{asOf,entryId:UUID|null,items:NotificationItem[],page:Page}` ordered occurredAt DESC/id DESC, scoped to owner before keyset pagination. Empty history is items=[], hasMore=false,nextCursor=null; it does not mean lifecycle failed. Message lag is resolved by worker and later read, not GET side effects. Do not expose attempts/error text/reasons or source/recipient IDs. A new late-projected old event may sort behind a cursor; refresh page one to recover current history. Existing queue API remains authoritative for service status.

```http
GET /api/v1/customer/notifications?entryId=10000000-0000-0000-0000-000000000002&limit=25
```

```json
{"data":{"asOf":"2026-11-29T03:00:05.000Z","entryId":"10000000-0000-0000-0000-000000000002","items":[{"id":"40000000-0000-0000-0000-000000000001","entryId":"10000000-0000-0000-0000-000000000002","queueCode":"R","displayNumber":"R-0002","type":"CALLED","deliveryStatus":"SIMULATED","occurredAt":"2026-11-29T03:00:00.000Z","createdAt":"2026-11-29T03:00:01.000Z","simulatedAt":"2026-11-29T03:00:01.000Z"}],"page":{"limit":25,"hasMore":false,"nextCursor":null}}}
```

PENDING/FAILED use simulatedAt=null. Worker transition rules and exact event cutover are defined in [F-14](specification.md#f-14--simulated-notifications); there is deliberately no network delivery endpoint. Future implementation must not add side effects to these reads or promise simulated notification success in lifecycle responses.

## Backward compatibility and verification boundary

Additive private fields preserve existing consumers; public root/item exact allowlists remain unchanged. FIFO and existing join/lifecycle response bodies stay compatible. New clients send versioned previews, old clients still obey current effective order inside transactions. Client startup must tolerate missing additive config fields on an old server by showing configuration unavailable and disabling new writes, not inventing FIFO/version values; deployment should release matching components. Mixed old priority-unaware writers are excluded at cutover.

The [STS](tests.md) defines planned API, authorization, persistence, conflict and regression checks. No request above was executed as part of Phase 2; examples describe expected contracts, not live endpoints or passing evidence.
