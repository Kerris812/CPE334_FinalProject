# Isolated managed-ingress diagnostic

This is a database-free diagnostic, **not** the final registration correction. Baseline: `0a473ac93074ec8db8db53a83014064e617571f2`. It does not update `restaurant-web`, `restaurant-api`, their traffic, secrets or database. It creates no load balancer, domain, VPC connector or permanent application service.

## What is deployed

- Two uniquely named Cloud Run services (`queue-ipdiag-api-<run>`, `queue-ipdiag-web-<run>`), minimum instances zero, maximum two, concurrency one.
- Dedicated service accounts. The web account can invoke only the diagnostic API and access the diagnostic fingerprint secret. Neither account receives database/Cloud SQL privileges.
- One independent temporary 32-byte HMAC key in Secret Manager, version 1, shared by the two observers. The production rate-limiter secret is never read or reused.
- IAM invocation restricted to the administrator; the diagnostic backend also allows the diagnostic web service account so the proxied path can function. No `allUsers` or `allAuthenticatedUsers` grants.
- Two images in the existing Artifact Registry repository and one Cloud Build source upload. Cleanup removes them, the accounts, secret and services.
- With explicit administrator approval, a temporary `_Default` Logging sink exclusion matching only these two diagnostic service names and their request logs. Other filters/exclusions/destinations are preserved. Cleanup removes only this exclusion.

There is no database client/dependency, DATABASE_URL, production credential or registration endpoint in either image. Nginx forwards the same XFF chain as the existing architecture. A private loopback helper obtains an ID token from the metadata server and supplies it through an internal Nginx auth subrequest; the token never appears in public responses or results.

```text
Administrator --> backend run.app --> Node observer (/diag)
Administrator --> frontend run.app --> Nginx --> private observer (/diag/frontend)
Administrator --> frontend run.app --> Nginx --> backend run.app --> Node observer (/diag/backend)
```

The frontend observer copies Nginx's managed-ingress variables into its loopback helper. Its `observerLineCount` is the count at that helper, not the original number of wire-level header lines before Cloud Run/Nginx normalization. The backend observer counts the raw header lines actually received by Node. Client-facing HTTP negotiation is recorded by curl; container HTTP version is separate because Cloud Run terminates TLS and can translate HTTP/2.

## Privacy and trust

Only a whitelist of forwarding fields is inspected. Addresses and malformed values are replaced with keyed fingerprints; full raw forwarding fields also have protected fingerprints. Tokens, credentials, cookies and raw IPs are not returned or application-logged. Temporary curl authentication files are mode 0600 and removed. Node reports no request objects or exception details. The diagnostic key never enters a build context, command argument, result or image.

Fingerprints are pseudonymous and comparable only within this run, not anonymous public evidence. Keep results/state restricted. The default request-log exclusion avoids writing these services' automatic raw-IP request logs to `_Default`; organizational/other sinks and mandatory Google audit metadata have separate policies and IAM and must not be claimed to be erased. Never publish platform logs or tokens.

An observed rightmost address is explicitly named `rightmostCandidate`; it is **not** trusted or used to authorize a request by this diagnostic. No bucket is consumed. Administrator IAM and frontend-to-backend IAM are the only authorization controls here.

## Exact deployment commands

Requirements: Bash, Python 3, Node 22+ for local tests, current gcloud, existing project build/deployment permissions and Artifact Registry repository. Start from the project root. Temporary Cloud Run, build, secret and image usage can incur small charges; minimum instances are zero. No fixed-price load balancer is created.

```bash
node --test scripts/cloud-run-ingress-diag/diagnostic.test.mjs
bash scripts/cloud-run-ingress-diag/deploy.sh /tmp/cpe334-managed-ingress-state.json
```

The deployment script uses only its newly generated names and records baseline production traffic before/after. It builds remotely using the diagnostic directory alone, stores only non-secret resource identifiers in the state file, and never downloads production secrets. Keep the state file until cleanup. Use a different state filename for a new run. Do not delete state after a partial failure.

If a build/accounts/key setup succeeded but service launch failed, inspect the error and resume only the isolated launch stage:

```bash
bash scripts/cloud-run-ingress-diag/launch.sh /tmp/cpe334-managed-ingress-state.json
```

The logging exclusion changes a shared project sink even though its filter matches only new diagnostic services. Obtain explicit approval for that change. Do not rerun `launch.sh` after a successful launch merely to collect more results; use the probe command instead.

## Exact test commands

WiFi:

```bash
python3 scripts/cloud-run-ingress-diag/probe.py \
  --state /tmp/cpe334-managed-ingress-state.json \
  --network wifi --out /tmp/cpe334-ipdiag-wifi.json
```

After switching the same Mac to a mobile hotspot:

```bash
python3 scripts/cloud-run-ingress-diag/probe.py \
  --state /tmp/cpe334-managed-ingress-state.json \
  --network hotspot --out /tmp/cpe334-ipdiag-hotspot.json
```

The default `--ip-family 4` holds address family constant across endpoints. Optionally repeat with `--ip-family 6` on IPv6-capable networks and a different output filename. IPv4 and IPv6 egress addresses legitimately have different identities. Files are created exclusively: choose a new output filename for a repeat.

Cloud Shell (copy only the probe and non-secret state):

```bash
# Set a unique working directory; use the runId recorded in state.
RUN_ID="$(python3 -c 'import json; print(json.load(open("/tmp/cpe334-managed-ingress-state.json"))["runId"])')"
gcloud cloud-shell ssh --authorize-session \
  --command="mkdir -p /tmp/queue-ipdiag-${RUN_ID}"
gcloud cloud-shell scp localhost:scripts/cloud-run-ingress-diag/probe.py \
  "cloudshell:/tmp/queue-ipdiag-${RUN_ID}/probe.py"
gcloud cloud-shell scp localhost:/tmp/cpe334-managed-ingress-state.json \
  "cloudshell:/tmp/queue-ipdiag-${RUN_ID}/state.json"
gcloud cloud-shell ssh --authorize-session --command="python3 /tmp/queue-ipdiag-${RUN_ID}/probe.py --state /tmp/queue-ipdiag-${RUN_ID}/state.json --network cloudshell --out /tmp/queue-ipdiag-${RUN_ID}/results.json"
```

If Cloud Shell reports that its current credentials cannot mint identity tokens, use this protected fallback from the authenticated Mac. It sends a short-lived administrator token only through encrypted SSH stdin, disables terminal echo and does not put the token in arguments, logs or copied files:

```bash
python3 - <<'PY'
import json, subprocess
state=json.load(open('/tmp/cpe334-managed-ingress-state.json'))
r=state['runId']
token=subprocess.run(['gcloud','auth','print-identity-token'],capture_output=True,text=True,check=True).stdout.strip()
cmd=['gcloud','cloud-shell','ssh','--quiet','--ssh-flag=-T',
     '--command='+f'python3 /tmp/queue-ipdiag-{r}/probe.py --state /tmp/queue-ipdiag-{r}/state.json --network cloudshell --out /tmp/queue-ipdiag-{r}/results.json --identity-token-stdin']
result=subprocess.run(cmd,input=token+'\n',text=True)
raise SystemExit(result.returncode)
PY
```

Retrieve and compare only the sanitized result:

```bash
gcloud cloud-shell scp "cloudshell:/tmp/queue-ipdiag-${RUN_ID}/results.json" \
  localhost:/tmp/cpe334-ipdiag-cloudshell.json
python3 scripts/cloud-run-ingress-diag/analyze.py \
  /tmp/cpe334-ipdiag-wifi.json /tmp/cpe334-ipdiag-hotspot.json /tmp/cpe334-ipdiag-cloudshell.json
```

The probe first verifies unauthenticated requests are rejected. It then tests 11 cases against all three paths under both HTTP/1.1 and HTTP/2, if curl supports HTTP/2, plus bounded concurrent requests to encourage multiple instances. Cases include absent/empty XFF, forged prefixes/chains, duplicate and mixed-case header lines, malformed entries, Forwarded, X-Real-IP and combined spoofing. It records the actually negotiated protocol. HTTP/2 unsupported or downgraded is not an HTTP/2 pass. Cloud Run scale-out is not guaranteed; check distinct process counts rather than assuming a burst used two instances.

A request with missing/malformed client-supplied forwarding information may still arrive with a valid platform-appended suffix. A truly missing/malformed trusted suffix is covered by local observer tests; the diagnostic does not pretend the client can delete Google-added data. No final rate-limit policy is implemented here.

## Required interpretation

1. Verify each network's direct/backend and frontend-ingress candidates are stable across spoofing cases and protocols, not equal to synthetic forged references, and agree for that network/address family.
2. Verify different public network egress addresses produce distinct candidates using the same key. NAT/VPN sharing is expected to share an IP budget.
3. Inspect the proxied suffix. Its rightmost address normally describes frontend egress, not the original customer. Egress may vary even within one frontend service.
4. A fixed global hop count is unsafe: a direct caller can forge enough prefix entries to occupy the position selected for the longer Nginx path. The analyzer demonstrates that possibility without trusting it.
5. Multiple process fingerprints establish only the processes observed during this run; repeat after cold starts/revisions/region/runtime changes before relying on a platform-specific resolver.
6. These authenticated service observations support an implementation proposal, not a formal Google guarantee or proof of untested ingress paths. Preserve fail-closed behavior and authenticate any frontend-provided client assertion. Do not implement the final correction from a single happy-path trace.

## Exact cleanup commands

Retrieve results first. Remove only this run's Cloud Shell temporary files:

```bash
gcloud cloud-shell ssh --command="rm -f /tmp/queue-ipdiag-${RUN_ID}/probe.py /tmp/queue-ipdiag-${RUN_ID}/state.json /tmp/queue-ipdiag-${RUN_ID}/results.json; rmdir /tmp/queue-ipdiag-${RUN_ID}"
bash scripts/cloud-run-ingress-diag/cleanup.sh /tmp/cpe334-managed-ingress-state.json
```

Cleanup reconstructs exact diagnostic resource names from a validated run ID, deletes both services/accounts, the independent secret, only its logging exclusion, image digests and the exact source upload object. It does not delete a shared bucket/repository or change production services. Cloud Build/audit records remain under normal project retention. Keep sanitized local results/state for reporting, or delete those local files after archiving the required evidence.

## Official references and evidence boundaries

- [Cloud Run security architecture](https://docs.cloud.google.com/run/docs/securing/security): documents managed GFE/HTTP-proxy ingress to run.app.
- [Container contract](https://docs.cloud.google.com/run/docs/container-contract): documents TLS termination/container transport; it does not comprehensively specify XFF suffix/duplicate-header handling.
- [Google-maintained Cloud Run sample change](https://github.com/GoogleCloudPlatform/nodejs-docs-samples/pull/3586/files): demonstrates a one-proxy Express configuration, not a complete security contract for our longer path.
- [Service-to-service authentication](https://docs.cloud.google.com/run/docs/authenticating/service-to-service): metadata-issued ID token and X-Serverless-Authorization behavior.
- [Developer authentication](https://docs.cloud.google.com/run/docs/authenticating/developers): private administrator access with IAM.
- [Nginx forwarding variable](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#var_proxy_add_x_forwarded_for): preserves incoming XFF and appends the socket peer.
- [Logging exclusions](https://docs.cloud.google.com/sdk/gcloud/reference/logging/sinks/update): diagnostic-only exclusion and named removal without replacing existing filters.

Actual network observations are recorded separately. Do not describe runtime observations as a documented universal IP/hop guarantee.
