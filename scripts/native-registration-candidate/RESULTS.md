# Native registration correction — actual results, 13 December 2026

Base main: `0a473ac93074ec8db8db53a83014064e617571f2`; implementation was tested as an **uncommitted working tree**. Candidate run: `39b42c59`, project `cpe334-final-project-theme9`, region `asia-southeast1`. [Source hashes/image manifest](../../artifacts/evidence/native-registration-candidate/manifest.json) identifies the tested code; do not attribute this result to the unchanged base SHA alone.

## Local verification

| Actual check | Result |
| --- | --- |
| Full API suite, real isolated PostgreSQL | **329 passed**, 29 files |
| Focused security run | **48 passed**, 281 intentionally skipped |
| Server unit suite | **35 passed**, 6 files |
| Frontend UI suite | **162 passed**, 22 files |
| Private proxy helper, Node tests | **6 passed** |
| Playwright browser workflows | **49 passed** |
| Migration/integrity suite | **8 passed**, 2 files |
| Preserved legacy edge deployment guards | **7 passed** |
| Server typecheck/build; frontend typecheck/Vite build | Passed |
| Backend and Cloud Run frontend Docker builds, linux/amd64 | Passed |
| Both workflow YAML files parsed; git diff whitespace check | Passed |

The first browser invocation stopped because an existing local app occupied port 3000. The successful rerun used `E2E_API_PORT=3301 E2E_WEB_PORT=5301`; the existing app was not killed/reused. Browser tests regenerated tracked historical screenshots; those incidental outputs were restored to their original bytes, preserving the prior evidence. An empty-body edge case and payload-size compatibility were covered before final testing.

Commands executed (outputs summarized above):

```bash
npm --prefix server run test:api
npm --prefix server run test:api -- -t 'native|signed|managed|frontend|token signature|assertion|configuration|Google|IPv6'
npm --prefix server run test:unit
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix server run test:database
npm --prefix client run test:ui
npm --prefix client run build
node --test client/proxy/registration-helper.test.mjs
E2E_API_PORT=3301 E2E_WEB_PORT=5301 npm --prefix client run test:e2e
python3 -B -m unittest discover -s scripts/tests -p 'test_registration_edge.py'
```

## Public hosted candidate

Both isolated services were public (`allUsers` invocation), with separate temporary service accounts, independent HMAC secret and a separate PostgreSQL 16 Cloud SQL instance/database. No production secret payload, DB or traffic was used. The helper obtained actual metadata tokens with dynamic request-bound audiences, and the API validated Google's real signatures/claims. Three real synthetic accounts were created and logged in successfully, with profile access verified.

| Public checks | Passed | Failed |
| --- | ---: | ---: |
| Initial WiFi matrix | 98 | 0 |
| Mobile hotspot matrix | 98 | 0 |
| Same-window WiFi repeat | 98 | 0 |
| Explicit IPv6 registration, WiFi + hotspot | 16 | 0 |
| Explicit IPv4 registration, WiFi | 8 | 0 |
| Concurrent hosted instance burst | 36 | 0 |
| **Total counted application checks** | **354** | **0** |

Matrices cover public direct API and frontend-Nginx/helper paths; default hash-style, numbered regional and tagged revision run.app URLs; negotiated HTTP/1.1 and HTTP/2; forged single/multi-prefix and duplicate XFF; malformed/empty client XFF; forged Forwarded/X-Real-IP; forged/partial/duplicate assertion headers; and forged authentication headers at the frontend. Invalid direct assertions returned 503 without a weaker fallback. The frontend overwrote forged assertions and used its verified ingress identity. Five admitted requests included real signup, duplicate detection and invalid fields; all subsequent requests across both paths and aliases returned 429.

WiFi initially completed before the hotspot's quota window. That alone did **not** prove independent budgets. The repeat closed this gap: hotspot's exhausted quota was observed at `2026-12-12T22:00:26Z`, and WiFi then independently admitted five requests and exhausted its budget by `22:04:42Z`, within the same UTC `22:00–22:15` window (13 December 05:00–05:15 Bangkok). No buckets were reset. Explicit IPv4 had a fresh budget while IPv6 was exhausted, then shared its own five admissions across both paths; this is expected for distinct verified public addresses. IPv6 checks on both networks matched their already-exhausted cross-path budgets.

For the separate burst, only the isolated candidates were temporarily set to concurrency one, minimum two and maximum three instances. Request-log projections contained only status/service/revision/instance metadata; no raw IPs, tokens or credentials were retrieved into evidence. Final observations confirmed **three API instances and three frontend instances** in the burst revisions. All 36 concurrent calls returned the application's `RATE_LIMITED` JSON, not an infrastructure-overload 429. [Instance counts](../../artifacts/evidence/native-registration-candidate/instances.json). Local concurrent **valid** signup separately established exactly five successful creations across two application/Prisma instances.

Public evidence:

- [WiFi](../../artifacts/evidence/native-registration-candidate/wifi.json), [hotspot](../../artifacts/evidence/native-registration-candidate/hotspot.json), [same-window repeat](../../artifacts/evidence/native-registration-candidate/wifi-overlap.json).
- [WiFi IPv6](../../artifacts/evidence/native-registration-candidate/wifi-ipv6.json), [hotspot IPv6](../../artifacts/evidence/native-registration-candidate/hotspot-ipv6.json), [WiFi IPv4](../../artifacts/evidence/native-registration-candidate/wifi-ipv4.json), [burst](../../artifacts/evidence/native-registration-candidate/multi-instance-burst.json).

API revision `00002-geb` contained the empty-body/exact-audience compatibility changes. Frontend revision `00002-vep` additionally preserved the existing oversized-payload 413; the same-window WiFi repeat verified this final frontend image. The final burst revisions (`00003-dez`, `00003-coy`) used the same final images with temporary scaling changes only. Initial WiFi/hotspot frontend matrices preceded the payload-size-only refinement. Exact image digests are in the manifest.

## Changed files

- API identity/limiter: `server/src/auth/{auth,registration-rate-limit,native-registration-identity,google-registration-token}.ts`; native API tests; server package/lock and environment example.
- Shared canonical request binding: `shared/cloud-run-registration.mjs` and TypeScript declaration.
- Frontend trust boundary: Nginx template, Cloud Run Dockerfile, `client/proxy/{registration-helper.mjs,registration-helper.test.mjs,start-cloudrun.sh}`.
- Packaging and deployment: root Dockerfile, CI/CD workflows; README; Sprint 3 API, deployment and test documentation.
- Isolated candidate: this directory's setup/probe/burst/cleanup scripts and runbooks; sanitized evidence directory.

The pre-existing managed-ingress diagnostic directory/evidence was preserved. Registration field/password/role logic, account history and existing rate-admission SQL were not modified. No new migrations were added.

## Security limitations and readiness

**Public candidate compatibility: PASS. Production promotion: NOT RECOMMENDED until the managed-ingress provenance assumption is explicitly resolved/accepted through the project's security review.** No production deployment, traffic transfer, commit, push or merge was performed.

Google documents metadata-issued identities, signed audience/issuer/subject verification and managed service ingress. Google does not fully specify the exact XFF suffix/duplicate transformation as a permanent Cloud Run service security contract in the reviewed sources. All selected first-boundary suffixes resisted the tested spoofing matrix, but an observation cannot establish a contractual guarantee against every platform/topology change. Cryptographic frontend assertions authenticate the helper's statement; they do not cryptographically establish how Google generated the original header. If the release standard requires that provider guarantee, obtain Google confirmation or use an explicit trusted ingress. Do not claim that the successful candidate removes this limitation.

NAT/VPN users share a public-IP budget; rotating public IPs can obtain another budget by definition. The exact frontend SA and its deployers/impersonators are trusted. Metadata/JWKS availability and added token latency are dependencies; failures close registration. Only the configured browser Origin is accepted; transport alias verification does not widen that allowlist. No new permanent infrastructure is required by the native mechanism. See [the production/rollback runbook](../../docs/sprint-3/registration-cloud-run.md) and [reproducible candidate commands](README.md).


## Cleanup

The exact temporary services, migration job, separate Cloud SQL instance, three secrets, two service accounts, temporary Cloud SQL Client IAM membership, candidate tags and four candidate-exclusive image digests were removed. No production resource was deleted. [Independent absence verification](../../artifacts/evidence/native-registration-candidate/cleanup-verification.json) records checks separately from delete-command success. Cloud logs/audit history retain their normal project retention; no temporary shared Logging exclusion was created for this candidate. The SQL instance no longer incurs running-instance charges. Local sanitized evidence and scripts remain for review.
