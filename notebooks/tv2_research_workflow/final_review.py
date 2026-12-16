"""Validate current14 execution evidence, canonical inventory and preservation; never infer source approval."""
import ast,json,sys
from pathlib import Path
import nbformat
from build_notebooks import TASKS
from verify_notebooks import ROOT,HERE,QA,code_digest,sha,latest_report,inventory,preservation,write_json
def main():
    report_path=latest_report();report=json.loads(report_path.read_text(encoding='utf-8'))
    expected={t['file']+'.ipynb' for t in TASKS}
    assert report['support_unchanged'] and report['support_sha256']==sha(HERE/'workflow_support.py')
    assert report['selection'] is None,'Scoped execution cannot certify full inventory'
    assert {p.name for p in HERE.glob('*.ipynb')}==expected
    assert {r['notebook'] for r in report['execution']}==expected
    assert len(expected)==14 and len(report['execution'])==14
    cell_count=check_count=0;findings=[]
    for item in report['execution']:
        path=HERE/item['notebook'];nb=nbformat.read(path,as_version=4);nbformat.validate(nb)
        assert item['status']=='PASS' and code_digest(nb)==item['source_sha256']
        assert sha(path)==item['notebook_sha256'],'Output changed after this run'
        assert len({c.id for c in nb.cells})==len(nb.cells)
        code=[c for c in nb.cells if c.cell_type=='code']
        assert [c.execution_count for c in code]==list(range(1,len(code)+1))
        for c in code:
            ast.parse(c.source)
            assert not any(o.output_type=='error' for o in c.outputs)
        assert item['checks'] and all(c['result']=='PASS' for c in item['checks'])
        cell_count+=len(code);check_count+=len(item['checks']);findings.extend(item.get('findings',[]))
    assert report['integrity']['status']=='PASS'
    before=json.loads((report_path.parent/'protected_before.json').read_text(encoding='utf-8'))
    after=inventory()
    integrity=preservation(before,after)
    scope_file=report_path.parent/'authorized-documentation-updates.json'
    authorized=[]
    if scope_file.exists():
        updates=json.loads(scope_file.read_text(encoding='utf-8'))
        for name,proof in updates.items():
            assert name in {'notebooks/README.md','PROJECT_MEMORY.md'},'Only task index/memory may change after execution'
            assert proof['before']==before[name] and proof['after']==after[name], 'Documentation change proof stale'
            authorized.append(name)
        integrity['authorized_documentation_updates']=authorized
        integrity['changed_or_missing']=[name for name in integrity['changed_or_missing'] if name not in authorized]
        integrity['status']='PASS' if not integrity['changed_or_missing'] and not integrity['added_outside_scope'] else 'FAIL'
    assert integrity['status']=='PASS',integrity
    result={'status':'PASS_NOTEBOOK_EXECUTION_AND_STRUCTURE','notebooks':14,'code_cells':cell_count,'checks':check_count,'findings':findings,'source_integrity':'See explicit source-pin/legacy-loader findings; not an all-source PASS','network_graph_solver_DB_UAT':'NOT_RUN','verification':report_path.relative_to(ROOT).as_posix(),'integrity':integrity}
    write_json(report_path.parent/'final_review.json',result)
    print(json.dumps({k:v for k,v in result.items() if k!='findings'},ensure_ascii=True,indent=2))
if __name__=='__main__':main()
