# Sprint 3 API specification

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Compatibility and mounting

This contract implements F-15–F-19 only; see [scope/source reconciliation](specification.md#1-change-authority-and-source-reconciliation). Prefix `/api/v1`. Existing login/me/logout, queues, operator desk/dashboard/actions, customer latest/detail/cancel, public board and `/health` routes retain methods, request/response DTOs, auth/error behavior and polling expectations. No expectedConfigurationVersion, priority or notifications fields/endpoints are added.

Add private `/account` for CUSTOMER/OPERATOR/MANAGER and `/manager` for MANAGER; add history under existing CUSTOMER namespace. Explicit authentication then role gate precedes private body parsing/target lookup. Registration is public with origin/content/body protections. Preserve 16kb JSON limit, same-origin unsafe requests, HttpOnly/SameSite=Lax/production Secure cookies, eight-hour sessions, no-store headers, request IDs and safe errors. Auth changes needed for deleted users and atomic session issuance preserve existing login DTO and cookie semantics.

Success: `{data:...}` except 204 with no body. Errors: existing `{error:{code,message,requestId,details?}}`; field errors use `details.fields`. Unknown/repeated query keys, unknown JSON properties, arrays/null bodies and invalid field types return 422; malformed JSON 400, oversized body 413, non-JSON mutation 415, invalid/missing Origin 403. Private invalid session 401, wrong role 403 before lookup/field errors. No raw ORM exception, hash, password, cookie or token in output/logs.

## Validation, DTOs and pagination

Validation/password/version rules are normative in [shared account rules](specification.md#5-shared-account-rules-and-data-design). All bodies below are exact allowlists, required unless labelled optional. No caller-supplied actorId/customerId, timestamps, isActive on create, deletedAt or role conversion. expectedVersion is a JSON integer 0–2147483647; effective write at maximum returns 409 ACCOUNT_VERSION_EXHAUSTED. Current-version no-op returns changed=false and no event/version change; stale no-op still conflicts.

| DTO | Exact fields |
| --- | --- |
| Identity (existing) | id, displayName, role; role now explicitly CUSTOMER/OPERATOR/MANAGER |
| Profile | id, displayName, email, role, accountVersion |
| ManagedUser | id, displayName, email, role:CUSTOMER/OPERATOR, status:ACTIVE/INACTIVE/DELETED, createdAt, deletedAt:null/timestamp, accountVersion, queues:[{id,code}] sorted code ASC; customer queues=[] |
| HistoryItem | id, displayNumber, queueCode, queueName, partySize, status:COMPLETED/CANCELLED/NO_SHOW, joinedAt, terminalAt:null/timestamp |
| ActivityItem | id, action, occurredAt, actor:{id,displayName,email}, target:{id,displayName,email}, before:null/object, after:object; identity labels are immutable event snapshots |
| Activity snapshot | displayName, email, role, isActive, deletedAt, queueIds (code-sorted UUIDs; empty for Customer); exact shape on every event |
| Page | limit:integer, hasMore:boolean, nextCursor:string/null; no fabricated total/pages |
| DateFilters | fromDate/toDate:YYYY-MM-DD/null, timezone:"Asia/Bangkok", startInclusive/endExclusive:UTC/null |

All timestamps in JSON UTC ISO strings; UI displays Bangkok. History ordering/cursor joinedAt, accounts createdAt, activity occurredAt. Sort DESC then UUID id DESC, fetch limit+1, next page uses tuple `<(lastAt,lastId)`. Use exact PostgreSQL timestamp precision internally for cursor, even if presentation timestamps round to milliseconds. Do not build cursor ordering keys from rounded JavaScript Date values when stored precision differs.

`limit` canonical decimal query integer 1–100 default25; no signs/whitespace/leading zeros/fractions. `cursor` optional opaque unpadded base64url≤2048 ASCII characters. Encode strictly validated JSON `{v:1,kind,filtersHash,lastAt,lastId}`, kind `customer-history`/`managed-users`/`account-activity`. lastAt canonical UTC timestamp with up to six fractional digits; lastId UUID. filtersHash=SHA-256 of canonical ordered JSON:

- history: `{customerId,status,fromDate,toDate}`;
- users: `{managerId,q,role,status}`;
- activity: `{managerId,actorId,targetUserId,action,fromDate,toDate}`.

Use normalized values and null for omitted values (users default status is `NON_DELETED`). Hash binds context, not authorization: always reapply stored role, ownership, filters and deletion state; cursor tampering cannot grant scope. Reject unknown fields/version/kind, bad base64/JSON/date/UUID or hash mismatch with 422 VALIDATION_ERROR fields.cursor. Filter changes reset to page one. Pages are live reads; refresh first page to see newly eligible rows. Never claim snapshot continuity across requests. Read each response in one repeatable-read transaction; GET has no operational writes.

Dates: both omitted means all dates; exactly one missing 422. Real YYYY-MM-DD in 2000–2099, from≤to≤server Bangkok today, inclusive length≤366 days. Date window is half-open UTC for inclusive Bangkok days. Reject future/invalid/reversed/overlong ranges. History filters status-specific terminalAt, activity occurredAt. History null terminalAt survives unfiltered reads and is excluded under date filters. Default history/users/activity do not silently apply today's date.

## Endpoint inventory

Paths below are relative to `/api/v1`.

| Method/path | Authorization | Exact input | Success |
| --- | --- | --- | --- |
| POST /auth/register | Public, origin/content/limiter | `{displayName,email,password,confirmPassword}` | 201 `{data:{user:Identity}}`; no session/cookie |
| GET /account/profile | Any of three active roles | No query | 200 `{data:Profile}` |
| PATCH /account/profile | Any of three active roles | `{displayName,expectedVersion}` | 200 `{data:{profile:Profile,changed:boolean}}` |
| POST /account/password | Any of three active roles + limiter | `{currentPassword,newPassword,confirmPassword}` | 204, revoke all caller sessions, clear cookie |
| GET /customer/history | CUSTOMER | Optional status/fromDate/toDate/limit/cursor | 200 `{data:{asOf,filters:{...DateFilters,status:null/enum},items:HistoryItem[],page:Page}}` |
| GET /manager/queues | MANAGER | No query | 200 `{data:[{id,code,name}]}`; existing R/S choices for explicit initial assignments only |
| GET /manager/users | MANAGER | Optional q/role/status/limit/cursor | 200 `{data:{asOf,filters:{q:null/string,role:null/enum,status:"NON_DELETED"/enum},items:ManagedUser[],page:Page}}` |
| POST /manager/users | MANAGER | `{displayName,email,role,password,confirmPassword,queueIds?}` | 201 `{data:ManagedUser}` |
| GET /manager/users/:userId | MANAGER | UUID target; no query | 200 `{data:ManagedUser}` |
| PATCH /manager/users/:userId | MANAGER | `{displayName,email,expectedVersion}` | 200 `{data:{user:ManagedUser,changed:boolean}}` |
| POST /manager/users/:userId/status | MANAGER | `{isActive:boolean,expectedVersion}` | 200 `{data:{user:ManagedUser,changed:boolean}}` |
| DELETE /manager/users/:userId | MANAGER | `{expectedVersion}` JSON body | 204, transactional soft delete/revocation/audit |
| GET /manager/activity | MANAGER | Optional actorId/targetUserId/action/fromDate/toDate/limit/cursor | 200 `{data:{asOf,filters:{...DateFilters,actorId:null/UUID,targetUserId:null/UUID,action:null/enum},items:ActivityItem[],page:Page}}` |

Account POST role is CUSTOMER or OPERATOR only. CUSTOMER must omit queueIds (even [] is rejected); OPERATOR must send a nonempty unique list of valid existing R/S UUIDs. Invalid/unknown queue ID yields 422 fields.queueIds without account/assignment/audit writes. No current assignment edit endpoint exists. POST /manager/users/status does not exist; status always targets userId. Target missing/malformed/Manager/deleted UUID →404 USER_NOT_FOUND uniformly. DELETED list rows expose safe metadata only and no available mutation/detail action.

## Endpoint-specific errors and atomicity

| Endpoint / case | Status / code | Required state |
| --- | --- | --- |
| Register or Manager create/update email collision | 409 EMAIL_UNAVAILABLE, fields.email | No partial User/assignment/audit writes; deleted emails still reserved |
| New account/password fields invalid | 422 VALIDATION_ERROR, linked fields | No account/session/audit changes |
| Password current credential incorrect | 422 CURRENT_PASSWORD_INVALID, fields.currentPassword | Existing hash and sessions unchanged |
| Register >5/IP/15min; password >5/user/15min | 429 RATE_LIMITED + Retry-After seconds | No password hash/session/account mutation; over-limit attempts do not extend window |
| New limiter unavailable | 503 SERVICE_UNAVAILABLE | Fail closed; no account/credential writes |
| Profile/account stale expectedVersion | 409 ACCOUNT_CHANGED | No writes; refresh loaded resource before a deliberate retry |
| Deactivate/delete Customer with active entry | 409 CUSTOMER_HAS_ACTIVE_ENTRY | No account/session/audit or queue/counter changes |
| Account/audit persistence failure | 500 INTERNAL_ERROR | Roll back account, assignments, revocation, version and activity together |
| Unauthenticated private read/write | 401 UNAUTHENTICATED | No private response data |
| Wrong role | 403 FORBIDDEN | No target enumeration or data; Manager denied customer/operator endpoints |

The registration limiter covers input/duplicate failures after valid origin/content and body parsing, before Argon2id. Password limiter runs after auth/role/origin/body parsing, before credential verification, including invalid fields/current-password failures. Shared fixed-window UTC 15-minute bucket counters, trusted source IP and hashed keys are defined in specification. Security limiter counters are separate from account activity and may increment for rejected attempts; no successful-change event is recorded.

All effective Manager writes create exactly one AccountActivity in their transaction. No-op returns no event. Account creation event after includes initial assignments. Update email, deactivate, delete and password change revoke every target session. Name-only and activation do not revoke/unrevoke sessions. Account row locks and atomic login hash/email/state recheck prevent a usable stale session after security changes; existing in-flight queue transaction boundary remains as specified.

## Examples (synthetic expected contracts, not executed)

```http
POST /api/v1/auth/register
Content-Type: application/json
Origin: <configured web origin>

{"displayName":"New Customer","email":"new.customer@example.test","password":"restaurant queue demo 2026","confirmPassword":"restaurant queue demo 2026"}
```

```json
{"data":{"user":{"id":"10000000-0000-0000-0000-000000000010","displayName":"New Customer","role":"CUSTOMER"}}}
```

The displayed password is synthetic documentation data, never a production credential/default. Registration issues no cookie; user signs in through existing login.

```http
GET /api/v1/customer/history?status=COMPLETED&fromDate=2026-12-01&toDate=2026-12-10&limit=25
```

```json
{"data":{"asOf":"2026-12-10T03:00:00.000Z","filters":{"fromDate":"2026-12-01","toDate":"2026-12-10","timezone":"Asia/Bangkok","startInclusive":"2026-11-30T17:00:00.000Z","endExclusive":"2026-12-10T17:00:00.000Z","status":"COMPLETED"},"items":[{"id":"30000000-0000-0000-0000-000000000010","displayNumber":"R-0010","queueCode":"R","queueName":"Restaurant Waiting Queue","partySize":2,"status":"COMPLETED","joinedAt":"2026-12-09T03:00:00.000Z","terminalAt":"2026-12-09T03:20:00.000Z"}],"page":{"limit":25,"hasMore":false,"nextCursor":null}}}
```

```http
POST /api/v1/manager/users/10000000-0000-0000-0000-000000000010/status
Content-Type: application/json
Origin: <configured web origin>

{"isActive":false,"expectedVersion":2}
```

```json
{"error":{"code":"CUSTOMER_HAS_ACTIVE_ENTRY","message":"Resolve this customer's active queue entry before deactivating or deleting the account.","requestId":"<uuid>"}}
```

## Privacy and compatibility checks

Profile/history always derive the user from session. Manager filters never bypass role gates. No private account DTO is reused in public-board projection. The existing `/auth/me` identity fields remain exact, with MANAGER added only as a permitted role value. No existing login password minimum is imposed. Every new route, error, date/cursor boundary and credential/session race is mapped in the [test specification](tests.md). Registration API execution and remaining review findings are recorded in [Issue #23 verification](issue-23-verification.md). The profile and password endpoints are covered by [Issue #24 verification](issue-24-verification.md). The customer history endpoint passed local verification. Manager administration endpoints are implemented under #77; activity browsing is implemented under #78. [Issue #78 verification](issue-78-verification.md) [Issue #77 verification](issue-77-verification.md) [Issue #25 verification](issue-25-verification.md)


### Cloud Run registration transport

The browser body, success/error DTOs and registration business rules are unchanged. `cloud-run-native` preserves public run.app URLs. Direct API requests use the verified first-managed-ingress suffix; frontend registration resolves the identity at the web ingress and sends a request-bound Google-signed assertion through a private helper. The API verifies the exact frontend service account, signature, issuer, audience, age and request binding; partial/invalid assertions fail 503 without falling back. Direct and proxied identities share the same PostgreSQL/HMAC quota. Browser-supplied assertion/authentication headers are stripped at Nginx. No universal hop count or global Express proxy trust is enabled. Legacy `cloud-run-lb` and explicitly trusted `proxy` modes retain their own security rules and regression tests. See [deployment assumptions, verification and release gate](registration-cloud-run.md); observed header provenance is not a permanent Google contractual guarantee.
