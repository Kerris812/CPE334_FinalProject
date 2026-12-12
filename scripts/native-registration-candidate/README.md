# Isolated native registration candidate

These scripts address only names beginning `queue-native-` in `cpe334-final-project-theme9`. They do not read production secrets, alter production services, reset production quotas or provision a domain/LB. Temporary Cloud SQL, Cloud Run, image storage and network usage incur normal charges. Remove resources after collecting results; an idle SQL instance continues to incur charges.

## Create a fresh run

From the repository root, authenticate an administrator with permission to create these temporary resources. Use a new state file for each run. It contains resource names and URLs, never passwords or tokens.

```bash
umask 077
export CANDIDATE_STATE=/tmp/cpe334-native-candidate-state.json
python3 - <<'PY'
import json, os, secrets
r=secrets.token_hex(4); p='cpe334-final-project-theme9'
s=dict(runId=r,project=p,region='asia-southeast1',sqlInstance='queue-native-sql-'+r,
       apiService='queue-native-api-'+r,webService='queue-native-web-'+r,
       database='native_candidate_test',job='queue-native-migrate-'+r,
       apiSA='qnative-api-'+r+'@'+p+'.iam.gserviceaccount.com',
       webSA='qnative-web-'+r+'@'+p+'.iam.gserviceaccount.com',
       dbSecret='queue-native-db-'+r,rateSecret='queue-native-rate-'+r,
       fixtureSecret='queue-native-fixture-'+r)
with open(os.environ['CANDIDATE_STATE'],'x') as f: json.dump(s,f,indent=2)
PY
CANDIDATE_SQL=$(python3 -c 'import json,os; print(json.load(open(os.environ["CANDIDATE_STATE"]))["sqlInstance"])')
gcloud sql instances create "$CANDIDATE_SQL" \
  --project=cpe334-final-project-theme9 --region=asia-southeast1 \
  --database-version=POSTGRES_16 --edition=ENTERPRISE --tier=db-f1-micro \
  --availability-type=ZONAL --storage-size=10GB --storage-type=HDD \
  --no-backup --no-deletion-protection --no-retain-backups-on-delete --no-final-backup
RUN_ID=$(python3 -c 'import json,os; print(json.load(open(os.environ["CANDIDATE_STATE"]))["runId"])')
REGISTRY=asia-southeast1-docker.pkg.dev/cpe334-final-project-theme9/restaurant-queue
gcloud auth configure-docker asia-southeast1-docker.pkg.dev --quiet
docker build --platform linux/amd64 -f Dockerfile -t "$REGISTRY/restaurant-api:native-$RUN_ID" .
docker build --platform linux/amd64 -f client/Dockerfile.cloudrun -t "$REGISTRY/restaurant-web:native-$RUN_ID" .
docker push "$REGISTRY/restaurant-api:native-$RUN_ID"
docker push "$REGISTRY/restaurant-web:native-$RUN_ID"
python3 scripts/native-registration-candidate/deploy.py --state "$CANDIDATE_STATE"
```

The setup creates separate runtime service accounts, a separate PostgreSQL instance/database, random independent credentials and a random HMAC key. Only the temporary API SA receives access to its three secrets and Cloud SQL connectivity. The fixture password is independent of all existing accounts. The migration/seed job connects only to this isolated instance. IAM propagation is retried for a bounded duration. Setup checkpoints completed credential provisioning; on partial credential-setup failure, clean up and start a fresh run rather than overwriting existing secrets.

## Public verification

No administrator identity token is sent by this probe. Do not put secrets into curl arguments or evidence. Run one matrix per network in a fresh fifteen-minute window, with at least 100 seconds remaining. Never reset buckets to facilitate testing. One synthetic signup per network remains only in the temporary database until cleanup.

```bash
mkdir -p artifacts/evidence/native-registration-candidate
python3 scripts/native-registration-candidate/probe.py \
  --state "$CANDIDATE_STATE" --network wifi \
  --output artifacts/evidence/native-registration-candidate/wifi.json
# Switch to the mobile hotspot and confirm the network is connected.
python3 scripts/native-registration-candidate/probe.py \
  --state "$CANDIDATE_STATE" --network hotspot \
  --output artifacts/evidence/native-registration-candidate/hotspot.json
```

Each run verifies numbered regional, `status.url` default and tagged URLs for both services; actual HTTP/1.1 and HTTP/2 negotiation; forged XFF prefixes/duplicate lines/other forwarding headers; invalid assertions; stripping of forged frontend assertion headers; real signup/login/profile; and exactly five admissions shared across frontend/direct requests. Subsequent calls must all be 429 regardless of alias or forged prefix. The browser mutation Origin remains the configured numbered frontend origin even when the transport alias differs. This tests alias routing and identity, not adding new browser origins to the application's existing allowlist.

A successful hotspot signup after WiFi is exhausted demonstrates separate public-IP budgets. A stable HMAC budget across aliases and request paths demonstrates identity equivalence without exposing raw addresses. It cannot prove all clients always receive distinct public addresses: users sharing NAT/VPN intentionally share a budget. IPv6 availability is recorded separately; a failed IPv6 connectivity probe is not an IPv6 security pass. Missing *platform-generated* XFF is tested locally; arbitrary client headers cannot remove the platform suffix in the observed hosted path.

## IPv4/IPv6 and hosted instance verification

After the main matrix, explicitly check both address families where connectivity exists:

```bash
python3 scripts/native-registration-candidate/ipv6-probe.py --state "$CANDIDATE_STATE" \
  --network wifi --output artifacts/evidence/native-registration-candidate/wifi-ipv6.json
python3 scripts/native-registration-candidate/ipv6-probe.py --state "$CANDIDATE_STATE" \
  --network wifi --family IPv4 --output artifacts/evidence/native-registration-candidate/wifi-ipv4.json
```

For a multi-instance burst, change only the temporary candidates (never the production names):

```bash
for KIND in api web; do
  SERVICE=$(python3 -c 'import json,os,sys; print(json.load(open(os.environ["CANDIDATE_STATE"]))[sys.argv[1]+"Service"])' "$KIND")
  IMAGE=$(python3 -c 'import json,os,sys; print(json.load(open(os.environ["CANDIDATE_STATE"]))[sys.argv[1]+"Image"])' "$KIND")
  gcloud run deploy "$SERVICE" --project=cpe334-final-project-theme9 --region=asia-southeast1 \
    --image="$IMAGE" --min-instances=2 --max-instances=3 --concurrency=1 --tag=candidate
 done
python3 scripts/native-registration-candidate/burst.py --state "$CANDIDATE_STATE" \
  --output artifacts/evidence/native-registration-candidate/multi-instance-burst.json
```

Run the burst from an already-exhausted network in the same window. Verify actual distinct instance IDs using a Cloud Logging field projection that excludes IPs, tokens and headers; minimum-instance configuration alone does not prove request distribution. The probe requires the application's `RATE_LIMITED` JSON, not merely any 429. For a same-window network comparison, exhaust hotspot and then switch to WiFi early in that same window; repeat the WiFi matrix. Retain timestamps and never infer independence solely from runs in different windows.

## Cleanup

```bash
python3 scripts/native-registration-candidate/cleanup.py --state "$CANDIDATE_STATE"
python3 scripts/native-registration-candidate/verify-cleanup.py --state "$CANDIDATE_STATE" \
  --output artifacts/evidence/native-registration-candidate/cleanup-verification.json
# Require allTemporaryResourcesAbsent=true. Permission failures are not proof of deletion.
```

Cleanup uses exact names from the protected state file; retain it until absence is confirmed. It never selects resources using a project-wide wildcard. Cleanup removes only candidate image tags. If `candidateDigests` is recorded in the state, it attempts digest deletion without `--delete-tags`; the CLI refuses to delete tagged shared content. Record image digests during builds and verify references before reclaiming additional storage. Cloud Audit/Build/request logs follow ordinary project retention. Application code does not log raw identities or tokens; Google request logs may retain client IPs under existing logging policy. Do not enable request-body or assertion-header capture.
