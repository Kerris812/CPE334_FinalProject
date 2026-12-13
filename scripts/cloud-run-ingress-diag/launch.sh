#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
DIAG_DIR="$(cd "$(dirname "$0")" && pwd)"
STATE="${1:?Usage: bash launch.sh /absolute/path/to/state.json}"
value() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$STATE" "$1"; }
patch_state() { python3 -c 'import json,sys; p=sys.argv[1]; d=json.load(open(p)); d[sys.argv[2]]=sys.argv[3]; open(p,"w").write(json.dumps(d,indent=2))' "$STATE" "$1" "$2"; }
PROJECT_ID="$(value project)"; REGION="$(value region)"; RUN_ID="$(value runId)"
[[ "$PROJECT_ID" == cpe334-final-project-theme9 && "$RUN_ID" =~ ^[0-9a-f]{8}$ ]] || exit 1
API="queue-ipdiag-api-$RUN_ID"; WEB="queue-ipdiag-web-$RUN_ID"; SECRET="queue-ipdiag-key-$RUN_ID"
API_SA="qip-api-$RUN_ID@$PROJECT_ID.iam.gserviceaccount.com"
WEB_SA="qip-web-$RUN_ID@$PROJECT_ID.iam.gserviceaccount.com"
ADMIN="$(gcloud auth list --filter=status:ACTIVE --format='value(account)')"
test -n "$ADMIN"
case "$ADMIN" in *@*.gserviceaccount.com) ADMIN_MEMBER="serviceAccount:$ADMIN" ;; *) ADMIN_MEMBER="user:$ADMIN" ;; esac
# Suppress automatic raw-IP request logs in the Default sink for these two new
# services only. Other sinks/required audit logs have their own protected IAM.
gcloud logging sinks update _Default --project="$PROJECT_ID" \
  --add-exclusion="name=$(value exclusion),filter=resource.type=\"cloud_run_revision\" AND (resource.labels.service_name=\"$API\" OR resource.labels.service_name=\"$WEB\") AND log_id(\"run.googleapis.com/requests\")"
patch_state exclusionInstalled true

gcloud run deploy "$API" --project="$PROJECT_ID" --region="$REGION" \
  --image="$(value apiImage)" --service-account="$API_SA" --port=8080 \
  --ingress=all --no-allow-unauthenticated --invoker-iam-check \
  --min-instances=0 --max-instances=2 --concurrency=1 --cpu=1 --memory=256Mi \
  --timeout=30s --set-env-vars=DIAG_ROLE=backend \
  --set-secrets="DIAG_HMAC_KEY=$SECRET:1" --labels="purpose=temporary-ingress-diagnostic,diag-run=$RUN_ID"
API_URL="$(gcloud run services describe "$API" --project="$PROJECT_ID" --region="$REGION" --format='value(status.url)')"
patch_state apiUrl "$API_URL"
for member in "$ADMIN_MEMBER" "serviceAccount:$WEB_SA"; do
  gcloud run services add-iam-policy-binding "$API" --project="$PROJECT_ID" --region="$REGION" \
    --member="$member" --role=roles/run.invoker > /dev/null
done
gcloud run deploy "$WEB" --project="$PROJECT_ID" --region="$REGION" \
  --image="$(value webImage)" --service-account="$WEB_SA" --port=8080 \
  --ingress=all --no-allow-unauthenticated --invoker-iam-check \
  --min-instances=0 --max-instances=2 --concurrency=1 --cpu=1 --memory=512Mi \
  --timeout=30s --set-env-vars="DIAG_ROLE=frontend,BACKEND_URL=$API_URL" \
  --set-secrets="DIAG_HMAC_KEY=$SECRET:1" --labels="purpose=temporary-ingress-diagnostic,diag-run=$RUN_ID"
gcloud run services add-iam-policy-binding "$WEB" --project="$PROJECT_ID" --region="$REGION" \
  --member="$ADMIN_MEMBER" --role=roles/run.invoker > /dev/null
WEB_URL="$(gcloud run services describe "$WEB" --project="$PROJECT_ID" --region="$REGION" --format='value(status.url)')"
patch_state webUrl "$WEB_URL"
for service in restaurant-web restaurant-api; do
  snapshot="$(gcloud run services describe "$service" --project="$PROJECT_ID" --region="$REGION" --format='json(status.traffic)')"
  test "$snapshot" = "$(value "baseline-$service")" || { echo 'Production traffic differs from initial snapshot; investigate externally.' >&2; exit 1; }
done
printf 'Private diagnostics ready. State: %s\n' "$STATE"
printf 'Run: python3 %s/probe.py --state %s --network wifi --out /tmp/ipdiag-wifi.json\n' "$DIAG_DIR" "$STATE"
