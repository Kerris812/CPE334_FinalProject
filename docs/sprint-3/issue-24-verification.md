# Issue #24 verification

F16 / S3-FR-02 implements My Profile and password self-service for active Customers, Operators and Managers. Local automated verification passed on 10 December 2026 (Asia/Bangkok). Customer and Operator manual UAT is recorded below. Independent acceptance and hosted verification remain pending. [Specification](specification.md#7-f-16--own-profile-and-password-s3-fr-02-24)

## Final release candidate

The final UI candidate includes the account dropdown, profile palette, and role-specific Home and brand links. Release checks ran in a temporary checkout against separate disposable PostgreSQL databases, with synthetic configuration. The manual UAT database was outside the automated run. All eight checks exited zero. The five suites reported **468 passed, 0 failed, 0 skipped**: 35 unit, 248 API, 7 database, 135 UI and 43 browser. Server typecheck and both builds passed. [Final regression output](../../artifacts/evidence/issue24/final-release/regression) · [Final candidate record](../../artifacts/evidence/issue24/final-release/candidate.txt) · [Final input manifest](../../artifacts/evidence/issue24/final-release/candidate-manifest.sha256)

### Manual UAT

These are the user-confirmed manual results for Issue #24. The test date, host, browser and independent reviewer were unspecified.

| Scenario | Manual result |
| --- | --- |
| Customer opens My Profile and sees read-only email and role | Passed |
| Customer saves a display name and the header updates immediately | Passed |
| Incorrect current password is rejected | Passed |
| Password change succeeds and requires fresh sign-in | Passed |
| Old password is rejected and the new password is accepted | Passed |
| Operator updates their profile and Home opens the Operator Desk | Passed |

Manager profile and Home behavior and multiple-session revocation retain their existing automated API and browser evidence. Neither has a manual pass recorded. The future Manager command cases under TEST-10 and TEST-13 still depend on #77. [Automated API evidence](../../artifacts/evidence/issue24/focused/api-focused-final.txt) · [Automated browser evidence](../../artifacts/evidence/issue24/final-release/regression/client-e2e.txt)

## Account settings UI refinement

The account trigger combines the avatar, name, smaller role label and a chevron. The disclosure contains My Profile and Log out, supports keyboard navigation, and restores focus on Escape. My Profile now uses a 688 px desktop layout with an identity summary and separate Personal information and Security cards. Email and role use muted, locked fields. Security starts collapsed. Cancel closes the password form, clears its values and resets the eye controls. The existing password validation, countdown, session revocation and fresh-sign-in behavior remain in effect. [UI contract](ui-spec.md#f-16--my-profile--change-password) · [Screenshots](../../artifacts/evidence/issue24/ui-refinement/screenshots)

All eight checks passed on the refinement candidate. The suites reported **468 passed, 0 failed, 0 skipped** (35 unit, 248 API, 7 database, 135 UI and 43 browser). The two added UI cases cover disclosure dismissal and focus, plus password cancellation and reset. Browser checks exercised account navigation across the supported roles, validated keyboard interaction, preserved real two-session revocation, and checked closed and expanded layouts at 320, 360, 768, 1024, 1280 and 1440 px. Verification used isolated disposable PostgreSQL databases and a temporary checkout. The 466-test run below remains the original candidate record. This run predates the final manual UAT record below. [Results](../../artifacts/evidence/issue24/ui-refinement/regression) · [Candidate record](../../artifacts/evidence/issue24/ui-refinement/candidate.txt) · [Manifest](../../artifacts/evidence/issue24/ui-refinement/candidate-manifest.sha256)

### Final palette and divider polish

The account disclosure uses a burgundy trigger, dusty pink avatar, matched trigger and panel edges, and a current-page highlight. Profile headings and read-only fields use the maroon palette, with thin dividers inside both boxes and between menu actions. Role labels are title case for all three roles. The existing settings layout, collapsed Security behavior, and disabled unchanged Save changes state are preserved. Save changes aligns right on desktop.

Final client verification passed: 135 UI tests and 43 browser tests, with zero failures and zero skips, plus the client production build. The run used an isolated checkout and a disposable PostgreSQL browser database. The reviewed text pairs measured 9.70:1 or higher in their resting state. Browser assertions check the active-link treatment, one-pixel dividers, equal field heights, trigger/panel alignment and desktop Save alignment across the six contracted widths. The `ui-refinement` run above remains the record of the eight-check, 468-test run. [Final client results](../../artifacts/evidence/issue24/ui-polish/regression) · [Screenshots](../../artifacts/evidence/issue24/ui-polish/screenshots) · [Final palette candidate manifest](../../artifacts/evidence/issue24/ui-polish/candidate-manifest.sha256)

### Role-specific Home navigation

Home and the signed-in brand link use the existing Customer and Operator destinations. Both use My Profile for Managers until their dashboard is implemented. My Profile alone is marked current for a Manager on that shared destination. Home and My Profile are grouped above the logout divider. Arrow, Home, End and Escape navigation remain available, and the anonymous tab order is unchanged.

The Home navigation candidate passed 135 UI tests, 43 browser tests, and the client production build with zero failures or skips. Browser coverage verifies actual Customer and Operator Home navigation, the Manager fallback, current-page treatment and mobile/desktop dropdown alignment. [Client results](../../artifacts/evidence/issue24/home-navigation/regression) · [Screenshots](../../artifacts/evidence/issue24/home-navigation/screenshots) · [Candidate manifest](../../artifacts/evidence/issue24/home-navigation/candidate-manifest.sha256)

## Implementation

- `GET /api/v1/account/profile` returns only the caller's ID, display name, email, role and account version. `PATCH` permits display name and expected version only. It locks the account, rechecks the session, rejects stale versions, increments once per effective change and preserves sessions on name-only edits. Email, account status and role are read-only. [Account routes](../../server/src/auth/account.ts)
- `POST /api/v1/account/password` uses the shared PostgreSQL-authoritative fixed UTC window, five attempts per authenticated user per 15 minutes, before verifying credentials. It verifies the current password under the account lock and rejects reuse. Updating the Argon2id hash, incrementing the version and revoking all active sessions commit together. The server clears the current cookie after success. Login rechecks email, verified hash and active/deleted state under the same account lock before inserting a session. [Account routes](../../server/src/auth/account.ts) · [Login transaction](../../server/src/auth/auth.ts) · [Rate limiter](../../server/src/auth/account-rate-limiter.ts)
- Additive migration 0005 adds the MANAGER enum value. A provisioned Manager can authenticate and use own-profile services, with My Profile as the interim landing page. Customer and Operator queue guards remain role-specific. Controlled provisioning, Manager account commands and activity logging stay with #77/#78. Migration deploy applied 0005 on a disposable database already at 0004 and on a fresh database. [Migration](../../server/prisma/migrations/0005_profile_manager_role/migration.sql) · [Upgrade output](../../artifacts/evidence/issue24/regression/manager-role-upgrade.txt) · [Fresh migration output](../../artifacts/evidence/issue24/regression/browser-migrate.txt)
- My Profile uses the shared shell and form components. The UI updates the header immediately after save and re-reads identity. A stale save retains the draft and refreshes the saved version. Password fields clear on submission outcomes, rate-limit responses show a retry delay, and uncertain results recheck authentication without replay. A successful change clears the private UI and returns to Sign in. [Profile](../../client/src/Profile.tsx) · [Password form](../../client/src/PasswordChange.tsx)

## Issue #23 password compatibility

The approved clarification rejects CR and LF in newly registered and newly changed passwords. The API returns a validation error on the appropriate password field. The UI checks the value and rejects pasted or dropped line breaks before a single-line browser input can silently remove them. Other supported characters, including spaces and Unicode, reach Argon2id unchanged. Existing login and current-password API verification still accept legacy passwords under their original bounds. The existing browser sign-in field remains single-line. The Issue #23 historical test outputs and manifests were preserved. [Registration validation](../../server/src/auth/registration.ts) · [Shared server validation](../../server/src/auth/account-validation.ts) · [Verification excerpts](../../artifacts/evidence/issue24/focused/red-excerpts.txt)

## RED, GREEN and regression counts

| Suite | First execution | Final local evidence |
| --- | --- | --- |
| Focused API | 14 failed before the routes, Manager role and CR/LF handling were implemented. Signup accepted CR/LF with 201. | 16 passed, including two added stale-login fixture variants. |
| Focused UI | 12 failed on the missing profile behavior and line-break paste handling. | 12 passed. |
| Focused browser | 2 failed on missing profile navigation and Manager routing after the backend was available. | Both passed in the full browser suite. |

The PostgreSQL integration held a login after it read the old credentials and verified denial after password change. Additional fixtures exercised a concurrently changed email and deactivated account through database transactions without exposing Manager commands. Competing password writes produced one commit. Injected revocation failure left the old password, version and session intact. The browser independently verified two sessions were revoked, the old password failed, and fresh sign-in with the replacement worked. A populated queue snapshot preserved entry, queue, counter, assignment and audit rows across self-service writes. [RED excerpts](../../artifacts/evidence/issue24/focused/red-excerpts.txt) · [Named API GREEN cases](../../artifacts/evidence/issue24/focused/api-focused-final.txt) · [Named UI GREEN cases](../../artifacts/evidence/issue24/focused/ui-focused-final.txt) · [Browser output](../../artifacts/evidence/issue24/regression/client-e2e.txt)

| Configured check | Issue #23 baseline | Issue #24 candidate |
| --- | ---: | ---: |
| Server typecheck | Passed | Passed |
| Server unit | 35 | 35 |
| Server API | 232 | 248 |
| Server database | 7 | 7 |
| Client UI | 121 | 133 |
| Client E2E | 41 | 43 |
| Server build | Passed | Passed |
| Client build | Passed | Passed |
| **Total passed** | **436** | **466** |

All eight commands exited zero. Full suites reported zero failures and zero skips. Verification used macOS arm64, Node 24, PostgreSQL 16 and Playwright Chromium. Tests used separate disposable loopback databases. Browser regression ran from an isolated checkout to preserve historical screenshots and evidence. A standalone client build with the default production environment also passed. [Command results](../../artifacts/evidence/issue24/status.txt) · [Runner output](../../artifacts/evidence/issue24/regression) · [Database isolation](../../artifacts/evidence/issue24/database-isolation.txt) · [Candidate record](../../artifacts/evidence/issue24/candidate.txt) · [Regression-input manifest](../../artifacts/evidence/issue24/candidate-manifest.sha256)

The browser checked for horizontal overflow and 44 px form control targets at 320, 360, 768, 1024, 1280 and 1440 CSS px. Screenshots redact the fixture email and show empty credential inputs. Form labels, associated errors, focus handling and deliberate retry are covered by the source and local UI cases. [Screenshots](../../artifacts/evidence/issue24/screenshots)

## Acceptance and follow-up

| Criterion | Test design | Local result |
| --- | --- | --- |
| S3-F16-AC-01 | TEST-08 | Passed for all three roles, owner-only access, strict fields and session/role guards. |
| S3-F16-AC-02 | TEST-09–10 | Passed for name validation, immediate header refresh, concurrent self-service writes, stale versions and no-ops. The race against a future Manager endpoint remains pending #77. |
| S3-F16-AC-03 | TEST-11 | Passed for wrong current password, reuse, invalid inputs, CR/LF rejection and legacy API compatibility. |
| S3-F16-AC-04 | TEST-12 | Passed for all-session revocation, cookie clearing and fresh sign-in. |
| S3-F16-AC-05 | TEST-13 | Passed for stale-login races, competing password changes and transactional rollback. End-to-end Manager command races remain pending #77. |
| S3-F16-AC-06 | TEST-14 | Passed for per-user throttling, safe feedback, secret clearing and uncertain-response handling. |
| S3-F16-AC-07 | TEST-15 | Passed against populated queue, counter, assignment and audit data. The future Manager activity table remains with #78. |

Independent teammate acceptance, live Cloud Run proxy and protected shared secret configuration, and hosted release verification remain pending. The manual record above covers the confirmed Customer and Operator scenarios. Future Manager command checks and integrated history-query and hosted performance verification remain pending.
