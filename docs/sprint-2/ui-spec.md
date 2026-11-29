# Sprint 2 UI specification

> **Issue #19 scope revision:** [Approved dedicated-counter design](issue-19-design-decision.md) governs current queue and counter behavior.

[Engineering specification](specification.md) · [API](api-spec.md) · [Sprint 1 UI](../sprint-1/ui-spec.md) · Sprint 2 Engineering Contracts

[Acceptance coverage](acceptance-coverage.md) distinguishes executed baseline automation from pending manual review. The dedicated counter is selected automatically by queue; there is no C1/C2 picker. Existing desk compatibility does not replace the unified assigned-queue dashboard.

## Customer queue

Keep existing join, routing and status presentation. Render the customer's own number, queue, party size and lifecycle status. For WAITING, show “Position 3” and “Estimated wait: about 20 minutes” or “Estimated wait unavailable.” Use “Estimated wait: Less than 1 minute” for zero and explain that the estimate can change as operators call, complete or manually mark no-show. The server calculates ETA when it reads the customer’s latest entry or detail. Render the returned value directly and refresh after successful join/cancel, every 10 seconds while visible, and on visibility return on My queue. After CALLED, SERVING or a terminal state, replace the wait panel with the current status and relevant timestamp. Show a join action after COMPLETED, CANCELLED or NO_SHOW. Status changes and error recovery always use server data.

For WAITING, “Cancel Queue” opens a dialog identifying the number and confirming that cancelling loses the current place. Back dismisses and restores focus. Confirm disables resubmission while pending and sends only the entry identifier and empty JSON. On success show CANCELLED and refresh. Handle stale state by refreshing and informing the customer. Operator reason, actor information, and other customer details never appear.

## Unified operator dashboard

Display all assigned queues on one dashboard. Use adjacent panels on desktop and stacked panels on narrow screens. Each shows queue code, name and state, the exact WAITING count, and the complete FIFO list with party sizes and row-level cancellation. Show the next waiter’s server estimate and the dedicated counter’s name and availability. Each panel shows up to one active entry with its lifecycle state and relevant timestamps. Omit any unassigned queue and its counter.

Call Next automatically uses the queue’s dedicated counter. Disable the action for a non-OPEN queue, an empty waiting list, a missing or occupied counter, or a stale snapshot. Show the displayed head and dedicated counter before the call. Start and Complete target the displayed CALLED or SERVING entry. Any assigned operator may take over. A changed head or action target requires a fresh read and a new action or confirmation.

Cancel prompts for a single-line reason with a 200-code-point maximum and inline errors. Confirm shows the queue number. On success announce the cancelled number and remove it from the waiting list on refresh. For CALLED entries show the earliest no-show time and a disabled action until eligible. Use the server snapshot time plus monotonic time elapsed since receipt for the client countdown. A confirmation dialog identifies the customer number and counter to release. If the server rejects as premature, show the returned eligibility time and refresh. On success announce NO_SHOW and refresh. Time expiry enables the manual action and leaves the counter occupied. No show and Complete affect only their entry and counter.

## Resource and accessibility behavior

| State | Customer and operator behavior |
| --- | --- |
| Initial load | Show descriptive loading state. Controls require a valid snapshot. |
| Empty | Customer sees join form. Operator with no scope sees “No queues assigned.” Empty queues retain their headings and counter availability. |
| Successful action | Announce once, then immediately refresh the authoritative visible resource. Dashboard refresh covers all assigned queues/counters. Customer join/cancel refreshes latest or current detail. |
| Background changes | Reuse visible-only 10-second poll and refresh on visibility return. Use single-flight reads. If an action settles during a poll, queue a fresh post-action read and discard superseded responses. |
| Pending/transport failure | Prevent duplicate submissions. Offer refresh/retry for reads. Late or lost mutation responses require a fresh read before a new action. Preserve current role-scoped data only as visibly stale, with actions disabled until refresh. |
| Conflict | Explain busy counter, changed head, changed entry status or early no-show in context. Refresh before re-enabling actions. Keep cancellation input for correction while target still eligible. |
| Authorization | Clear private state on 401 and present sign-in. On 403 remove affected content, refresh authorized scope or show access denied if the role is invalid. |
| Validation | Place reason errors by the input and preserve text. Render all user text as text. |

Support 320 CSS px without horizontal page scroll and retain principal controls at least 44×44 CSS px. Required viewport checks cover 320, 360, 768, 1024, 1280 and 1440 CSS px; execution evidence belongs in the coverage matrix rather than defining acceptance by a previous run. Retain NFR-10 contrast thresholds: 4.5:1 for normal text and 3:1 for large text and essential graphical controls. Use headings, semantic lists, explicit counter and queue labels, keyboard access and visible focus. State text complements color. Announce results via a polite status region, reserving alerts for actionable errors. Trap focus in confirmation dialogs, restore focus on dismiss, and move focus to the affected section heading when the original control disappears. Keep focus on unchanged controls and avoid repetitive announcements on unchanged polls. Display the timestamp of the accepted snapshot. Respect reduced-motion preferences. Manual mobile and assistive-technology review remains separately recorded. The anonymous board follows the projection described below.

## Anonymous public board

The legacy scalar projection displays the active number and service state for the selected queue. The dedicated-counter design allows at most one active row for that queue. The WAITING-only count is independent of active service.

When the API supplies `activeEntries`, render one row per active entry in API order with its display number, counter label and service state. When the array is empty, show the existing empty state. When the array is absent, use the legacy scalar display. Keep the WAITING-only count visible in every state. Only the allowlisted public fields appear, including in accessible text. Customer identities, private IDs, audit actors, reasons, position and ETA are excluded.
