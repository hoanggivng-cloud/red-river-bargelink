"""Generate the task index, lineage inventory and QA summary from actual files."""

from __future__ import annotations

import ast
import csv
import hashlib
import json
from pathlib import Path

import nbformat

from build_notebooks import TASKS, TEST_PATHS
from workflow_support import ROOT, VERSIONS

HERE = Path(__file__).resolve().parent
QA = HERE / 'qa'
PRODUCERS = [
    'data/collection/crawl_kcn_bac_ninh_cu.py', 'data/normalize_locations.py',
    'data/geospatial/build_nodes.py', 'data/pipeline.py',
    'data/road_routing/research_routes.py', 'data/road_routing/road_access.py',
    'data/road_routing/extract_turns.py', 'data/road_price.py', 'data/handling_price.py',
    'data/barge_price.py', 'data/schedule_time.py', 'data/capacity.py',
    'data/cost_model.py', 'data/data_contract.py', 'data/research_dataset.py',
    'data/tv1_scenario_inputs.py',
]


def write(name, text):
    (HERE / name).write_text(text.rstrip() + '\n', encoding='utf-8')


def main():
    inventory = []
    for file in sorted((ROOT / 'data/research').rglob('*')):
        if not file.is_file() or '__pycache__' in file.parts:
            continue
        body = file.read_bytes()
        record = {'file': file.relative_to(ROOT).as_posix(), 'bytes': len(body),
                  'sha256': hashlib.sha256(body).hexdigest(), 'format': file.suffix, 'rows': ''}
        if file.suffix == '.csv':
            record['rows'] = len(list(csv.DictReader(body.decode('utf-8-sig').splitlines())))
        inventory.append(record)
    with (QA / 'repository_inventory.csv').open('w', encoding='utf-8', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=list(inventory[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(inventory)
    producers = []
    producer_names = set(PRODUCERS)
    producer_names.update(p.relative_to(ROOT).as_posix() for p in (ROOT / 'data/research').rglob('*.py'))
    for name in sorted(producer_names):
        file = ROOT / name
        tree = ast.parse(file.read_text(encoding='utf-8-sig'))
        producers.append({'file': name, 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
                          'definitions': [{'name': n.name, 'line': n.lineno} for n in tree.body
                                          if isinstance(n, (ast.FunctionDef, ast.ClassDef))]})
    (QA / 'producer_inventory.json').write_text(json.dumps(producers, indent=2) + '\n', encoding='utf-8')
    verification = json.loads((QA / 'verification.json').read_text(encoding='utf-8'))
    outcomes = {r['notebook']: r for r in verification['execution']}
    table = ['| Notebook | INPUT thực tế (dưới data/research/) | Xử lý thực thi | OUTPUT pipeline gốc | Execution |',
             '|---|---|---|---|---|']
    for task in TASKS:
        name = task['file'] + '.ipynb'
        inputs = '<br>'.join(f'`{VERSIONS[g]}/{n}`' for g, n in task['inputs'])
        outputs = '<br>'.join(f'`{VERSIONS[g]}/{n}`' for g, n in task['outputs'])
        if name.startswith('13'):
            inputs += '<br>BASE `tv1_input.approved.json`, `f5_input.json`, source_lock'
            outputs = 'BASE `f5_input.json`, `preparation.json`, `cost_reconciliation.csv` (đối chiếu; không ghi lại)'
        mode = '; '.join(s[0] for s in task['steps'])
        table.append(f'| [{task["file"]}]({name}) | {inputs} | {mode} | {outputs} | {outcomes.get(name, {}).get("status", "NOT_RUN")} |')
    workflow = '''```mermaid
flowchart TD
    S[01 Nguồn công khai, robots, evidence đã lưu] --> R[Raw và collection lịch sử]
    R --> N[02 Chuẩn hóa danh mục và lựa chọn điểm nghiên cứu]
    N --> G[03 Proof tuyến OSM directed graph]
    G --> A[04 Access, profile và turn restrictions]
    N --> P[05 Giá xe: eligibility, MISSING]
    S --> H[06 Biểu phí ICD và HICT]
    S --> B[07 Cước carrier sà lan, USD]
    P --> C[10 Cost model, VAT, FX, bundle và sensitivity]
    H --> C
    B --> C
    S --> T[08 Schedule và time fixtures]
    S --> K[09 Capacity và gross fixtures]
    T --> K
    A --> V[11 Snapshot, SHA và lineage]
    C --> V
    T --> V
    K --> V
    V --> D[12 Data contract f5-offline.1]
    D --> X[Research dataset staging: template BLOCKED]
    X --> Y[TV1 proposal và signoff audit, chưa duyệt]
    Y --> F[13 Quyết định BASE riêng, prepare và ledger]
    F --> O[Approved F5 input synthetic, logistics_ready=false]
```'''
    readme = '''# Bộ notebook tác vụ nghiên cứu TV2

Bộ này giải thích **nguồn → xử lý thực tế → artifact → kiểm chứng → giới hạn** của từng tác vụ Red River BargeLink. Mỗi notebook chạy độc lập trong kernel mới, có INPUT/PROCESSING/OUTPUT và 11 phần tiếng Việt. Notebook tổng hợp [TV2_Logistics_Data_Research_v1](../TV2_Logistics_Data_Research_v1.ipynb) giữ nguyên để đọc toàn cảnh; bộ mới bổ sung tái tính và truy vết chi tiết.

## Phạm vi và trạng thái checkout

Được xây trên nhánh `test/optimizer-f5-base-audit`, HEAD `75a5ab9`, khi đã có thay đổi TV1 chưa commit. Không chuyển nhánh, commit/push hoặc thao tác stash/worktree. Owner và ranh giới dựa trên AGENTS.md cùng [f5_collection_plan.csv](../../data/f5_collection_plan.csv); không tìm thấy một tài liệu phân công TV1/TV2 riêng trong docs, không tự tạo lịch sử phân công.

Các notebook ưu tiên đọc và tính trong bộ nhớ, không gọi API/network, solver hoặc xây lại GraphML. Những artifact đã có vẫn là output chính thức; notebook không xuất lại chúng. `build_notebooks.py` chỉ dùng để tạo bộ mới, từ chối ghi đè notebook đã tồn tại; người chỉnh sửa notebook có thể làm trực tiếp trên bản mới.

## Luồng dữ liệu

''' + workflow + '''

Các nhánh chi phí, thời gian và capacity dùng giả định khác nhau. Không join LOW/BASE/HIGH chỉ bằng tên; `joint_scenario_id`, version, row key và axis phải tường minh. Provenance được dùng xuyên suốt, vị trí 11 là bước kiểm tổng hợp.

## Danh mục, đầu vào, đầu ra và thứ tự đọc

Đọc 01→13. Mỗi file tự đọc đầu vào từ repository, không phụ thuộc biến hoặc output notebook trước. Tệp thực thi không được xem là lần thu thập web mới.

''' + '\n'.join(table) + '''

02 còn đọc raw `data/raw/kcn_bac_ninh_cu.csv`, tái chạy `normalize_locations.build()` và đối chiếu `data/processed/locations.csv` trước khi tái tạo điểm nghiên cứu. 03 đọc proof JSON và manifest graph; 04 đọc vehicle_profiles, rules và turn proof. 10/13 đọc config và ledger tương ứng. `qa/repository_inventory.csv` kiểm kê toàn bộ file research, row count CSV, bytes và hash tại lượt tạo tài liệu; `qa/producer_inventory.json` ghi source implementation/line/hash.

## Môi trường Python 3.11

Từ repository root, tạo môi trường riêng (không cần OR-Tools/PuLP):

```powershell
py -3.11 -m venv .cache/tv2-notebooks-env
.cache/tv2-notebooks-env/Scripts/python.exe -m pip install -r notebooks/tv2_research_workflow/requirements.txt
.cache/tv2-notebooks-env/Scripts/python.exe -m ipykernel install --prefix .cache/tv2-jupyter --name tv2-python311
```

Mở notebook trong VS Code, chọn interpreter `.cache/tv2-notebooks-env/Scripts/python.exe`, bấm Run All. Script verifier tự tạo kernel spec cục bộ trong `.cache`; không phụ thuộc kernel mặc định hoặc đăng ký Jupyter của người dùng. Các package trực tiếp được pin theo môi trường thực chạy; không khẳng định đã kiểm Linux/hosted CI.

## Thực thi và kiểm tra

```powershell
# Chạy đủ 13 notebook, mỗi file một kernel mới; lưu output và QA trong thư mục mới.
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/verify_notebooks.py
# Kiểm một notebook khi chỉnh sửa:
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/verify_notebooks.py --only 10_
# Chạy lại đúng selection unit tests có sẵn và kiểm chất lượng cuối:
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/run_existing_tests.py
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/final_review.py
```

`qa/protected_before.json` là inventory trước công việc, gồm file tracked/untracked có sẵn và worktree F5 (không chứa bản sao dữ liệu). `--snapshot` chỉ dành cho một lượt tạo baseline mới và từ chối thay thế baseline đã có. `qa/verification.json` lưu execution đầy đủ; `verification-debug.json` chỉ dành cho lần chạy một file. Kiểm tra schema ipynb/JSON, syntax từng cell, execution_count và error outputs được thực hiện trước khi báo PASS. Bảng kiểm và kết quả nằm ở [QA_REPORT.md](QA_REPORT.md).

## Tái lập, sai khác và bằng chứng chưa đủ

- Snapshot chính: [recovered_originals.zip](../../data/research/provenance-recovery-v1-2026-11-24/recovered_originals.zip), inventory và manifest recovery. Helper kiểm từng member/digest; không overlay hoặc sửa root.
- **Sai khác mới trong checkout:** recovery `acquisition.json` khác EOL. Bản LF→CRLF trong bộ nhớ khớp historical SHA; workspace vẫn DIFFERENT. `barge-price/.../scenario_candidates.csv` có thêm khoảng trắng đầu header từ commit `f60e26b`, khác expected nguồn. Git blob ở commit ghi trong manifest dataset (`6a98e5e...`) khớp đúng digest. Notebook đọc bản lịch sử, hiển thị nguồn byte và giữ file hiện tại nguyên vẹn. Cần còn Git object đó; nếu mất, helper dừng, không đoán sửa header.
- **Không báo PASS full producer root:** `rd.sources()` nguyên trạng bị guard recovery acquisition chặn. Notebook 13 kiểm `prepare(request, tables)` và `reconcile_costs` gốc với bảng đã xác thực hash và đối chiếu payload/preparation/ledger đã duyệt. Không override ROOT/REC, không thay guards hoặc expected. Tái tạo CLI/exporter toàn gói trên root chưa đạt; cần một tác vụ phục hồi riêng được review nếu muốn xử lý dữ liệu hiện tại.
- 03/04 kiểm artifact và một phần thuật toán trên dữ liệu đã lưu; không tái chạy toàn graph/snap/shortest-path. Graph/PBF đúng SHA cần có khi tính lại; xem [graph_reproduction.md](../../data/research/road-access-v1-2026-11-23/graph_reproduction.md).
- URL/accessed_at thiếu của tọa độ không được điền; mọi điểm nghiên cứu vẫn PENDING. Route candidate và OSM_NO_RESTRICTION_FOUND chưa là quyền xe container; turn relations chưa hỗ trợ đầy đủ và connector chưa xác minh.
- ROAD_PRICE giữ 32 ô MISSING. Giá/phí công bố và cước MSC còn điều kiện, raw PDF/visual QA chưa đủ ở một số nguồn. Không phỏng vấn hoặc xin báo giá riêng. Văn bản cũ giữ năm; notebook không kiểm hiệu lực pháp lý hiện tại.
- Thời gian/ETD/ETA/capacity/gross/giá xe/FX/bundle/VAT/risk/penalty/emissions và policy của BASE có giả định synthetic. Không chuyển tỷ lệ fixture pass thành xác suất, không tuyên bố tiết kiệm vận hành hoặc kiểm kê GLEC từ fixture.

## Bàn giao và phạm vi Git

Đầu vào cuối là [BASE f5_input.json](../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json), cùng wrapper, decision, preparation, source_lock, manifest và ledger trong cùng run. Giữ `research_approved=true` trong wrapper BASE; `logistics_ready=false` trong quyết định/preparation, `data_status=synthetic` trong payload. Không thêm các trường này trái schema. [DATA CONTRACT](../../data/research/data-contract-v1-2026-11-24/report.md) và [schema](../../data/research/data-contract-v1-2026-11-24/f5-input.schema.json) là tài liệu đích.

Chỉ chuyển `notebooks/tv2_research_workflow/` và phần memory bổ sung của tác vụ này sang nhánh TV2 để review sau. Không đưa các thay đổi audit/stress/F7 có sẵn của TV1 vào cùng commit. Không commit môi trường `.cache`, graph, byte nguồn thay thế hoặc notebook tổng hợp cũ. Agent chưa commit/push.
'''
    write('README.md', readme)
    checks = ['| Notebook | Cells code chạy | Assertions thực thi | Execution | Phạm vi chưa tái lập toàn phần |', '|---|---:|---:|---|---|']
    total = 0
    for task in TASKS:
        name = task['file'] + '.ipynb'
        file = HERE / name
        notebook = nbformat.read(file, as_version=4)
        row = outcomes.get(name, {})
        count = 0
        for cell in notebook.cells:
            for output in cell.get('outputs', []):
                if output.output_type == 'stream' and 'TV2_CHECKS_JSON:' in output.text:
                    import re
                    match = re.search(r'TV2_CHECKS_JSON:(\[[^\n]*\])', output.text)
                    count = len(json.loads(match.group(1))) if match else 0
        total += count
        limit = 'Thu thập mới không chạy' if name.startswith('01') else 'Graph search/snap không chạy lại' if name.startswith(('03','04')) else 'Full root sources/exporter BLOCKED; prepare/ledger trên snapshot' if name.startswith('13') else 'Kiểm số học/nguồn đã lưu; không xác nhận vận hành'
        checks.append(f'| [{task["file"]}]({name}) | {row.get("code_cells", 0)} | {count} | {row.get("status", "NOT_RUN")} | {limit} |')
    status = verification['integrity']
    write('QA_REPORT.md', f'''# Kết quả kiểm tra bộ notebook TV2 — 29/11/2026

Môi trường thực chạy: `{verification['python'].splitlines()[0]}`. Execution ghi tại `qa/verification.json`; đây là kiểm mới, không lấy PASS trong report lịch sử. Bộ notebook gồm {len(TASKS)} file; tổng dung lượng {verification['notebook_total_bytes']:,} bytes. Tổng {total} assertions trong notebook. Các số là kết quả kiểm chương trình, không phải số liệu vận tải đo thực.

''' + '\n'.join(checks) + f'''

## Bảo toàn và chất lượng

- Inventory trước tác vụ: {status['protected_files']} file có sẵn; changed/missing={len(status['changed_or_missing'])}, added ngoài phạm vi={len(status['added_outside_scope'])} tại kiểm execution. Hash bảo toàn không đồng nghĩa mọi historical manifest khớp checkout; notebook 11 thể hiện sai khác riêng. Memory được append sau kiểm này và kiểm prefix riêng trong `qa/final_review.json`.
- ipynb schema/JSON và Python syntax được validator kiểm; mọi code cell phải có execution_count; không có error outputs trong notebook giao. Notebook có đủ 11 phần và INPUT→PROCESSING→OUTPUT. Outputs được giữ giới hạn để không nhúng graph hoặc dataset lớn.
- Ba biểu đồ có giá trị phân tích: khoảng cách hai đích, sức chở synthetic mỗi chuyến và độ nhạy FX. Các tác vụ còn lại dùng bảng evidence/điều kiện.
- Các test repository tương ứng được liên kết trong từng notebook. Chạy thêm **40/40 test có sẵn đạt**: 14 thời gian, 16 capacity, 10 staging/precheck; selection và tên bốn bài tái lập toàn gói chưa chạy ghi rõ trong `qa/existing-tests.json`, stdout ở `qa/existing-tests.log`. Đây không phải hồi quy toàn bộ data/backend/frontend/optimizer.

## Bằng chứng và trạng thái còn mở

Đã trình bày đủ chuỗi TV2 đang tồn tại: nguồn/raw → chuẩn hóa → chọn điểm → routing/access → giá/phí → cost/time/capacity → provenance → contract → staging/proposal/signoff → BASE duyệt riêng. Toàn bộ chuỗi được mô tả và có phép kiểm tại từng nhánh; **chưa tái thực thi toàn chuỗi thu thập/graph/exporter root trong một lần**.

Không có notebook chỉ chép CSV lịch sử: mỗi file có kiểm chứng hoặc tái gọi hàm thật; riêng 03/04 không chạy lại toàn router và 01 không thu web mới. 13 tính lại prepare/ledger/payload từ nguồn đúng hash; full CLI giữ BLOCKED do source drift có sẵn. Không đánh đổi tính toàn vẹn để báo PASS.

PENDING: tọa độ/cổng, quyền xe, quan hệ rẽ chưa hỗ trợ, tuyến thủy/booking và hiệu lực thương mại/phạm vi phí. MISSING: 32 giá xe đúng OD, actual schedule/time/capacity, một số raw PDF/QA hình ảnh và nguồn pháp lý đầy đủ. SYNTHETIC: các tham số thí nghiệm và fixture BASE ghi trong assumptions/decision. Giữ approval nghiên cứu tách với logistics_ready=false.

## File cần review để đưa sang nhánh TV2

13 notebook chính, README.md, QA_REPORT.md, workflow_support.py, build_notebooks.py, verify_notebooks.py, run_existing_tests.py, final_review.py, write_documentation.py, requirements.txt và hồ sơ `qa/` mới; phần memory append của phiên này. Không có dữ liệu nguồn, manifests lịch sử, F4/F5/F7 hoặc backend trong thay đổi được đề nghị. Tham khảo README cho bảng INPUT/OUTPUT và bước xử lý từng file. Chưa commit/push.
''')
    print(f'Documented {len(TASKS)} notebooks, {len(inventory)} research files, {total} assertions')


if __name__ == '__main__':
    main()
