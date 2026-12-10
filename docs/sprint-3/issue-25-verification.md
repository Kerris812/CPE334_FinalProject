# Issue #25 verification — Private Customer History

F17 / S3-FR-03 is implemented and passed local automated verification on 10 December 2026 (Asia/Bangkok). The starting tree was clean on `feature/25-customer-history` at `b58b07e8340d7bb227c3d26f6745e68e9aecc1ec`, with Issues #23 and #24 in the baseline. Confirmed Customer manual UAT is recorded below. Independent acceptance and hosted verification are pending. [Candidate identity and SHA-256 manifest](../../artifacts/evidence/issue25/candidate.txt)

## Corrective candidate after contract audit

The original 479-test candidate and its 908-input manifest and 41 evidence checksums remain historical records. The corrective candidate stays on base `b58b07e8340d7bb227c3d26f6745e68e9aecc1ec`. Tests used an isolated checkout and separate disposable PostgreSQL databases. Manual UAT below still reflects only the user-confirmed scenarios on the earlier candidate.

- **Cross-tab identity.** The browser signals successful login, logout and password changes across same-origin tabs and rechecks the session when a private page resumes. Session changes close the old private views and invalidate pending responses. Private requests carry an expected-account header checked against the server-authenticated session; an obsolete header yields 401, never a projection for the replacement account. Cookie-based ownership and ordinary unbound API calls are preserved. [App](../../client/src/App.tsx) · [API client](../../client/src/api-client.ts) · [Session guard](../../server/src/auth/session.ts)
- **Complete query validation.** History reads the complete raw query and retains repeats before applying the existing allowlist and 422 field contract. The helper can be reused by future read endpoints. [Query parsing](../../server/src/http/query.ts) · [Endpoint](../../server/src/app.ts)
- **Failed refresh.** A network or 5xx failure preserves the last successful snapshot and timestamp only for the same filters and cursor. The error labels it stale and offers Retry. Changes of filters, page or identity, and 401/403 clear the obsolete snapshot. History remains manual-refresh only. [History UI](../../client/src/CustomerHistory.tsx)

The pre-fix targeted runs reproduced HTTP 200 for parser overflow and obsolete identity, absence of the stale-results label, and a browser header that failed to adopt the replacement identity. Targeted run logs include incidental skips from name filtering. The complete corrective suites below are the regression record. [Corrective RED](../../artifacts/evidence/issue25/corrective/red/) · [Corrective GREEN](../../artifacts/evidence/issue25/corrective/green/) · [Corrective regression](../../artifacts/evidence/issue25/corrective/regression/)

### Corrective compliance matrix

| Criterion / test | Implementation | Checked assertion and result |
| --- | --- | --- |
| S3-F17-AC-01 / TEST-16 | `createApp`, `requireAuthentication`, `readHistory` | Anonymous 401, Operator/Manager 403, foreign rows and cursors rejected, normal and overflow identity selectors rejected, replacement session cannot use the previous view's binding. [API test](../../server/tests/api/sprint3-history.test.ts) |
| S3-F17-AC-02 / TEST-17 | `readHistory` projection, `CustomerHistory` dates | Exact envelope and fields for three terminal outcomes, distinct persisted timestamps, legacy null, waiting/called/serving and staff event exclusion. [API test](../../server/tests/api/sprint3-history.test.ts) · [UI test](../../client/tests/ui/sprint3-history.test.tsx) |
| S3-F17-AC-03 / TEST-18, TEST-19 | `completeQuery`, `historyFilters` | Each terminal status includes lower midnight and the microsecond before the upper midnight. Leap day, Bangkok today, exact 366 days, invalid dates, both one-sided dates, repeated parameters and exact error fields checked. [API test](../../server/tests/api/sprint3-history.test.ts) |
| S3-F17-AC-04 / TEST-20 | `readCursor`, `encodeCursor`, `readHistory` | Exact UUID/microsecond ordering, 103 tied visits traversed at 1/25/100, exact metadata and per-page bounds, invalid decoded/foreign/kind/filter cursors rejected. A newly terminal visit appears on first-page refresh. [API test](../../server/tests/api/sprint3-history.test.ts) |
| S3-F17-AC-05 / TEST-21 | `readHistory`, `readCustomerEntry` | Fixed-clock before/after comparisons cover current/latest entry and ETA, queue rows and sequence, counters and full audit rows. Corrective restart rehearsal checks exact history across fresh login and separate API/PostgreSQL restarts. [API test](../../server/tests/api/sprint3-history.test.ts) · [Restart](../../artifacts/evidence/issue25/corrective/workload/restart.json) |
| S3-F17-AC-06 / TEST-22 | `App`, `CustomerHistory`, `AppHeader` | Empty first load, no automatic polling, same-view stale retry and recovery, 401/403 clearing, role navigation, filters, paging, six-width control dimensions, focus, error descriptions and contrast. The two-tab browser case covers delayed data, a restored page, shared login/logout, password revocation and fresh sign-in. The retained signup journey now runs through History and returns to the same terminal My Queue entry before rejoining. [UI test](../../client/tests/ui/sprint3-history.test.tsx) · [History browser test](../../client/tests/e2e/sprint3-history.spec.ts) · [Signup browser test](../../client/tests/e2e/sprint3-registration.spec.ts) · [Screenshots](../../artifacts/evidence/issue25/corrective/screenshots/) |

### Corrective regression, persistence and load

| Configured check | Original candidate | Corrected candidate |
| --- | ---: | ---: |
| Server typecheck | Pass | Pass |
| Server unit | 35 | 35 |
| Server API | 252 | 261 |
| Server database | 7 | 7 |
| Client UI | 139 | 145 |
| Client Playwright | 44 | 45 |
| Server production build | Pass | Pass |
| Client production build | Pass | Pass |
| **Passing tests** | **479** | **493** |

All eight final commands exited zero, with no failed or skipped tests. The matching candidate manifest contains 909 inputs. [Final command logs](../../artifacts/evidence/issue25/corrective/regression/) · [Corrected candidate identity](../../artifacts/evidence/issue25/corrective/candidate.txt) · [Corrected manifest](../../artifacts/evidence/issue25/corrective/candidate-manifest.sha256)

The corrected build preserved the same cancelled visit projection across three API processes, a PostgreSQL postmaster restart and fresh sign-in. Queue data and queue event counts matched. The 20-user loopback workload with 1,000 historical rows and 144 newly completed visits met the 800 ms NFR-08 target. p95 was 32.29 ms for join, 4.24 ms for current-entry read, and 7.03 ms for call. History p95 was 3.28 ms. The unfiltered query used a backward index scan; the two filtered sample plans took 0.894 ms and 1.004 ms on this fixture. No new migration or index was needed. [Restart](../../artifacts/evidence/issue25/corrective/workload/restart.json) · [Load](../../artifacts/evidence/issue25/corrective/workload/load.json) · [Query plans](../../artifacts/evidence/issue25/corrective/workload/query-plans.txt) · [Reused workload script](../../artifacts/evidence/issue25/workload/verify-history.mjs)

**Feature-level recommendation is GO for Issue #25 based on local corrective evidence.** Independent review and corrective-candidate UAT are pending. #77 retains Manager provisioning, account mutations, active-entry guards and Manager session-revocation races. #78 retains transactional Manager activity and its rollback and privacy checks. Final Sprint 3 release still requires integrated #77 and #78 evidence, hosted CI and load, live Cloud Run proxy and shared-secret verification, release and recovery approval, and #22 scope reconciliation.

## Original candidate implementation

- The existing session and Customer guards protect `GET /api/v1/customer/history` and return 401 or 403 as appropriate. Each read runs in a read-only repeatable-read transaction. The SQL query uses the authenticated owner and an explicit terminal status and DTO allowlist. Legacy missing outcome times remain null and display as “Not recorded.”
- Paired outcome dates validate against the Bangkok calendar and translate to an inclusive lower and exclusive upper UTC bound without rounding stored timestamps. The end date cannot exceed Bangkok today and the range cannot exceed 366 inclusive days. Status-specific outcome times determine date inclusion.
- Live pages use descending joined time and UUID, fetch one extra row and bind the versioned cursor to the Customer, endpoint kind and normalized filters. PostgreSQL text retains the six fractional digits of the ordering key. Ownership and filters are reapplied for each page.
- My History is Customer-only and keeps its own data separate from My Queue. The page offers manual filters, retry, refresh and server-cursor paging. Identity changes and route unmounts discard in-flight data. Time labels and last-updated metadata use Bangkok time.
- The existing `queue_entries_customer_id_joined_at_id_idx` supports the primary keyset query. The measured workload required no additional index or migration. The Manager profile fallback remains in place until the existing #77 dependency supplies the Manager landing page. No F17 contract changes were required. [API contract](api-spec.md) · [UI contract](ui-spec.md)

## Original candidate RED → GREEN and regression

Pre-implementation API runs produced four assertion failures for the missing endpoint and expected response behavior. The pre-implementation UI run produced four failures for missing history and wrong-role routing. The same respective suites then passed. The final Playwright scenario was also replayed on an isolated copy of the base with only the new test added and failed at the missing protected route. Its candidate run passed. [API RED](../../artifacts/evidence/issue25/red/server-api.txt) · [UI RED](../../artifacts/evidence/issue25/red/client-ui.txt) · [Browser base replay](../../artifacts/evidence/issue25/red/browser-red.txt) · [API GREEN](../../artifacts/evidence/issue25/green/server-green.txt) · [UI GREEN](../../artifacts/evidence/issue25/green/client-green.txt)

| Configured command | Clean base | Final candidate |
| --- | ---: | ---: |
| `npm --prefix server run typecheck` | Pass | Pass |
| `npm --prefix server run test:unit` | 35 | 35 |
| `npm --prefix server run test:api` | 248 | 252 |
| `npm --prefix server run test:database` | 7 | 7 |
| `npm --prefix client run test:ui` | 135 | 141 |
| `npm --prefix client run test:e2e` | 43 | 44 |
| `npm --prefix server run build` | Pass | Pass |
| `npm --prefix client run build` | Pass | Pass |
| **Passing tests** | **468** | **479** |

Both configured runs had zero failures and zero skips. A retained Issue #24 browser test now checks My History in keyboard order before checking Log out. Separate disposable PostgreSQL databases backed the API, migration and browser suites. The client production build ran with `NODE_ENV` unset. Test runs did not use the manual UAT database. [Baseline logs](../../artifacts/evidence/issue25/baseline/) · [Final logs](../../artifacts/evidence/issue25/regression/) · [Isolation](../../artifacts/evidence/issue25/regression/database-isolation.txt)

## Original candidate acceptance traceability

<a id="acceptance-traceability"></a>

| Criterion | Tests | Local result |
| --- | --- | --- |
| S3-F17-AC-01 | TEST-16 | Passed. Authentication, all role gates, Customer ownership, foreign cursor and identity selector rejection. |
| S3-F17-AC-02 | TEST-17 | Passed. Exact DTO, terminal outcomes, persisted timestamps and legacy null handling. |
| S3-F17-AC-03 | TEST-18, TEST-19 | Passed. Bangkok year-boundary midnight at microsecond precision, leap day, invalid calendar dates, date range, unknown and repeated inputs, and Bangkok today. |
| S3-F17-AC-04 | TEST-20 | Passed. UUID ties, sub-millisecond ordering, cross-kind and scope rejection, live refresh, and stable traversal at limits 1, 25 and 100. |
| S3-F17-AC-05 | TEST-21 | Passed locally. Existing active entry remains in My Queue. Reads preserve entries, counters and audit. Same terminal projection after fresh login and API/PostgreSQL restarts. |
| S3-F17-AC-06 | TEST-22 | Passed locally. Readable outcomes, filter feedback, loading and empty states, retry, stale-response discard, authenticated journey, keyboard and six widths. |

All rows are local evidence awaiting independent acceptance. [Test specification](tests.md#s3-acc-test-16) · [API tests](../../server/tests/api/sprint3-history.test.ts) · [UI tests](../../client/tests/ui/sprint3-history.test.tsx) · [Browser tests](../../client/tests/e2e/sprint3-history.spec.ts)

## Browser and accessibility

The Playwright scenario used real sign-in and queue joins, then used authenticated requests from browser contexts for completion, cancellation and no-show. The no-show fixture advanced the stored call time beyond five minutes while leaving the production rule intact. The UI showed all three outcomes, excluded an active visit and another Customer's visit, displayed the active entry back on My Queue, and returned the same history after browser reload and fresh login. The scenario applied status and Bangkok date filters and traversed tied pages. The UI tests also verified that a delayed prior filter or signed-out response cannot populate the list.

Browser checks verified keyboard navigation through the account menu, no horizontal page overflow and at least 44 CSS pixels of height on the main inputs and buttons. The outcome text pair exceeded 4.5:1. Desktop and mobile captures were visually inspected. Screen reader and manual cross-browser checks remain pending. [320 px](../../artifacts/evidence/issue25/screenshots/history-320.png) · [360 px](../../artifacts/evidence/issue25/screenshots/history-360.png) · [768 px](../../artifacts/evidence/issue25/screenshots/history-768.png) · [1024 px](../../artifacts/evidence/issue25/screenshots/history-1024.png) · [1280 px](../../artifacts/evidence/issue25/screenshots/history-1280.png) · [1440 px](../../artifacts/evidence/issue25/screenshots/history-1440.png)

## Persistence

The built API recorded a cancelled visit. A second API process returned the identical projection while PostgreSQL stayed running. After a separate PostgreSQL restart, a third API process and fresh sign-in returned the same ID, queue number, status and timestamps. The verification compared API PIDs, PostgreSQL postmaster start times, queue state and audit event counts. [Restart evidence](../../artifacts/evidence/issue25/workload/restart.json)

## Original candidate local performance

<a id="local-performance"></a>

The loopback workload ran eight rounds with 18 Customers and two Operators against 1,000 historical rows on macOS arm64, Node 24.14.0 and PostgreSQL 16.15. Customers queried history while Operators processed calls. The workload checked ownership of returned rows, traversed a stable cohort at page sizes 1, 25 and 100, and verified FIFO order, continuous queue sequences, counters and events for all 144 newly completed visits.

| Operation | Samples | Local p95 |
| --- | ---: | ---: |
| Join | 144 | 46.44 ms |
| Current entry read | 480 | 4.04 ms |
| Successful call | 144 | 7.52 ms |
| Call including one expected empty-queue conflict | 145 | 8.51 ms |
| History | 144 | 3.42 ms |

The local run met the 800 ms NFR-08 threshold for join, read and call. History is reported separately. After PostgreSQL statistics were refreshed, the unfiltered initial page used a backward scan of the existing index and stopped after 26 rows. The two date-filtered plans used sequential scans and top-N sorts on the small fixture and each executed in under 1 ms. Hosted workloads and larger data distributions still need review. [Workload results](../../artifacts/evidence/issue25/workload/load.json) · [Actual query plans](../../artifacts/evidence/issue25/workload/query-plans.txt) · [Environment](../../artifacts/evidence/issue25/environment.txt)

## Manual UAT and release status

The user confirmed these manual results. The test date and environment were unspecified.

| Scenario | Manual result |
| --- | --- |
| Customer navigation | Passed. Opened My History from the Customer account dropdown. |
| Existing visits and display | Passed. Completed R-0002 and cancelled R-0001 appeared with the required history fields in newest-first order. |
| Filters | Passed. Completed and Cancelled status filters, date-range filtering, and the empty-results state behaved as expected. |
| Active visit | Passed. Active R-0003 was excluded from history. |
| Read-only behavior | Passed. History presented no visit actions, and Refresh latest worked. |
| No-show eligibility | Passed. R-0003 was called successfully, and Mark no-show remained disabled before the five-minute eligibility threshold. |

Manual no-show completion, cross-customer privacy, pagination, fresh-login persistence and direct unauthorized access remain unverified manually. Their local automated evidence is retained in the acceptance table above.

### Outstanding UAT checklist

1. Sign in as a Customer with a test queue. Complete one visit with an Operator, cancel another, and have the Operator mark an eligible call as no-show after the five-minute wait.
2. Open My History from the account dropdown. Check the three terminal outcomes, queue details, Bangkok dates and filters. Leave another visit active and verify it stays in My Queue. Confirm a second Customer sees only their own visits.
3. Verify Next page, Back to first page, and Refresh latest with enough history for two pages. Refresh the browser, then log out and sign back in. Verify the same visits are present.
4. Verify that an Operator and a Manager do not see My History in their account dropdown and that direct navigation denies access. Check the filters, focus and labels on desktop and mobile.

Awaiting the outstanding manual scenarios, independent teammate acceptance and hosted CI, configuration, performance and release verification. Issue #22 scope reconciliation and the separate #77 and #78 deliverables remain open.
