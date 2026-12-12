# Cloud Run registration deployment correction

## Finding and chosen trust boundary

The supplied production diagnostics show that `direct` mode identifies the Cloud Run proxy, not each customer: three networks shared one bucket. The original 503 was missing limiter configuration, not a signup-validation defect. The existing `proxy` mode requires an exact, verified socket-peer allowlist. Google does not document fixed Cloud Run container-facing proxy IPs as a stable identity/security boundary for this two-service path. Guessing an address, trusting every peer, taking the first XFF value, or taking a fixed number of hops is not an acceptable production configuration. Direct and proxy modes remain unchanged for their supported topologies.

Google's [global Application Load Balancer custom headers](https://docs.cloud.google.com/load-balancing/docs/https/custom-headers-global) provide `{client_ip_address}` from the connection observed by the load balancer and **overwrite** incoming headers with the same name. Its [serverless NEG integration](https://docs.cloud.google.com/load-balancing/docs/https/setup-global-ext-https-serverless) targets Cloud Run without an application proxy IP allowlist.

Chosen minimum change for the existing public services:

```text
Browser -- HTTPS application domain --> global external Application Load Balancer
  /api/v1/auth/register[/] --> registration-only backend --> restaurant-api
  everything else         --> restaurant-web Nginx --> restaurant-api (existing proxy)
```

The registration backend replaces `X-Queue-Client-IP` with `{client_ip_address}` and injects `X-Queue-Ingress-Token`. `cloud-run-lb` mode requires both a valid token and exactly one valid normalized IP. It ignores XFF/Forwarded/X-Real-IP entirely. IPv4-mapped IPv6 and equivalent IPv6 spellings share identities. The trusted source is the public connection observed at the edge: users sharing a NAT/VPN address intentionally share its budget; different public addresses have independent budgets.

The token is `HMAC-SHA256(bytes(ACCOUNT_RATE_SECRET), "queue-registration-ingress-v1")`, lowercase hex. It is domain-separated from the existing bucket HMAC, and compared using a constant-time comparison after strict length/format validation. The rate secret itself is never sent to the LB. No extra secret or migration is needed. The PostgreSQL admission SQL, five-attempt fixed fifteen-minute UTC window, scope/subject bucket HMAC, cleanup and registration business logic are unchanged. Existing buckets are neither reset nor migrated.

**Both Cloud Run services may remain public.** Public backend calls without the credential fail 503 before hashing, account writes or quota consumption, even when they forge IP/XFF headers. Public frontend calls cannot relay a token: Nginx strips both edge headers on every proxied request. Registration through the old frontend URL consequently fails closed; customers must use the new HTTPS application origin. Genuine LB requests overwrite forged client values. Routing registration through Nginx would identify Nginx's egress, so the deployment gate rejects that architecture.

The edge token is a **bearer credential**, not a signed per-request IP assertion. Anyone who obtains it can impersonate the edge on the public API. Consequently backend-service configuration readers/writers, relevant audit-log readers, secret accessors and deployment administrators are trusted security principals. Restrict those IAM permissions; do not expose the token in screenshots, response headers, frontend files, logs, tracing, CLI arguments or CI artifacts. Disable request-header capture for these headers. TLS protects transport. If this IAM/confidentiality boundary is unacceptable, use an ingress-restricted API and route all API traffic directly through the LB instead; that is a broader routing/networking change and is not silently applied here.

`internal-and-cloud-load-balancing` plus disabling run.app would break the current Nginx-to-run.app path for the other endpoints without further routing/network changes. This proposal deliberately authenticates registration at the application boundary instead of claiming that publicly accessible backend ingress is trusted. Do not fall back to direct/proxy mode on error. A token mismatch or malformed/missing configuration remains 503.

## Additional infrastructure and cost

A global external HTTPS Application Load Balancer, two serverless NEGs/backends, one public IPv4 address, TLS certificate and an application domain/DNS entry are required. Existing Cloud Run services and Cloud SQL are reused; no VPC connector, NAT, Cloud Armor, new database or background service is required.

This adds recurring cost even at zero requests. Google's [network pricing](https://cloud.google.com/vpc/network-pricing) lists the first five global forwarding rules at USD 0.025/hour (about USD 18.25 for 730 hours), plus applicable regional data processing, public IPv4, internet transfer, domain/DNS and existing Cloud Run/SQL costs. This is an estimate, not an all-inclusive quote; check current Singapore pricing and existing project forwarding rules before provisioning. No billable resources were created during this implementation.

## Reproducible provisioning commands (operator-run only)

These commands create new named edge resources, not replace existing infrastructure. Review names and IAM first; if a name exists, inspect it rather than rerunning creation or overwriting it. Use current gcloud, Python 3, a domain you control, permission to manage load balancing and narrowly scoped access to `queue-account-rate-secret:1`. Do not enable shell tracing or HTTP debug logging.

### 1. Project, origin and serverless backends

```bash
set -euo pipefail
set +x
umask 077
export PROJECT_ID='cpe334-final-project-theme9'
export REGION='asia-southeast1'
read -r -p 'Application hostname you control (no scheme/path): ' DOMAIN
export DOMAIN
export PUBLIC_ORIGIN="https://${DOMAIN}"
gcloud config set project "$PROJECT_ID"
gcloud services enable compute.googleapis.com

gcloud compute addresses create queue-public-ip --global --ip-version=IPV4
export LB_IP="$(gcloud compute addresses describe queue-public-ip --global --format='value(address)')"

gcloud compute network-endpoint-groups create queue-web-neg \
  --region="$REGION" --network-endpoint-type=serverless --cloud-run-service=restaurant-web
gcloud compute network-endpoint-groups create queue-registration-neg \
  --region="$REGION" --network-endpoint-type=serverless --cloud-run-service=restaurant-api

gcloud compute backend-services create queue-web-edge \
  --global --load-balancing-scheme=EXTERNAL_MANAGED --protocol=HTTP --no-enable-cdn --no-enable-logging
gcloud compute backend-services add-backend queue-web-edge --global \
  --network-endpoint-group=queue-web-neg --network-endpoint-group-region="$REGION"
gcloud compute backend-services create queue-registration-edge \
  --global --load-balancing-scheme=EXTERNAL_MANAGED --protocol=HTTP --no-enable-cdn --no-enable-logging
gcloud compute backend-services add-backend queue-registration-edge --global \
  --network-endpoint-group=queue-registration-neg --network-endpoint-group-region="$REGION"
```

### 2. Install the private, overwritten edge headers

Use a private flags file so neither the raw secret nor derived token appears in command arguments/history. Do not print or upload the file. The existing secret version is reused; no rotation or bucket reset occurs.

```bash
EDGE_FLAGS="$(mktemp)"
trap 'rm -f "$EDGE_FLAGS"' EXIT

gcloud secrets versions access 1 --secret=queue-account-rate-secret |
  python3 -c '
import hashlib, hmac, json, re, sys
key = sys.stdin.read().strip()
if not re.fullmatch(r"[0-9a-fA-F]{64}", key):
    raise SystemExit("Invalid account-rate secret format")
token = hmac.new(bytes.fromhex(key), b"queue-registration-ingress-v1", hashlib.sha256).hexdigest()
json.dump([
    {"--custom-request-header": "X-Queue-Client-IP:{client_ip_address}"},
    {"--custom-request-header": "X-Queue-Ingress-Token:" + token}
], sys.stdout)
' > "$EDGE_FLAGS"

gcloud compute backend-services update queue-registration-edge \
  --global --flags-file="$EDGE_FLAGS" > /dev/null
rm -f "$EDGE_FLAGS"
trap - EXIT
```

The [gcloud flags-file format](https://docs.cloud.google.com/sdk/gcloud/reference/topic/flags-file) supports JSON and repeated flags using a list of dictionaries. Backend-service custom request headers replace the same incoming header names. Keep this backend registration-only, do not add its token as a response header, and do not enable Cloud CDN.

### 3. Exact registration route, HTTPS and DNS

```bash
URL_MAP_FILE="$(mktemp)"
python3 - <<'PY' > "$URL_MAP_FILE"
import json, os
base = 'https://www.googleapis.com/compute/v1/projects/' + os.environ['PROJECT_ID'] + '/global/backendServices/'
json.dump({
    'name': 'queue-public', 'defaultService': base + 'queue-web-edge',
    'hostRules': [{'hosts': [os.environ['DOMAIN']], 'pathMatcher': 'queue'}],
    'pathMatchers': [{
        'name': 'queue', 'defaultService': base + 'queue-web-edge',
        'pathRules': [{'paths': ['/api/v1/auth/register', '/api/v1/auth/register/'],
                       'service': base + 'queue-registration-edge'}]
    }]
}, __import__('sys').stdout)
PY
gcloud compute url-maps import queue-public --global --source="$URL_MAP_FILE" --quiet
rm -f "$URL_MAP_FILE"

gcloud compute ssl-certificates create queue-public-cert --global --domains="$DOMAIN"
gcloud compute target-https-proxies create queue-public-https \
  --url-map=queue-public --ssl-certificates=queue-public-cert
gcloud compute forwarding-rules create queue-public-https \
  --global --load-balancing-scheme=EXTERNAL_MANAGED --network-tier=PREMIUM \
  --address=queue-public-ip --target-https-proxy=queue-public-https --ports=443
printf 'Set DNS A record %s to %s\n' "$DOMAIN" "$LB_IP"
```

Create the A record at your DNS provider. If the hostname belongs to an existing Cloud DNS managed zone, the equivalent commands are:

```bash
read -r -p 'Existing Cloud DNS managed zone name: ' DNS_ZONE
if gcloud dns record-sets describe "${DOMAIN}." --zone="$DNS_ZONE" --type=A > /dev/null 2>&1; then
  gcloud dns record-sets update "${DOMAIN}." --zone="$DNS_ZONE" --type=A --ttl=300 --rrdatas="$LB_IP"
else
  gcloud dns record-sets create "${DOMAIN}." --zone="$DNS_ZONE" --type=A --ttl=300 --rrdatas="$LB_IP"
fi

gcloud compute ssl-certificates describe queue-public-cert --global \
  --format='value(managed.status)'
```

Wait for certificate status ACTIVE, DNS propagation and HTTPS reachability. Remove conflicting AAAA records unless they route to this LB too. No HTTP forwarding rule is created; customers use HTTPS.

### 4. Deployment settings and reviewed cutover

Set the repository/environment variable used by CD:

```bash
gh variable set GCP_PUBLIC_ORIGIN --env production --body "$PUBLIC_ORIGIN"
```

The deployment identity needs read access to the configured backend service, URL map and NEG for the new preflight (`roles/compute.viewer` contains those reads, but also exposes the edge credential: prefer a custom role limited to the required resources/read methods). The backend runtime service account already has secret access per the supplied diagnostics; do not grant broader database privileges.

Review the existing maintenance/backup gate, then manually dispatch the updated workflow from the reviewed main SHA. It preserves the migration credential reference, API service account, runtime database secret version, Cloud SQL attachment and other existing settings by using update flags. It explicitly sets:

```text
DATABASE_URL       = queue-database-url-sprint3:4
ACCOUNT_RATE_SECRET = queue-account-rate-secret:1
ACCOUNT_RATE_IP_MODE = cloud-run-lb
WEB_ORIGIN          = https://your-application-hostname
COOKIE_SECURE       = true
NODE_ENV            = production
TZ                  = UTC
```

The frontend's existing BACKEND_HOST must remain the actual API run.app hostname; the load balancer handles registration separately. Do not change it to the application hostname (that would recurse). Keep both services' existing public invocation/ingress settings. Existing direct backend URLs still work for the other routes and still require their normal authentication and Origin checks.

Remove old API revision tags during cutover (the updated workflow clears API tags while routing 100% to the reviewed revision). Otherwise a tagged diagnostic revision running `direct` mode could bypass the new limiter. Inventory other publicly reachable legacy services/domain mappings and prevent old registration writers under the existing release gate. Never claim the latest revision secures an independently reachable old deployment.

If deploying manually instead of CD, use the same reviewed images and existing migration procedure, then:

```bash
# API_IMAGE and WEB_IMAGE must identify your reviewed release images.
: "${API_IMAGE:?Set reviewed API image}"
: "${WEB_IMAGE:?Set reviewed frontend image}"
gcloud run services update restaurant-api --region="$REGION" --image="$API_IMAGE" \
  --service-account="restaurant-api-sprint3@${PROJECT_ID}.iam.gserviceaccount.com" \
  --update-secrets='DATABASE_URL=queue-database-url-sprint3:4,ACCOUNT_RATE_SECRET=queue-account-rate-secret:1' \
  --update-env-vars="ACCOUNT_RATE_IP_MODE=cloud-run-lb,WEB_ORIGIN=${PUBLIC_ORIGIN},COOKIE_SECURE=true,NODE_ENV=production,TZ=UTC"
gcloud run services update restaurant-web --region="$REGION" --image="$WEB_IMAGE"
gcloud run services update-traffic restaurant-api --region="$REGION" --to-latest --clear-tags
gcloud run services update-traffic restaurant-web --region="$REGION" --to-latest
```

### 5. Hosted acceptance (still required; no automatic production data changes)

Record the deployed SHA/revisions, configured origin, secret reference (not value), certificate state and source networks. Do not print tokens or raw client addresses. Do not reset buckets. Use a normal fixed window; wait for the next window if a source is already exhausted.

- POST `{}` with the correct Origin through the public HTTPS domain: first five attempts per observed public IP return 422; sixth returns 429 with Retry-After. This consumes normal quota but creates no Customer.
- Repeat from WiFi and a mobile hotspot with different public egress addresses. Each gets an independent budget. Repeat from the same source against different instances: it retains one budget.
- Add forged XFF, X-Real-IP, X-Queue-Client-IP and a fake X-Queue-Ingress-Token through the LB. The LB overwrites the two edge headers; forged values cannot obtain new budgets.
- POST directly to API run.app with correct Origin and forged headers: 503, no bucket/account writes for rejected identity. Do **not** use the real edge token in public test requests.
- POST via frontend run.app with forged headers: 503, because Nginx strips them. Do not put the token in browser JavaScript to make the old URL work.
- Perform one controlled Customer signup/login and existing operator/profile/queue smoke journey under the application domain. Record and clean only the explicitly created synthetic UAT account through normal application controls if appropriate.
- Existing rate buckets from diagnostic `direct` mode may remain until normal bounded retention cleanup. Do not delete or reinterpret them. Subsequent normal traffic uses normalized real-IP HMAC keys.

The workflow smoke performs one empty-payload request and accepts 422 or an already exhausted 429, never retries the POST, and never creates an account. It is an availability check, not proof of network independence or complete UAT. Configuration preflight validates wiring and presence of a formatted credential, not that its value matches secret version 1; a mismatch fails the runtime smoke closed. Hosted multi-network acceptance is not claimed by local tests.

## Local verification

Local checks executed on 13 December 2026 (Asia/Bangkok), on the uncommitted implementation working tree:

| Check | Actual result |
| --- | --- |
| `npm --prefix server run test:api -- sprint3-registration-rate-limit` | All 28 API files selected by the runner passed: 299 tests, including all 19 limiter cases (12 retained and 7 added). Isolated local PostgreSQL database removed afterward. |
| `npm --prefix server run test:unit` | 35 passed across 6 files. |
| `python3 -B -m unittest discover -s scripts/tests -p 'test_registration_edge.py'` | 7 passed. |
| `npm --prefix server run typecheck` | Passed. |
| `npm --prefix server run build` | Passed. |
| Workflow YAML parsing and `git diff --check` | Passed. |
| Current Nginx template in temporary local containers | Syntax and verified TLS upstream passed; forged edge headers stripped for registration, login and health while Origin was preserved. Used existing local `cpe334-issue21-cloudrun-client:verified`; no image pull, external port or GCP access. Containers/network removed. |

No hosted deployment, production mutations, independent UAT or cloud resource provisioning was performed. API regressions model the documented edge replacement boundary; they do not contact GCP or prove live DNS, TLS, IAM or forwarding behavior. Existing direct/proxy, clock, expiry, HMAC/privacy and database-failure tests remain in the same suite. No production commands above were executed, no production rows/buckets were changed, and no migration was added.
