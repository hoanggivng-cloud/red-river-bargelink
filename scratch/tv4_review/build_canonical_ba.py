import csv
import hashlib
import io
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COMMIT = subprocess.check_output(['git', 'rev-parse', 'origin/main'], cwd=ROOT, text=True).strip()
BASE = f'https://github.com/hoanggivng-cloud/red-river-bargelink/blob/{COMMIT}/'

def read(path):
    return subprocess.check_output(['git', 'show', f'{COMMIT}:{path}'], cwd=ROOT).decode('utf-8-sig')

files = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', COMMIT, 'docs/ba', 'docs/qa'], cwd=ROOT, text=True).splitlines()
sources = {p: read(p) for p in files if p.endswith(('.md', '.csv'))}
anchors = {
    'srs-v0.1.md': 'srs', 'use-case-specifications.md': 'use-cases',
    'business-glossary-and-data-dictionary.md': 'dictionary', 'business-workflows.md': 'workflows',
    'road-routing-business-rules.md': 'routing', 'decision-register.md': 'decisions',
    'ui-acceptance-spec.md': 'ui', 'source-baseline-and-gaps.md': 'baseline',
    'open-questions-and-risks.md': 'risks', 'srs-uc-checklist.md': 'review',
    'tv4-handover-review.md': 'review', 'requirements-traceability-matrix.csv': 'rtm',
    'uat-test-cases.csv': 'uat', 'use-case-overview.png': 'diagram', 'use-case-overview.drawio': 'diagram',
}

def normalize(content):
    for p in files:
        name = p.rsplit('/', 1)[-1]
        anchor = anchors[name]
        content = re.sub(r'\]\((?:\.\./(?:ba|qa)/)?' + re.escape(name) + r'\)', f'](#{anchor})', content)
        content = content.replace(f'`{p}`', f'[{name}](#{anchor})')
    content = re.sub(r'^(#{1,5}) ', r'##\1 ', content, flags=re.M)
    return content.strip()

sections = []
def section(anchor, title, content):
    sections.append(f'<a id="{anchor}"></a>\n\n## {title}\n\n{content.strip()}\n')

header = f'''# BA TV4 — Red River BargeLink — bản hợp nhất đề nghị duyệt

| Thuộc tính | Giá trị |
|---|---|
| Mã / phiên bản | TV4-BA / 0.2-review |
| Ngày rà soát | 08/12/2026 |
| Trạng thái | DRAFT — CHỜ NGƯỜI DÙNG KIỂM DUYỆT |
| Nguồn Git đã đối chiếu | `main@{COMMIT}` ([snapshot](https://github.com/hoanggivng-cloud/red-river-bargelink/tree/{COMMIT}/docs/ba)) |
| Tài liệu gốc chọn làm nền | [SRS TV4-04]({BASE}docs/ba/srs-v0.1.md) |
| File đề nghị giữ sau khi duyệt | `docs/ba/BA-TV4.md` |

Đây là một bản BA hợp nhất để xem xét thay thế 15 file TV4 trong `docs/ba/` và `docs/qa/`.
Chưa file gốc nào bị xóa; bản hợp nhất được đề nghị trên nhánh `docs/tv4-ba-canonical-review`, chưa merge vào main.
Việc hợp nhất không phê duyệt yêu cầu, Q1–Q7/P1–P6, contract hoặc dữ liệu vận hành.
Các FR/NFR và luồng UC được kế thừa từ bản đã merge PR #15; những quyết định chưa chốt giữ nguyên trạng thái.

Mục lục: [Căn cứ](#baseline) · [SRS](#srs) · [Use Case](#use-cases) · [Sơ đồ](#diagram) ·
[Thuật ngữ/dữ liệu](#dictionary) · [Workflow](#workflows) · [Định tuyến](#routing) ·
[Quyết định](#decisions) · [UI](#ui) · [UAT](#uat) · [RTM](#rtm) · [Rủi ro](#risks) · [Giữ/xóa](#review).

Các số mục kế thừa bên trong mỗi phần chỉ áp dụng trong phần đó.
'''

section('baseline', '1. Căn cứ và nguyên tắc chọn bản', '''SRS trên main là nền vì chứa FR có ID, nguồn, trạng thái, đầu vào, xử lý, đầu ra, lỗi và tiêu chí chấp nhận; tài liệu bàn giao và checklist không thay thế SRS.

Các sửa đổi biên tập trong bản hợp nhất:

- Xác nhận `docs/ba/` và `docs/qa/` đã có trên main sau PR #15; bỏ khẳng định ngược lại.
- Thống nhất mã UC-01…UC-11 theo SRS/đặc tả hiện hành; F6 và F7 cùng UC-06. Không khôi phục UC-12 đã bị bỏ theo lịch sử SRS ngày 07/12.
- F10 vẫn có 5 FR và TC018, nhưng thiếu UC được chốt; đây là khoảng trống cần duyệt, không coi là đã đủ đặc tả.
- Chuyển workflow/RTM từ mã UC cũ sang mã hiện hành theo chức năng, không đổi hành vi nghiệp vụ.
- Dùng báo cáo identity-routing-v1 ngày 22/11 làm mốc số liệu thay cho số liệu cũ 2 CHANGED/14 UNCHANGED.
- Bảo toàn 75 FR, 13 NFR, 11 đặc tả UC và 23 test case nguồn; RTM chi tiết chỉ rõ test mới liên kết ở mức F.

Hiện trạng chỉ được xác nhận bằng đọc code/tài liệu tại snapshot: backend có các module nghiệp vụ và Planning GET; `PlansController` chưa có public POST. Worker mặc định tắt theo `docs/api/planning-execution-durable-v1.md`. Frontend và OCR đã có thay đổi được merge vào main. Lần rà soát này không chạy ứng dụng, solver, OCR hoặc UAT nên không xác nhận chúng hoạt động đạt yêu cầu.

Nguồn ngoài Git chưa cung cấp đầy đủ: đề xuất đồ án, phiếu giao việc, file gốc bảng trả lời và sơ đồ UC cũ. Các API/schema phải theo contract do owner quản lý; bản BA này không thay thế tài liệu kỹ thuật.''')

srs = sources['docs/ba/srs-v0.1.md']
srs = re.sub(r'\| BA-DOCS \|.*?\n', '| BA-DOCS | Bộ BA/QA đã có trên main tại snapshot rà soát; xem các phần của bản hợp nhất này. |\n', srs)
srs = srs.replace('Các tệp từ README đến ROUTE đã kiểm có ở nhánh `main` (07/12/2026). Các tệp ghi nhánh khác chưa có ở `main`.', 'Đối chiếu đường dẫn theo snapshot main ghi ở đầu bản hợp nhất; ghi chú nguồn trên nhánh optimizer vẫn cần phân biệt với main.')
srs = re.sub(r'(### 2\.2 Hiện trạng triển khai\n).*?(?=\n### 2\.3)', r'\1Đã có code backend nghiệp vụ, Planning GET, frontend và OCR trong main. Public Planning POST chưa có; worker mặc định tắt. Đây là xác nhận sự tồn tại của code, chưa phải nghiệm thu. Xem phần Căn cứ.\n', srs, flags=re.S)
srs = srs.replace('Bộ kịch bản TV1: chưa ký duyệt xuất dữ liệu; research_approved = false.', 'Mốc sign-off ban đầu chưa duyệt; riêng BASE sau đó đã APPROVED_RESEARCH_ONLY theo decision.json ngày 24/11, không phê duyệt vận hành (xem OQ-16).')
srs = srs.replace('### 7.2 Endpoint đang được nêu (tất cả DRAFT / dự kiến)', '### 7.2 Endpoint tham chiếu (phân biệt code hiện có với đề xuất)\n\nPlanning GET đã có code; public Planning POST vẫn đề xuất. Tên endpoint còn lại cần đối chiếu controller/contract của owner, không suy ra đã nghiệm thu từ bảng này.')
srs = srs.split('### 10.2 Lịch sử thay đổi')[0].rstrip()
section('srs', '2. Yêu cầu phần mềm — SRS', normalize(srs))

uc = sources['docs/ba/use-case-specifications.md']
uc = uc.replace('SRS cũ, đề xuất đồ án và Q1–Q7/P1–P6 vẫn NOT_PROVIDED.', 'SRS cũ đã tìm thấy trong lịch sử Git; Q1–Q7/P1–P6 có trong Decision Register; đề xuất đồ án và file nguồn sơ đồ cũ chưa được cung cấp đầy đủ (OQ-01).')
section('use-cases', '3. Đặc tả Use Case', normalize(uc))

labels = re.findall(r'^\| (UC-\d+) \| ([^|]+) \|', uc, re.M)[:11]
diagram = ['```mermaid', 'flowchart LR', '  A1["Điều phối viên forwarder"]', '  A3["Admin — quyền chi tiết chờ duyệt"]', '  A4["Cán bộ quản lý — quyền chi tiết chờ duyệt"]', '  A2["Đại diện ICD/sà lan — chưa chốt UC"]', '  subgraph SYSTEM["Red River BargeLink"]']
for code, label in labels:
    diagram.append(f'    {code.replace("-", "")}["{code}: {label.strip()}"]')
diagram.append('  end')
for code, _ in labels:
    diagram.append(f'  A1 --- {code.replace("-", "")}')
diagram += ['  A3 -.-> UC01', '  A4 -.-> UC06', '  A4 -.-> UC09', '  A4 -.-> UC10', '  A4 -.-> UC11', '```']
section('diagram', '4. Tổng quan UC trong cùng tài liệu', 'Sơ đồ quan hệ tóm tắt theo đặc tả UC hiện hành; nét đứt biểu thị quyền chi tiết còn chờ duyệt. F10 chưa có UC được chốt; F14 Optional, F15 ngoài phạm vi. OCR/Optimizer là thành phần nội bộ.\n\n' + '\n'.join(diagram))

section('dictionary', '5. Thuật ngữ và từ điển dữ liệu', normalize(sources['docs/ba/business-glossary-and-data-dictionary.md']))
wf = sources['docs/ba/business-workflows.md']
for old, new in [('UC02, UC03', 'UC-02'), ('UC04, UC05', 'UC-03'), ('UC06, UC07', 'UC-04, UC-05'), ('UC08', 'UC-06'), ('UC06, UC09', 'UC-04, UC-06'), ('UC10, UC11, UC12', 'UC-07, UC-08, UC-09, UC-10, UC-11; F10 chưa có UC')]:
    wf = wf.replace(old, new)
wf = wf.replace('Dữ liệu lịch và sức chứa sà lan hiện được ghi nhận là NOT_PROVIDED.', 'Đã có bộ nghiên cứu lịch/sức chở; chưa đồng nghĩa dữ liệu vận hành được duyệt. Riêng BASE là APPROVED_RESEARCH_ONLY; xem OQ-16.')
section('workflows', '6. Quy trình nghiệp vụ', normalize(wf))
routing = sources['docs/ba/road-routing-business-rules.md']
routing = re.sub(r'## 4\. .*?(?=\n## 5\.)', '''## 4. Mốc kết quả định tuyến đối chiếu

Nguồn: `data/research/identity-routing-v1-2026-11-22/report.md`. So với baseline cũ, 13/16 tuyến thay đổi khoảng cách và 3 không đổi. Đây là tiêu chí so sánh khoảng cách, không phải tiêu chí cho phép xe.

Theo truck_access_status: 14 UNVERIFIED và 2 KNOWN_PROHIBITION (KCN004/KCN005 → ICD001_GATE). Sau lọc cạnh no/private, 16 tuyến vẫn UNVERIFIED. verification_status = PENDING cho 16/16; 0 VERIFIED. Không diễn giải tuyến tính được hoặc khoảng cách thay đổi là tuyến đã được xác minh.
''', routing, flags=re.S)
section('routing', '7. Quy tắc định tuyến', normalize(routing))
section('decisions', '8. Sổ quyết định Q1–Q7/P1–P6', normalize(sources['docs/ba/decision-register.md']))
section('ui', '9. Tiêu chí chấp nhận giao diện', normalize(sources['docs/ba/ui-acceptance-spec.md']))

def table(rows, fields):
    def cell(value):
        return str(value or '—').replace('|', '\\|').replace('\n', '<br>')
    return '\n'.join(['| ' + ' | '.join(fields) + ' |', '| ' + ' | '.join(['---'] * len(fields)) + ' |'] + ['| ' + ' | '.join(cell(r.get(f, '')) for f in fields) + ' |' for r in rows])

tests = list(csv.DictReader(io.StringIO(sources['docs/qa/uat-test-cases.csv'].strip())))
section('uat', '10. UAT — 23 test case nguồn', '''Bảo toàn nội dung và trạng thái từ CSV gốc. TC023 là kiểm tra phạm vi F15, không thực hiện tích hợp ePort; NOT_RUN là trạng thái bản ghi nguồn, không phải một UAT bắt buộc cho MVP. TC022 chỉ áp dụng khi F14 được duyệt. Tất cả actual_result/evidence còn trống. Tiền điều kiện và kết quả mong đợi tổng quát còn cần tách ca dữ liệu cụ thể trước khi nghiệm thu từng FR.

''' + table(tests, list(tests[0])))

rtm = list(csv.DictReader(io.StringIO(sources['docs/qa/requirements-traceability-matrix.csv'].strip())))
ucmap = {1:'UC-01',2:'UC-02',3:'UC-03',4:'UC-04',5:'UC-05',6:'UC-06',7:'UC-06',8:'UC-07',9:'UC-08',10:'CHƯA CÓ UC — CHỜ DUYỆT',11:'UC-10',12:'UC-09',13:'UC-11',14:'OPTIONAL — KHÔNG CÓ UC RIÊNG',15:'OUT_OF_SCOPE'}
for row in rtm:
    row['use_case_id'] = ucmap[int(row['requirement_id'][1:])]
    row['srs_reference'] = '#srs'
detail = []
frs = re.findall(r'^\*\*(FR-F(\d+)-\d+) — ([^\n]+?)\*\*', srs, re.M)
for fr, f, title in frs:
    group = next(r for r in rtm if r['requirement_id'] == f'F{f}')
    detail.append({'FR':fr, 'Yêu cầu':title, 'UC':ucmap[int(f)], 'TC ở mức F':group['test_case_id'], 'Bao phủ FR':'OUT_OF_SCOPE' if f=='15' else 'CẦN RÀ SOÁT TỪNG FR', 'Kết quả':'CHƯA CHẠY'})
section('rtm', '11. Ma trận truy vết F/FR → UC → UAT', '''Bảng cấp F kế thừa liên kết test nguồn và sửa mã UC theo SRS. Các trạng thái requirement_status trong bảng là trạng thái nguồn, không phải phê duyệt mới. Test chỉ được nối theo F; không tuyên bố mọi FR đã có test đầy đủ. F10 có test dự kiến nhưng vẫn thiếu đặc tả UC. OQ-21 chỉ được xử lý biên tập trong bản đề nghị này, chưa được owner duyệt.

''' + table(rtm, list(rtm[0])) + '\n\n### Truy vết 75 FR\n\n' + table(detail, list(detail[0])))

risks = sources['docs/ba/open-questions-and-risks.md']
risks = re.search(r'## 3\. Risks.*?(?=\n## 4\.)', risks, re.S).group(0)
section('risks', '12. Vấn đề mở và rủi ro', '''Danh sách vấn đề mở có hiệu lực tham chiếu trong bản này là OQ-01…OQ-21 tại phần SRS. Không nhập thêm OQ01…OQ10 của bản rủi ro cũ vì cách đánh số trùng nghĩa khác. Các Q/P chưa được phê duyệt vẫn theo phần Sổ quyết định.

Các số đo OCR, hiệu năng và audit bảo mật kế thừa trong SRS là báo cáo lịch sử có nguồn, chưa đo lại trong lượt rà soát 08/12/2026. Mọi TARGET giữ nguyên; không ghi PASS. Các vấn đề kỹ thuật mới phải đối chiếu code/contract của owner, đặc biệt lifecycle/idempotency Planning đã có foundation nhưng chưa public POST.

''' + normalize(risks))

manifest = []
for p in files:
    raw = subprocess.check_output(['git','show',f'{COMMIT}:{p}'],cwd=ROOT)
    manifest.append({'File hiện tại trên main':f'[{p}]({BASE}{p})', 'Đề nghị sau khi duyệt':f'Thay bằng phần {anchors[p.rsplit("/",1)[-1]]}', 'SHA256 nguồn':hashlib.sha256(raw).hexdigest()})
section('review', '13. Danh sách giữ/xóa để kiểm duyệt', '''**GIỮ ĐỀ NGHỊ:** `docs/ba/BA-TV4.md` sau khi người dùng duyệt nội dung và việc thay thế. **CHƯA XÓA:** toàn bộ 15 file dưới đây.

Các file cũ có vai trò bổ sung cho nhau, không phải 15 bản SRS trùng nhau. Chỉ xóa sau khi bản hợp nhất được duyệt, đã kiểm tra liên kết tham chiếu từ tài liệu khác, và thay đổi được đưa lên nhánh/PR theo quy trình repo. Không xóa `docs/api/`, `docs/model/`, `docs/uat/README.md`, code hoặc dữ liệu. `scratch/tv4_review/` là bản cục bộ chưa tracked, không nằm trên main.

Sơ đồ cũ được thay bằng sơ đồ quan hệ trong tài liệu; bản PNG/drawio gốc vẫn truy cập qua link snapshot bên dưới và lịch sử Git. Nếu cần tiếp tục chỉnh sơ đồ bằng draw.io, phải giữ asset drawio khi duyệt phương án xóa.

''' + table(manifest, list(manifest[0])) + '''

### Kiểm tra bản hợp nhất

- Đối chiếu main thực tế tại commit ghi đầu tài liệu; đọc nội dung bằng Git, không dựa vào thời gian sửa file cục bộ.
- Kiểm tra số ID FR/NFR/UC/TC và không mất ID khi hợp nhất.
- Kiểm tra không còn mã UC cũ không gạch trong workflow/RTM, các link nội bộ đều có anchor.
- Không chạy UAT, không xác nhận độ đúng nghiệp vụ của các quyết định chưa chốt, không sửa contract/code.
- Việc dọn file và sửa backlink vẫn chưa thực hiện, chờ người dùng duyệt tài liệu và danh sách thay thế.
''')

output = '\n'.join(line.rstrip() for line in (header + '\n\n'.join(sections)).splitlines()) + '\n'
target = ROOT / 'docs/ba/BA-TV4.md'
target.write_text(output, encoding='utf-8')
assert len(frs) == 75, len(frs)
assert len(tests) == 23
assert len(labels) == 11
assert set(re.findall(r'FR-F\d+-\d+', sources['docs/ba/srs-v0.1.md'])) <= set(re.findall(r'FR-F\d+-\d+', output))
assert set(re.findall(r'NFR-\d+', sources['docs/ba/srs-v0.1.md'])) <= set(re.findall(r'NFR-\d+', output))
assert not re.search(r'\bUC\d{2}\b', wf)
defined = set(re.findall(r'<a id="([^"]+)"', output))
assert set(re.findall(r'\]\(#([^\)]+)\)', output)) <= defined
print(json.dumps({'file':str(target), 'source_commit':COMMIT, 'source_files':len(files), 'FR':len(frs), 'NFR_unique':len(set(re.findall(r'NFR-\d+',srs))), 'UC':len(labels), 'TC':len(tests), 'bytes':target.stat().st_size, 'deleted_files':0}, ensure_ascii=False))
