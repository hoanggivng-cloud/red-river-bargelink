"""Execute14 independent kernels; preserve outside-scope bytes and separate findings from execution."""
from __future__ import annotations
import argparse, ast, hashlib, importlib.metadata, json, os, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path
import nbformat
from concurrent.futures import ThreadPoolExecutor
from jupyter_client import KernelManager
from jupyter_client.kernelspec import KernelSpecManager
from nbclient import NotebookClient

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
QA=HERE/'qa'
def sha(file):
    with Path(file).open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def write_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
def inventory():
    raw=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z'],cwd=ROOT)
    files=[]
    for item in raw.split(b'\0'):
        if not item:continue
        rel=item.decode('utf-8');p=ROOT/rel
        if p.is_file() and not p.is_relative_to(HERE):files.append((rel,p))
    def one(item):
        rel,p=item
        return rel,{'sha256':sha(p),'bytes':p.stat().st_size}
    with ThreadPoolExecutor(max_workers=8) as pool:return dict(pool.map(one,files))

def preservation(before,after):
    changed=[name for name,previous in before.items() if after.get(name)!=previous]
    added=sorted(set(after)-set(before))
    return {'protected_files':len(before),'changed_or_missing':changed,'added_outside_scope':added,'status':'PASS' if not changed and not added else 'FAIL'}
def code_digest(nb):
    return hashlib.sha256(json.dumps([(c.cell_type,c.source) for c in nb.cells],ensure_ascii=False).encode()).hexdigest()
def latest_report():
    return ROOT/json.loads((QA/'latest.json').read_text(encoding='utf-8'))['report']
def main():
    sys.stdout.reconfigure(encoding='utf-8')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--only',help='Filename prefix; scoped runs never count as full14 coverage')
    args=parser.parse_args()
    files=[p for p in sorted(HERE.glob('*.ipynb')) if not args.only or p.name.startswith(args.only)]
    if not files:parser.error('No notebooks matched.')
    run=QA/'runs'/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    run.mkdir(parents=True)
    print('Hashing protected outside-scope files...',flush=True)
    before=inventory();write_json(run/'protected_before.json',before)
    support_hash=sha(HERE/'workflow_support.py')
    kernels=ROOT/'.cache/tv2-review-kernels';kernel_dir=kernels/'python3';kernel_dir.mkdir(parents=True,exist_ok=True)
    write_json(kernel_dir/'kernel.json',{'argv':[sys.executable,'-m','ipykernel_launcher','-f','{connection_file}'],'display_name':f'Python {sys.version.split()[0]} TV2 review','language':'python','env':{'PYTHONDONTWRITEBYTECODE':'1','MPLBACKEND':'Agg','MPLCONFIGDIR':str(ROOT/'.cache/tv2-review-matplotlib')}})
    results=[]
    for file in files:
        print('Executing '+file.name,flush=True)
        nb=nbformat.read(file,as_version=4)
        for c in nb.cells:
            if c.cell_type=='code':c.outputs=[];c.execution_count=None
        item={'notebook':file.name,'source_sha256':code_digest(nb),'started_at_utc':datetime.now(timezone.utc).isoformat()}
        manager=None
        try:
            nbformat.validate(nb)
            for c in nb.cells:
                if c.cell_type=='code':ast.parse(c.source)
            manager=KernelManager(kernel_name='python3',kernel_spec_manager=KernelSpecManager(kernel_dirs=[str(kernels)]))
            NotebookClient(nb,km=manager,timeout=240,resources={'metadata':{'path':str(HERE)}}).execute()
            codes=[c for c in nb.cells if c.cell_type=='code']
            if [c.execution_count for c in codes]!=list(range(1,len(codes)+1)):raise ValueError('Nonsequential/unexecuted cells')
            for c in codes:
                if any(o.output_type=='error' for o in c.outputs):raise ValueError('Retained error output')
                for o in c.outputs:
                    if o.output_type=='stream':
                        for line in o.text.splitlines():
                            for prefix,key in [('TV2_CHECKS_JSON:','checks'),('TV2_FINDINGS_JSON:','findings')]:
                                if line.startswith(prefix):item[key]=json.loads(line[len(prefix):])
            if not item.get('checks'):raise ValueError('No fresh assertion evidence collected')
            if not all(x['result']=='PASS' for x in item['checks']):raise ValueError('A recorded assertion failed')
            file.write_text(nbformat.writes(nb),encoding='utf-8',newline='\n')
            item.update(status='PASS',code_cells=len(codes),checks_executed=len(item['checks']),notebook_sha256=sha(file))
        except Exception as error:
            item.update(status='FAIL',error=str(error))
            (run/(file.stem+'.failed.ipynb')).write_text(nbformat.writes(nb),encoding='utf-8',newline='\n')
            print(str(error)[-2000:],flush=True)
        finally:
            if manager is not None and manager.has_kernel:manager.shutdown_kernel(now=True)
        item['finished_at_utc']=datetime.now(timezone.utc).isoformat()
        results.append(item);write_json(run/'execution.partial.json',results)
        print(file.name+': '+item['status'],flush=True)
    integrity=preservation(before,inventory())
    report={'support_sha256':support_hash,'support_unchanged':support_hash==sha(HERE/'workflow_support.py'),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'branch':subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip(),'python':sys.version,'executable':str(Path(sys.executable)),'dependencies':{n:importlib.metadata.version(n) for n in ('pandas','numpy','matplotlib','nbformat','nbclient','ipykernel','pydantic','jsonschema','pyproj','networkx','beautifulsoup4')},'selection':args.only,'expected_inventory':[p.name for p in sorted(HERE.glob('*.ipynb'))],'execution':results,'integrity':integrity,'scope':'Local snapshot arithmetic/read-only reconstruction; network, graph rebuild, solver, DB E2E and UAT NOT_RUN'}
    write_json(run/'verification.json',report)
    write_json(QA/('latest-scoped.json' if args.only else 'latest.json'),{'report':(run/'verification.json').relative_to(ROOT).as_posix()})
    print(json.dumps({'execution':[(r['notebook'],r['status']) for r in results],'integrity':integrity,'report':str(run/'verification.json')},ensure_ascii=True),flush=True)
    if not report['support_unchanged'] or integrity['status']!='PASS' or any(r['status']!='PASS' for r in results):raise SystemExit(1)
if __name__=='__main__':main()
