#!/usr/bin/env python3
"""Deploy ONLY isolated candidate services. Never reads production secrets."""
import argparse, json, os, pathlib, secrets, subprocess, tempfile, time
from urllib.parse import quote

def cloud(*args, data=None):
    for attempt in range(12):
        result = subprocess.run(['gcloud', *args, '--quiet'], input=data, text=True, capture_output=True)
        if result.returncode == 0: return result.stdout.strip()
        if 'ALREADY_EXISTS' in result.stderr or 'already exists' in result.stderr: return ''
        if 'does not exist' in result.stderr and attempt < 11:
            time.sleep(5); continue
        # Never print secret stdin or credential files.
        raise RuntimeError('gcloud failed: ' + ' '.join(args[:4]) + '\n' + result.stderr)

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--state', required=True); a=parser.parse_args()
    statepath=pathlib.Path(a.state); s=json.loads(statepath.read_text())
    assert s['project']=='cpe334-final-project-theme9' and s['region']=='asia-southeast1'
    assert s['database'].endswith('_test') and all(s[k].startswith('queue-native-') for k in ['apiService','webService','sqlInstance','job'])
    p=s['project']; r=s['region']; project=['--project='+p]; region=['--region='+r]
    def save(): statepath.write_text(json.dumps(s,indent=2)); os.chmod(statepath,0o600)
    connection=cloud('sql','instances','describe',s['sqlInstance'],*project,'--format=value(connectionName)')
    status=cloud('sql','instances','describe',s['sqlInstance'],*project,'--format=value(state)')
    assert status=='RUNNABLE'
    for key in ['apiSA','webSA']:
        name=s[key].split('@')[0]
        cloud('iam','service-accounts','create',name,*project,'--display-name=Temporary native registration candidate')
    cloud('projects','add-iam-policy-binding',p,'--member=serviceAccount:'+s['apiSA'],'--role=roles/cloudsql.client','--condition=None')
    if not s.get('credentialsReady'):
        password=secrets.token_urlsafe(36)
        with tempfile.NamedTemporaryFile(mode='w', prefix='native-sql-password-',delete=False) as f:
            os.chmod(f.name,0o600); json.dump({'--password':password},f); passwordfile=f.name
        try: cloud('sql','users','set-password','postgres','--instance='+s['sqlInstance'],*project,'--flags-file='+passwordfile)
        finally: os.unlink(passwordfile)
        cloud('sql','databases','create',s['database'],'--instance='+s['sqlInstance'],*project)
        dburl='postgresql://postgres:'+quote(password,safe='')+'@localhost/'+s['database']+'?host='+quote('/cloudsql/'+connection,safe='')
        for key,value in [('dbSecret',dburl),('rateSecret',secrets.token_hex(32)),('fixtureSecret',secrets.token_urlsafe(30))]:
            cloud('secrets','create',s[key],*project,'--replication-policy=automatic','--data-file=-',data=value)
            cloud('secrets','add-iam-policy-binding',s[key],*project,'--member=serviceAccount:'+s['apiSA'],'--role=roles/secretmanager.secretAccessor')
        s['credentialsReady']=True; save()
    websub=cloud('iam','service-accounts','describe',s['webSA'],*project,'--format=value(uniqueId)')
    number=cloud('projects','describe',p,'--format=value(projectNumber)')
    api='https://'+s['apiService']+'-'+number+'.'+r+'.run.app'
    web='https://'+s['webService']+'-'+number+'.'+r+'.run.app'
    s.update(apiOrigin=api,webOrigin=web,connection=connection,frontendSubject=websub)
    s['apiImage']=r+'-docker.pkg.dev/'+p+'/restaurant-queue/restaurant-api:native-'+s['runId']
    s['webImage']=r+'-docker.pkg.dev/'+p+'/restaurant-queue/restaurant-web:native-'+s['runId']; save()
    cloud('run','jobs','create',s['job'],*project,*region,'--image='+s['apiImage'],'--service-account='+s['apiSA'],
          '--set-cloudsql-instances='+connection,'--set-secrets=DATABASE_URL='+s['dbSecret']+':1,DEMO_CUSTOMER_PASSWORD='+s['fixtureSecret']+':1,DEMO_OPERATOR_PASSWORD='+s['fixtureSecret']+':1',
          '--set-env-vars=NODE_ENV=production','--command=bash','--args=^|^-lc|npm run db:migrate && npm run db:seed', '--max-retries=0','--tasks=1','--memory=512Mi')
    cloud('run','jobs','execute',s['job'],*project,*region,'--wait')
    common=[*project,*region,'--allow-unauthenticated','--ingress=all','--min-instances=0','--max-instances=3','--memory=512Mi','--cpu=1','--port=8080','--tag=candidate']
    cloud('run','deploy',s['apiService'],*common,'--image='+s['apiImage'],'--service-account='+s['apiSA'],
          '--add-cloudsql-instances='+connection,'--set-secrets=DATABASE_URL='+s['dbSecret']+':1,ACCOUNT_RATE_SECRET='+s['rateSecret']+':1',
          '--set-env-vars=ACCOUNT_RATE_IP_MODE=cloud-run-native,REGISTRATION_MANAGED_INGRESS=run-app-v1,REGISTRATION_API_AUDIENCE='+api+',REGISTRATION_FRONTEND_SUBJECT='+websub+',WEB_ORIGIN='+web+',COOKIE_SECURE=true,NODE_ENV=production,TZ=UTC')
    cloud('run','deploy',s['webService'],*common,'--image='+s['webImage'],'--service-account='+s['webSA'],
          '--set-env-vars=BACKEND_HOST='+api.removeprefix('https://')+',REGISTRATION_PROXY_MODE=cloud-run-native,REGISTRATION_MANAGED_INGRESS=run-app-v1,REGISTRATION_API_AUDIENCE='+api)
    for key in ['api','web']:
        service=s[key+'Service']
        desc=json.loads(cloud('run','services','describe',service,*project,*region,'--format=json'))
        s[key+'Default']=desc['status']['url']
        s[key+'Tagged']=next(t['url'] for t in desc['status']['traffic'] if t.get('tag')=='candidate')
    save()
    print(json.dumps({k:v for k,v in s.items() if k in ['runId','apiOrigin','webOrigin','apiDefault','webDefault','apiTagged','webTagged']},indent=2))
if __name__=='__main__': main()
