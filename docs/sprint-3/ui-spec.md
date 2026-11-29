# Sprint 3 UI specification

> Current Phase 3 package: [acceptance coverage](acceptance-coverage.md), [requirements traceability](requirements-traceability.md), [remaining work and documentation review](remaining-work.md). Earlier phase statements below are historical records; all new product implementation and verification remain pending.

**Draft v0.2 — Phase 2 — 29 November 2026. Pending teammate review. All new UI work PLANNED; no component or executable UI test is implemented here.**

[Engineering specification](specification.md) · [API](api-spec.md) · [STS](tests.md) · [Sprint 2 UI](../sprint-2/ui-spec.md) · [Current visual system](../ui-spec.md)

## Resource and accessibility behavior

Reuse the burgundy/cream/gold visual system, shared Card/Button/DetailList/notice/dialog patterns and consistent “Nai Cha Restaurant Queue” branding. No unrelated redesign. Button labels are horizontally and vertically centered with equal height within an action row; wrap long labels without clipping. Retain existing spacing, rounded borderless confirmation panels, subtle blurred backdrop and reduced-motion behavior; refresh must not shake, resize the action row or reset page scroll/focus.

All new screens support 320/360/768/1024/1280/1440 CSS-pixel widths; no page horizontal overflow, controls at least 44×44 CSS px. Stack panels/action rows when necessary rather than squeezing or hiding actions. Labels, text status and icons convey meaning without color alone. Normal text contrast≥4.5:1; large text/essential controls≥3:1; keyboard-visible focus; semantic headings/table headers, accessible names, linked field errors, status announcements and reduced motion. Use actual manual keyboard/assistive-technology/contrast review later, not a claim that specifying it proves compliance.

New confirmations identify queue/party number, old/new value and effect, with mandatory labelled reason input and remaining code-point count. No sensitive priority eligibility details requested. Focus initial heading/reason, trap within modal, Escape/Back dismiss without writes and restore trigger focus; if polling removes trigger, restore containing heading. Submit is disabled while invalid/submitting; one deliberate submission makes one POST. Preserve input during recoverable validation/network errors. Announce success/conflict via polite live region, critical error via alert; do not announce entire lists on every poll.

Use existing single-flight resource semantics, request-generation/filter keys, unmount cleanup, visibility handling and one queued authoritative refresh after mutations. A slow old response cannot replace newer data or a newly selected queue/filter. Polls never submit writes. Disable target mutations while the target resource is stale/loading/refreshing or a mutation is unresolved. After a write use the result for feedback, then refresh full authoritative scope/list before enabling the next write; do not optimistically reorder/invent counters/version. On uncertain network outcome retain an explicit “Check refreshed state before trying again” message, with no automatic replay.

401 clears private state and returns to sign-in with safe return navigation. 403 clears affected scoped data, closes target dialog and refreshes assignments; never keep restricted data visible under an error overlay. Foreign customer detail/filter 404 clears that entry's data and offers own queue/history. A 409 closes/invalidates the old confirmation, explains conflict, refreshes queue/entry/config and requires a fresh deliberate action; preserve reason as unsent draft only if same authorized target remains. 422 links errors and focuses first invalid field. Unexpected/network error shows safe retry-read control, keeps last authorized data visibly labelled stale and disables unsafe writes. Scope revocation clears restricted data even during a retained stale result.

If additive fields are missing from an older server, show “Queue configuration unavailable” and disable new policy/state/priority controls. Do not fabricate version 0 or assume FIFO. Existing compatible actions can use their maintained flow; new UI call preview requires its full returned fields before enabling. Public board privacy/response shape stays unchanged; no private policy, priority, reason or notification data is added.

## F-11 — Priority policy and effective order

**Roles/location:** assigned OPERATOR on `/operator/desk`, inside each queue panel/configuration section; existing queue selector and dedicated counter cards remain. CUSTOMER on `/queues` and `/my-queue` sees only own ordering explanation/rank/ETA. AC S3-F11-AC-01–12; planned cases S3-TEST-01–15 plus shared 51–55.

**Displayed:** perqueue state, policy label “FIFO” or “Priority — up to two priority parties before a standard party”, current configuration version for form state (not prominent product text), effective ordered waiting list, head preview and own dedicated counter status. Operators see STANDARD/PRIORITY text badge for each WAITING party, immutable display number and existing party size. They do not enter new numbers or choose a different counter. Show “Priority ordering can change as parties join or staff update priority.” The persisted streak is scheduling state available to the client but need not be displayed as technical product text.

**Actions:** “Change policy” opens select FIFO/PRIORITY and reason confirmation; each WAITING row has “Change priority” to STANDARD/PRIORITY with reason. The UI sends the configuration version captured from its latest snapshot, not a locally incremented value. Same-value selection disables Submit with “Already selected”; the API still defines no-op behavior for direct clients. Class editing remains available under FIFO but explains “Stored for Priority policy; FIFO order is unchanged.” Policy/class editing is permitted while PAUSED/CLOSED; never offered for active/terminal rows. Explain policy changes reset the priority turn count, preserve numbers and never preempt service. No customer priority control or claim of medically validated priority.

“Call Next” uses effective first waiting entry, dedicated counter and expected version from the same snapshot. Disable for non-OPEN, busy/missing dedicated counter, empty waiting list, missing preview fields or stale/loading/submitting resource. Reasons are visible text near the disabled action. Keep Start Service leftmost, Complete Service next and Mark no-show last in the existing bottom active-service action row; align its button heights/baseline with Call Next across adjacent panels, including wrapped text. Cancellation stays separately spaced above Call Next. Preserve inclusive no-show timing/server clock behavior.

| State | Required UI behavior |
| --- | --- |
| Initial/loading | Existing panel skeleton; no fabricated waiting position, policy or enabled configuration actions. |
| Empty | “No waiting parties”; configuration still usable with fresh scope/version; Call Next disabled. |
| Success | Announce committed new policy/class or “No change”; refresh complete effective list/head/rank, retain focus. No animation that moves the refresh button. |
| Validation | Field error for policy/class/reason/version; unknown/stale version requires refresh, not manual version entry. Reason length uses Unicode code points matching backend. |
| Conflict | CONFIGURATION_CHANGED / QUEUE_HEAD_CHANGED shows “Queue changed. Review the refreshed order.” No replay. INVALID_TRANSITION removes stale class control after refresh. |
| Authorization | 401/403 behavior above; both A/B can act on assigned R/S regardless of previous actor. |
| Responsive/accessibility | Ordered list with accessible rank and class; mobile rows stack; select/reason/dialog keyboard usable; no color-only priority badge. |

Customer WAITING panel displays `Position N`, maintained “Estimated wait: about N minutes” / less-than-one-minute / unavailable text and a short FIFO/priority explanation from own entry response. PAUSED/CLOSED retains position with unavailable ETA. Non-WAITING hides position/ETA. Never display other entry classes, names, priority reason, configuration version or streak. Existing own visible 10-second poll/visibility refresh updates position/ETA; it may change without renumbering and cannot overwrite successful join/rejoin/cancel state with an old response.

## F-12 — Availability controls

**Roles/location:** OPERATOR beside perqueue policy on `/operator/desk`; CUSTOMER join and own queue panels. No anonymous management. AC S3-F12-AC-01–09; cases S3-TEST-16–27 plus shared 51–55.

Show OPEN/PAUSED/CLOSED text badge and “Change availability” select containing all three exact states, reason and confirmation. Display distinct intent: “Paused: new joins and calls temporarily stopped” versus “Closed: intake and calling stopped until staff reopen.” Confirm explains existing parties/service remain and numbers are preserved. Same-state submit disabled; backend remains no-op capable. Affects only named R or S; do not present a global switch. Controls remain usable with waiting/active entries if scope/version fresh; active service is not a reason to disable state editing.

Join form keeps party size→R/S mapping and never reroutes a party to the other queue when its queue is unavailable. GET /queues lists OPEN only; an absent required queue displays “This queue is currently unavailable” and disables Join without inferring PAUSED versus CLOSED from absence. Own entry response queueState supplies exact state for existing customers. Preserve existing WAITING records/Cancel Queue action. In PAUSED/CLOSED, Call Next is disabled with explanation, but CALLED Start Service/eligible Mark no-show and SERVING Complete Service retain existing rules; no automatic cancellation/release/timer termination. Reopen refresh restores ETA and join/call when other guards allow.

| State | Required UI behavior |
| --- | --- |
| Loading/stale | Show last authorized state labelled refreshing/stale; disable state submission and unsafe call/join until authoritative read. |
| Empty | State control still works; “No waiting parties” is independent from availability. |
| Success | Show committed state and queue name, refresh panels without moving focus. State editing does not clear active service card. |
| Validation | State/reason errors linked to inputs; no silent conversion of lowercase/unknown values. |
| Conflict | Stale version closes old confirmation, refreshes state/policy/order, requires new confirmation. QUEUE_NOT_OPEN on join/call refreshes own status first, without replay. |
| Scope failure | Clear affected queue and its controls; assigned S can remain after R revocation. |
| Responsive/accessibility | Label state controls with queue code, text for disabled reasons, stacked controls on mobile, same dialog/focus/contrast rules. |

## F-13 — Reports, cards and table

**Roles/location:** add “Service reports” navigation for OPERATOR to proposed `/operator/reports`; CUSTOMER never sees it and server still enforces role. Back to desk remains available. AC S3-F13-AC-01–10; cases S3-TEST-28–39 plus shared 51–55.

**Filters:** labelled From/To Bangkok calendar dates, Queue (“All assigned queues” or assigned R/S), Status (“All terminal statuses”, COMPLETED, CANCELLED, NO_SHOW), Apply and Refresh. Default server today range is read with omitted date parameters, then populate controls from normalized response. Maximum 31 days; show timezone and inclusive calendar labels. Draft inputs do not change displayed result until Apply succeeds. Changing applied filters resets cursor. Disable Apply for client-detected invalid dates/range; server validates authoritatively. A filter never offers an unassigned queue. No CSV/multiple status/identity filters or export button.

**Summary:** show completed/cancelled/no-show/total entry counts; average waiting-to-call and average service durations with sample counts, and perqueue semantic table. Explain cohort uses terminal date and is not counts of joins or guests. Display durations in minutes to two decimals from server milliseconds, with “<0.01 min” for positive values smaller than display precision and “Not available (0 samples)” for null; never recalculate authoritative averages. Underlying accessible description includes exact milliseconds. Data quality notice shows invalid wait/service sample counts for selected cohort, plus “Terminal records missing a timestamp, all dates in selected queue scope” separately. Zero-count cards show 0, not an error. Do not hide excluded samples or imply means include them.

**Terminal table:** Queue, Queue number, Status, Terminal time (Bangkok), Waiting-to-call, Service duration. Missing/inapplicable durations show em dash with accessible “Not applicable or invalid sample”. No customer/actor/contact/reason columns. Next page uses API cursor; “Back to first page” refreshes first page. No fabricated total pages/row count. Summary and rows display their own Updated/asOf times with a short “Live results may change; refresh for a new snapshot” note if times differ. Rows never become a browser-derived total. Row table can stack as labelled cards on narrow widths; all values remain accessible.

| State | Required UI behavior |
| --- | --- |
| Initial/loading | Skeleton and busy region, labelled filters usable as appropriate, results unavailable until valid response. Do not show zero while loading. |
| Empty | Successful zero/null cards and “No terminal entries for these filters”; no-assignment message distinct, with empty queue options and no unauthorized data. |
| Success | Replace whole summary for applied filters, then row page; announce result availability/count once. If row fetch fails, keep summary with separate table error/asOf. |
| Validation | Retain last applied result and its labels while showing draft field errors. Invalid cursor clears pagination and offers first-page refresh, never silently broadens filters. |
| Network failure | Retain last authorized labelled-stale summary and retry-read action; no writes. New filter failure cannot relabel old results as if new filters succeeded. |
| Scope/authorization recovery | 403 clears restricted summary/rows and fetches allowed queue choices; 401 clears entire report. Do not silently reuse forbidden queue results. |
| Accessibility | Native labelled dates/selects, field error summary, semantic card headings/table caption/column headers; all pagination keyboard operable; polite update announcements. |

Reports are **manual Apply/Refresh**, not a 10-second heavy aggregation poll. No automatic date rollover while user reviews results. Returning visibility can mark results stale and offer Refresh without overwriting filters or paging. The desk/customer polling continues normally; an open report does not pause service. Out-of-order report requests use a generation key of applied filters and page cursor; old results are discarded. Retry/Refresh fetches current assignment scope as well as data.

## F-14 — Private simulated notification history

**Roles/location:** CUSTOMER notification section below own status/details on `/my-queue`, visible after no current entry as well; default all owned entries so terminal history survives rejoin. Optional toggle “Current entry only” sends the current owned entryId, disabled if none; “All my entries” sends none. Operator/public pages have no notification history/control. AC S3-F14-AC-01–10; cases S3-TEST-40–50 plus shared 51–55.

Use heading “Simulated notifications” and persistent explanation “Demonstration only. No SMS or email is sent.” Each chronological item includes queue number, event time (Bangkok), fixed type text and status text. No priority reason, actor, contact, source/recipient ID, attempts or backend error details. These are fixed messages, not editable text:

| Type | Fixed template (`{number}` is persisted displayNumber) |
| --- | --- |
| CALLED | “Queue {number} has been called. Please return to the service desk.” |
| COMPLETED | “Service for queue {number} is completed.” |
| CANCELLED | “Queue {number} was cancelled.” |
| NO_SHOW | “Queue {number} was marked no-show.” |

Display SIMULATED as “Simulated”, PENDING as “Simulation pending”, FAILED as “Simulation failed”; never say delivered/read or imply external contact. Show simulatedAt when present separately from event time. Lifecycle status above remains authoritative even before a message appears. No retry/resend/mark-read/push-permission control or historical entry navigation is added; the history itself identifies old queue numbers. Existing “View my queue” uses current entry behavior unchanged.

| State | Required UI behavior |
| --- | --- |
| Loading | Independent history skeleton, not a full queue-page replacement; queue actions remain governed by their own resource. |
| Empty | “No simulated notifications yet.” Explain messages can appear after a committed transition; not a lifecycle failure. |
| Success | Display persisted statuses and time, Next page / first page controls with returned cursors; no local inferred message creation from status. |
| PENDING/FAILED | Explicit status text and neutral “Queue service is unaffected”; failed row has no customer retry. No false success icon alone. |
| Validation/404 | Invalid cursor offers first page; foreign/missing entry clears that filter/result and offers all owned history, without disclosure. |
| Failure/401/403 | Safe read retry/stale label, clear private data on auth loss. Operators cannot gain access by entering URL/filter manually. |
| Accessibility/responsive | Semantic list with headings/time elements and text status; wrap numbers/messages; controls keyboard usable, one polite announcement for newly persisted items, no repeatedly spoken full history. |

Visible first-page history polls every 10 seconds and on visibility return, using its own single-flight keyed resource. On later pages, offer “Refresh latest” rather than reloading the page every poll; return to first page on refresh/filter change. Late-projected historical events can appear on a first-page refresh. Queue and notification requests never write into each other's state, and old history/queue responses cannot replace a newer join/rejoin result. GET/refresh never triggers projection/delivery; the internal worker runs independently.

## UI review and feature boundaries

Planned interaction review must cover all states above with delayed/out-of-order reads, mutation failures, revoked assignments, absent additive fields, keyboard dialogs, reduced motion, six widths and contrast. Shared UI primitives may need later implementation changes where required by the approved feature; none are edited in Phase 2. No public-board schema expansion, unrelated layout redesign, report export/chart dependency or actual messaging integration is required.

All screen descriptions are proposed expected behavior. The [STS](tests.md) contains the planned cases and truthful NOT RUN metadata; no screenshot, accessibility pass, rendered UI or application result is claimed here.
