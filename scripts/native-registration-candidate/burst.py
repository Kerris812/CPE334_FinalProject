#!/usr/bin/env python3
"""After ordinary quota exhaustion, test shared rejection on scaled candidate."""
import argparse,concurrent.futures,json,pathlib,subprocess
p=argparse.ArgumentParser();p.add_argument('--state',required=True);p.add_argument('--output',required=True);a=p.parse_args();s=json.load(open(a.state))
paths=['apiOrigin','webOrigin','apiDefault','webDefault','apiTagged','webTagged']
def probe(i):
 key=paths[i%len(paths)]
 r=subprocess.run(['curl','--http2','--silent','--show-error','--max-time','30',s[key]+'/api/v1/auth/register','--header','Origin: '+s['webOrigin'],'--header','Content-Type: application/json','--header','X-Forwarded-For: 192.0.2.'+str(i+1),'--data-binary','{}','--write-out','\n%{http_code}'],capture_output=True,text=True)
 try:
  text,status=r.stdout.rsplit('\n',1);code=json.loads(text).get('error',{}).get('code')
  return {'path':key,'status':int(status),'code':code,'pass':r.returncode==0 and status=='429' and code=='RATE_LIMITED'}
 except Exception:return {'path':key,'pass':False,'transportFailure':True}
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:rows=list(pool.map(probe,range(36)))
d={'requests':len(rows),'concurrency':8,'rows':rows,'failures':sum(not row['pass'] for row in rows)}
pathlib.Path(a.output).write_text(json.dumps(d,indent=2));print(json.dumps({'requests':len(rows),'failures':d['failures']}));raise SystemExit(bool(d['failures']))
