# Sprint 2 release readiness

**Local verification complete in stages; production release NOT APPROVED.** See [acceptance](acceptance-coverage.md), [verification](release-verification.md) and [runbook](deployment-runbook.md). The last file is prepared in Phase7; no production action has occurred.

CI now includes server typecheck, unit/API, real migration/integrity tests, client production build/UI, isolated Chromium workflows and all three Docker packages. Browser tests use a different disposable database, with migration+seed and blank local env for legacy fixtures. Existing lockfiles and Node22/PostgreSQL16 remain. New workflow execution on GitHub is **unverified until pushed by the user**; old green checks at c26122f do not validate this change. CI demo secrets and branch/environment protections require owner verification.

CD is manual dispatch only, on exact reviewed main SHA with backup reference and explicit all-writer exclusion attestation; deployment job names the `production` environment. No main-push deployment can apply0003 automatically. The attestation is a human gate, not automatic enforcement. Runtime role/credential isolation, old direct/tagged revision and job exclusion, backup recovery and environment reviewers remain release blockers until independently verified.

## Current blockers

- Human contract/implementation/manual accessibility review and actual acceptance sign-off remain pending.
- Updated CI and branch/environment protection have not run/been inspected remotely at the new SHA.
- Actual proposed main merge commit has not been created/tested; local branch tests are not merge-commit evidence.
- No currently deployed revision/image/migration state, recoverable backup, complete writer exclusion, authenticated production smoke, persistence or recovery evidence is supplied.
- Deliverable2 requires genuine tested Sprint3 progress as well as Sprint2; no Sprint3 implementation is claimed.

B1 no-show stale-clock correction has genuine RED/GREEN evidence in phase5; G1/G2 now have explicit two-session/lock-barrier API tests in phase3. The acceptance matrix preserves historical failures and will distinguish these closures from still-planned manual checks.

## Reverted-history and merge candidate

At inspected refs, main28e662c has the same tree as common ancestor54a4d27; sprint2 restores the PR66/67/68 reversion via bbc5c49/09c129a. Current release branch adds #21 tests/docs/CI. No blind revert or old C1/C2 restoration was made. Recheck remote refs before any release. Do not merge the older origin/sprint-2 tip without first integrating this verification branch, or the new CI/fix/docs will be omitted.

The following commands are **for the user**, not executed by the agent. First merge the verification PR into sprint-2 and complete review. Then construct an isolated candidate without changing main:

```bash
git fetch origin
git worktree add -b review/sprint2-main ../sprint2-main-review origin/main
git -C ../sprint2-main-review merge --no-commit --no-ff origin/sprint-2
git -C ../sprint2-main-review diff --check
git -C ../sprint2-main-review diff --cached --name-status
```

Inspect F01–F10 files, approved schema/migrations, CI/CD and release docs; review every difference versus the accepted sprint2 tree. Run all commands in release-verification.md with fresh isolated databases and installed matching dependencies in that worktree. Record both parent SHAs, exact resulting commit/tree and CI. A staged merge is not a published release. Resolve unexpected conflicts before acceptance; do not cherry-pick only pre-revert ancestors and assume functionality was restored. No branch/main changes or candidate merge were performed in this task.

Recommended version is v0.2.0; existing v0.1.0 remains historical. Tag/publish/deploy requires separate human approval and the verified runbook. No push performed.
