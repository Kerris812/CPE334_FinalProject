# Sprint 2 controlled deployment runbook

**Prepared only. No deployment authorization, writer exclusion, backup validation or production verification is claimed.** Migration0003 makes old counter-less active writers incompatible. Main pushes no longer trigger CD: reviewed manual dispatch, exact main SHA, backup reference, explicit writer-exclusion attestation and the `production` environment are required. Repository environment protection/reviewers must be verified by the owner; naming an environment alone does not configure reviewers. An attestation is not technical proof.

## Preconditions and inspection

Use the actual `PROJECT_ID`, `REGION`, `SQL_INSTANCE`, database and image digest from the reviewed release record. Never put passwords/session cookies in evidence. Capture timestamps, refs, image digests, backup IDs and sanitized results. Commands below are for an authorized human and were **not executed** against GCP.

```bash
gcloud run services describe restaurant-api --project="$PROJECT_ID" --region="$REGION" --format='yaml(status.traffic,status.latestReadyRevisionName,spec.template.spec.containers)'
gcloud run services describe restaurant-web --project="$PROJECT_ID" --region="$REGION" --format='yaml(status.traffic,status.latestReadyRevisionName)'
gcloud run revisions list --service=restaurant-api --project="$PROJECT_ID" --region="$REGION"
gcloud run jobs list --project="$PROJECT_ID" --region="$REGION"
gcloud scheduler jobs list --project="$PROJECT_ID" --location="$REGION"
gcloud sql backups list --instance="$SQL_INSTANCE" --project="$PROJECT_ID"
```

Record currently applied `_prisma_migrations` through an approved private SQL connection; only names/finish/rollback states belong in evidence. Inspect the selected successful backup with `gcloud sql backups describe "$BACKUP_ID" --instance="$SQL_INSTANCE" --project="$PROJECT_ID"`, confirm its recovery point and perform an independently reviewed restore rehearsal into isolation. A listed backup alone is not recoverability proof. Confirm release SHA/digests and that backend image contains migrations0001–0003, generated Prisma client and startup/build files. Review CI at the actual candidate, not an ancestor.

## Maintenance boundary

1. Approve a maintenance window and recovery decision owner. Identify every runtime database principal, all Cloud Run revisions/tags/direct URLs, scheduler/job/manual writers and in-flight transactions. Include off-platform credentials/connections.
2. Apply a reviewed **database-enforced exclusion** for incompatible writers plus maintenance routing. A suitable plan permanently revokes old runtime credentials/role login and terminates/drains their existing sessions, while migration and the compatible backend use separately approved identities. If old/new backends share credentials, do not reopen that identity while any old revision/job can reconnect. Provisioning/privilege changes require separate human authorization; this runbook does not execute them.
3. Stop old jobs/schedules, remove old revision tags and prevent direct access/reconnection. Verify database activity and active transactions until no old writer remains. Merely removing default traffic or setting0% does not satisfy this gate. Abort if complete exclusion cannot be demonstrated.
4. Preserve backup and sanitized before-state counts/digests, entry IDs/status/timestamps/counter/sequence and audit references. Record the enforcement mechanism, approver and timestamp. Do not take an unnecessary sensitive dump into Git.

## Migration and compatible rollout

Only after exclusion and backup/recovery proof, dispatch the reviewed main workflow. Its CI must pass first. Supply the exact main SHA and backup reference, attest writer exclusion, and obtain configured environment review. The workflow builds immutable SHA-tagged images, updates the migration job and executes the compatible image, then updates backend and frontend. Record resolved digests so mutable tags are not the sole proof.

```bash
gh workflow run deploy.yml --ref main \
  -f candidate_sha="$RELEASE_SHA" \
  -f backup_reference="$BACKUP_ID" \
  -f old_writers_excluded=true
```

Keep exclusion in force throughout: verify `_prisma_migrations` finished/not rolled back, dedicated R/R and S/S counters, four operator assignments, correct active backfill, retained queue/customer/counter unique constraints and immutable numbers. Ensure the deployed compatible backend uses the intended credentials/image, and frontend points only to it. Verify ready revisions/digests before restoring service. CI smoke tests here cover only health/public reads; perform the authenticated lifecycle and persistence checks below independently. Reopen only compatible writers; keep incompatible credentials/revisions/jobs excluded permanently. Update schedules only after compatibility review.

## Postdeployment acceptance

Capture `status.traffic`, revision/digest and release SHA for both services. Check `/`, `/health`, `/api/v1/public/queues/R/board` and S, then use synthetic accounts through the UI: join R/S, private position/ETA, shared A/B handoff, concurrent independent counters, busy conflict, completion/history, owner/staff cancellation, early no-show refusal and eligible manual no-show. Assert no public identity/ID/reason/ETA leakage. Compare before/after durable records, counters, numbering, sessions and audit attribution; distinguish new smoke records from preserved historical ones. Confirm refreshed customer/operator/public views. Teammate acceptance must be recorded by the actual reviewer.

## Failure and recovery

On failure keep all incompatible writers excluded. Do not route to a pre0003 backend, undo a released migration, reset the database or equate traffic rollback with data recovery. Prefer a compatible forward fix or a previously verified compatible image. If restore is necessary, approve a separate isolated backup/PITR recovery and reconciliation of post-backup writes, verify application/schema compatibility and lost-write consequences before cutover. Recover the frontend independently only when its API contract remains compatible. Record the incident and full smoke/persistence recheck before reopening. If no verified recovery path exists, remain in maintenance and report BLOCKED.
