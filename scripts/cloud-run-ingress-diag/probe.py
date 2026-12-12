#!/usr/bin/env python3
"""Authenticated GET-only probes. Results contain keyed fingerprints, never tokens/IPs."""
import argparse
import concurrent.futures
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

CASES = {
    'missing': [],
    'forged-prefix': ['X-Forwarded-For: 192.0.2.10'],
    'forged-chain': ['X-Forwarded-For: 192.0.2.10, 198.51.100.20'],
    'duplicate-xff': ['X-Forwarded-For: 192.0.2.10', 'X-Forwarded-For: 198.51.100.20'],
    'duplicate-mixed-case': ['X-Forwarded-For: 192.0.2.10', 'x-forwarded-for: 2001:db8::10'],
    'empty-xff': ['X-Forwarded-For;'],
    'malformed-prefix': ['X-Forwarded-For: unknown'],
    'malformed-chain': ['X-Forwarded-For: unknown, , 192.0.2.10:1234'],
    'forwarded': ['Forwarded: for=192.0.2.10;proto=http;by=198.51.100.20'],
    'real-ip': ['X-Real-IP: 192.0.2.10'],
    'all-forged': ['X-Forwarded-For: 192.0.2.10', 'Forwarded: for=198.51.100.20',
                   'X-Real-IP: 2001:db8::10', 'X-Diag-Nginx-Peer: 192.0.2.10'],
}


def ensure_sanitized(data, token):
    serialized = json.dumps(data)
    if token in serialized or re.search(r'\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.', serialized):
        raise ValueError('Sensitive response rejected; nothing saved')
    def walk(value):
        if isinstance(value, dict):
            for item in value.values(): walk(item)
        elif isinstance(value, list):
            for item in value: walk(item)
        elif isinstance(value, str):
            try: ipaddress.ip_address(value)
            except ValueError: return
            raise ValueError('Raw address response rejected; nothing saved')
    walk(data)


def summarize(results):
    observations = [r for r in results if r.get('observation')]
    summary = {'observations': len(observations), 'failures': len(results) - len(observations), 'paths': {}}
    for path in ('direct-api', 'frontend-ingress', 'frontend-to-api'):
        rows = [r for r in observations if r['path'] == path]
        candidates = {r['observation'].get('rightmostCandidate', {}).get('fingerprint') for r in rows if r['observation'].get('rightmostCandidate', {}).get('valid')}
        refs = {v['fingerprint'] for r in rows for v in r['observation']['syntheticReferences'].values()}
        summary['paths'][path] = {
            'observations': len(rows), 'distinctRightmostFingerprints': len(candidates),
            'rightmostMatchesForgedSynthetic': bool(candidates & refs),
            'distinctProcesses': len({r['observation']['processFingerprint'] for r in rows}),
            'xffLengths': sorted({len(r['observation']['xff']['entries']) for r in rows}),
            'clientProtocols': sorted({r['negotiatedProtocol'] for r in rows}),
        }
    return summary


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--state', required=True); p.add_argument('--network', required=True)
    p.add_argument('--out', required=True); p.add_argument('--curl', default=shutil.which('curl'))
    p.add_argument('--burst', type=int, default=8)
    p.add_argument('--identity-token-stdin', action='store_true', help='Read an admin token from encrypted non-TTY SSH stdin; never from command arguments')
    p.add_argument('--ip-family', choices=['4', '6', 'auto'], default='4')
    args = p.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,40}', args.network): p.error('Use a short non-sensitive network label')
    state = json.loads(Path(args.state).read_text())
    if state['project'] != 'cpe334-final-project-theme9': p.error('Unexpected diagnostic project')
    for name in ('apiUrl', 'webUrl'):
        if not re.fullmatch(r'https://queue-ipdiag-[a-z0-9.-]+\.run\.app', state[name]):
            # Service-number style URLs and legacy hash-style URLs both match this prefix.
            p.error('State must contain only the isolated diagnostic URLs')
    token = (sys.stdin.readline().strip() if args.identity_token_stdin else subprocess.run(['gcloud', 'auth', 'print-identity-token'], capture_output=True, text=True, check=True).stdout.strip())
    if not token or '\n' in token: raise SystemExit('No usable administrator identity token')
    version = subprocess.run([args.curl, '--version'], capture_output=True, text=True, check=True).stdout
    protocols = ['http1.1'] + (['http2'] if 'HTTP2' in version else [])
    paths = {'direct-api': state['apiUrl'] + '/diag', 'frontend-ingress': state['webUrl'] + '/diag/frontend',
             'frontend-to-api': state['webUrl'] + '/diag/backend'}
    fd, auth_file = tempfile.mkstemp(prefix='queue-ipdiag-auth-')
    os.chmod(auth_file, 0o600)
    with os.fdopen(fd, 'w') as f: f.write('Authorization: Bearer ' + token + '\n')

    def probe(path, case, protocol, headers=(), hold=False, authenticated=True):
        url = paths[path] + ('?holdMs=1000' if hold else '')
        cmd = [args.curl, '--silent', '--show-error', '--connect-timeout', '15', '--max-time', '45',
               '--' + protocol, '--write-out', '\n%{http_code} %{http_version}']
        if args.ip_family != 'auto': cmd += ['--ipv' + args.ip_family]
        if authenticated: cmd += ['--header', '@' + auth_file]
        for header in headers: cmd += ['--header', header]
        cmd += [url]
        response = subprocess.run(cmd, capture_output=True, text=True)
        row = {'path': path, 'case': case, 'requestedProtocol': protocol}
        if response.returncode:
            row['transportError'] = response.returncode
            return row
        body, status = response.stdout.rsplit('\n', 1)
        code, negotiated = status.split()
        row.update({'status': int(code), 'negotiatedProtocol': negotiated})
        if code == '200':
            data = json.loads(body); ensure_sanitized(data, token)
            if data.get('schema') != 1: raise ValueError('Unexpected response schema')
            row['observation'] = data
        return row

    try:
        results = []
        unauthorized = [probe(path, 'unauthenticated', 'http1.1', authenticated=False) for path in paths]
        if any(r.get('status') not in (401, 403) for r in unauthorized):
            raise SystemExit('Diagnostic IAM protection check failed; no authenticated probes run')
        for protocol in protocols:
            for case, headers in CASES.items():
                for path in paths:
                    results.append(probe(path, case, protocol, headers))
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            futures = [pool.submit(probe, path, 'instance-burst', 'http1.1', (), True)
                       for path in ('direct-api', 'frontend-ingress', 'frontend-to-api')
                       for _ in range(max(0, min(args.burst, 16)))]
            results.extend(f.result() for f in futures)
        report = {'runId': state['runId'], 'network': args.network, 'observedAtUnix': int(time.time()),
                  'ipFamily': args.ip_family, 'curlHttp2Available': 'HTTP2' in version, 'unauthenticated': unauthorized,
                  'summary': summarize(results), 'results': results}
        ensure_sanitized(report, token)
        output = Path(args.out)
        with output.open('x') as f: json.dump(report, f, indent=2)
        os.chmod(output, 0o600)
        print(json.dumps({'network': args.network, 'resultFile': str(output), 'summary': report['summary']}, indent=2))
    finally:
        os.unlink(auth_file)


if __name__ == '__main__':
    main()
