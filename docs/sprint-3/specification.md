# Sprint 3 engineering specification

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## 1. Change authority and source reconciliation

The user's 10 December request revises Sprint 3 around the five newly described account features, based on the implemented application, while preserving Sprint 1/2 functionality and the established UI style. “Issue 14–18” are title labels, not GitHub issue numbers. The live public issue bodies were read through the GitHub API on 10 December 2026:

| Title label | Actual GitHub issue | New feature / local requirement |
| --- | --- | --- |
| Issue 14 | [#23 — implement customer self-signup](https://github.com/Kerris812/CPE334_FinalProject/issues/23) | F-15 / S3-FR-01: public customer registration |
| Issue 15 | [#24 — add profile management and secure password changes](https://github.com/Kerris812/CPE334_FinalProject/issues/24) | F-16 / S3-FR-02: own profile and password |
| Issue 16 | [#25 — add private queue history with filters and pagination](https://github.com/Kerris812/CPE334_FinalProject/issues/25) | F-17 / S3-FR-03: customer terminal history |
| Issue 17 | [#77 — add Manager role and searchable account management](https://github.com/Kerris812/CPE334_FinalProject/issues/77) | F-18 / S3-FR-04: Manager and accounts |
| Issue 18 | [#78 — add auditable account activity history](https://github.com/Kerris812/CPE334_FinalProject/issues/78) | F-19 / S3-FR-05: Manager activity log |

All five were OPEN at inspection. The copied “Issue 5” dependency in #77 means the fifth requested feature, now #78; it does not mean historical GitHub #5. GitHub #14–#18 are older work and must not be relabelled as these new features.

This revision replaces the active four-feature Sprint 3 plan. F-11 priority, F-12 availability administration, F-13 service reports and F-14 simulated notifications, their 41 former criteria and S3-TEST-01–55 designs are **DEFERRED / SUPERSEDED FOR THIS SPRINT**, not implemented, passed or accepted. Their previous contracts remain recoverable from Git at the inspected baseline. Do not reuse their feature, AC or test identifiers for account features. Existing OPEN guards remain enforced without adding queue-state management. No priority, report, notification worker, policy version or related response field is part of this revision.

[Planning issue #22](https://github.com/Kerris812/CPE334_FinalProject/issues/22) still describes F-11–F-14; its body and the historical Sprint 1 roadmap need a recorded scope reconciliation by the team/course reviewer. This local revision records the user's requested scope, not TA approval or satisfaction of a course requirement. No GitHub issue or Sprint 1/2 document is edited here.

## 2. Actual implementation baseline

The following inventory records the historical pre-signup baseline. For the current signup candidate, see [Issue #23 verification](issue-23-verification.md).

Restored on local branch `docs/sprint-3-contracts` from the previously inspected baseline, HEAD `22e19cd70b648b646aab809cdeaa7f89f63d2a2a`, initially clean. `git diff 5216fa1 HEAD --stat` contains only the eight Sprint 3 documents: application code is the integrated Sprint 2 baseline at `5216fa157ff9f23265d05ea65697765b46890f56`. This is local source evidence, not a claim about the deployed revision or newest remote main.

| Existing source | Observed behavior / consequence |
| --- | --- |
| [Schema](../../server/prisma/schema.prisma) | CUSTOMER/OPERATOR only; unique email, displayName, Argon2id hash, isActive, sessions, entries, events, assignments. No deletedAt, account version or account audit model. Foreign keys restrict user deletion. |
| [Authentication](../../server/src/auth/auth.ts), [session gate](../../server/src/auth/session.ts) | Login/me/logout, database sessions, eight-hour expiry, hashed tokens, active-user checks and origin protection exist. No registration, profile or password-change endpoint. |
| [API registration](../../server/src/app.ts), [guards](../../server/src/authorization/guards.ts) | Separate customer/operator namespaces. Add explicit account/Manager gates; never mount new private handlers outside authentication. |
| [Join/read](../../server/src/queues/service.ts), [operator](../../server/src/operator/service.ts), [termination](../../server/src/lifecycle/termination.ts) | Customer→queue lock order for join/own cancellation; queue→assignment→counter for staff actions. Preserve these protocols. Terminal timestamps already support history reads. |
| [React routes](../../client/src/App.tsx), [auth routing](../../client/src/auth-api.ts) | Only Customer/Operator routes; current fallback treats non-Customer as Operator. Replace that assumption with explicit three-role routing during implementation. `/register` must survive unauthenticated session restoration. |
| [Shared UI](../../client/src/components/ui.tsx), [header](../../client/src/AppHeader.tsx), [visual specification](../ui-spec.md) | Reuse shells, cards, buttons, fields, notices, typography, tokens and existing route layouts. No visual redesign. |
| [Seed](../../server/prisma/seed.ts) | Preserves existing users, flags, credentials, queue state and history. Do not make ordinary seed reactivate deleted accounts or overwrite Manager credentials. |

Historical test evidence remains at its original tested SHA in [Sprint 2 verification](../sprint-2/release-verification.md). The separate [Issue #23 report](issue-23-verification.md) records local implementation and execution evidence.

## 3. Preserved foundation and explicit exclusions

- Queue R accepts parties 1–4 with Counter R; S accepts 5–8 with Counter S. FIFO by immutable sequence remains unchanged.
- One active WAITING/CALLED/SERVING entry per customer across queues; one combined CALLED/SERVING entry per queue/counter; independent R/S progress.
- A and B retain all four stored R/S assignments and cross-operator handoff; no unrestricted access for newly created Operators.
- WAITING→CALLED→SERVING→COMPLETED; owner/staff WAITING-only cancellation with required staff reason; manual CALLED-only no-show at inclusive 300000 ms. Terminal entries never reopen.
- Preserve numbers, timestamps, IDs, queue counters, historical counter links, actual-actor lifecycle audit, rollback, foreign-entry 404 and public exact field allowlists.
- Preserve current ETA sampling/formulas, dashboard projections, join/rejoin synchronization, no-show server-clock handling, single-flight polling and stale-response suppression. Existing join/call/action request and response schemas do not gain fields.
- Existing eight-hour sessions, cookies, login errors, origin checks, logout and seeded accounts continue working. New security invalidation events are explicit account-feature extensions.

Out of scope: role conversion, Manager-on-Manager administration, editing existing Operator assignments, customer email edits, Manager password resets, email verification/recovery/delivery, SMS/push, QR features, feedback, extra queues/counters, physical user/history deletion, global UI restyling, and F-11–F-14. Signup activates Customers immediately; email ownership is not verified in this scope.

## 4. Actors, permissions and workflows

| Action | Anonymous | Customer | Operator | Manager |
| --- | --- | --- | --- | --- |
| Public boards / login / signup | Yes | Public access | Public access | Public access |
| View/update own profile; change own password | No | Yes | Yes | Yes |
| Join / own active entry / own terminal history | No | Yes | No | No |
| Call/start/complete/cancel/no-show | No | No | Current assignments only | No |
| Manage Customer/Operator accounts | No | No | No | Yes |
| Read account activity log | No | No | No | Yes |

Manager is a separate role, not an Operator superclass. There is no public Manager creation, user-role conversion or Manager target API. The first Manager is provisioned by a controlled command using ignored environment values; never by a public route or a committed default password. Existing manager identity/credentials are preserved on rerun; conflicts fail safely. “All roles” for profile means the three explicit stored roles only.

```mermaid
flowchart LR
  Guest[Guest] --> Register[Register Customer]
  Register --> Login[Sign in]
  Login --> C[Customer]
  Login --> O[Operator]
  Login --> M[Manager]
  C --> Queue[Existing join and My Queue]
  C --> History[Own terminal history]
  C --> Profile[Own profile and password]
  O --> Desk[Existing assigned desk]
  O --> Profile
  M --> Profile
  M --> Accounts[Customer and Operator management]
  Accounts --> Audit[Transactional account audit]
  M --> Log[Read activity log]
```

## 5. Shared account rules and data design

### Validation and storage

New account writes strictly allowlist fields. Display name: trim, 1–100 Unicode code points, single line without control characters. Email: trim/lowercase, existing email syntax and 254-character limit, database uniqueness remains final. Retain unique emails even after soft deletion; no email reuse or automatic restoration through signup. Preflight existing email case collisions before any backfill; stop for explicit resolution rather than merge users.

New passwords for signup, Manager creation and password change: 15–256 Unicode code points, no trim or silent normalization, permit spaces/Unicode, reject CR (U+000D) and LF (U+000A) in newly set passwords, reject a mismatch with confirmation; change requires a different password. Existing passwords remain valid for login and current-password verification (existing 256 UTF-16-code-unit request limit). To preserve that login contract, also reject new passwords exceeding 256 UTF-16 code units. The new minimum applies only when setting a password, never retrospectively to existing seeded logins. Store Argon2id only; no password/confirmation/hash/token in DTOs, audit JSON, logs or captured evidence.

### Additive migration proposal

| Model | Proposed addition | Preservation / constraint |
| --- | --- | --- |
| Role | MANAGER enum value | Preserve CUSTOMER/OPERATOR values and all existing roles. |
| User | `deletedAt: timestamptz nullable`; `accountVersion: Int default 0` | Backfill version 0, leave deletedAt null. Require version≥0 and deletedAt implies isActive=false. Version maximum 2147483647; reject effective writes at maximum. |
| AccountActivity | UUID id; Manager actorId FK; targetUserId FK; immutable actor/target displayName/email snapshots; action enum; occurredAt UTC; before/after allowlisted JSON | Restrict deletes; separate from entry-bound QueueEvent. No queue entry required; never invent lifecycle events for account edits. |
| AccountRateBucket | hashed limiter key, windowStart UTC, count; composite uniqueness | Database-shared atomic fixed-window counters for new signup/password endpoints; bounded cleanup. No raw IP/password/email stored. |
| Indexes | User(role,isActive,createdAt,id); history(customerId,joinedAt,id) review existing index; activity(occurredAt,id), (actorId,occurredAt,id), (targetUserId,occurredAt,id) | Existing history index may suffice. Examine plans for search/date filtering; no speculative index required. |

Old migrations 0001–0003 are immutable. No Queue/QueueEntry/QueueEvent/counter schema, sequence or lifecycle changes. Migration must work on populated data with active and terminal entries, preserve sessions and four original assignments, and survive restart. Existing sessions remain valid after migration until normal expiry/logout or a specified security event.

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ QUEUE_ENTRY : owns
  USER ||--o{ QUEUE_EVENT : acts
  USER ||--o{ OPERATOR_QUEUE_ASSIGNMENT : assigned
  USER ||--o{ ACCOUNT_ACTIVITY : manager_actor
  USER ||--o{ ACCOUNT_ACTIVITY : target
  USER {
    uuid id
    string role
    boolean isActive
    timestamp deletedAt
    int accountVersion
  }
  ACCOUNT_ACTIVITY {
    uuid id
    uuid actorId
    uuid targetUserId
    string action
    timestamp occurredAt
    json before
    json after
  }
```

### Transactions, revocation and concurrency

Account mutation transaction: lock the acting user row FOR SHARE, verify stored role/active/not-deleted/current session, then lock target user FOR UPDATE, re-read target and expectedVersion, validate, perform write/session revocation, increment accountVersion once and insert audit if a Manager changed a target. Manager targets cannot be Managers, so actor/target order cannot form reciprocal Manager editing cycles. Own-profile/password writes take their own row FOR UPDATE instead of upgrading a shared lock. GETs use session-scoped reads; no writes.

Customer deactivation/deletion checks all active statuses while holding the customer row lock used by join. If an active entry exists, reject 409; do not cancel, free a counter, or lock a queue. If join wins, management rejects; if management wins, the later join rechecks isActive and rejects. Concurrent cancellation may conservatively require the Manager to refresh and retry. No new account path acquires a queue/assignment/counter lock; retain existing queue lock order and assignment handling.

Deactivation/deletion, Manager email edits and own password changes revoke all target sessions atomically. Reactivation never un-revokes sessions. Future authenticated requests after commit reject inactive/deleted/revoked users; already authorized in-flight baseline queue work may finish under its original transaction. Do not claim cancellation of in-flight work or rewrite service locking to obtain it. Verify this boundary explicitly.

Prevent login racing password change/deactivation/email edits from creating a newly usable stale-credential session: hash verification may run outside the lock, but session insertion must lock/recheck the user state and verified password hash/email before commit. Password change re-verifies current credentials against the locked row and revokes all sessions in its commit. A login either precedes that commit and is revoked, or checks the new credentials afterward. Retain login request/response/cookie semantics.

Profile/Manager detail updates require expectedVersion from the loaded resource. Effective account changes increment once, including password change; stale versions yield 409 ACCOUNT_CHANGED. Current-version unchanged name/email/status returns changed=false without version/audit writes. A repeated delete is 404; activation of a deleted account is 404. Concurrent target edits cannot silently overwrite each other. Version exhaustion is 409 ACCOUNT_VERSION_EXHAUSTED for effective writes, no-op still allowed. Network failure never triggers automatic mutation replay.

## 6. F-15 — Customer self-signup (S3-FR-01; #23)

Public `/register` collects displayName/email/password/confirmPassword. POST creates active CUSTOMER only, version 0, no session, assignments or queue entry; 201 returns safe identity and redirects to `/login` with “Account created. Please sign in.” Reject role/status/identity/assignment fields. Existing generic login errors remain unchanged. Duplicate email returns 409 EMAIL_UNAVAILABLE, including deleted accounts. Concurrent same-email registrations have exactly one winner, with no raw database error.

Rate limit signup to five attempts per trusted source IP per fixed 15-minute UTC window across all instances, including validation/duplicate attempts after valid origin/content checks. Over limit returns 429 and Retry-After seconds; database limiter failure fails closed with safe 503. Use trusted proxy configuration only, never arbitrary forwarded headers; hash keys with an environment secret. Cleanup expires buckets after 24 hours. No public email lookup endpoint. Password hash work starts only after limiter/input validation. Signup is not a Manager action and does not create AccountActivity.

Cloud Run deployment clarification: `direct` remains local-only where the peer is the client; `proxy` requires verified literal peer IPs. For the existing public web/API architecture, `cloud-run-lb` accepts one normalized `X-Queue-Client-IP` only with a constant-time-verified, domain-separated ingress token derived from the same configured limiter secret. A registration-only HTTPS LB backend must overwrite both edge headers and route registration directly to the API. Nginx strips both headers; unauthenticated direct API/frontend calls fail 503 before quota consumption or hashing. XFF is never an identity source in this mode. Independent budgets refer to distinct verified public egress IPs, not devices behind the same NAT. Limits, HMAC bucket identities, PostgreSQL admission, validation, password rules and account writes remain unchanged. [Security boundary, infrastructure and hosted acceptance](registration-cloud-run.md).

## 7. F-16 — Own profile and password (S3-FR-02; #24)

Migration 0005 adds the stored MANAGER role for existing authenticated self-service contracts. A provisioned Manager lands on their own profile until #77 adds the Manager landing page and controlled provisioning. Queue permissions remain restricted to the existing Customer and Operator roles. [Issue #24 verification](issue-24-verification.md)

All three roles use `/account/profile`. GET returns own id, displayName, email, role and accountVersion. PATCH accepts displayName/expectedVersion only. Successful display-name save updates the header identity immediately and refetches `/auth/me`; no role/email/status changes. Profile page GET includes email without expanding the existing `/auth/me` identity shape.

Separate password form requires currentPassword/newPassword/confirmPassword. POST 204 commits new hash/version and all-session revocation; clear cookie, clear all private client state and return to login with “Password changed. Please sign in again.” Reject incorrect current password with 422 CURRENT_PASSWORD_INVALID on currentPassword; mismatch/invalid new password is 422. Failure changes no account/session data. Rate limit to five attempts per authenticated user per fixed 15-minute UTC window using the shared limiter; over limit 429/Retry-After, unavailable limiter 503. User session validity is rechecked in the locked mutation. Own changes, including a Manager changing their own name, are outside Manager target audit.

## 8. F-17 — Customer queue history (S3-FR-03; #25)

`/customer/history` lists only the current customer's COMPLETED/CANCELLED/NO_SHOW records. Fields: id, displayNumber, queueCode, queueName, partySize, status, joinedAt and terminalAt (completedAt/cancelledAt/noShowAt chosen by status, nullable for legacy missing values). Include legacy rows with null terminalAt when no date filter is applied; display “Not recorded”. Never fabricate timestamps or modify historical rows.

Status filter is optional one terminal enum. Optional fromDate/toDate must be supplied together, real calendar dates in 2000–2099, from≤to≤Bangkok today, inclusive range≤366 days. No dates means all history. Dates filter the status-specific terminalAt using `[Bangkok from midnight, midnight after toDate)` converted to UTC; null terminalAt excluded only when dates are applied. Sort by immutable joinedAt DESC, id DESC (latest visits first), not updatedAt. This avoids changing an ordering key when a row becomes terminal.

Cursor pagination returns 25 by default, max 100. Scope and filters are reapplied for every page; caller cannot supply customerId. These are live pages: a previously active visit becoming terminal between pages can require Refresh latest to appear. No promise of a frozen export. Tied stored timestamps use UUID tie-breaking and exact database precision. Reads cannot alter the current/latest entry, queue counters, ETA, audit or terminal status.

## 9. F-18 — Manager accounts (S3-FR-04; #77)

`/manager/users` is the Manager landing page. List/detail/create/update/status/delete target only CUSTOMER/OPERATOR. A Manager UUID, absent UUID or deleted target returns uniform 404 USER_NOT_FOUND; malformed target UUID also 404 after role gate. Target role is immutable. Search is a trimmed case-insensitive literal substring of displayName/email, 1–100 code points when supplied; escape SQL wildcards. Optional role CUSTOMER/OPERATOR; status ACTIVE/INACTIVE/DELETED defaults ACTIVE+INACTIVE. Explicit DELETED enables read-only list rows; deleted detail/actions remain 404. List includes stable id/name/email/role/status/createdAt/version and code-sorted assigned queue IDs/codes for Operators. Never return password/session data or customer visit details.

List uses createdAt DESC/id DESC keyset pagination. Manager creates an active account with name/email/role/password/confirmPassword; CUSTOMER cannot include queueIds. OPERATOR requires a nonempty, unique subset of existing R/S UUIDs; default form selects R and S but backend accepts only explicit assignments. Creation of user, initial assignments and one creation audit record is atomic. Existing A/B assignments remain untouched. No email invitation or password reset is implied; password is entered for initial setup and not displayed after save.

PATCH detail changes displayName/email with expectedVersion; no password, role, status or queue edits. Changing email normalizes and checks uniqueness, revokes all target sessions and records safe before/after. Display-name-only change does not revoke sessions. State command changes isActive with expectedVersion. Soft delete sets deletedAt=server UTC/isActive=false with session revocation, preserves all FKs and assignments and reserves the email. Customer active-entry guard applies to deactivation AND deletion, even for an already inactive customer with inconsistent active data. Operators can be deactivated/deleted while service is active: entries belong to customers and another assigned operator can finish; never release counters or transfer ownership implicitly. Deletion is irreversible through this application's API.

## 10. F-19 — Manager activity (S3-FR-05; #78)

`/manager/activity` is read-only, Manager-only, newest occurredAt DESC/id DESC. Actions: ACCOUNT_CREATED, PROFILE_UPDATED, ACCOUNT_ACTIVATED, ACCOUNT_DEACTIVATED, ACCOUNT_DELETED. Creation event includes initial assigned R/S IDs/codes in after; no separate duplicate assignment event. A Manager request updating both name and email creates one PROFILE_UPDATED event. One successful effective mutation = exactly one event in the same transaction. Failures, rolled-back changes, no-ops and automatic seed/setup do not produce successful-change records.

Allowlisted snapshots contain displayName/email/role/isActive/deletedAt and sorted queueIds where applicable; before=null for creation, no other arbitrary User properties. Store immutable actor/target id, displayName and email snapshots alongside before/after so later edits/deletion do not rewrite historical identity labels. Manager activity is private administrative data; it must never appear in customer history or public DTOs. Not an authentication/access/security-attempt log. Self-profile/password changes are not Manager-target actions and never include credential information here.

Optional actorId and targetUserId UUID filters, action enum and paired Bangkok fromDate/toDate (same 366-day rules, absent means all dates). Nonexistent well-formed filter UUID returns empty results; malformed UUID 422. No actor-picker endpoint required; UI can offer “All Managers” / “My actions” and exact target ID from account rows. Keyset pagination default 25/max100. Persisted logs survive target soft deletion and restart; GET does not insert events or update read markers. No API update/delete/export endpoint.

```mermaid
sequenceDiagram
  participant M as Manager
  participant A as Account API
  participant D as PostgreSQL
  M->>A: Update target with expectedVersion
  A->>D: Begin; lock/recheck Manager and target
  A->>D: Validate version, role and account rules
  A->>D: Update account and revoke sessions if required
  A->>D: Insert safe AccountActivity
  alt All writes succeed
    A->>D: Commit
    A-->>M: Safe updated account
  else Validation, conflict or audit failure
    A->>D: Roll back all account/session/audit writes
    A-->>M: Safe error; refresh before retry
  end
```

## 11. Acceptance and completion boundary

The normative criterion register and test mappings are in [acceptance coverage](acceptance-coverage.md). Implementation must satisfy the [STS](tests.md), migration preservation, all existing regression suites, security/privacy, UI style comparison, performance and independent review. The [Issue #23 verification report](issue-23-verification.md) records local results for S3-F15-AC-01–06. Local Issue #24 and #25 results are available. Independent acceptance and production verification remain pending. F18 and F19 are implemented and locally verified; independent acceptance remains pending. [Issue #24 verification](issue-24-verification.md) · [Issue #25 verification](issue-25-verification.md)
