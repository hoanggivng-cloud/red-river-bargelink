"""Write an index and QA report only from current complete14 execution evidence."""
import json
from pathlib import Path
from build_notebooks import TASKS
from verify_notebooks import HERE,ROOT,latest_report,sha,code_digest
import nbformat
def main():
    report_path=latest_report();r=json.loads(report_path.read_text(encoding='utf-8'))
    expected={t['file']+'.ipynb' for t in TASKS}
    if r['selection'] is not None or {x['notebook'] for x in r['execution']}!=expected:
        raise RuntimeError('A complete current14 run is required, not scoped or historical13 evidence.')
    lines=['# QA bộ14 notebook TV2 — lượt kiểm hiện hành','',f"HEAD: `{r['head']}`; Python `{r['python'].split()[0]}`. Báo cáo: [{report_path.name}]({report_path.relative_to(HERE).as_posix()}).",'',
      'Chỉ PASS execution/cấu trúc/số học đúng phạm vi từng notebook. Findings nguồn/legacy BLOCKED/NOT_VERIFIED không được đổi thành PASS. Không chạy mạng, graph rebuild, MILP, DB E2E hoặc UAT.','',
      '| Notebook | Code cells | Checks | Execution | Findings riêng |','|---|---:|---:|---|---|']
    for x in r['execution']:
        p=HERE/x['notebook'];n=nbformat.read(p,as_version=4)
        if code_digest(n)!=x['source_sha256'] or sha(p)!=x.get('notebook_sha256'):raise RuntimeError('Stale evidence: '+x['notebook'])
        findings='; '.join(f["status"]+': '+f['finding'] for f in x.get('findings',[])) or 'Không có findings bổ sung; không phải approval'
        lines.append(f"| [{p.stem}]({p.name}) | {x.get('code_cells','—')} | {x.get('checks_executed','—')} | {x['status']} | {findings} |")
    lines+=['','## Bảo toàn và giới hạn','',f"Inventory ngoài thư mục notebook: `{r['integrity']['status']}` ({r['integrity']['protected_files']} files).",'',
      'Source Lock v2/BASE/ledger có phạm vi phiên bản riêng. Đọc ZIP/Git/EOL trong bộ nhớ được ghi lineage, không xác nhận bytes workspace khớp. D1–D9 F14 vẫn IMPLEMENTER_DECIDED; synthetic/PENDING/logistics_ready=false giữ nguyên.', '',
      'Các qa/verification.json, qa/final_review.json và ledger CSV ngoài qa/runs là evidence lịch sử, không phải kết quả lượt mới. qa/latest.json trỏ đúng lần chạy đầy đủ mới nhất; chạy scoped không ghi đè pointer đó.']
    regression_pointer=report_path.parent/'existing-tests-latest.json'
    if regression_pointer.exists():
        regression_path=ROOT/json.loads(regression_pointer.read_text(encoding='utf-8'))['result']
        suites=json.loads(regression_path.read_text(encoding='utf-8'))
        lines+=['','## Regression selection riêng','',f"Kết quả [{regression_path.name}]({regression_path.relative_to(HERE).as_posix()}): "+str(sum(x['tests_run'] for x in suites))+' test đã chạy; failures='+str(sum(x['failures'] for x in suites))+'; errors='+str(sum(x['errors'] for x in suites))+'.', '',
          'Không cộng các test bị loại vào PASS. Dataset tests dùng fixture lookup adapter tường minh trong context test, chỉ sau khi8 file active khớp hash lịch sử; không patch guard, payload hoặc kết quả. Lượt lỗi private path trước adapter được giữ trong thư mục run. Sáu unit test refresh-policy/import chạy offline bằng transport giả, không chứng minh thu web mới.']
    (HERE/'QA_REPORT.md').write_text('\n'.join(lines)+'\n',encoding='utf-8',newline='\n')
    print('Updated QA_REPORT.md from actual current14 evidence.')
if __name__=='__main__':main()
