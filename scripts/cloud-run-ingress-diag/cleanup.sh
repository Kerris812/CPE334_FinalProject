#!/usr/bin/env bash
set -euo pipefail
set +x
STATE="${1:?Usage: bash cleanup.sh /absolute/path/to/state.json}"
value() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2],""))' "$STATE" "$1"; }
PROJECT="$(value project)"; REGION="$(value region)"; RUN_ID="$(value runId)"
[[ "$PROJECT" == cpe334-final-project-theme9 && "$RUN_ID" =~ ^[0-9a-f]{8}$ ]] || exit 1
# Names are reconstructed, never taken as arbitrary deletion targets from state.
for role in web api; do
 gcloud run services delete "queue-ipdiag-$role-$RUN_ID" --project="$PROJECT" --region="$REGION" --quiet || true
done
for role in web api; do
 gcloud iam service-accounts delete "qip-$role-$RUN_ID@$PROJECT.iam.gserviceaccount.com" --project="$PROJECT" --quiet || true
done
gcloud secrets delete "queue-ipdiag-key-$RUN_ID" --project="$PROJECT" --quiet || true
if [ "$(value exclusionInstalled)" = true ]; then
 gcloud logging sinks update _Default --project="$PROJECT" --remove-exclusions="queue-ipdiag-requests-$RUN_ID" || true
fi
for role in web api; do
 gcloud artifacts docker images delete "$REGION-docker.pkg.dev/$PROJECT/restaurant-queue/ingress-diag-$role:$RUN_ID" \
   --project="$PROJECT" --delete-tags --quiet || true
done
# Delete only this build's source object; never a whole Cloud Build bucket.
SOURCE="$(value buildSource)"
if [ -n "$SOURCE" ]; then
 OBJECT="$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]).get("source",{}).get("storageSource",{}); print("gs://"+d["bucket"]+"/"+d["object"] if d.get("bucket") and d.get("object") else "")' "$SOURCE")"
 if [ -n "$OBJECT" ]; then gcloud storage rm "$OBJECT" --project="$PROJECT" || true; fi
fi
# Explicitly check that no billable diagnostic services remain.
for role in web api; do
 if gcloud run services describe "queue-ipdiag-$role-$RUN_ID" --project="$PROJECT" --region="$REGION" > /dev/null 2>&1; then
  echo 'A diagnostic service remains; cleanup incomplete.' >&2; exit 1
 fi
done
echo 'Temporary diagnostic services removed. Retain only sanitized results/state for your report.'
