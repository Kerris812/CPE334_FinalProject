from pathlib import Path
import hashlib
import json
import re
import subprocess

root = Path(__file__).resolve().parents[4]
coverage = root / 'docs/sprint-2/acceptance-coverage.md'
text = coverage.read_text()
checks = []

def require(label, condition):
    if not condition:
        raise SystemExit('FAILED: ' + label)
    checks.append(label)

require('27 Sprint 2 STS rows', len(re.findall(r'^\| S2-TEST-\d{2} ·', text, re.M)) == 27)
require('every S2-TEST-01 through 27', all(re.search(r'^\| S2-TEST-' + f'{i:02}' + r' ·', text, re.M) for i in range(1, 28)))
require('all twelve Sprint 2 feature acceptance criteria', all(f'S2-F{feature:02}-AC-{ac:02}' in text for feature, count in [(6, 2), (7, 2), (8, 2), (9, 4), (10, 2)] for ac in range(1, count + 1)))
require('44 maintained Sprint 1 AC rows', len(re.findall(r'^\| AC-\d{3}:', text, re.M)) == 44)
require('all 44 maintained AC identifiers', all(re.search(r'^\| AC-' + f'{i:03}' + ':', text, re.M) for i in range(1, 45)))
require('supplementary TEST-045 through 057 rows', all(re.search(r'^\| TEST-' + f'{i:03}' + r' \|', text, re.M) for i in range(45, 58)))
require('fifteen Lab 7 acceptance rows', len(re.findall(r'^\| L7-AC-\d{2}:', text, re.M)) == 15)
require('all nine Lab 7 FR and four preserved requirements', all(re.search(r'^\| L7-' + kind + '-' + f'{i:02}' + r' \|', text, re.M) for kind, count in [('FR', 9), ('PR', 4)] for i in range(1, count + 1)))
require('all twenty Lab 7 STS IDs occur in test source', all(any(f'L7-{i:03}' in p.read_text() for p in (root / 'server/tests/api').glob('lab7-*.test.ts')) for i in range(1, 21)))
require('all 24 FR indexed', all(re.search(r'^\| FR-' + f'{i:02}' + r' \|', text, re.M) for i in range(1, 25)))
require('all 28 BR indexed', all(re.search(r'^\| BR-' + f'{i:02}' + r' \|', text, re.M) for i in range(1, 29)))
require('all fifteen NFR indexed', all(re.search(r'^\| NFR-' + f'{i:02}' + ':', text, re.M) for i in range(1, 16)))
require('all seven Issue 17 review criteria', all(re.search(r'^\| S2-AC-' + f'{i:03}' + r' \|', text, re.M) for i in range(1, 8)))
require('S2 acceptance not promoted from file passes', all('PLANNED' in line for line in text.splitlines() if re.match(r'\| S2-TEST-\d{2} ·', line)))
require('initial failure and both repeat logs retained', all(name in text for name in ['ui.log', 'ui-focused-repeat.log', 'ui-full-repeat.log']))
require('all required row fields', all(name in text for name in ['Implementation', 'Automated test locations', 'Manual / priority', 'Acceptance status', 'Executed baseline evidence', 'Limitation / next verification']))

paths = [root / 'docs/sprint-2' / name for name in ['specification.md', 'api-spec.md', 'ui-spec.md', 'tests.md', 'acceptance-coverage.md']]
for path in paths:
    expected_columns = None
    previous_table = False
    for line in path.read_text().splitlines():
        if line.startswith('|'):
            columns = len(re.split(r'(?<!\\)\|', line)) - 2
            if previous_table:
                require(f'{path.name}: consistent table columns', columns == expected_columns)
            else:
                expected_columns = columns
            previous_table = True
        else:
            previous_table = False
    for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)', path.read_text()):
        if target.startswith(('https://', 'http://', '#')):
            continue
        resolved = (path.parent / target.split('#')[0]).resolve()
        require(f'{path.name}: local link {target}', resolved.is_file())

baseline = root / 'artifacts/evidence/issue21/phase0'
manifest = json.loads((baseline / 'sha256.json').read_text())
require('23 original Phase 0 evidence files', len(manifest) == 23)
for name, digest in manifest.items():
    require('unchanged Phase 0 bytes: ' + name, hashlib.sha256((baseline / name).read_bytes()).hexdigest() == digest)
require('baseline source integrity evidence preserved', json.loads((baseline / 'source-integrity.json').read_text())['differences'] == [])
for name, passed in [('unit', 35), ('api', 190), ('database', 6), ('ui-full-repeat', 108)]:
    require('actual baseline count: ' + name, bool(re.search(r'Tests\s+' + str(passed) + r' passed', (baseline / (name + '.log')).read_text())))
require('actual initial UI failure retained', '1 failed | 107 passed' in (baseline / 'ui.log').read_text())
require('actual Chromium count', '38 passed' in (baseline / 'e2e.log').read_text())

original = subprocess.check_output(['git', 'show', 'HEAD:docs/sprint-2/specification.md'], cwd=root, text=True)
current = (root / 'docs/sprint-2/specification.md').read_text()
def oracle(value):
    return value.split('**Deterministic estimator.**', 1)[1].split('**Refresh and failure.**', 1)[0]
require('ETA parameters, formula and examples unchanged', oracle(original) == oracle(current))
require('NFR-08 latency target retained', all(value in current for value in ['800 ms', '20 concurrent', '1,000 historical', 'Sprint 3']))
require('no tracked product/test/schema/workflow changes', not subprocess.check_output(['git', 'diff', '--name-only', 'HEAD', '--', 'server', 'client', '.github', 'Dockerfile'], cwd=root, text=True).strip())
require('whitespace check', subprocess.run(['git', 'diff', '--check'], cwd=root, capture_output=True).returncode == 0)
print(json.dumps({'documentation_check_status': 'PASSED', 'checks_executed': len(checks), 'sprint2_scenarios_indexed': 27, 'sprint1_ac_indexed': 44, 'lab7_ac_indexed': 15, 'fr_indexed': 24, 'br_indexed': 28, 'nfr_indexed': 15, 'phase1_product_tests': {'passed': 0, 'failed': 0, 'skipped': 0}, 'baseline_ui_initial_failure_remains_open': True}, indent=2))
