# Native Cloud Run registration correction

## Scope and release gate

The production URLs, Cloud SQL instance, registration business rules and existing Manager/customer data are preserved. No load balancer, DNS records or custom domain is required. PR #92's LB mode and its regression tests remain available for explicitly configured legacy deployments, but production CD no longer requires LB resources. Local `direct` and explicitly trusted `proxy` modes are unchanged.

**The managed-ingress XFF transformation is an explicit runtime assumption, not a fully documented Google security guarantee.** The earlier private diagnostic measured 246 successful observations on three networks. A public isolated candidate must also pass the tests below. Do not promote if its assumptions cannot be accepted or verified. A passing candidate demonstrates observed compatibility, not a permanent platform guarantee.

## Architecture and trust boundaries

```text
Direct public API → API's managed ingress → final appended XFF address → quota
Public web → web's managed ingress → Nginx → loopback registration helper
  → request-bound Google-signed frontend assertion → public API → verified identity → same quota
```

At each *first* managed ingress, `cloud-run-native` selects only the final normalized XFF entry observed to be appended by that boundary. Client-written prefixes, Forwarded and X-Real-IP are not identity sources. API socket addresses and a universal hop count are never used. Generic Express `trust proxy` remains disabled. This applies only to the tested external run.app topology; do not silently add CDN, domain mapping, VPC/internal invocation, other proxies or alternate ingress arrangements.

The API accepts a frontend identity only with all three reserved headers. A partial, duplicated, malformed or invalid assertion fails 503 without direct-IP fallback. Legacy LB identity headers also trigger this rejection. Direct calls with no reserved assertion headers use the API's first managed boundary. A forged header can cause rejection of the attacker's request; it cannot select another budget.

Nginx sends registration requests exclusively to a Node helper bound to `127.0.0.1:9081`. Its route matches Express's case-insensitive path and optional trailing slash and has no generic proxy fallback. Incoming assertion/authentication headers are removed by an allowlist. The helper reads the web ingress suffix, canonicalizes the address, generates a nonce and timestamp, and hashes a canonical representation of version, IP, issuance time, nonce, HTTP method, raw request target and SHA256 body digest. Compressed bodies are bounded and decompressed before signing and forwarding.

The helper asks the fixed Google metadata endpoint for a token whose audience is:

`<configured API origin>/__queue_registration_assertion/v1/<binding SHA256>`

Google signs that exact audience. This is a request binding, not a reusable bearer token plus an unauthenticated IP header. Every request has a new nonce/audience and obtains a fresh token; tokens are never used as HMAC keys. There is no frontend signing secret and no additional paid identity service. Backend JWKS fetching is restricted to Google's fixed HTTPS endpoint; keys are cached, and lookup/metadata failures fail closed. The app verifies RS256 signature, Google issuer, exact dynamic audience, expiration, issued-at recency and exact numeric frontend service-account subject. Assertion age is at most 60 seconds with five seconds future skew; JWT age at most 90 seconds with five seconds tolerance. Tokens are sent in a custom header so Cloud Run's public IAM layer does not attempt to validate the request-specific audience as a service invocation audience.

An admitted assertion nonce is reserved atomically in the existing rate-bucket table using a separate HMAC scope and its signed issuance window. Replays across instances/windows cannot cause another account write. Replay rejection can consume an attempt, as it is a physical request; no weaker fallback occurs. At most five markers per IP/window are admitted. Existing bounded retention cleanup removes them. No new migration is needed.

Both paths feed the **unchanged PostgreSQL admission SQL**, HMAC-SHA256 `registration` scope, five attempts per fixed fifteen-minute UTC window and database-selected clock. No raw IP, token or nonce is stored. Invalid fields and duplicates continue to consume attempts; over-quota requests return 429/Retry-After. Invalid provenance/configuration/database failure returns safe 503 before hashing/account writes. Field validation, Argon2id, role assignment, duplicate handling and no-auto-login are unchanged.

## Required runtime settings

| Setting | API | Frontend |
| --- | --- | --- |
| Runtime SA | `restaurant-api-sprint3@cpe334-final-project-theme9.iam.gserviceaccount.com` | `restaurant-queue-web@cpe334-final-project-theme9.iam.gserviceaccount.com` |
| `ACCOUNT_RATE_IP_MODE` | `cloud-run-native` | unnecessary |
| `ACCOUNT_RATE_SECRET` | Secret `queue-account-rate-secret:1` | never present |
| `DATABASE_URL` | Secret `queue-database-url-sprint3:4` | never present |
| `REGISTRATION_MANAGED_INGRESS` | `run-app-v1` | `run-app-v1` |
| `REGISTRATION_API_AUDIENCE` | fixed API run.app origin | exact same value |
| `REGISTRATION_FRONTEND_SUBJECT` | frontend SA numeric `uniqueId` | unnecessary |
| `REGISTRATION_PROXY_MODE` | unnecessary | `cloud-run-native` |
| `BACKEND_HOST` | unnecessary | API run.app hostname |
| `WEB_ORIGIN` | `https://restaurant-web-608461234576.asia-southeast1.run.app` | forwarded unchanged |

API also retains `COOKIE_SECURE=true,NODE_ENV=production,TZ=UTC`, existing Cloud SQL attachment, session settings and all unrelated environment variables/secrets. Frontend identity should be dedicated: anyone able to run code under or impersonate that SA can attest an IP. Restrict Service Account Token Creator, `actAs`, frontend code deployment and workload modification permissions. Reusing this SA in untrusted workloads invalidates the boundary. The frontend needs neither rate-secret access nor a new service-account key. Per-request metadata retrieval adds latency and ordinary Cloud Run compute usage; no new permanent service is provisioned. Normal end-user authentication remains the existing session-cookie mechanism.

## Verification and candidate deployment

Exact isolated setup, public probes and cleanup: [candidate runbook](../../scripts/native-registration-candidate/README.md). Use independent temporary SQL credentials and random limiter keys, never production database secrets. Temporary Cloud SQL incurs charges until deletion. Existing production traffic/buckets must not be changed for tests.

Required local checks: full API suite (including direct/proxy/LB regressions, native JWT cryptography, tampering, replay, IPv6 and concurrent admission), server unit/type/build, frontend UI/type/build, helper tests, migration/integrity suite, browser workflows and both Cloud Run Docker builds. Test Google key lookup failure and database failure. Hosted checks cover public IAM behavior, default/numbered/tagged aliases, protocols, spoofed headers, two networks, identity consistency and a successful signup/login/profile. Record unavailable IPv6 separately. Local two-app/two-DB-client concurrency proves shared PostgreSQL admission; do not claim it proves two actual hosted instances.

## Production deployment (manual approval only)

1. Review candidate evidence and trust limitations; commit, PR, merge and run CI only when authorized. Record reviewed SHA and image digests. Archive existing service/revision/configuration descriptions in protected storage; they can contain secrets or credentials. Confirm a recoverable backup and the existing old-writer exclusion maintenance runbook. Preserve existing Manager records; do not run seed or Manager provisioning as part of this correction.
2. Verify frontend identity and API canonical origin:

```bash
PROJECT=cpe334-final-project-theme9
REGION=asia-southeast1
WEB_SA=restaurant-queue-web@$PROJECT.iam.gserviceaccount.com
gcloud run services describe restaurant-web --project="$PROJECT" --region="$REGION" \
  --format='value(spec.template.spec.serviceAccountName)'
gcloud iam service-accounts describe "$WEB_SA" --project="$PROJECT" --format='value(uniqueId)'
gcloud run services describe restaurant-api --project="$PROJECT" --region="$REGION" --format='value(status.url)'
```

3. Run the reviewed `Reviewed Production CD` workflow from main with the reviewed SHA, backup reference and explicit old-writer exclusion confirmation. It verifies the existing exact web SA and its subject, builds/pushes both images, preserves migration identity `restaurant-migrate-sprint2` and secret `queue-database-url-sprint2-migrate:1`, executes the existing migration job, prepares both revisions without traffic, updates the settings above and explicitly promotes the frontend first and clears old frontend tags, then promotes the API and clears old API tags under maintenance. Old generic frontend proxies must not remain callable: they would appear to the new API as an ordinary client at a shared egress address. Traffic ordering alone does not drain in-flight requests; the reviewed exclusion gate must actually cover them. No new migrations exist in this change. Both services remain public. No secret payload is printed by the workflow.

```bash
REVIEWED_SHA=<approved-main-sha>
BACKUP_REFERENCE=<verified-recoverable-backup-reference>
gh workflow run deploy.yml --ref main \
  -f candidate_sha="$REVIEWED_SHA" -f backup_reference="$BACKUP_REFERENCE" \
  -f old_writers_excluded=true
```

4. Verify both recorded ready revisions/images and configured origin. A single empty frontend registration smoke must return 422 or 429; it consumes an ordinary attempt and must not be automatically retried. Verify direct API/native identity with an approved acceptance plan. Record the deployed SHA separately from later documentation commits. Never reset buckets to obtain a green smoke test.

## Rollback

Keep production under the same maintenance controls. Restore a **compatible pair** of reviewed API/web revisions and their matching identity configuration. Do not simply route to an old `direct` or LB-configured API while leaving the native frontend live. The pre-correction deployment was registration-defective; restoring it may intentionally leave signup unavailable. If no known-good compatible pair exists, disable registration/fail closed and fix forward while keeping other workflows operational. Do not undo database migrations or reset buckets.

```bash
API_ROLLBACK_REVISION=<reviewed-compatible-api-revision>
WEB_ROLLBACK_REVISION=<reviewed-compatible-web-revision>
gcloud run services update-traffic restaurant-api --project="$PROJECT" --region="$REGION" \
  --to-revisions="$API_ROLLBACK_REVISION=100" --clear-tags
gcloud run services update-traffic restaurant-web --project="$PROJECT" --region="$REGION" \
  --to-revisions="$WEB_ROLLBACK_REVISION=100" --clear-tags
```

Revision configurations are immutable; verify their original audience/SA pairing before selecting them. Existing database data and HMAC secret versions must remain intact.

## Official guarantees versus observations

- Google documents [Cloud Run metadata identity acquisition](https://docs.cloud.google.com/run/docs/securing/service-identity#fetching_identity_and_access_tokens_using_the_metadata_server), [service-to-service tokens](https://docs.cloud.google.com/run/docs/authenticating/service-to-service), and [signed token audience/claim verification](https://docs.cloud.google.com/compute/docs/instances/verifying-instance-identity). Exact request binding in the audience is application design; verify metadata support on the hosted candidate.
- Google documents [runtime ingress and header restrictions](https://docs.cloud.google.com/run/docs/container-contract) and [default service URLs](https://docs.cloud.google.com/run/docs/triggering/https-request). These do **not** fully guarantee every XFF suffix/duplicate transformation as a permanent Cloud Run security contract.
- [Nginx proxy-header behavior](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header) supports explicit stripping/allowlisting. Application JWT checks cryptographically authenticate the frontend assertion, but do not prove Google's original IP-header provenance.
- Final-appended client selection on these exact run.app paths is supported by runtime evidence. Provider/topology changes can invalidate it without a syntax error. If an explicit contractual IP-provenance guarantee is mandatory, obtain Google confirmation or use an explicit trusted ingress architecture. Do not describe runtime observations as such a guarantee.

Remaining limitations: shared NAT/VPN/proxy public addresses share budgets; IPv6 privacy rotation or changing public networks can create separate budgets by design; external proxies are not the original user. Metadata/key retrieval adds latency and dependency; failure is safe 503. Google IAM/deployment administrators and the frontend SA are trusted. Registration payload size/encoding bounds are enforced before forwarding. No provider confirmation or production promotion is implied by these changes.
