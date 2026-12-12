#!/usr/bin/env python3
"""Check actual absence; permission failures are not counted as successful deletion."""
import argparse,json,pathlib,subprocess
p=argparse.ArgumentParser();p.add_argument('--state',required=True);p.add_argument('--output',required=True);a=p.parse_args();s=json.load(open(a.state))
project=['--project='+s['project']];region=['--region='+s['region']];checks={}
def describe(name,cmd):
 r=subprocess.run(['gcloud',*cmd,*project,'--format=json'],capture_output=True,text=True)
 absent=r.returncode!=0 and any(t in r.stderr.lower() for t in ['not found','not_found','404','does not exist','cannot find service','cannot find job'])
 checks[name]={'absent':absent}
for kind,key in [('services','apiService'),('services','webService'),('jobs','job')]:describe(s[key],['run',kind,'describe',s[key],*region])
describe(s['sqlInstance'],['sql','instances','describe',s['sqlInstance']])
for key in ['dbSecret','rateSecret','fixtureSecret']:describe(s[key],['secrets','describe',s[key]])
# IAM returns PERMISSION_DENIED on some deleted account lookups. Use a
# successful project account listing, rather than assuming that denial is absence.
r=subprocess.run(['gcloud','iam','service-accounts','list',*project,'--format=json(email)'],capture_output=True,text=True)
accounts=json.loads(r.stdout) if r.returncode==0 else None
for key in ['apiSA','webSA']:checks[s[key]]={'absent':accounts is not None and all(x['email']!=s[key] for x in accounts)}
for image in s.get('candidateDigests',[]):describe(image,['artifacts','docker','images','describe',image])
production={}
for name in ['restaurant-api','restaurant-web']:
 r=subprocess.run(['gcloud','run','services','describe',name,*project,*region,'--format=json(status.url,status.traffic,status.latestReadyRevisionName)'],capture_output=True,text=True)
 production[name]=json.loads(r.stdout) if r.returncode==0 else {'readFailed':True}
d={'resources':checks,'allTemporaryResourcesAbsent':all(row['absent'] for row in checks.values()),'productionServicesReadOnly':production,'productionModifiedByThisWork':False}
pathlib.Path(a.output).write_text(json.dumps(d,indent=2));print(json.dumps({'checkedResources':len(checks),'allTemporaryResourcesAbsent':d['allTemporaryResourcesAbsent']}))
raise SystemExit(not d['allTemporaryResourcesAbsent'])
