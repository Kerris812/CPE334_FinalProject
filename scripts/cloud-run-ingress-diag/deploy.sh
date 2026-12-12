#!/usr/bin/env bash
# Creates ONLY uniquely named, private diagnostics. Never updates production services.
set -euo pipefail
set +x
umask 077
DIAG_DIR="$(cd "$(dirname "$0")" && pwd)"
STATE="${1:?Usage: bash deploy.sh /absolute/path/to/state.json}"
export PROJECT_ID='cpe334-final-project-theme9'
export REGION='asia-southeast1'
test ! -e "$STATE" || { echo 'State file already exists; use it for cleanup or choose a new file.' >&2; exit 1; }
RUN_ID="$(python3 -c 'import secrets; print(secrets.token_hex(4))')"
export RUN_ID STATE
python3 - <<'PY'
import json, os
r=os.environ['RUN_ID']; p=os.environ['PROJECT_ID']; region=os.environ['REGION']
s={'project':p,'region':region,'runId':r,
   'apiService':'queue-ipdiag-api-'+r,'webService':'queue-ipdiag-web-'+r,
   'apiSA':'qip-api-'+r+'@'+p+'.iam.gserviceaccount.com',
   'webSA':'qip-web-'+r+'@'+p+'.iam.gserviceaccount.com',
   'secret':'queue-ipdiag-key-'+r,'exclusion':'queue-ipdiag-requests-'+r,
   'apiImage':region+'-docker.pkg.dev/'+p+'/restaurant-queue/ingress-diag-api:'+r,
   'webImage':region+'-docker.pkg.dev/'+p+'/restaurant-queue/ingress-diag-web:'+r}
with open(os.environ['STATE'],'x') as f: json.dump(s,f,indent=2)
PY
value() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$STATE" "$1"; }
patch_state() { python3 -c 'import json,sys; p=sys.argv[1]; d=json.load(open(p)); d[sys.argv[2]]=sys.argv[3]; open(p,"w").write(json.dumps(d,indent=2))' "$STATE" "$1" "$2"; }
API="$(value apiService)"; WEB="$(value webService)"; SECRET="$(value secret)"
API_SA="$(value apiSA)"; WEB_SA="$(value webSA)"
ADMIN="$(gcloud auth list --filter=status:ACTIVE --format='value(account)')"
test -n "$ADMIN"
case "$ADMIN" in *@*.gserviceaccount.com) ADMIN_MEMBER="serviceAccount:$ADMIN" ;; *) ADMIN_MEMBER="user:$ADMIN" ;; esac
# Baseline production traffic only; no environment/credential values are captured.
for service in restaurant-web restaurant-api; do
  snapshot="$(gcloud run services describe "$service" --project="$PROJECT_ID" --region="$REGION" --format='json(status.traffic)')"
  patch_state "baseline-$service" "$snapshot"
done
# Each run's image is unique, so cleanup cannot remove another run's tags.
# Build labels also prevent identical builds from sharing a digest across runs.
BUILD_ID="$(gcloud builds submit "$DIAG_DIR" --project="$PROJECT_ID" \
  --config="$DIAG_DIR/cloudbuild.yaml" --substitutions="_REGION=$REGION,_RUN_ID=$RUN_ID" \
  --async --format='value(id)')"
patch_state buildId "$BUILD_ID"
while :; do
  status="$(gcloud builds describe "$BUILD_ID" --project="$PROJECT_ID" --format='value(status)')"
  case "$status" in SUCCESS) break ;; QUEUED|WORKING|PENDING) sleep 5 ;; *) echo "Diagnostic build failed: $status" >&2; exit 1 ;; esac
done
# Record only this upload object for cleanup, never remove a shared bucket.
SOURCE="$(gcloud builds describe "$BUILD_ID" --project="$PROJECT_ID" --format='json(source.storageSource)')"
patch_state buildSource "$SOURCE"
for sa in "qip-api-$RUN_ID" "qip-web-$RUN_ID"; do
  gcloud iam service-accounts create "$sa" --project="$PROJECT_ID" --display-name='Temporary ingress diagnostic'
done
KEY_FILE="$(mktemp)"; trap 'rm -f "$KEY_FILE"' EXIT
python3 -c 'import secrets; print(secrets.token_hex(32),end="")' > "$KEY_FILE"
gcloud secrets create "$SECRET" --project="$PROJECT_ID" --replication-policy=automatic --data-file="$KEY_FILE"
rm -f "$KEY_FILE"; trap - EXIT
for sa in "$API_SA" "$WEB_SA"; do
  gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT_ID" \
    --member="serviceAccount:$sa" --role=roles/secretmanager.secretAccessor > /dev/null
done
bash "$DIAG_DIR/launch.sh" "$STATE"
