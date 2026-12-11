import hashlib
import json
import subprocess
import sys
from pathlib import Path

RECORD=Path(__file__).with_name('precommit-audit.json')
before=json.loads(RECORD.read_text(encoding='utf-8'))
root=Path(before['worktree'])
prefix='data/research/emission-factors-v1-2026-12-08/'
mode=sys.argv[1]
assert mode in ('staged','committed')
def git(*args):return subprocess.check_output(['git',*args],cwd=root)
def sha(raw):return hashlib.sha256(raw).hexdigest()
assert git('rev-parse','--show-toplevel').decode().strip().replace('\\','/')==root.as_posix()
assert git('branch','--show-current').decode().strip()==before['branch']
ref=':' if mode=='staged' else 'HEAD:'
def blob(path):return git('show',ref+path)
if mode=='staged':
    assert git('rev-parse','HEAD').decode().strip()==before['head_before']
    names=git('diff','--cached','--name-only','-z').decode().strip('\0').split('\0')
    changes=git('diff','--cached','--name-status').decode()
else:
    assert git('rev-parse','HEAD^').decode().strip()==before['head_before']
    names=git('diff-tree','--no-commit-id','--name-only','-r','-z','HEAD').decode().strip('\0').split('\0')
    changes=git('diff-tree','--no-commit-id','--name-status','-r','HEAD').decode()
assert len(names)==24 and sorted(names)==sorted(before['files'])
assert all(p.startswith(prefix) for p in names)
assert all(line.startswith('A\t') for line in changes.splitlines())
assert not any('__pycache__' in p or '.pytest_cache' in p or p.endswith('.pyc') for p in names)
manifest=json.loads(blob(prefix+'manifest.json'))
assert set(names).isdisjoint(manifest['local_only_evidence']['files'])
for p,expected in before['package_sha256'].items():
    assert sha(blob(p))==expected,('Git blob changed package bytes',p)
    assert sha((root/p).read_bytes())==expected,('Working copy changed',p)

evidence=[p for p in names if p.startswith(prefix+'evidence/')]
attrs=git('check-attr','--cached','-z','binary','text','diff','merge','filter','working-tree-encoding','--',*evidence).decode().split('\0')
attribute_rows={}
for i in range(0,len(attrs)-1,3):
    p,attribute,value=attrs[i:i+3]
    attribute_rows.setdefault(p,{})[attribute]=value
for p in evidence:
    assert attribute_rows[p]=={'binary':'set','text':'unset','diff':'unset','merge':'unset','filter':'unspecified','working-tree-encoding':'unspecified'},(p,attribute_rows[p])
    assert sha(blob(p))==manifest['inputs_sha256'][p],p

verified={}
for p,h in {**manifest['inputs_sha256'],**manifest['outputs_sha256']}.items():
    assert sha((root/p).read_bytes())==h,('manifest working copy mismatch',p)
    assert sha(blob(p))==h,('manifest Git blob mismatch',p)
    verified[p]=h
for p,v in manifest['local_only_evidence']['files'].items():
    assert sha((root/p).read_bytes())==v['sha256'],p
    assert not git('ls-files','--',p).strip(),('local-only tracked',p)
    subprocess.run(['git','check-ignore','--quiet','--',p],cwd=root,check=True)

for p,h in before['protected_sha256'].items():
    assert sha((root/p).read_bytes())==h,('Protected working file changed',p)
    if mode=='committed':
        assert git('rev-parse','HEAD:'+p)==git('rev-parse',before['head_before']+':'+p),('Protected tree blob changed',p)
assert manifest['approved'] is False and manifest['activated_on_backend'] is False
assert json.loads(blob(prefix+'tv1_emission_contract.json'))['approved'] is False
subprocess.run(['git','diff','--cached','--check'],cwd=root,check=True)
if mode=='committed':
    subprocess.run(['git','show','--format=','--check','HEAD'],cwd=root,check=True)
    assert not git('status','--porcelain').strip()
    assert git('log','-1','--format=%s').decode().strip()=='feat(data): add DATA-20A CO2e emission factor candidate package'
result={'mode':mode,'verdict':'PASS','head':git('rev-parse','HEAD').decode().strip(),'file_count':len(names),'files':names,'evidence_count':len(evidence),'attributes':attribute_rows,'manifest_inputs_outputs_verified':len(verified),'verified_sha256':verified,'protected_files_unchanged':len(before['protected_sha256']),'local_only_excluded_and_locally_verified':list(manifest['local_only_evidence']['files']),'approved':manifest['approved'],'activated_on_backend':manifest['activated_on_backend'],'git_status':git('status','--short').decode(),'distribution_conditions_open':before['distribution_open']}
Path(__file__).with_name(mode+'-audit.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in result.items() if k not in ('attributes','verified_sha256','files')},ensure_ascii=False))
print('\n'.join(names))
