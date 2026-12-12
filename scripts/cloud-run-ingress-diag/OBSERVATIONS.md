# Actual managed-ingress observations — 13 December 2026

Project `cpe334-final-project-theme9`, region `asia-southeast1`; baseline main `0a473ac93074ec8db8db53a83014064e617571f2`. Diagnostic run `c1c16da7`, Cloud Build `e1347805-8ee2-49b9-960a-e065569a00b1`. Both services were separate IAM-protected diagnostics; production traffic and database were not modified. The operator identified the initial Mac network as WiFi and explicitly confirmed switching to mobile hotspot. Cloud Shell requests executed on the Cloud Shell VM, not through a Mac HTTP proxy.

## Evidence and outcomes

Sanitized evidence: [manifest](../../artifacts/evidence/managed-ingress-diagnostic/manifest.json), [WiFi](../../artifacts/evidence/managed-ingress-diagnostic/wifi.json), [hotspot](../../artifacts/evidence/managed-ingress-diagnostic/hotspot.json), [Cloud Shell](../../artifacts/evidence/managed-ingress-diagnostic/cloudshell.json), [comparison](../../artifacts/evidence/managed-ingress-diagnostic/analysis.json) and [cleanup verification](../../artifacts/evidence/managed-ingress-diagnostic/cleanup-verification.json).

| Network | Post-setup authenticated observations | Failures | Negotiated client protocols | Distinct client candidate fingerprints within network |
| --- | --- | --- | --- | --- |
| WiFi repeat | 66 (all 11 cases × 3 paths × 2 protocols) | 0 | HTTP/1.1 and HTTP/2 | 1 |
| Mobile hotspot | 90 (66 matrix + 24 burst observations) | 0 | HTTP/1.1 and HTTP/2 | 1 |
| Cloud Shell | 90 (66 matrix + 24 burst observations) | 0 | HTTP/1.1 and HTTP/2 | 1 |

All three network client fingerprints were distinct from each other with the same protected key. Direct API and frontend-ingress candidate fingerprints agreed within each network. Every unauthenticated request in these three runs was rejected (nine checks total). No forged synthetic address became the direct/frontend rightmost candidate. Bursts on hotspot and Cloud Shell observed two distinct processes on each path; candidates remained stable across those processes. These are observed process counts, not an assumption that concurrency automatically proves instance count.

The first setup run is retained separately in [initial-setup.json](../../artifacts/evidence/managed-ingress-diagnostic/initial-setup.json): 59 successful observations and 31 failures (30 proxied 403s and one frontend 502). A repeat after IAM propagation passed the entire matrix without an authentication-code change. This supports transient IAM/startup timing as the cause, not an IP-security finding. The prepared web startup script now waits for its private helper before advertising Nginx readiness. That readiness improvement was prepared after the measured image build; the measured build/digests in the manifest identify the original deployed diagnostic. These setup failures are not silently counted as passing observations.

The initial Cloud Shell credentials could not mint an ID token. A short-lived administrator ID token was subsequently passed through encrypted non-TTY SSH stdin. It was not put in command arguments, results or copied state. The remote probe removed its private curl authentication file; its sanitized results were retrieved and the remote working directory removed. The Mac's network change left a local SSH tunnel waiting after the remote probe completed; only that diagnostic's leftover local processes were terminated during cleanup.

## Observed forwarding behavior

For all completed matrix cases, the structure was consistent with:

```text
Direct API container:
  [client-supplied XFF prefix ...], observed client

Frontend at Nginx managed ingress:
  [client-supplied XFF prefix ...], observed client

Backend after Nginx and second managed ingress:
  [client-supplied XFF prefix ...], observed client,
  frontend container-facing peer, frontend egress
```

The selected direct/frontend client fingerprint was stable across forged single/multiple prefixes, duplicate and mixed-case XFF header lines, empty XFF, malformed prefix entries, forged Forwarded and X-Real-IP, and combined spoofing. Missing/empty/malformed client-provided XFF still reached the observers with a valid appended candidate. No statement is made that the client can remove the trusted platform suffix; local tests cover the absence/invalidity representation separately.

The backend socket-peer fingerprint was identical across all three networks, directly reproducing why socket-based `direct` mode combined their identities.

The proxied backend's rightmost fingerprint was **not the customer**. It varied across frontend egress: two values in the WiFi repeat and three each on hotspot and Cloud Shell. The client matched the third-from-right position in this tested chain, while the second-from-right matched the frontend container-facing peer. This is an observation, **not** a universal three-hop contract.

A universal three-hop parser would be spoofable on the direct API path: the forged-chain case places a client-chosen synthetic value in that position. The analyzer reports this on all three networks. A backend one-hop parser would instead rate-limit frontend egress and could combine customers or split one customer's budget as egress changes.

HTTP/2 was confirmed using curl's negotiated protocol, not inferred from a command flag. Containers observed the translated HTTP transport; upstream Nginx-to-API remained HTTP/1.1 as in the existing template. The probe used the hash-style `status.url` run.app aliases returned by Cloud Run; numbered regional run.app aliases were not separately exercised and must be included in candidate acceptance if used as the public entry point. No IPv6-network run was performed; equivalent IPv6 and IPv4-mapped normalization was covered only by local unit checks.

## Documented versus observed

Google documents managed GFE/HTTP-proxy ingress, TLS termination, private IAM invocation and metadata-issued service identity tokens. Nginx documents that `$proxy_add_x_forwarded_for` retains the input and appends its socket peer. Google's maintained example uses one trusted proxy. See the [official sources](README.md#official-references-and-evidence-boundaries).

The reviewed Cloud Run runtime contract does not fully specify every XFF append/normalization/duplicate-header behavior as a permanent security contract. This experiment establishes the behavior of these deployed diagnostic revisions on these paths/networks. It does not create a cryptographic assertion that a particular XFF entry was added by Google, nor guarantee future platform behavior or untested CDN, VPC, domain-mapping, tagged-revision or ingress paths. A syntax check alone cannot detect every future change in provenance.

## Feasibility verdict

**GO for an isolated no-load-balancer candidate; not a production-release approval.** The observations support retaining the existing run.app URLs without an external load balancer or custom domain, subject to an explicit managed-ingress trust assumption and authenticated frontend provenance:

1. Direct API requests resolve only the measured trusted ingress suffix, never the client-written prefix or an arbitrary frontend marker.
2. Frontend requests resolve at the first managed boundary, then pass the normalized address in an overwritten, authenticated frontend assertion. The diagnostic demonstrated private metadata-token acquisition and frontend-to-backend IAM invocation; it did not implement a registration identity assertion or rate limiter.
3. The backend distinguishes those paths using verified frontend service identity (or an equivalently protected cryptographic assertion), not hop count, Origin, a public marker or guessed egress IPs.
4. Both paths normalize to the same existing PostgreSQL/HMAC subject and share five total attempts per fifteen-minute window across paths/instances.
5. Missing or unverifiable input/configuration fails closed. Do not fall back to a shared socket identity. Keep explicit mode/deployment guards and rerun spoofing tests after topology/runtime changes.

Production still requires the candidate's public-ingress/app-authentication configuration, default and tagged URL coverage, missing/invalid assertion tests, shared cross-path quota tests and unchanged registration/authentication/authorization regressions. The current diagnostic used private IAM invocation as requested; public unauthenticated application ingress is not falsely described as having been tested here. If acceptance requires an explicit Google contractual guarantee for the exact header transformation, obtain provider confirmation or use a more explicit trusted edge boundary. Observations alone do not close that documentation gap.

## Cleanup and tests

- Five local diagnostic tests passed (normalization, redaction, duplicate/malformed observations, consistent fingerprints and configuration/private-helper controls).
- Cloud Build successfully built both images. HTTP/1.1/2 network matrix and per-process comparisons are recorded above.
- Both diagnostic services, accounts, independent fingerprint key, images, exact build source upload and approved diagnostic-only Logging exclusion were removed. The Cloud Shell temporary files and leftover local diagnostic tunnel were removed. No permanent service, domain, LB or VPC connector remains. Normal Cloud Build/audit history follows project retention.
- Production `restaurant-web` and `restaurant-api` traffic matched their pre-diagnostic snapshots after cleanup. The final registration implementation and existing application files were not changed, committed, pushed or deployed.
