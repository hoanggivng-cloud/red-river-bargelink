import nbformat as nbf
from pathlib import Path
HERE = Path(__file__).resolve().parent
nb = nbf.v4.new_notebook()
M = lambda s: nb.cells.append(nbf.v4.new_markdown_cell(s.strip()))
C = lambda s: nb.cells.append(nbf.v4.new_code_cell(s.strip()))

M("""
# 14 · Sổ nguồn dữ liệu và tọa độ TV2 (Source & Coordinate Ledger)

**Mục đích.** Một nơi duy nhất để mọi thành viên (TV1, TV4, TV5, TV6) tra **nguồn nào, ở đâu, ai là nhà phát hành, đã kiểm lại ra sao, được dùng đến mức nào**, cùng **tọa độ** của 12 điểm nghiên cứu.
Kiểm lại ngày **04/12/2026**. Notebook chỉ **đọc** các CSV trong thư mục này; không sửa `data/`.

**Quy tắc áp dụng (AGENTS.md mục 5):** không bịa số liệu/nguồn; mỗi số có URL, thời điểm truy cập, trích dẫn nguyên văn, file bằng chứng; blog doanh nghiệp tối đa `medium`; `*.bacninh.gov.vn` chặn bot → chỉ thu thủ công.
**Phạm vi loại trừ theo yêu cầu:** tọa độ Google Maps do người dùng đã xác thực — chỉ **lưu** (mục 7), không kiểm lại.

| Tệp trong thư mục | Nội dung |
|---|---|
| `source_ledger.csv` | 50 URL nguồn duy nhất: nhà phát hành, tier, loại, ngày truy cập, file bằng chứng, nơi ghi nhận |
| `registry_row_checks.csv` | từng dòng registry không-synthetic: trích dẫn có nằm trong bằng chứng không |
| `evidence_sha256_check.csv` | băm lại 36 file bằng chứng so với SHA đã ghi |
| `live_recheck.csv`, `binary_recheck.csv` | tải lại trực tiếp từng URL (robots.txt) và PDF/PNG |
| `visual_verification.csv` | đối chiếu bằng mắt các PDF scan (không có text layer) |
| `coordinates_ledger.csv` | 12 tọa độ nghiên cứu + nguồn + dịch chuyển so với điểm cũ |
| `live_evidence/` | 5 PDF gốc mới tải (MSC, CMA) — trước đây chỉ có bản trích xuất web |
""")

M("## 1. INPUT")
C("""
import pandas as pd, json
from pathlib import Path
pd.set_option('display.max_colwidth', 90); pd.set_option('display.width', 200)
H = next(p for p in (Path.cwd()/'source_ledger', Path.cwd(), Path.cwd()/'notebooks/tv2_research_workflow/source_ledger') if (p/'source_ledger.csv').exists())
L  = pd.read_csv(H/'source_ledger.csv', dtype=str).fillna('')
Q  = pd.read_csv(H/'registry_row_checks.csv', dtype=str).fillna('')
S  = pd.read_csv(H/'evidence_sha256_check.csv', dtype=str).fillna('')
V  = pd.read_csv(H/'live_recheck.csv', dtype=str).fillna('')
B  = pd.read_csv(H/'binary_recheck.csv', dtype=str).fillna('')
X  = pd.read_csv(H/'visual_verification.csv', dtype=str).fillna('')
K  = pd.read_csv(H/'coordinates_ledger.csv', dtype=str).fillna('')
summary = json.loads((H/'audit_summary.json').read_text(encoding='utf-8'))
summary
""")

M("""
## 2. Chính sách tier nguồn

| Tier | Nghĩa | Dùng làm gì |
|---|---|---|
| **A** | Cơ quan nhà nước, nhà khai thác cảng/ICD, bảng giá niêm yết chính thức | Căn cứ chính |
| **B** | Hãng tàu/công ty vận tải lớn, website chính thức của công ty | Căn cứ chính cho cước/lịch công bố; `company_web/estimated/medium` |
| **C** | Bài viết/blog thương mại thứ cấp | **Chỉ tham khảo**, `auto_include=false`, không là căn cứ cho mô hình |
| **O** | Dữ liệu mở cộng đồng (OpenStreetMap) | Graph đường bộ; tag hạn chế chưa kiểm hiện trường |
| **U** | Google Maps do người dùng chọn và xác thực | Tọa độ nghiên cứu |

Không có nguồn nào là bài báo học thuật: dự án chỉ dùng số liệu công bố của cơ quan/nhà khai thác/hãng tàu. Không có mục nào được thêm từ trí nhớ hay phỏng đoán.
""")

M("## 3. Sổ nguồn theo tier")
C("""
tiers = {'A':'A – nhà nước / nhà khai thác chính thức','B':'B – hãng tàu / công ty lớn','C':'C – blog thương mại thứ cấp','O':'O – OpenStreetMap','U':'U – Google Maps (người dùng)'}
L['tier_name'] = L['tier'].map(tiers).fillna('CHƯA PHÂN LOẠI')
assert not (L['tier_name']=='CHƯA PHÂN LOẠI').any(), 'có host chưa phân loại'
print(L.groupby('tier_name').size().to_string())
L[['tier','publisher','source_url','source_type','confidence_level','published_at','accessed_at_utc','registry_rows']].sort_values(['tier','publisher'])
""")

M("## 4. Kiểm byte và trích dẫn")
C("""
ok = (S.result=='PASS').sum()
print(f'Băm lại evidence: {ok}/{len(S)} khớp SHA đã ghi')
display(S[S.result!='PASS'])
web = Q[Q.source_type.isin(['official','company_web','article'])]
print('\\nTrích dẫn của dòng web (official/company_web/article) có nằm trong bằng chứng lưu:')
print(web.quote_in_evidence.value_counts().to_string())
assert web.source_url.str.startswith('http').all() and (web.accessed_at!='').all() and (web.quote!='').all(), 'dòng web thiếu URL/accessed_at/quote'
assert (web.quote_in_evidence=='FAIL').sum()==2   # hai dòng QV_YARD: text layer PDF bị nhiễu dấu mộc ở số 740.000; đã đối chiếu bằng mắt (mục 6)
""")
M("""
**Đọc kết quả.**
- 4 file HTML của `road-price` (antvina, hlshipping, ttl-bacninh, ttl-regional) có SHA khác SHA ghi lúc thu thập (lệch 1–344 byte). Đây là sai khác **đã biết** (xem `provenance-recovery-v1-2026-11-24/report.md`). Nội dung vẫn đọc được và **mọi trích dẫn vẫn tìm thấy** trong file; chỉ **không chứng minh được** byte-giống-bản-tải-gốc. Các nguồn này đều thuộc tier B/C và `auto_include=false`.
- Hai file bằng chứng của Báo Chính phủ lưu dạng **gzip** đúng như nhận từ server; phải giải nén mới đọc (script đã xử lý).
- 67 dòng PDF/PNG **không có text layer** (scan) — kiểm bằng mắt ở mục 6, không phải bằng máy.
""")

M("## 5. Tải lại trực tiếp (04/12/2026)")
C("""
print(V.result.value_counts().to_string())
display(V[~V.result.str.startswith('LIVE_OK')][['host','result','robots_status','source_url']])
print('\\nPDF/PNG tải lại:')
display(B[['source_url','http_status','bytes','identical_to_stored_evidence','pdf_text_layer','quotes_tested','quotes_found']].assign(source_url=lambda d: d.source_url.str[-70:]))
""")
M("""
**Đọc kết quả.**
- 16 trang web có **đủ trích dẫn** còn nguyên trên trang trực tiếp. 11 trang không có trích dẫn trong registry để so (trang chỉ làm ngữ cảnh hoặc chỉ lưu vết).
- 8 URL `bqlckcn.bacninh.gov.vn` **không** tải lại (chặn bot, quy tắc dự án) → giữ snapshot 19/10/2026, cần thu thủ công nếu muốn kiểm lại.
- `antvina.com`: lần này lấy `robots.txt` bị lỗi SSL → **không tải lại**; trạng thái trước (22/11/2026) ghi robots cho phép.
- PDF/PNG của **HICT, Tân Cảng Quế Võ, Petrolimex, Công báo Hải Phòng, NQ-52, HHIT**: bản tải lại **giống hệt từng byte** với evidence đã lưu → xác nhận file lưu là bản gốc.
- **MSC và CMA**: trước đây chỉ có bản *trích xuất web*, không có byte PDF gốc. Lần này tải được PDF gốc (`live_evidence/`) và **cả 2 trích dẫn mỗi file đều tìm thấy** trong text layer của PDF.
""")

M("## 6. Xác nhận bằng mắt các PDF scan")
C("""
print(X.result.str.startswith('MATCH').sum(), '/', len(X), 'nhóm số liệu khớp bản gốc')
assert X.result.str.startswith('MATCH').all()
X[['fact_id','document','page','values_seen_on_page','result']]
""")
M("""
Các bảng phí HICT (`128/QĐ-HICT`, `532/QĐ-HICT`), Tân Cảng Quế Võ (`21/KD-CNMB`, `1548/QĐ-TCg`) và bảng giá Petrolimex là **ảnh scan**, máy không đọc chữ được. AI đã đọc ảnh trang render từ **đúng file byte-giống bản gốc** và so với `fees.csv`, `fuel_tiers.csv`, `facts.json`: **không có sai số**. Việc này là kiểm của AI; nên có **một thành viên đối chiếu chéo** trước khi coi là nghiệm thu.

Đính chính quan trọng cho MSC: PDF có hai bảng — **USD 65/130** là mục 3 (ICD → Vũng Tàu/Đồng Nai), **không dùng**; **USD 70/100** ở mục 4–5 (ICD Quế Võ → Hải Phòng NDV/HICT/HTIT/HHIT) mới đúng tuyến. Đã xác nhận cả hai bản `05/2026` (đến 30/06/2026) và `08/2026` (đến 31/12/2026), giá đã gồm thuế, **không nêu thuế suất**.
""")

M("""
## 7. Tọa độ (12 điểm nghiên cứu)

Nguồn: Google Maps (Satellite/Street View) do người dùng chọn và xác thực ngày 22/11/2026. Theo yêu cầu, **không kiểm lại**; chỉ lưu kèm trạng thái. `RESEARCH_APPROVED` chỉ cho phép dùng trong nghiên cứu; `verification_status=PENDING` và `logistics_ready=false` ở mọi điểm.
""")
C("""
assert len(K)==12 and (K.inside_bacninh_haiphong_bbox=='true').all()
assert (K.logistics_ready=='false').all()
K[['node_id','name','coordinate_role','latitude','longitude','research_approval_status','verification_status','shift_from_previous_m','source_line_in_identity_file']]
""")
C("""
# Bản đồ nhanh các điểm (Bắc Ninh → Hải Phòng)
import matplotlib.pyplot as plt
lat = K.latitude.astype(float); lon = K.longitude.astype(float)
fig, ax = plt.subplots(figsize=(7,5))
for t, c in (('KCN','tab:blue'),('ICD','tab:green'),('BERTH','tab:orange'),('TERMINAL','tab:red')):
    m = K.type==t; ax.scatter(lon[m], lat[m], c=c, label=t, s=40)
for _, r in K.iterrows(): ax.annotate(r.node_id, (float(r.longitude), float(r.latitude)), fontsize=7, xytext=(3,3), textcoords='offset points')
ax.set_xlabel('kinh độ'); ax.set_ylabel('vĩ độ'); ax.legend(); ax.set_title('12 điểm nghiên cứu (WGS84)'); plt.show()
""")
M("""
**Lưu ý tọa độ.** Dịch chuyển lớn nhất so với điểm cũ: KCN001 (~1,6 km), PORT001_BERTH (~0,9 km). KCN005 chỉ đại diện phân khu Yên Phong II-C. Tọa độ **không phải** xác nhận cổng chính thức hay quyền xe container. Chỉ `ICD001_GATE` có URL Google Maps được người dùng cung cấp; các điểm khác để trống `source_url`, không tự tạo.
""")

M("## 8. Tồn đọng và giới hạn (không che giấu)")
C("""
findings = pd.DataFrame([
 ('WARN','4 HTML road-price lệch SHA so với bản ghi','Không chứng minh byte gốc; nội dung/quote còn đủ. Tier B/C, auto_include=false'),
 ('WARN','Tier C: ANT, HL Shipping, vantaihaiphong (+2 trang chỉ lưu vết)','Blog thương mại thứ cấp — chỉ tham khảo; không dùng làm cước trong mô hình'),
 ('WARN','antvina.com chưa tải lại được (SSL khi lấy robots.txt)','Thử lại khi mạng ổn định'),
 ('WARN','8 trang bacninh.gov.vn chưa kiểm lại','Chặn bot; cần người thu thủ công'),
 ('GAP','Phí hạ tầng cảng Hải Phòng chỉ có bài báo (2017, 2022)','Cần văn bản gốc NQ148/NQ21 (đã ghi data_gaps)'),
 ('GAP','Cước xe đúng OD: 32/32 MISSING','Chưa có nguồn công khai; không điền số'),
 ('GAP','Lịch/capacity sà lan thực: MISSING','CMA 2 chuyến/tuần và MSC chỉ là quảng bá/biểu giá, không phải lịch chạy'),
 ('INFO','Kiểm bằng mắt PDF scan do AI thực hiện','Cần 1 thành viên đối chiếu chéo'),
], columns=['mức','vấn đề','xử lý/ghi chú'])
findings
""")

M("""
## 9. Cách dùng cho thành viên khác
1. Cần một con số → tìm `param_id`/`source_id` trong `registry_row_checks.csv`, đọc `quote` và `evidence_file`; mở file bằng chứng để tự xem.
2. Cần biết nguồn có đáng tin → xem `tier` trong `source_ledger.csv`. **Không** dùng tier C làm căn cứ.
3. Cần tọa độ → `coordinates_ledger.csv` (WGS84, vĩ độ trước, kinh độ sau).
4. Muốn chạy lại: `python -P build_source_ledger.py` (offline), `python -P live_recheck.py` rồi `python -P check_binaries.py` (cần mạng; tôn trọng robots.txt).
5. Số liệu trước 2025/2026 phải ghi năm khi trình bày (phí hạ tầng 2017/2022; ANT 2025).
""")

M("""
## 10. Nguồn mới tìm thêm (nghiên cứu 04/12/2026) — ỨNG VIÊN, chưa vào registry

Tìm các nghiên cứu/nguồn chính thức gần đây cho phần còn thiếu. Mỗi nguồn được tải trực tiếp (robots.txt), lưu bản gốc vào `research_evidence/`, băm SHA256 và đối chiếu từng trích dẫn. **Chưa ghi vào `data/source_registry.csv`**: cần nhóm quyết định và chạy `/check-data`.
""")
C("""
A = pd.read_csv(H/'research_additions_2026-12-04.csv', dtype=str).fillna('')
A[['id','tier','result','quotes_found','quotes_total','gap']]
""")
C("""
for _, r in A.iterrows():
    print('[' + r['id'] + '] ' + r['publisher'])
    print('  Điền khoảng trống: ' + r['gap'])
    print('  Giá trị: ' + r['values'])
    print('  Lưu ý: ' + r['caveat'])
    print()
assert (A[A.result!='SKIPPED_ROBOTS'].result=='ALL_QUOTES_FOUND').all()
""")
M("""
**R05 (Bộ Xây dựng)**: `moc.gov.vn` chặn robots với client của dự án nên **không tải trực tiếp**; câu trích chỉ đọc được qua công cụ tìm kiếm → cần thành viên mở bằng trình duyệt và lưu PDF trước khi dùng.
**Chưa tìm được nguồn chính thức cho cước xe đúng từng OD**; các bảng giá còn lại chỉ là bảng giá niêm yết của công ty vận tải (tier C).
""")

nbf.write(nb, HERE.parent/'14_Source_and_Coordinate_Ledger.ipynb')
print('ok')
