# Sprint 3 software test specification

**Revision 0.4 — 11 December 2026, Asia/Bangkok. Issues #23, #24 and #25 are implemented and locally verified. Independent acceptance and production verification are pending. Issues #77 and #78 are implemented and locally verified; independent acceptance and hosted verification remain pending.**

> Issue #78 implementation (11 December): `/manager/activity` is a Manager-only, read-only log with safe event-time snapshots, Bangkok date/identity/action filters and bounded cursor pagination. Existing #77 audit writes are reused without a migration. [Verification and criterion mapping](issue-78-verification.md).

> Issue #77 implementation: protected Manager account administration and transactional audit storage are locally verified on `feature/26-manager-role`. Issue #78 adds locally verified read-only activity browsing; independent acceptance and deployment are pending. See [Issue #77 verification](issue-77-verification.md).

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Scope, fixtures and execution rules

46 planned designs cover F-15–F-19 and unchanged F-01–F-10. IDs use `S3-ACC-TEST-*` to avoid reusing deferred `S3-TEST-01–55`. S3-ACC-TEST-01–07 passed locally for Issue #23. Shared designs 41–46 have scoped Issue #23 local evidence with integrated and release work still pending. Cases 08–15 have Issue #24 evidence. TEST-10 and TEST-13 retain pending checks that require Manager commands from #77. Cases 16–22 have local Issue #25 evidence. Cases 23–40 remain planned. [Issue #25 verification](issue-25-verification.md) Actual signup paths and results appear below, and the [verification report](issue-23-verification.md) identifies the tested working tree.

Use the existing Vitest/Supertest/PostgreSQL/Testing Library/Playwright stack. Concurrency, uniqueness, revocation, audit rollback and migration checks require real PostgreSQL, barrier-controlled interleavings and injected failures; mock-only tests cannot establish these properties. Use fresh disposable `_test` databases and synthetic credentials, never production records. Reset clock/limiter fixtures between cases; run distributed checks with two app instances sharing the database.

Fixtures: original A/B with all four R/S assignments and dedicated counters; new assigned/unassigned Operators; two Managers; at least two Customers with all six entry statuses; legacy null terminal timestamp; inactive/deleted targets; multiple sessions/devices; immutable timestamp ties and microseconds; reserved duplicate emails; sufficient rows for >100-item pages. Save user/session/entry/event/queue/counter/assignment/activity snapshots for no-write/rollback assertions. New tests must not weaken original assertions to obtain green results.

Where useful, capture meaningful RED from missing behavior on the actual prechange version, then GREEN using the same assertions. Infrastructure failure, invalid fixtures or compilation errors are not meaningful RED. Record actual commands, test IDs, source/test SHA, environment and counts for all executions. Independent human accessibility/UAT is separate from automated checks.

## Planned cases

<a id="s3-acc-test-01"></a>
### S3-ACC-TEST-01 — Register an active Customer

- **Maps to:** S3-F15-AC-01.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Fresh email; no authenticated session.
- **Actions:** POST valid signup then inspect User/Session/assignment/entry counts.
- **Expected result:** 201 safe identity, CUSTOMER/isActive=true/version0; Argon2id hash verifies; no session, cookie, queue entry, assignment or Manager activity.
- **Actual test location:** `server/tests/api/sprint3-registration.test.ts`.
- **Execution:** Passed locally on the Issue #23 candidate. [API output](../../artifacts/evidence/issue23/phase4/regression/server-api.txt)

<a id="s3-acc-test-02"></a>
### S3-ACC-TEST-02 — Registration validation and normalization

- **Maps to:** S3-F15-AC-02.
- **Level:** Unit + PostgreSQL API.
- **Preconditions / data:** Existing mixed-case-normalized and soft-deleted email fixtures.
- **Actions:** Submit blank/100/101-code-point names, controls, invalid/254/255-character emails; missing/extra/role/status/ID fields, password minimum/max, supplementary Unicode, mismatch and duplicate-case emails.
- **Expected result:** Valid boundaries accepted; invalid payloads 422 linked errors; normalized duplicate/deleted email 409 EMAIL_UNAVAILABLE; existing legacy short-password login still works.
- **Actual test location:** `server/tests/api/sprint3-registration.test.ts`.
- **Execution:** Passed locally on the Issue #23 candidate. [API output](../../artifacts/evidence/issue23/phase4/regression/server-api.txt)

<a id="s3-acc-test-03"></a>
### S3-ACC-TEST-03 — Concurrent same-email registration

- **Maps to:** S3-F15-AC-02.
- **Level:** PostgreSQL concurrent API.
- **Preconditions / data:** Two app instances share one DB and limiter; unused normalized email.
- **Actions:** Barrier-release two differently cased registrations for the same email; inspect records.
- **Expected result:** Exactly one 201, one 409; one User and no leaked database exception or partial records.
- **Actual test location:** `server/tests/api/sprint3-registration.test.ts`.
- **Execution:** Passed locally on the Issue #23 candidate. [API output](../../artifacts/evidence/issue23/phase4/regression/server-api.txt)

<a id="s3-acc-test-04"></a>
### S3-ACC-TEST-04 — Credential and log privacy

- **Maps to:** S3-F15-AC-03.
- **Level:** PostgreSQL API + security inspection.
- **Preconditions / data:** Synthetic secret marker passwords; controlled output capture.
- **Actions:** Register and fail registration; recursively inspect exact DTO/error/log keys and stored hash.
- **Expected result:** No password/confirmation/hash/token appears in output; only Argon2id in User; signup does not expand public or me DTOs.
- **Actual test location:** `server/tests/api/sprint3-registration.test.ts`.
- **Execution:** Passed locally on the Issue #23 candidate. [API output](../../artifacts/evidence/issue23/phase4/regression/server-api.txt)

<a id="s3-acc-test-05"></a>
### S3-ACC-TEST-05 — Distributed signup throttling

- **Maps to:** S3-F15-AC-04.
- **Level:** PostgreSQL API + controlled clock.
- **Preconditions / data:** Two app instances; trusted source IP fixture and injectable clock.
- **Actions:** Send five attempts including validation/duplicate failures, then sixth; change instance, forged X-Forwarded-For, IP, UTC window; simulate limiter failure/cleanup.
- **Expected result:** Sixth 429 with correct positive Retry-After; instance/header cannot bypass; independent trusted IP/window works; unavailable limiter503; expired >24h buckets removed; no account writes when rejected.
- **Actual test location:** `server/tests/api/sprint3-registration-rate-limit.test.ts`.
- **Cloud Run regression extension:** Same suite covers public backend spoof rejection, LB header replacement, independent verified IPs, shared concurrent admission across two instances, normalized IPv6/IPv4-mapped identity, missing/invalid configuration, Nginx fallback rejection and unchanged validation/duplicate/no-auto-login behavior. `scripts/tests/test_registration_edge.py` verifies the deployment route/NEG/header gate and Nginx stripping. These model the documented edge boundary; live DNS/TLS/IAM and multi-network acceptance remain operator-run [release checks](registration-cloud-run.md#5-hosted-acceptance-still-required-no-automatic-production-data-changes).
- **Execution:** Passed locally on the Issue #23 candidate. [API output](../../artifacts/evidence/issue23/phase4/regression/server-api.txt)

<a id="s3-acc-test-06"></a>
### S3-ACC-TEST-06 — Signup interaction and existing login preservation

- **Maps to:** S3-F15-AC-05.
- **Level:** UI + Playwright.
- **Preconditions / data:** Anonymous browser at /register and at existing /login.
- **Actions:** Restore no session; use linked signup, validation, double click, 429, uncertain response and successful registration; keyboard at mobile width.
- **Expected result:** Register remains public during restore; one deliberate POST; linked errors/secret clearing; 201 goes to existing styled login with notice; no role selector or automatic replay.
- **Actual test location:** `client/tests/ui/sprint3-registration.test.tsx` and `client/tests/e2e/sprint3-registration.spec.ts`.
- **Execution:** Passed locally. [UI output](../../artifacts/evidence/issue23/phase4/regression/client-ui.txt) · [Browser output](../../artifacts/evidence/issue23/phase4/regression/client-e2e.txt)

<a id="s3-acc-test-07"></a>
### S3-ACC-TEST-07 — New Customer queue journey

- **Maps to:** S3-F15-AC-06.
- **Level:** Playwright + PostgreSQL.
- **Preconditions / data:** Registered active Customer; R/S and assigned A/B fixtures.
- **Actions:** Sign in; join appropriate R/S boundary party sizes, reject second active entry, process valid lifecycle/cancel/rejoin.
- **Expected result:** Existing queue rules/DTOs work for a newly registered user; new immutable number on rejoin; other customers remain private.
- **Actual test location:** `client/tests/e2e/sprint3-registration.spec.ts`.
- **Execution:** Passed on first execution and in the final full browser suite. [Journey evidence](../../artifacts/evidence/issue23/phase4/journey/journey-http.json)

<a id="s3-acc-test-08"></a>
### S3-ACC-TEST-08 — Own-profile authorization and strict fields

- **Maps to:** S3-F16-AC-01.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Active Customer, Operator, Manager, inactive/deleted users and foreign IDs.
- **Actions:** GET/PATCH own profile as each role; anonymous/expired/revoked requests; submit email/role/isActive/customerId/userId/unknown properties.
- **Expected result:** Own safe profile only; 401 invalid session, forbidden field422; no foreign-target endpoint or role/status/identity update.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`.
- **Execution:** Passed for all three roles and protected routes. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-09"></a>
### S3-ACC-TEST-09 — Display-name save and validation

- **Maps to:** S3-F16-AC-02.
- **Level:** PostgreSQL API + UI.
- **Preconditions / data:** Loaded own profile version; original header name.
- **Actions:** Save valid trimmed Unicode name, blanks/controls/overlong input and unchanged name; observe header/me refresh.
- **Expected result:** Valid save increments version once and updates header; invalid422 leaves state; no-op changed=false no increment; email/role unchanged.
- **Local test location:** `client/tests/ui/sprint3-profile.test.tsx` and `client/tests/e2e/sprint3-profile.spec.ts`.
- **Execution:** Passed for display-name validation, no-op and header refresh. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-10"></a>
### S3-ACC-TEST-10 — Profile versus Manager edit conflict

- **Maps to:** S3-F16-AC-02.
- **Level:** PostgreSQL concurrent API.
- **Preconditions / data:** Customer profile and Manager loaded same target version.
- **Actions:** Barrier-release own-name and Manager name/email edits; also stale no-op and max-version writes.
- **Expected result:** At most one effective write at loaded version; other409 ACCOUNT_CHANGED; stale no-op conflicts; max effective409 exhausted; max current no-op succeeds; no lost update.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`.
- **Execution:** Passed for concurrent own-profile edits, stale/no-op and maximum versions. Profile versus Manager command remains pending #77. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-11"></a>
### S3-ACC-TEST-11 — Password validation and failure safety

- **Maps to:** S3-F16-AC-03.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Legacy short current password; several live sessions.
- **Actions:** Try wrong current, same new password, minimum/max Unicode boundaries, confirmation mismatch/unknown fields, then valid change.
- **Expected result:** Wrong current422 CURRENT_PASSWORD_INVALID; invalid new422; rejected attempts preserve hash/version/session data; valid new hash Argon2id.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`.
- **Execution:** Passed for wrong current password, reuse, invalid new fields, approved CR/LF rejection and legacy API verification. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-12"></a>
### S3-ACC-TEST-12 — All-session password revocation

- **Maps to:** S3-F16-AC-04.
- **Level:** PostgreSQL API + Playwright.
- **Preconditions / data:** Two browser/device sessions for one account; unrelated account session.
- **Actions:** Change password; replay both old cookies and old password; sign in with new password.
- **Expected result:** 204 clears caller cookie; all prior sessions rejected401; old password invalid, new login works; unrelated sessions unaffected; browser clears private data and shows sign-in notice.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`.
- **Execution:** Passed in API and browser scenarios with two real sessions and fresh sign-in. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-13"></a>
### S3-ACC-TEST-13 — Login and password/security-change races

- **Maps to:** S3-F16-AC-05.
- **Level:** PostgreSQL concurrent API + fault injection.
- **Preconditions / data:** Controlled barrier between password verification and session insert; sessions and hash snapshots.
- **Actions:** Race login against password change, deactivate and Manager email edit; race two password changes; inject hash/session-write failure.
- **Expected result:** No usable stale-credential session after committed security change; failed transaction restores hash/version/revocations; competing change must recheck locked row/session and cannot use stale credential.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`. Manager command coverage remains planned.
- **Execution:** Passed for stale login versus password change and transactional fixtures for email and deactivation, competing changes and revocation failure. Manager command races remain pending #77. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-14"></a>
### S3-ACC-TEST-14 — Password form throttling and uncertainty

- **Maps to:** S3-F16-AC-06.
- **Level:** PostgreSQL API + UI.
- **Preconditions / data:** Authenticated user with fixed clock and multiple app instances.
- **Actions:** Exceed five password attempts per 15 min, inject limiter503, lost204 and delayed replies; navigate/unmount.
- **Expected result:** 429 Retry-After across instances; safe503; secrets clear on completion/failure/unmount; no automatic replay; read401 returns to sign-in neutrally.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts` and `client/tests/ui/sprint3-profile.test.tsx`.
- **Execution:** Passed in API and UI scenarios for shared per-user budget, 503, secret clearing and uncertain response recovery. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-15"></a>
### S3-ACC-TEST-15 — Self-service changes preserve operational records

- **Maps to:** S3-F16-AC-07.
- **Level:** PostgreSQL integration.
- **Preconditions / data:** Each role with stored sessions, assignments, entries, lifecycle audit and account activity baseline.
- **Actions:** Change own name/password then compare all unrelated rows and counts.
- **Expected result:** Only own account/version/session effects occur; no Manager-target activity for own edit; queue/history/assignments/counters untouched.
- **Local test location:** `server/tests/api/sprint3-profile.test.ts`.
- **Execution:** Passed for self-service changes against populated queue, counter, assignment and audit data. [Issue #24 evidence](issue-24-verification.md)

<a id="s3-acc-test-16"></a>
### S3-ACC-TEST-16 — History ownership and role matrix

- **Maps to:** S3-F17-AC-01.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Two Customers with terminal entries, Operator and Manager.
- **Actions:** GET history with each cookie; forge customerId/entryId and reuse another owner cursor.
- **Expected result:** Only own records; anonymous401, Operator/Manager403; unknown owner fields 422; mismatched cursor422; no staff reasons/foreign IDs.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. PostgreSQL API and browser verified role gates and owner-only reads. API tests rejected owner override and cross-customer cursors. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective assertions cover the obsolete-account request header and overflow identity selectors. Same-browser tabs verify session changes with history open. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-17"></a>
### S3-ACC-TEST-17 — Terminal history projection and legacy nulls

- **Maps to:** S3-F17-AC-02.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Owned entries in all six statuses; legacy terminal timestamp null; queue names and Unicode values.
- **Actions:** Read unfiltered then each terminal status; compare serialized keys and terminalAt against stored per-status field.
- **Expected result:** Only three terminal states; correct safe fields; null retained unfiltered and shown as Not recorded; no fabricated timestamp, active rows or staff details.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. PostgreSQL API checked the exact DTO, terminal timestamps and legacy nulls. UI verified “Not recorded”. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective assertions compare the complete JSON envelope and item allowlist, all three status timestamps, a legacy null, all active statuses and stored staff events. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-18"></a>
### S3-ACC-TEST-18 — Bangkok date boundary inclusion

- **Maps to:** S3-F17-AC-03.
- **Level:** Unit + PostgreSQL API.
- **Preconditions / data:** Terminal rows one microsecond before/at from-midnight and before/at exclusive upper midnight; joined dates differ.
- **Actions:** Query an inclusive Bangkok date range with each status.
- **Expected result:** Only terminalAt in half-open UTC interval included; sort still joinedAt/id; null terminalAt excluded with dates; no joinedAt/updatedAt date substitution.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. PostgreSQL API verified both Bangkok midnight edges at microsecond precision, including year rollover and outcome-date rather than join-date filtering. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective cases repeat the exact Bangkok midnight and microsecond boundaries separately for Completed, Cancelled and No-show. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-19"></a>
### S3-ACC-TEST-19 — History invalid filter matrix

- **Maps to:** S3-F17-AC-03.
- **Level:** Unit + PostgreSQL API.
- **Preconditions / data:** Fixed Bangkok today including UTC/Bangkok date crossover.
- **Actions:** Submit one-sided, invalid leap day, future/reversed/>366-day dates; active/lowercase/repeated status, unknown/repeated query, invalid limit/cursor.
- **Expected result:** 422 per field; exact 366-day and valid leap boundaries accepted; omitted dates mean all history; no silent broadening or default-today filtering.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. PostgreSQL API and UI exercised invalid inputs. API coverage includes a leap day, the exact 366-day limit and UTC/Bangkok today crossover. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective assertions compare exact validation fields, both one-sided dates and repeated date, limit and cursor parameters, including parser-overflow cases. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-20"></a>
### S3-ACC-TEST-20 — History precise keyset pages

- **Maps to:** S3-F17-AC-04.
- **Level:** PostgreSQL API.
- **Preconditions / data:** More than100 rows with tied joinedAt, UUID ordering and distinct microseconds; two owners.
- **Actions:** Traverse limits1/25/100, malformed/cross-kind/foreign/filter-changed cursors; complete active entry between pages and refresh first page.
- **Expected result:** No tie-induced duplicate/omission in stable cohort; scoped bounded pages, hasMore/nextCursor correct; exact DB precision retained; live newly eligible rows follow documented refresh semantics.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. PostgreSQL API verified UUID ties, microsecond precision, invalid cursor scopes and live refresh semantics. Browser verified tied paging. Load verification traversed stable history at limits 1, 25 and 100. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective assertions compare each page against the precise order for 103 visits at limits 1, 25 and 100, exact metadata, invalid decoded cursors and changed date scope. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-21"></a>
### S3-ACC-TEST-21 — Read-only persistent history

- **Maps to:** S3-F17-AC-05.
- **Level:** PostgreSQL integration + restart.
- **Preconditions / data:** Saved active/latest entry, terminal history, sequence/counter/ETA/event snapshots.
- **Actions:** GET/filter/page history, logout/login, restart API using same DB, read again.
- **Expected result:** History persists; GET causes zero operational changes; current/latest entry and terminal immutability/ETA untouched.
- **Proposed test location:** `server/tests/api/sprint3-history.test.ts`.
- **Execution:** Passed locally. API compared persisted entries across reads. Browser verified page refresh, My Queue and fresh login. The built API and disposable PostgreSQL restarted with the same history projection and unchanged queue and audit records. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective snapshots compare fixed-clock latest and current entries, ETA, queue sequences, counters and full audit rows. The corrected build also has a separate restart evidence record. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-22"></a>
### S3-ACC-TEST-22 — History UI states and stale replies

- **Maps to:** S3-F17-AC-06.
- **Level:** UI + Playwright.
- **Preconditions / data:** Customer with/without history; controllable delayed responses.
- **Actions:** Apply/reset filters, Next/first page, simulate errors and out-of-order old-owner/filter responses; navigate to My Queue.
- **Expected result:** Accurate loading/empty/error/labels; no fake totals or polling claim; old responses discarded; keyboard/mobile work; current entry unchanged.
- **Proposed test location:** `client/tests/e2e/sprint3-history.spec.ts`.
- **Execution:** Passed locally. UI and browser verified private navigation, errors, deliberate retry, stale responses, Bangkok time, keyboard, responsive widths and real visits. [Issue #25 evidence](issue-25-verification.md#acceptance-traceability)
- **Corrective execution:** Corrective UI and browser assertions cover stale refresh recovery, authorization loss, no automatic polling, two-tab session changes, 44×44 controls, keyboard focus, error descriptions, six-width contrast and signup-to-history-to-rejoin. [Corrective compliance matrix](issue-25-verification.md#corrective-compliance-matrix)

<a id="s3-acc-test-23"></a>
### S3-ACC-TEST-23 — Controlled Manager bootstrap

- **Maps to:** S3-F18-AC-01.
- **Level:** Database + command integration.
- **Preconditions / data:** Populated DB; ignored synthetic setup credentials; no Manager.
- **Actions:** Run proposed setup twice; test role/email conflict and missing env values; inspect seed behavior.
- **Expected result:** Exactly one intended Manager; rerun preserves hash/state and all original accounts/assignments/history; conflict safely stops; no public route/default secret; no fake Manager activity.
- **Proposed test location:** `server/tests/database/sprint3-account-migration.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-24"></a>
### S3-ACC-TEST-24 — Manager role and target boundaries

- **Maps to:** S3-F18-AC-02.
- **Level:** PostgreSQL API + UI.
- **Preconditions / data:** All three roles, inactive/deleted Manager, other Manager target, absent/malformed IDs.
- **Actions:** Access every Manager method and routes; try Manager customer/operator actions, role conversion, Manager creation/targeting.
- **Expected result:** 401 invalid Manager sessions,403 wrong roles; Manager has no inherited queue powers; absent/malformed/Manager/deleted target404 uniformly; no forbidden data lookup.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-25"></a>
### S3-ACC-TEST-25 — Atomic managed-account creation

- **Maps to:** S3-F18-AC-03.
- **Level:** PostgreSQL API + fault injection.
- **Preconditions / data:** Manager; existing R/S; DB account/assignment/activity snapshots.
- **Actions:** Create Customer and Operator with subset/both queues; omit/duplicate/forge queueIds, include Customer queueIds or invalid role; inject assignment/audit error.
- **Expected result:** Valid201 active version0; explicit Operator scope only; Customer no assignments; one creation activity contains assignments; any failure has no partial user/session/assignment/event.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-26"></a>
### S3-ACC-TEST-26 — Managed detail updates and email revocation

- **Maps to:** S3-F18-AC-04.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Manager loaded target version; target has multiple sessions; another/deleted email reserved.
- **Actions:** Change name only, change normalized email, send unchanged values, duplicate email, password/role/assignment fields.
- **Expected result:** Name preserves sessions; effective email edit revokes all; duplicate409; invalid422; no-op changed=false; version once and one safe event per effective update.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-27"></a>
### S3-ACC-TEST-27 — Concurrent Manager target writes

- **Maps to:** S3-F18-AC-04.
- **Level:** PostgreSQL concurrent API.
- **Preconditions / data:** Two Managers with same target/version and fixed audit/event snapshots.
- **Actions:** Race update/status/delete; stale same-value command; maximum-version effective/no-op cases.
- **Expected result:** Only eligible matching-version action commits; loser409 or deleted-target404; no lost updates/duplicate success; max effective409/no-op200; no event/version on failures/no-op.
- **Proposed test location:** `server/tests/api/sprint3-account-concurrency.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-28"></a>
### S3-ACC-TEST-28 — Account search filters and precise pagination

- **Maps to:** S3-F18-AC-05.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Customers/Operators/Managers; active/inactive/deleted; tied createdAt/microseconds; name/email containing %/_ and Unicode.
- **Actions:** Query literal case-insensitive substrings, each role/status, limits1/25/100, q length/whitespace, unknown/repeated keys, cross-filter/kind/actor cursors.
- **Expected result:** Only allowed targets/fields; default nondeleted; DELETED read-only metadata; wildcard literals do not broaden query; deterministic bounded pages and422 invalid inputs.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-29"></a>
### S3-ACC-TEST-29 — Activation/deactivation session lifecycle

- **Maps to:** S3-F18-AC-06.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Targets active/inactive; multiple sessions; Customer entries separately WAITING/CALLED/SERVING/terminal.
- **Actions:** Deactivate, replay cookies/login, reactivate and replay old cookie; try each active Customer status and unchanged status.
- **Expected result:** Deactivation revokes all, inactive login fails; reactivation needs new login; active Customer409 no changes; valid no-op no event; terminal Customer eligible.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-30"></a>
### S3-ACC-TEST-30 — Soft deletion and history preservation

- **Maps to:** S3-F18-AC-07.
- **Level:** PostgreSQL API + database.
- **Preconditions / data:** Customer/Operator terminal records, sessions, FK history, events/assignments; active Customer variants.
- **Actions:** Delete, repeat/delete/detail/activate, attempt email reuse and login; compare all operational rows.
- **Expected result:** deletedAt set/isActive=false/sessions revoked once; repeated/deleted actions404; email409; history/FKs preserved; active Customer409 without account/queue changes.
- **Proposed test location:** `server/tests/api/sprint3-manager.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-31"></a>
### S3-ACC-TEST-31 — Customer join versus deactivation/deletion

- **Maps to:** S3-F18-AC-08.
- **Level:** PostgreSQL concurrent API.
- **Preconditions / data:** Customer with no active entry, queue OPEN; barriers on customer lock.
- **Actions:** Race existing join against deactivate and delete in both lock-acquisition orders; include parallel unrelated S/R work.
- **Expected result:** Join-first causes management409; management-first causes join401; no active entry created after failed locked active-user check; no deadlock/counter cancellation or unrelated queue blocking.
- **Proposed test location:** `server/tests/api/sprint3-account-concurrency.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-32"></a>
### S3-ACC-TEST-32 — Operator deactivation and cross-operator handoff

- **Maps to:** S3-F18-AC-08.
- **Level:** PostgreSQL concurrent API.
- **Preconditions / data:** A/B retain R/S; active CALLED/SERVING entry and historical actors.
- **Actions:** Deactivate/delete A while/after an authorized action; B starts/completes; retry A with old cookie.
- **Expected result:** Already authorized in-flight work may finish atomically; new A requests401; B handoff works; no entry owner/counter/assignment/history rewrite; actual-actor events preserved.
- **Proposed test location:** `server/tests/api/sprint3-account-concurrency.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-33"></a>
### S3-ACC-TEST-33 — Manager management forms and confirmations

- **Maps to:** S3-F18-AC-09.
- **Level:** UI + Playwright.
- **Preconditions / data:** Manager list and both account types; keyboard focus tracking.
- **Actions:** Create/edit/activate/deactivate/delete; switch role fields, Cancel/Escape, double submit, active-customer/version conflicts.
- **Expected result:** Exact payload allowlists/versions; Customer omits queues, Operator explicit; one deliberate write; warning/focus correct; no hidden automatic cancellation or replay; no secret retained.
- **Proposed test location:** `client/tests/e2e/sprint3-manager.spec.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-34"></a>
### S3-ACC-TEST-34 — Manager list resource and access recovery

- **Maps to:** S3-F18-AC-09.
- **Level:** UI + Playwright.
- **Preconditions / data:** Delayed list/detail/filter requests; new account outside applied filters.
- **Actions:** Search/page/clear, create hidden-by-filter account, receive target404/401/403/network failures, navigate during response.
- **Expected result:** No stale response overwrite; safe success despite filtered-out row; restricted data cleared; target404 closes controls; useful empty/error/retry; deleted rows no mutation links.
- **Proposed test location:** `client/tests/e2e/sprint3-manager.spec.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-35"></a>
### S3-ACC-TEST-35 — Audit event action cardinality

- **Maps to:** S3-F19-AC-01.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Manager and target; event counts captured.
- **Actions:** Perform create with queues, name+email update, activate/deactivate/delete; repeat no-op/invalid/stale/self-profile/setup requests.
- **Expected result:** One correct action per effective Manager mutation; creation contains sorted initial queues; no double assignment event; no successful-change audit for failed/no-op/self/setup.
- **Proposed test location:** `server/tests/api/sprint3-activity.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-36"></a>
### S3-ACC-TEST-36 — Audit atomicity with rollback

- **Maps to:** S3-F19-AC-02.
- **Level:** PostgreSQL API + fault injection.
- **Preconditions / data:** Snapshots of user/version/sessions/assignments/activity.
- **Actions:** Fail account, assignment, revocation and activity insertion during relevant Manager commands.
- **Expected result:** Every failed transaction restores all snapshots; safe500; no successful account change without audit and no orphan successful-change record.
- **Proposed test location:** `server/tests/api/sprint3-activity.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-37"></a>
### S3-ACC-TEST-37 — Safe immutable audit snapshots

- **Maps to:** S3-F19-AC-03.
- **Level:** PostgreSQL API + storage inspection.
- **Preconditions / data:** Marker passwords/tokens; Manager/target identity values.
- **Actions:** Create/update account, then rename/change email/delete target and change Manager own name; inspect old and new log rows.
- **Expected result:** Old actor/target labels remain event-time values; safe before/after correct; exact allowlist excludes secrets and arbitrary User properties in storage and API.
- **Proposed test location:** `server/tests/api/sprint3-activity.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-38"></a>
### S3-ACC-TEST-38 — Read-only Manager audit authorization

- **Maps to:** S3-F19-AC-04.
- **Level:** PostgreSQL API.
- **Preconditions / data:** Activity rows and all role/session types; full DB snapshots.
- **Actions:** Read log anonymously/as each role; attempt PATCH/DELETE/POST log routes and repeated valid GET.
- **Expected result:** Only active Manager GET200; invalid401/wrong role403; unsupported methods expose no edit/delete behavior; GET inserts/updates nothing; public/customer never see audit.
- **Proposed test location:** `server/tests/api/sprint3-activity.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-39"></a>
### S3-ACC-TEST-39 — Audit filters, date boundaries and pages

- **Maps to:** S3-F19-AC-05.
- **Level:** Unit + PostgreSQL API.
- **Preconditions / data:** Multiple Managers/targets/actions; >100 events with equal timestamps/microseconds and Bangkok midnight boundaries.
- **Actions:** Filter each combination; unknown valid/malformed UUID, all actions, no/one-sided/366-day dates, limits and invalid/cross-kind/filter cursors; traverse static cohort.
- **Expected result:** Correct AND-filtered results; valid unknown IDs empty/malformed422; exact half-open dates and stable occurredAt/id precision; bounded pages and safe validation.
- **Proposed test location:** `server/tests/api/sprint3-activity.test.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-40"></a>
### S3-ACC-TEST-40 — Persistent activity and UI states

- **Maps to:** S3-F19-AC-06.
- **Level:** PostgreSQL restart + UI/Playwright.
- **Preconditions / data:** Events including deleted target and original identity labels.
- **Actions:** Restart API, open log, apply My actions/target/action/date filters, expand safe changes, page, fail/reorder requests and sign out.
- **Expected result:** Events/labels retained; accessible empty/loading/error/filter/paging; no raw secrets/JSON or mutation controls; stale replies discarded and auth loss clears data.
- **Proposed test location:** `client/tests/e2e/sprint3-activity.spec.ts`.
- **Execution:** NOT RUN; actual test/evidence NOT AVAILABLE.

<a id="s3-acc-test-41"></a>
### S3-ACC-TEST-41 — Foundation authentication and guard regression

- **Maps to:** S3-BASE-AC-01.
- **Level:** Existing unit/API/UI/E2E + new role matrix.
- **Preconditions / data:** Exact final candidate, existing seeded users, Manager and new accounts.
- **Actions:** Run existing auth/authorization/permissions/origin/expiry/logout suites plus all new route methods, forged body/header roles and deleted sessions.
- **Expected result:** Existing eight-hour/cookie/login/me/logout/401/403/foreign404 contracts remain; explicit three-role routing; new private namespaces fully gated.
- **Proposed test location:** `Existing suites plus proposed server/tests/api/sprint3-security.test.ts`.
- **Execution:** Existing authentication, authorization and signup paths passed locally. Future role/session contracts remain pending. [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

<a id="s3-acc-test-42"></a>
### S3-ACC-TEST-42 — Full maintained queue regression

- **Maps to:** S3-BASE-AC-02.
- **Level:** Existing unit/PostgreSQL/API/UI/Playwright.
- **Preconditions / data:** Final candidate, populated R/S with original A/B plus new assigned/unassigned Operators.
- **Actions:** Run all existing queue/counter/termination/dashboard/ETA/rejoin/Lab 7 suites and twenty-way customer join/same-queue call conflicts.
- **Expected result:** FIFO/party routing/dedicated capacity/independent R/S/handoff/terminal immutability/300000ms boundary/actual audit/rollback and ETA match baseline; no weakened/skipped tests.
- **Proposed test location:** `Existing server/tests and client/tests suites`.
- **Execution:** Full maintained queue regression, existing 20-way conflicts and the new customer journey passed locally. [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

<a id="s3-acc-test-43"></a>
### S3-ACC-TEST-43 — Public/API/log security regression

- **Maps to:** S3-BASE-AC-03.
- **Level:** API + security review.
- **Preconditions / data:** Public-board fixtures; marker private data/secrets and new account resources.
- **Actions:** Compare exact board/health/login/me shapes, try direct unauthorized HTTP, malformed JSON/body limits/origins, inspect outputs and source diff.
- **Expected result:** No public field expansion or private/credential leak; health unchanged; existing DTO/error/CSRF semantics preserved; no committed secrets.
- **Proposed test location:** `Existing suites plus proposed server/tests/api/sprint3-security.test.ts`.
- **Execution:** Existing board/health/authentication and signup privacy cases passed locally. Future routes remain pending. [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

<a id="s3-acc-test-44"></a>
### S3-ACC-TEST-44 — Additive migration, setup and persistence gate

- **Maps to:** S3-BASE-AC-04.
- **Level:** PostgreSQL migration + restart/redeployment rehearsal.
- **Preconditions / data:** Disposable populated prechange DB with active/terminal rows, original sessions/assignments and case-collision fixture.
- **Actions:** Apply new migrations, rerun seed/setup; compare all foundation data; test collision stop, restart same DB, document all-writer cutover and recovery.
- **Expected result:** No released migration edited; enum/additive schema valid, old rows/session/sequence/assignments preserved; deleted constraint/email uniqueness valid; no reset or stale app writers during cutover.
- **Proposed test location:** `server/tests/database/sprint3-account-migration.test.ts`.
- **Execution:** Fresh and populated signup migration, seed, local database restart and artifact replacement passed. Integrated cutover and recovery remain pending. [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

<a id="s3-acc-test-45"></a>
### S3-ACC-TEST-45 — Style, accessibility and independent UAT

- **Maps to:** S3-BASE-AC-05.
- **Level:** Playwright + manual review.
- **Preconditions / data:** Before screenshots/computed typography for existing routes; actual independent reviewer.
- **Actions:** Compare old pages and new pages at six widths; keyboard/error/dialog/focus/contrast/reduced-motion checks; exercise delayed queue refresh and all five feature journeys.
- **Expected result:** Existing typography/tokens/layout/style retained except required navigation; no page overflow; 44 px controls/contrast thresholds; no polling/focus/rejoin regression; reviewer defects/fixes/retests recorded.
- **Proposed test location:** `Existing visual-system suite plus proposed client/tests/e2e/sprint3-accessibility.spec.ts`.
- **Execution:** Signup six-width accessibility and retained typography cases passed locally. Independent UAT remains pending. [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

<a id="s3-acc-test-46"></a>
### S3-ACC-TEST-46 — Performance, build and release evidence

- **Maps to:** S3-BASE-AC-06.
- **Level:** Measured load + builds/CI + release review.
- **Preconditions / data:** Exact candidate SHA, isolated DB with 1,000 historical entries, reference hardware/tool and 20 concurrent users.
- **Actions:** Measure p95 join/read/call with new account/history queries active; inspect bounded query plans/rate bucket cleanup; run configured builds/suites/CI and prepare release record.
- **Expected result:** Original NFR-08 p95≤800 ms without correctness violations; report new-route latency separately; required checks have real counts/SHA; independent review and separately authorized deployment/recovery evidence or explicit NO-GO.
- **Proposed test location:** `Proposed scripts/verify-sprint3.sh and retained configured checks`.
- **Execution:** All configured local checks and the local signup load workload passed. Issue #25 also passed the local integrated history workload. Hosted CI, hosted performance and release verification remain pending. [Issue #25 performance](issue-25-verification.md#local-performance) [Scoped evidence](../../artifacts/evidence/issue23/phase4/verification.md#shared-gates-and-outstanding-review)

## Retained regression sources and real commands

Retain existing [authentication tests](../../server/tests/api/auth.test.ts), [authorization](../../server/tests/api/authorization.test.ts), [queue joining](../../server/tests/api/queue-join.test.ts), [counter concurrency](../../server/tests/api/issue19-concurrency.test.ts), [cancellation](../../server/tests/api/issue18-cancellation.test.ts), [no-show](../../server/tests/api/issue18-no-show.test.ts), [ETA](../../server/tests/api/issue20-requirements.test.ts), [Sprint 2 integration](../../server/tests/api/issue21-integration.test.ts), [Lab 7 regression](../../server/tests/api/lab7-regression.test.ts), [UI refresh](../../client/tests/ui/issue20-refresh.test.tsx), [no-show clock](../../client/tests/ui/issue21-no-show-clock.test.tsx) and [visual system](../../client/tests/e2e/visual-system.spec.ts). These examples do not replace running the complete configured suites.

Configured commands, from repository root, to run during implementation/integration:

```bash
npm --prefix server run typecheck
npm --prefix server run test:unit
npm --prefix server run test:api
npm --prefix server run test:database
npm --prefix client run test:ui
npm --prefix client run test:e2e
npm --prefix server run build
npm --prefix client run build
```

Database/browser/environment prerequisites remain those in repository README and test scripts. Do not run migration/reset routines against development/production data. [Sprint 2 verification](../../scripts/verify-sprint2.sh) tests a committed revision under its own assumptions; review/adapt a separate Sprint 3 orchestration script later before claiming complete account-feature or Manager deployment coverage. No new npm script is assumed to exist. Manual load/CI/container/deployment/recovery evidence remains additional work, not implied by unit tests or documentation checks.


## Native Cloud Run deployment correction verification

S3-F15-AC-05 / S3-ACC-TEST-05 retains five attempts per fifteen-minute UTC window and fail-closed behavior. `server/tests/api/sprint3-native-registration.test.ts` extends the existing API suite with real RSA JWT verification using local test keys, exact frontend subject/issuer/audience/expiration checks, body/target/IP/nonce tampering, replay rejection, forged and duplicate headers, missing configuration, key/database failures, IPv6 normalization, independent identities and concurrent valid signup across two application/Prisma instances. Existing direct/proxy/LB tests remain intact. `node --test client/proxy/registration-helper.test.mjs` checks boundary stripping, unique bindings, compression and failure behavior.

Public candidate instructions and actual observations are maintained separately in [the candidate runbook](../../scripts/native-registration-candidate/README.md) and [the native correction results](../../scripts/native-registration-candidate/RESULTS.md). Public network observations do not replace the documentation-gap release gate or independent UAT. No production bucket resets or database fixtures are authorized by these checks.
