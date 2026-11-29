# Issue 21 manual review and release support

**Support package prepared; Issue21 is NOT released or closed. Nothing pushed, no PR created, no main merge/tag/cloud deployment performed.** Local automation evidence is in release-verification.md. Human/cloud gates below remain necessary.

## Verification PR

Target `sprint-2` from `release/21-sprint-2-verification`.

Title: `Verify Sprint 2 integration and prepare a controlled release`

Description:

> Integrates Issue21 acceptance coverage and evidence for maintained F01–F10 and approved dedicated CounterR/R and CounterS/S architecture. Adds synchronized two-session cross-queue join and cancellation/call race assertions, populated migration digests and independent PostgreSQL restart evidence. Corrects stale no-show eligibility on the first refreshed render, with committed RED/GREEN evidence. CI includes unit/API/migration/UI/E2E/types and all three packages; production deployment becomes reviewed manual dispatch with exact main SHA, backup reference and all-writer exclusion attestation.
>
> Final local results and exact tested revision are recorded in `docs/sprint-2/release-verification.md`. Initial UI failures remain retained; the corrected regression passes. No push, remote CI on these commits, teammate approval, production deployment or completed Deliverable2 is claimed. Before accepting release readiness, complete the manual-review, candidate, protection, backup/writer-exclusion and deployment gates. Human reviewer should read the dedicated-counter decision, matrix, defect record, workflow diff and controlled runbook.

## Final release PR

Only after the verification branch is accepted into Sprint2. Target `main` from the reviewed `sprint-2`.

Title: `Prepare v0.2.0 Sprint 2 release candidate`

Description:

> Delivers the reviewed Sprint2 increment: owner/staff cancellation, manual no-show, unified assigned dashboard, dedicated R/S counters and private position/ETA while retaining shared operator handoff, FIFO, numbering, permissions, privacy and durable audit. Version v0.2.0 is proposed, not yet published.
>
> Attach the actual merge-candidate SHA/tree, both required CI jobs on that candidate, criterion-level teammate review, local/full regression outputs and remaining limitations. Deployment must remain separate until verified backup recovery and database-enforced exclusion of every incompatible old writer. Do not merge to imply production safety or refer only to old c26122f checks. Complete the postdeployment record before closing Issue21.

## Reviewer checklist

- Confirm exact baseline/candidate hashes and evidence dates; initial failures and repeats retained.
- Review all feature AC and security/negative/race assertions, including two distinct authenticated sessions and lock synchronization rather than response order.
- Confirm four A/B assignments, R1–4/S5–8, dedicated R/R,S/S, one combined active slot per queue/counter and independent R/S.
- Verify historical linkage after completion/no-show, actor/time events, unchanged numbering, migration/seed preservation and restart distinctions.
- Check owner/staff WAITING cancellation and validated private reason; manual no-show only CALLED at inclusive300000ms; time alone never releases.
- Confirm exact ETA filter/order/cap/minimum/fallback/availability/rounding and no cross-queue effects; check public root/item allowlists and foreign ownership rejection.
- Walk actual desktop/mobile customer/operator/public flows; keyboard/dialog focus, polling stability, errors, announcements and screen-reader behavior. Record what was actually done and by whom.
- Review no-show RED92a60a9/fix0cbddf0 and full final regression; no weakened existing assertions.
- Verify environment/branch protection and both required `Build and Test` and `Docker Build` checks on the current candidate. Confirm Node22/PG16 CI passes the new gates; local Node24/PG17 is not proof of it.
- Confirm recoverable backup, distinct compatible writer identity, old direct/tagged revisions/jobs/in-flight sessions excluded and recovery approved. Manual input attestation alone does not prove enforcement.

## Exact candidate procedure for the human

First push/review/integrate the verification branch into Sprint2 through normal protection. These commands are instructions only, not actions performed by the agent:

```bash
git fetch origin
git worktree add -b review/sprint2-main ../sprint2-main-review origin/main
git -C ../sprint2-main-review merge --no-commit --no-ff origin/sprint-2
git -C ../sprint2-main-review diff --check
git -C ../sprint2-main-review diff --cached --name-status
git -C ../sprint2-main-review diff origin/sprint-2 -- server client .github docs README.md scripts
```

Inspect every unexpected difference and all restored #17/#18 changes; include #19/#20 and new #21 fix/CI/docs. Never replace the dedicated design with the historical C1/C2 proposal. Resolve/review the candidate, create its identifiable local merge commit, install matching dependencies/generate Prisma and run:

```bash
cd ../sprint2-main-review
npm --prefix server ci
npm --prefix server run db:generate
npm --prefix client ci
(cd client && npx playwright install chromium)
bash scripts/verify-sprint2.sh "$PWD"
```

Only a committed candidate is archived by that script; do not run it against an uncommitted merge and claim staged changes were tested. Record both parents and exact SHA/tree after committing, then CI and review. `main` is not modified by the worktree procedure until the human explicitly performs the approved final merge.

## Release decision and deployment readiness

NO-GO until all required candidate checks and teammate/manual AC are accepted, no unresolved blocking defects, new CI/protection evidence, recoverable backup/recovery and all-writer exclusion are verified. Confirm runtime/CloudSQL migration state and images against the exact reviewed main SHA. Dispatch only the manual workflow under the approved runbook and separate explicit production authorization. Do not route to an incompatible old backend, assume0% traffic stops all writers, or treat app rollback as schema rollback.

## Post-release smoke and evidence

1. Record API/web ready/serving revisions, image digests, traffic and main SHA; validate applied migrations.
2. Check root/health/publicR/publicS, then synthetic authenticated join->position/ETA->call->start->complete with A/B handoff, independentR/S capacity/busy refusal and counter history.
3. Exercise owner/staff cancellation, early no-show refusal and eligible manual transition; refresh customer and public views and verify exact privacy.
4. Compare protected before/after persisted records, numbering, sessions and audit; distinguish new smoke entries. Capture sanitized outputs and captioned screenshots at relevant widths; no cookie/token/password exports.
5. Recheck compatible recovery, restored schedules and permanent exclusion of old writers before declaring normal operation.
6. Update actual deployed/version/CI/review/acceptance references and known limitations in release-verification/readiness/notes and Deliverable2. Tag/version remains proposed until the human publishes it. Close Issue21 only when required acceptance/release evidence exists.

Recommended release notes are in `docs/releases/v0.2.0.md`; amend with actual release date/SHA/deployment after those events. Deliverable2 PDF, tested Sprint3 progress, student contributions and substantive teammate PR review remain missing evidence, not inferred from this preparation.
