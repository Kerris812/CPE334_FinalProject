#!/usr/bin/env python3
"""Delete exact isolated resources only. Retains sanitized local evidence."""
import argparse,json,subprocess
p=argparse.ArgumentParser();p.add_argument('--state',required=True);s=json.load(open(p.parse_args().state))
assert s['project']=='cpe334-final-project-theme9'
assert all(s[k].startswith('queue-native-') for k in ['apiService','webService','sqlInstance','job'])
project=['--project='+s['project']];region=['--region='+s['region']]
def run(*args):
    result=subprocess.run(['gcloud',*args,'--quiet'],capture_output=True,text=True)
    print(' '.join(args[:4])+': '+('removed' if result.returncode==0 else 'check resource state (possibly absent)'))
for k in ['webService','apiService']:run('run','services','delete',s[k],*project,*region)
run('run','jobs','delete',s['job'],*project,*region)
# This instance is dedicated; no production database/user is addressed.
run('sql','instances','delete',s['sqlInstance'],*project)
for k in ['dbSecret','rateSecret','fixtureSecret']:run('secrets','delete',s[k],*project)
run('projects','remove-iam-policy-binding',s['project'],'--member=serviceAccount:'+s['apiSA'],'--role=roles/cloudsql.client','--condition=None')
for k in ['webSA','apiSA']:run('iam','service-accounts','delete',s[k],*project)
# Remove only the candidate tag. A content-addressed digest might also have
# a production/review tag; never delete all tags merely to reclaim storage.
for k in ['webImage','apiImage']:
    if k in s:run('artifacts','docker','tags','delete',s[k],*project)

# Only delete known candidate content digests WITHOUT --delete-tags. The CLI
# refuses deletion if another tag references one, protecting unrelated images.
for image in s.get('candidateDigests', []):
    assert image.startswith(s['region']+'-docker.pkg.dev/'+s['project']+'/restaurant-queue/restaurant-') and '@sha256:' in image
    run('artifacts','docker','images','delete',image,*project)
