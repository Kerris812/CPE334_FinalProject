#!/usr/bin/env python3
"""Check public IPv6 registration without printing source addresses or tokens."""
import argparse,json,pathlib,subprocess
p=argparse.ArgumentParser();p.add_argument('--state',required=True);p.add_argument('--network',required=True);p.add_argument('--output',required=True);p.add_argument('--family',choices=['IPv4','IPv6'],default='IPv6');a=p.parse_args();s=json.load(open(a.state));rows=[];first=None
for i in range(8):
    key=['apiOrigin','webOrigin','apiDefault','webDefault','apiTagged','webTagged'][i%6]
    cmd=['curl','--ipv6' if a.family=='IPv6' else '--ipv4','--http2','--silent','--show-error','--max-time','20','--output','/dev/null','--write-out','%{http_code} %{http_version}',s[key]+'/api/v1/auth/register','--header','Origin: '+s['webOrigin'],'--header','Content-Type: application/json','--header','X-Forwarded-For: 192.0.2.1,203.0.113.2','--data-binary','{}']
    r=subprocess.run(cmd,capture_output=True,text=True)
    if r.returncode:rows.append({'path':key,'available':False,'pass':False});break
    status,http=r.stdout.split();status=int(status)
    if first is None:first=status
    expected=429 if first==429 or i>=5 else 422
    rows.append({'path':key,'status':status,'http':http,'pass':status==expected})
d={'network':a.network,'family':a.family,'rows':rows,'failures':sum(not r['pass'] for r in rows),'initialBudget':'already exhausted' if first==429 else 'fresh'}
pathlib.Path(a.output).write_text(json.dumps(d,indent=2));print(json.dumps(d));raise SystemExit(bool(d['failures']))
