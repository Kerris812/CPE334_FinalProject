# Sprint 3 UI specification

**Revision 0.3 — 10 December 2026, Asia/Bangkok. Issue #23 implemented and verified locally. Independent acceptance and production verification are pending. Issues #24, #25, #77 and #78 remain planned.**

[Specification](specification.md) · [API](api-spec.md) · [UI](ui-spec.md) · [Test specification](tests.md) · [Acceptance coverage](acceptance-coverage.md) · [Traceability](requirements-traceability.md) · [Plan](sprint-plan.md) · [Remaining work](remaining-work.md)

## Visual preservation contract

Follow the implemented [app-wide visual system](../ui-spec.md), [shared components](../../client/src/components/ui.tsx), [header](../../client/src/AppHeader.tsx), [tokens](../../client/src/styles/tokens.css), [shared CSS](../../client/src/styles/shared.css) and [typography](../../client/src/styles/typography.css). Preserve burgundy/cream/gold colors, logo, wordmark, font families/sizes/weights, spacing, radii, shadows, button styles and existing queue-page layouts. Reuse AppShell, Card, PageHeader, Button, FormField, DetailList, InlineNotice, EmptyState and ErrorState. No new component library, global token edits, redesigned dashboard, sidebar shell or restyled login/public/customer/operator pages.

New pages may add scoped layout rules using existing tokens. Profile uses existing customer/default shell; Manager uses existing default/operator-like layout, not a new theme. New navigation links can wrap/stack using existing patterns without displacing critical queue actions. Add My profile for all authenticated roles, Queue history for Customers, and Accounts/Activity log for Managers. Keep Logout and existing queue/public-board navigation working. Backend remains authoritative regardless of hidden controls.

All new pages cover 320/360/768/1024/1280/1440 CSS px: no page overflow, principal controls≥44×44px, visible keyboard focus, labelled inputs, linked field errors, text status beyond color, normal text≥4.5:1 and large text/essential controls≥3:1. Semantic tables may stack into labelled cards at narrow widths. Use reduced motion and existing typography contexts. Capture existing-page screenshots and computed typography before/after later implementation; documentation alone cannot prove style preservation.

## Route and navigation contract

| Route | Allowed actor | Behavior |
| --- | --- | --- |
| /register | Anonymous | Signup card; Sign in and public-board links. Existing authenticated identity goes to its explicit role home. |
| /account/profile | CUSTOMER, OPERATOR, MANAGER | Own profile and separate password form; Back to role home. |
| /customer/history | CUSTOMER | Own terminal visits; Back to My Queue / Queues. |
| /manager/users | MANAGER | Role landing page; account list and management forms. |
| /manager/activity | MANAGER | Read-only administrative changes; Back to Accounts. |

Preserve Customer home `/queues`, Operator home `/operator/desk`, login `/login`, current `/my-queue` and all public board paths. Manager home is `/manager/users`. Explicit role routing replaces the existing non-Customer→Operator fallback; direct wrong-role paths render Access denied and never fetch protected data. Unauthenticated restore must leave `/register` available rather than redirecting it to login; other protected routes retain sign-in behavior. Public boards remain anonymous and contain no account controls/identity.

## F-15 — Registration

Use existing 420px login-card presentation with heading “Create account”. Fields: Display name, Email, Password, Confirm password, show/hide password controls and password-rule helper. No role or active-state choice. autocomplete name/email/new-password as appropriate; do not prefill demo credentials. Primary “Create account”, quiet “Already have an account? Sign in”. Preserve existing Sign in labels/IDs/actions; add a link, do not redesign the form.

Client validation mirrors backend (including Unicode length and login-compatible maximum), server validation remains final. One submit while pending; field errors preserve name/email but clear password inputs after completion/failure. 201 clears secrets and navigates to Sign in with a one-time success notice. 409 email conflict focuses Email. 429 explains retry delay and disables submission until indicated time; 503 offers a later deliberate retry. Network uncertainty directs the user to try signing in or check the result, with no automatic registration replay. Loading/validation/errors never claim an account was created.

## F-16 — My profile / change password

Two existing-style Cards. Profile fields: editable Display name; read-only Email and Role as text; primary Save profile. accountVersion stays internal form state, never an editable field or prominent product text. Successful save updates the current-user chip/name immediately and refreshes authoritative identity. Disable unchanged submission. 409 retains unsaved draft labelled as such, loads latest profile and requires a new deliberate save.

Password card: Current password, New password, Confirm new password, rule helper and show/hide controls. Explain “Changing your password signs you out on all devices.” Require intentional submission; after 204 clear all private data/secrets and show Sign in with password-changed confirmation. Never expose stored password or offer Manager reset here. Incorrect current-password field error keeps non-secret profile data; clear password fields on completion, failure and unmount. If response is lost, try a read: 401 returns to sign-in with a neutral message, never resubmit automatically. Handle 429/503 separately from incorrect credentials.

## F-17 — Queue history

Customer-only page with Status (All outcomes / Completed / Cancelled / No-show), From date, To date, Apply, Refresh latest. Label dates “Outcome date — Bangkok time”; no dates means all history. Show queue number, queue name/code, party size, outcome, Joined and Outcome time in Bangkok. Null outcome time displays “Not recorded”. No cancel/reopen/priority actions, staff reasons, Manager identity or other customers' information.

Manual Apply/Refresh; no extra ten-second polling on this historical list. Existing My Queue/board/desk polling continues unchanged. Next page and Back to first page use server cursors; no invented total/page number. Filter change resets paging. Explain that recent completed visits may require Refresh latest. Empty unfiltered: “No previous queue visits yet”; empty filtered: “No visits match these filters” with Clear filters. Preserve latest terminal entry behavior on My Queue; opening history cannot overwrite current-entry state or navigate to an old entry as the active visit.

## F-18 — Manager accounts

Manager landing page with Accounts heading, Create account action, search Name or email, Role (All / Customer / Operator), Status (Active and inactive / Active / Inactive / Deleted), Apply/Clear/Refresh. Default excludes deleted; list name, email, role, text status, created time and actions. Paginate with Next / Back to first page, no fake totals. Deleted rows are read-only; no Edit/Activate/Delete buttons. Internal UUID may be copied through a quiet “Copy account ID” control for activity filtering, not a prominent product column.

Create form: Display name, Email, Role (Customer/Operator), Password, Confirm password. Operator selection displays explicit R/S queue checkboxes, both initially selected; at least one required. Customer selection hides and omits queueIds. No Manager choice. Successful creation clears passwords, refreshes list and announces success even if applied filters exclude the new row; never secretly reset filters. No email-invitation claim.

Edit form: name/email only, role and Operator assignments read-only. Warn that changing email signs that account out on all devices. Activate/deactivate buttons identify target and intended effect. Delete confirmation says “Delete account”, explains it removes access and keeps service/audit history, and offers Cancel as the safe dismissal. No Reactivate action for deleted accounts. Active-customer rejection explains staff must resolve the current queue entry through existing workflows; no automatic queue cancellation button here. Operator deactivation/deletion explains other assigned staff may finish active service.

Confirmations use the existing [termination control](../../client/src/components/TerminationControl.tsx) interaction as a reference: trap focus when modal, Escape/Cancel dismiss without writes, return focus to trigger/containing heading if removed. Stable pending labels, one request, disabled duplicate submission. 409 refreshes target and requires reconfirmation; do not silently replay stale edits. No Manager target account appears in list/create controls.

## F-19 — Activity log

Manager-only read-only table/list: When (Bangkok), Manager identity snapshot, Target identity snapshot, Action and “View changes” expansion with safe before/after values. Show creation assignments as R/S labels; no passwords, hashes, tokens, session data or raw JSON dump. Profile updates show changed fields clearly. Logs keep original actor/target labels after account edits/deletion.

Filters: Manager (All Managers / My actions; optional exact Manager UUID advanced input), Target account ID (optional, linked from account list), Action, paired From/To Bangkok dates, Apply/Clear/Refresh. Do not invent an uncontracted Manager-directory endpoint or expose Manager account administration. Invalid UUID/date links to its input. Valid unknown filter IDs yield empty results. Default all dates; manually refresh; server cursor Next / Back to first page. No edit/delete/export/retry-event button or automatic mutation on viewing a log.

## Shared asynchronous states and feedback

| State | Required behavior |
| --- | --- |
| Initial/loading | Busy region/skeleton; do not invent zero results or enable target mutations before authoritative load. |
| Empty | Distinguish no records from no filter matches; show relevant create/clear/navigation action. |
| Successful write | Accessible concise confirmation, then authoritative profile/target/list refresh; no automatic change of applied filters. |
| Validation 422 | Keep safe draft fields, link errors with aria-describedby, focus first invalid field. Never retain secret values after an attempt. |
| Conflict 409 | Explain version/active-entry/email conflict; refresh needed resource, preserve safe draft, require deliberate retry. |
| Rate limit 429 | Display Retry-After countdown/text, retain safe fields, no background retry of mutation. |
| Network/5xx | Label prior authorized data stale, safe retry-read action; uncertain writes are checked through reads, never replayed automatically. |
| 401 | Clear all private page/user data, dialogs and secrets; route to Sign in. |
| 403 | Clear forbidden resource immediately; render Access denied with role-home link. |
| Target 404 | Close stale target controls, clear detail, refresh own allowed list; no existence leak. |

Single-flight reads and generation keys include actor, applied filters and cursor; discard old responses after navigation/filter change/auth loss. Account/history/log resources are separate from queue state. Manual history/account/log refresh must not reuse FooterMeta's misleading “refreshes every 10 s” label; render truthful manual-updated metadata using existing styling. Retain existing automatic queue refresh behavior, focus/scroll stability, reduced motion, no-show clock and authoritative join/rejoin identity synchronization.

The [STS](tests.md) records the signup UI and browser results and the planned scenarios for later features. The [Issue #23 verification report](issue-23-verification.md) records six-width, contrast, keyboard and style evidence. Independent UAT remains pending.
