"""Static acceptance review plus preservation of the original memory prefix."""

import ast
import hashlib
import json
import re
import subprocess
from pathlib import Path

import nbformat

from build_notebooks import TASKS
from verify_notebooks import inventory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
QA = HERE / 'qa'


def main():
    checks = []

    def check(name, result):
        checks.append({'check': name, 'result': 'PASS' if result else 'FAIL'})

    report = json.loads((QA / 'verification.json').read_text(encoding='utf-8'))
    check('13 distinct notebooks executed', len(report['execution']) == 13 and all(r['status'] == 'PASS' for r in report['execution']))
    check('Exact canonical notebook file inventory', {p.stem for p in HERE.glob('*.ipynb')} == {t['file'] for t in TASKS})
    assertion_count = 0
    cell_count = 0
    plots = []
    for task in TASKS:
        file = HERE / (task['file'] + '.ipynb')
        notebook = nbformat.read(file, as_version=4)
        nbformat.validate(notebook)
        markdown = '\n'.join(c.source for c in notebook.cells if c.cell_type == 'markdown')
        check(task['file'] + ': all 11 sections', set(re.findall(r'^## (\d+)\.', markdown, re.M)) == {str(n) for n in range(1, 12)})
        check(task['file'] + ': no Markdown placeholders', not re.search(r'\b(TODO|TBD|FIXME|PLACEHOLDER)\b', markdown))
        code = [c for c in notebook.cells if c.cell_type == 'code']
        cell_count += len(code)
        for cell in code:
            ast.parse(cell.source)
            check(task['file'] + ': cell ' + cell.id, cell.execution_count is not None and not re.search(r'[A-Za-z]:[\\/]', cell.source))
            check(task['file'] + ': error-free cell ' + cell.id, not any(o.output_type == 'error' for o in cell.outputs))
            for output in cell.outputs:
                if output.output_type == 'stream':
                    match = re.search(r'TV2_CHECKS_JSON:(\[[^\n]*\])', output.text)
                    if match:
                        assertions = json.loads(match.group(1))
                        assertion_count += len(assertions)
                        check(task['file'] + ': real assertions', all(r['result'] == 'PASS' for r in assertions))
                if 'image/png' in output.get('data', {}):
                    plots.append(task['file'])
    check('Three informative plots rendered as PNG', sorted(plots) == sorted([TASKS[i]['file'] for i in (2, 8, 9)]))
    total_bytes = sum(p.stat().st_size for p in HERE.glob('*.ipynb'))
    check('Notebook package below 5 MiB', total_bytes < 5 * 1024**2)
    before = json.loads((QA / 'protected_before.json').read_text(encoding='utf-8'))
    after = inventory()
    changed, appended = [], []
    for name, previous in before.items():
        if after.get(name) == previous:
            continue
        if name == 'PROJECT_MEMORY.md':
            body = (ROOT / name).read_bytes()
            if hashlib.sha256(body[:previous['bytes']]).hexdigest() == previous['sha256'] and b'TV2 NOTEBOOK WORKFLOW' in body[previous['bytes']:]:
                appended.append(name)
                continue
        changed.append(name)
    check('All existing file bytes preserved; memory append only', not changed)
    check('No new files outside the notebook directory', not (set(after) - set(before)))
    check('Branch preserved', subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip() == 'test/optimizer-f5-base-audit')
    diff = subprocess.run(['git','diff','--check'],cwd=ROOT,capture_output=True,text=True)
    check('git diff --check', diff.returncode == 0)
    output = {'status': 'PASS' if all(c['result'] == 'PASS' for c in checks) else 'FAIL',
              'checks': checks, 'code_cells_executed': cell_count, 'notebook_assertions': assertion_count,
              'rendered_plots': plots, 'total_notebook_bytes': total_bytes,
              'protected_files': len(before), 'changed_outside_authorized_append': changed,
              'memory_append_only': appended,
              'full_original_root_pipeline': 'BLOCKED_PRESERVED_SOURCE_DRIFT',
              'new_collection_graph_build_or_milp': 'NOT_RUN'}
    (QA / 'final_review.json').write_text(json.dumps(output,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(json.dumps({k:v for k,v in output.items() if k != 'checks'},ensure_ascii=True))
    if output['status'] != 'PASS':
        raise SystemExit(1)


if __name__ == '__main__':
    main()
