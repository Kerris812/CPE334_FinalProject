#!/usr/bin/env python3
"""Public candidate checks. No administrator token; records no IPs/cookies/passwords."""
import argparse,json,pathlib,secrets,subprocess,tempfile,time
p=argparse.ArgumentParser();p.add_argument('--state',required=True);p.add_argument('--network',required=True,choices=['wifi','hotspot','cloudshell']);p.add_argument('--output',required=True);a=p.parse_args()
s=json.load(open(a.state));assert s['apiService'].startswith('queue-native-') and s['webService'].startswith('queue-native-')
if 900-time.time()%900<100:raise SystemExit('Start in the next UTC fifteen-minute window; no test requests sent.')
rows=[];origin=s['webOrigin'];target='/api/v1/auth/register'
with tempfile.TemporaryDirectory(prefix='native-public-probe-') as private:
    jar=private+'/cookies';creds={'displayName':'Isolated '+a.network+' Customer','email':'native-'+secrets.token_hex(8)+'@example.test','password':secrets.token_urlsafe(32)};creds['confirmPassword']=creds['password']
    def call(label,url,expected,body=None,headers=(),protocol='--http2',cookies=False,method='POST'):
        cmd=['curl','--silent','--show-error','--max-time','20',protocol,'--request',method,url,'--header','Origin: '+origin,'--header','Content-Type: application/json','--write-out','\n%{http_code} %{http_version}']
        for h in headers:cmd+=['--header',h]
        if cookies:cmd+=['--cookie',jar,'--cookie-jar',jar]
        if method=='POST':cmd+=['--data-binary','@-']
        result=subprocess.run(cmd,input=json.dumps(body if body is not None else {}),capture_output=True,text=True)
        if result.returncode:row={'label':label,'transportFailure':True,'pass':False}
        else:
            text,meta=result.stdout.rsplit('\n',1);status,negotiated=meta.split()
            try:data=json.loads(text)
            except ValueError:data={}
            row={'label':label,'status':int(status),'http':negotiated,'pass':int(status) in expected}
            if data.get('error',{}).get('code'):row['errorCode']=data['error']['code']
        rows.append(row)
        pathlib.Path(a.output).parent.mkdir(parents=True,exist_ok=True)
        pathlib.Path(a.output).write_text(json.dumps({'network':a.network,'runId':s['runId'],'rows':rows,'failures':sum(not r['pass'] for r in rows)},indent=2))
        print(label+': '+str(row.get('status','transport failure'))+(' PASS' if row['pass'] else ' FAIL'),flush=True)
        return row
    api=s['apiOrigin'];web=s['webOrigin']
    # No assertions for direct callers is supported. A partial/invalid assertion must never fall back.
    bad=[['X-Queue-Registration-Path: frontend'],['X-Queue-Registration-Token: forged'],
         ['X-Queue-Registration-Assertion: forged'],['X-Queue-Client-IP: 192.0.2.24'],
         ['X-Queue-Registration-Path: frontend','X-Queue-Registration-Assertion: forged','X-Queue-Registration-Token: forged'],
         ['X-Queue-Registration-Token: first','X-Queue-Registration-Token: second']]
    for i,h in enumerate(bad):call('direct-invalid-assertion-'+str(i),api+target,[503],headers=h+['X-Forwarded-For: 192.0.2.24'])
    call('frontend-overwrites-forged-assertion',web+target,[422],headers=[h for hs in bad for h in hs])
    created=call('public-signup',web+target,[201],body=creds)
    if created.get('status')==201:
        call('public-login',web+'/api/v1/auth/login',[200],body={k:creds[k] for k in ['email','password']},cookies=True)
        call('public-profile',web+'/api/v1/account/profile',[200],cookies=True,method='GET')
    call('direct-detects-existing-account',api+target,[409],body=creds)
    call('direct-tagged-duplicate-xff',s['apiTagged']+target,[422],protocol='--http1.1',headers=['X-Forwarded-For: 192.0.2.1','X-Forwarded-For: 203.0.113.2'])
    call('frontend-default-fifth-attempt',s['webDefault']+target,[422])
    cases={
      'plain':[], 'forged-prefix':['X-Forwarded-For: 192.0.2.1'],
      'long-prefix':['X-Forwarded-For: 192.0.2.1,203.0.113.2,198.51.100.3'],
      'duplicate-xff':['X-Forwarded-For: 192.0.2.1','x-forwarded-for: 203.0.113.2'],
      'malformed-prefix':['X-Forwarded-For: unknown,garbage'], 'empty-xff':['X-Forwarded-For;'],
      'forwarded-real-ip':['Forwarded: for=192.0.2.1','X-Real-IP: 203.0.113.2'],
    }
    for key in ['apiOrigin','apiDefault','apiTagged','webOrigin','webDefault','webTagged']:
        for protocol in ['--http1.1','--http2']:
            for name,h in cases.items():call(key+'/'+protocol+'/'+name,s[key]+target,[429],headers=h,protocol=protocol)
    call('frontend-forged-authentication-headers',web+target,[401,403,429],headers=['Authorization: Bearer forged','X-Serverless-Authorization: Bearer forged'])
    # IPv6 availability is reported honestly; no guessed source identity.
    result=subprocess.run(['curl','--ipv6','--silent','--show-error','--max-time','10','--output','/dev/null','--write-out','%{http_code}',web+'/health'],capture_output=True,text=True)
    ipv6={'label':'ipv6-health','available':result.returncode==0,'status':result.stdout if result.returncode==0 else None}
    data=json.loads(pathlib.Path(a.output).read_text());data['ipv6']=ipv6;data['finishedUtc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime());pathlib.Path(a.output).write_text(json.dumps(data,indent=2))
print('Failures:',sum(not r['pass'] for r in rows));raise SystemExit(1 if any(not r['pass'] for r in rows) else 0)
