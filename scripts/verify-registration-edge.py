#!/usr/bin/env python3
"""Read-only deployment gate. Never print backend custom-header credentials."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit


def verify(backend, url_map, neg, origin):
    parsed = urlsplit(origin)
    assert (parsed.scheme == 'https' and parsed.hostname and not parsed.username
            and not parsed.password and parsed.port in (None, 443)
            and not parsed.path and not parsed.query and not parsed.fragment
            and re.fullmatch(r'[a-z0-9][a-z0-9.-]*[a-z0-9]', parsed.hostname)
            and origin == 'https://' + parsed.hostname), 'Use a canonical HTTPS origin without a trailing slash'
    assert backend['name'] == 'queue-registration-edge'
    assert backend['loadBalancingScheme'] == 'EXTERNAL_MANAGED'
    assert not backend.get('enableCDN') and not backend.get('iap', {}).get('enabled')
    headers = {}
    for header in backend.get('customRequestHeaders', []):
        name, value = header.split(':', 1)
        assert name.lower() not in headers, 'Duplicate edge header'
        headers[name.lower()] = value.strip()
    assert headers.get('x-queue-client-ip') == '{client_ip_address}', 'Missing edge-observed client address'
    assert re.fullmatch(r'[0-9a-f]{64}', headers.get('x-queue-ingress-token', '')), 'Missing edge credential'
    assert not backend.get('logConfig', {}).get('enable'), 'Review credential-safe logging before enabling LB logs'
    for header in backend.get('customResponseHeaders', []):
        assert 'x-queue-ingress-token' not in header.lower()
        assert headers['x-queue-ingress-token'] not in header, 'Never return an edge credential'
    assert len(backend['backends']) == 1
    assert backend['backends'][0]['group'].rsplit('/', 1)[-1] == neg['name']
    assert neg['networkEndpointType'] == 'SERVERLESS'
    assert neg['cloudRun']['service'] == 'restaurant-api'
    assert not neg['cloudRun'].get('tag') and not neg['cloudRun'].get('urlMask')
    assert url_map['defaultService'].rsplit('/', 1)[-1] == 'queue-web-edge'
    matches = [rule for rule in url_map['hostRules'] if parsed.hostname in rule['hosts']]
    assert len(matches) == 1, 'Origin must have one explicit host rule'
    matcher = next(item for item in url_map['pathMatchers'] if item['name'] == matches[0]['pathMatcher'])
    assert matcher['defaultService'].rsplit('/', 1)[-1] == 'queue-web-edge'
    assert not matcher.get('routeRules'), 'Review advanced routing before deploying'
    for path in ('/api/v1/auth/register', '/api/v1/auth/register/'):
        rules = [rule for rule in matcher['pathRules'] if path in rule['paths']]
        assert len(rules) == 1 and rules[0]['service'].rsplit('/', 1)[-1] == backend['name'], 'Registration must bypass Nginx'
        assert not rules[0].get('routeAction'), 'Registration route must not transform headers'


def main():
    parser = argparse.ArgumentParser()
    for name in ('backend', 'url-map', 'neg', 'origin'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    try:
        verify(json.loads(Path(args.backend).read_text()), json.loads(Path(args.url_map).read_text()),
               json.loads(Path(args.neg).read_text()), args.origin)
    except (AssertionError, KeyError, ValueError, StopIteration, TypeError, OSError):
        # Config JSON can contain credentials. Never include it or exception values.
        raise SystemExit('Registration edge verification failed. Review the HTTPS origin, NEG, overwritten headers and registration route.')
    print('Registration edge configuration verified; hosted source-IP acceptance is still required.')


if __name__ == '__main__':
    main()
