#!/usr/bin/env python3
"""Compare only sanitized fingerprints. No keys, token values or IP addresses."""
import argparse
import json
from pathlib import Path

p=argparse.ArgumentParser();p.add_argument('results',nargs='+');args=p.parse_args()
reports=[json.loads(Path(name).read_text()) for name in args.results]
assert len({r['runId'] for r in reports}) == 1, 'Fingerprints from different diagnostic keys/runs cannot be compared'
networks={}
for report in reports:
 rows=[r for r in report['results'] if r.get('observation')]
 direct=[r['observation'] for r in rows if r['path']=='direct-api']
 front=[r['observation'] for r in rows if r['path']=='frontend-ingress']
 proxy=[r['observation'] for r in rows if r['path']=='frontend-to-api']
 candidates=lambda items: {r['rightmostCandidate']['fingerprint'] for r in items if r.get('rightmostCandidate',{}).get('valid')}
 d=candidates(direct);f=candidates(front)
 network={
  'summary':report['summary'],
  'directAndFrontendCandidatesAgree':bool(d) and d==f,
  'allProxiedClientThirdFromRight':bool(proxy) and all(len(r['xff']['entries'])>=3 and r['xff']['entries'][-3].get('fingerprint') in d for r in proxy),
  'globalThreeHopSelectionSpoofableOnDirectPath':any(len(r['xff']['entries'])>=3 and r['xff']['entries'][-3].get('fingerprint') in {v['fingerprint'] for v in r['syntheticReferences'].values()} for r in direct),
 }
 networks[report['network']]=network
baselines={}
for report in reports:
 rows=[r for r in report['results'] if r['path']=='direct-api' and r['case']=='missing' and r.get('observation')]
 baselines[report['network']]={r['observation']['rightmostCandidate']['fingerprint'] for r in rows if r['observation'].get('rightmostCandidate',{}).get('valid')}
comparison={}
for a in baselines:
 for b in baselines:
  if a<b:comparison[a+' vs '+b]={'bothObserved':bool(baselines[a] and baselines[b]),'disjoint':bool(baselines[a] and baselines[b]) and baselines[a].isdisjoint(baselines[b])}
print(json.dumps({'runId':reports[0]['runId'],'networks':networks,'networkComparison':comparison},indent=2))
