# TV2-NB-02 — Notebook 02 Repair & Validation

Hoàn tất báo cáo: **05/12/2026**. Các lần chạy và thư mục bằng chứng được bắt đầu ngày04/12, nên giữ tên phiên bản `nb02-repair-2026-12-04`, không đổi ngày nguồn lịch sử.

**Kết luận: PASS — riêng Notebook 02 trên bản sao input đã chứng minh đúng hash.** Chạy sạch hai kernel độc lập, mỗi lần đủ **8/8 code cells, 13/13 checks**, không traceback, kết quả hai lần bằng nhau. **Không kết luận checkout nguồn trực tiếp đã được phục hồi**: chín HTML của checkout mới sai SHA; chạy trực tiếp trên checkout đó vẫn phải dừng. Không sửa guard, dữ liệu hoặc manifest lịch sử để đạt PASS.

## 1. Đúng nhánh, đúng file, đúng revision

- File nguồn: `notebooks/tv2_research_workflow/02_Logistics_Locations.ipynb`.
- Nhánh chứa bộ14notebook: **`test/optimizer-f5-base-audit`**; local và remote-tracking cùng tip **`47dbb401d2aea2d2c60374c15da26a995a5a87a5`** tại lúc xác minh. Không fetch/push.
- `git log --all -- <Notebook02>` chỉ có commit tạo notebook **`62909c61c08dc394ae15adb1df740044174d5304`**; không tìm thấy một revision Notebook02 mới hơn trong refs hiện có. Dùng toàn bộ nền mới nhất47dbb40, không lấy bản notebook tổng hợp trên main thay thế.
- Tạo worktree **`E:/DATTSM/.cache/worktrees/tv2-nb02-repair`**, nhánh **`fix/data-tv2-nb02-validation`**, nền47dbb40. Việc tạo worktree được người dùng cho phép; không switch nhánh thư mục chính, merge hoặc đè sửa đổi có sẵn.
- Root lúc bắt đầu ở main/1c901399, sau khi người dùng tiếp tục thì root đã ở `docs/tv2-notebook-audit`/bc6680d. Đây là thay đổi trạng thái bên ngoài tác vụ; tác vụ NB02 không chạy git switch/merge/reset/commit/push. Bảo toàn root và worktree F5/integration khác; stash `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218` không đổi.

Đã đọc AGENTS/PROJECT_MEMORY, audit tổng thể, README/requirements của bộ notebook, report/schema/selection/approval của `identity-routing-v1-2026-11-22` và các hàm producer mà Notebook02 gọi.## Báo cáo nghiệm thu TV1-03 – F5 MILP offline

**Kết luận: F5 đã nằm trong worktree tích hợp và đạt nghiệm thu TV1-03 trên phạm vi offline và synthetic. Chưa commit hay push.**

### Hiện trạng khác mô tả trong yêu cầu
- **F4 đã được commit.** HEAD `81b5cff` là `feat(optimizer): integrate F4 …` (đã amend). Nó không còn là thay đổi chưa commit.
- **F5 đã được stage sẵn từ trước.** Có 27 file staged. Tôi đối chiếu `cmp` từng file với `f5-offline` thì cả 27 trùng byte.
- Vì vậy tôi không chép lại gì. Việc tôi làm là xác minh và bổ sung hai thay đổi nhỏ.

### Trả lời 14 câu
1. **Đã tích hợp F5 chưa:** rồi.
2. **Module đã có:** `f5_offline`, `f5_models`, `f5_cli`, `toy_milp`, `toy_validator`, `milp.py` (thay stub), `validator.py` (thay stub), 2 script (`run_f5.py`, `gen_f5_fixtures.py`), 8 fixture F5 cùng `milp_toy_synthetic.json`, 3 file test, `f5-offline-spec.md`, bản review verification và `milp-spec.md`.
3. **Module còn thiếu:** không. Có hai đồng bộ thêm ngoài danh sách staged: `README.md` (đã sửa từ trước, chưa stage) và `pyproject.toml` (tôi thêm, xem câu 12).
4. **Thay đổi thuật toán:** không. Mọi file F5 trùng byte với nguồn.
5. **F5 CLI:** chạy được. Thoát 0 khi OPTIMAL, 3 khi INFEASIBLE, 2 khi input lỗi. Đường `--validate-plan` cũng chạy.
6. **Input TV2:** hợp lệ theo `f5-offline.1` và không bị sửa. SHA256 là `0afcf30a…`, khớp `f5_input.sha256`.
7. **Khớp BASE:**
   - Nghiệm là OPTIMAL, objective **152.556.800 VND**, trùng chính xác.
   - CO₂e tính độc lập từ nghiệm là **3.000 kg**, thấp hơn ε = 3.024.
   - Phân bổ là **15 TEU sà lan** (SYN_J1 chở 5, SYN_J2 chở 10) và **23 TEU đường bộ**.
   - Input có đúng 16 lô, 25 container, 38 TEU.
8. **R1–R7:** validator độc lập báo `valid=true`, 0 vi phạm. Với BASE này R5 và R6 không bị kích hoạt (K=0, không có lock), như `report.md` đã nêu.
9. **Tests:**
   - Toàn bộ **264 PASS, 0 FAIL, 1 xfailed**.
   - F4 là 149 PASS. F5 và toy là 113 PASS + 1 xfail.
   - Xfail là `test_synthetic_provenance_registry`, có sẵn từ trước: 76 dòng `SYN_P04_*` chỉ nằm trong `stash@{0}`.
   - Nhỏ lệch với con số 151 của bạn: tôi đếm 149 cho hai file test F4. Tôi chưa tìm nguyên nhân của chênh lệch này.
10. **Ruff và Mypy:** Ruff check sạch, format sạch (25 file). Mypy "no issues" trên 14 file nguồn. `gen_f5_fixtures.py --check` đạt: 8 case, 752 trường số đã đăng ký.
11. **F4 có bị ảnh hưởng không:** không. `git diff HEAD` trên `docs/api`, `app.py`, `breakeven*.py` và hai test F4 là rỗng.
12. **File ngoài phạm vi:** không có file TV2, TV4, Backend hay OCR bị sửa. Hai việc tôi làm:
    - Tôi chép `pyproject.toml` từ nguồn, chỉ thêm dev-dep `mypy` và `[tool.mypy]`. Nếu thiếu thì Mypy không chạy được theo cấu hình repo.
    - Tôi chạy `gen_f4_examples.py --check`. Script không có cờ đó và đã ghi lại 20 file ví dụ F4. Tôi kiểm lại: nội dung hoàn toàn trùng HEAD, nên không có thay đổi thực.
13. **Đủ điều kiện nghiệm thu TV1-03:** đủ, với các lưu ý ở dưới.
14. **Chuyển TV1-04 (F7):** có thể, sau khi bạn duyệt.

### Lưu ý
- **Staged có hai file dữ liệu:** `data/param_catalog.csv` và `data/source_registry.csv`. Chúng chứa đăng ký tham số synthetic của F5 và trùng byte với nguồn. Tôi không thuộc nhóm file TV2 để loại, nhưng bạn nên xem lại khi commit.
- **Môi trường:** venv `services/optimizer/.venv` trỏ editable về worktree chính. Cần chạy với `PYTHONPATH=src`, tôi đã xác nhận import lấy đúng từ worktree đích.
- **Phạm vi kết quả:** đây là synthetic và `logistics_ready=false`, không phải xác nhận vận hành thật. Tôi không chạy 480 benchmark.
- **Artifact:** kết quả chạy BASE nằm ở `C:\Users\ADMIN\AppData\Local\Temp\claude\s\050936996826\scratchpad\base-out.json`. Artifact gốc của TV2 không bị ghi đè.
- **Git:** stash vẫn còn nguyên (1 entry), không chuyển nhánh, không sửa worktree nguồn.
- **Chưa cập nhật memory:** tôi chưa ghi vào `PROJECT_MEMORY.md`. Nếu muốn, tôi sẽ ghi kết quả này.

Tôi dừng ở đây để bạn duyệt trước khi sang TV1-04.

## 2. Nguyên nhân lỗi và giới hạn nguồn phát hiện khi chạy thật

### 2.1. Lỗi pyproj cũ: sai kernel, không phải lỗi thuật toán

Traceback lưu ở cell id`02-11` đi qua Python toàn cục `C:/Users/ADMIN/AppData/Local/Programs/Python/Python313/...` và `research_routes.py:24`, tại `from pyproj import Transformer`. Đã kiểm trực tiếp executable Python3.13.5 này: `find_spec('pyproj')` trả **None**.

Requirements đã có **`pyproj==3.7.2`**, cùng networkx/numpy và các dependency liên quan. Môi trường TV2 **`E:/DATTSM/.cache/tv2-notebooks-env/Scripts/python.exe`** có Python3.11.17, pyproj3.7.2, networkx3.6.1, pandas3.1.1, numpy2.4.6, matplotlib3.11.2, beautifulsoup4 4.15.0, nbformat5.11.1, nbclient0.11.0, ipykernel7.4.0. Đã import thật `pyproj.Transformer`, không chỉ đọc metadata.

**Khắc phục:** chọn đúng interpreter/kernel riêng, kiểm dependency trước xử lý và in executable/versions trong output. Không cài package vào Python toàn cục hoặc môi trường của worktree khác; không sửa `research_routes.py` để bỏ import và không đổi công thức/thuật toán.

### 2.2. Hai lần thử thất bại được giữ riêng, không biến thành PASS

1. `attempt-1-sandbox.json`: sandbox hệ điều hành chặn khởi tạo kernel với WinError5; **0cell chạy**, không có kết quả PASS. Chạy kernel bằng quyền cần thiết sau đó vẫn giữ policy chỉ đọc bên trong kernel.
2. `attempt-2-checkout-provenance.json`: kernel đúng đã chạy qua import, nhưng `normalizer.build()` dừng đúng tại SHA guard của HTML snapshot. Code cells sau lỗi được để trống, không giữ bảng PASS cũ.

Chín HTML dưới `data/collection/kcn_bac_ninh_cu_evidence/` trong checkout mới không khớp SHA ghi tại `kcn_bac_ninh_cu_report.json`. Bản cùng đường dẫn trong root chính **khớp đúng cả9 SHA kỳ vọng**. Git blob hoặc chuyển LF→CRLF đơn giản không khớp các SHA đó, nên **không tự gọi đây chỉ là lỗi EOL hoặc tự sửa nội dung**.

### 2.3. Cách dùng bản sao an toàn, không phục hồi đè lên nguồn

Theo yêu cầu cho phép bản sao thử nghiệm, runner tạo input view riêng tại `.cache/tv2-nb02-validation/runtime/source-view/`:

- Sao chép dữ liệu/code/helper hiện có từ worktree đã xác minh, không chạy collector.
- Trong **bản sao**, dùng9HTML từ root chính chỉ sau khi tính SHA và chứng minh bằng đúng SHA trong report thu thập; đường dẫn, hash checkout và hash read view được ghi ở `input_view.json`.
- Không thay CSV/JSON/HTML/manifest ở root hoặc repair worktree. Không đổi expectedhash. Không override ROOT/guard của producer; module được import bình thường từ input view và tự xác định root bản sao.
- Notebook và runner hiển thị rõ ROOT/view đang dùng. Mọi kết quả bên dưới là trên source view đó, không tuyên bố full original-root producer đã PASS.
- Bản sao được chặn ghi trong kernel và kiểm hash trước/sau như các nguồn gốc. Input view là cache có thể dựng lại theo runner và nguồn đúng SHA, không phải dataset mới hoặc bản ghi thu thập mới.

## 3. Những gì đã sửa, chỉ trong phạm vi Notebook02

### File đã tồn tại được sửa

**`notebooks/tv2_research_workflow/02_Logistics_Locations.ipynb`**:

- Thêm preflight Python≥3.11/dependency và import thật Transformer; thông báo rõ nếu sai kernel hoặc CWD ngoài repository. Không hardcode giá trị tọa độ để ép kết quả.
- Dùng đường dẫn nguồn theo repo root; kiểm hai CWD của input view. Absolute paths trong output chỉ ghi interpreter/view thực của lần chạy, không phải tọa độ hoặc đường dẫn dữ liệu hardcode trong code notebook.
- Xóa toàn bộ output/count/timing cũ của cả8codecell **trước** mỗi lần chạy. Thay bằng output sạch thực thi mới, kernel metadata đúng3.11.17; không còn bảng PASS lấy từ cell chưa chạy.
- Bổ sung bảng INPUT→PROCESSING→OUTPUT, provenance của snapshot/registry/selection, đơn vị degree/ha và giới hạn chưa xác minh vận hành.
- Giữ nguyên `normalize_locations.build()` và `research_routes.load_selection()`. Bổ sung kiểm schema,24cặp nguồn lat/lon, old/new trong endpoint comparison, cờ đổi tọa độ, CRS/role/researchapproval.
- In kết quả kiểm máy đọc `NB02_RESULT_JSON` từ các biến đã tính, không gán trước số lượng thực tế.

### Bằng chứng mới

Trong `notebooks/tv2_research_workflow/qa/nb02-repair-2026-12-04/` có runner riêng `validate_nb02.py`, environment/execution/integrity/protected-before/input-view JSON và hai lần thử FAIL đã nêu. Đây là **bằng chứng mới của NB02**, không cập nhật QA13notebook hoặc manifest lịch sử. Báo cáo Markdown riêng duy nhất là file này; memory chỉ ghi mốc tiếp tục.

**Không sửa:** Notebook03/04 hoặc notebook khác, `workflow_support.py`, requirements đã đúng, normalizer/routing algorithms, CSV/JSON/manifest nguồn, F4/F5/F7 hoặc graph. Không sửa dự án OCR/backend dù IDE đang mở tài liệu OCR.

## 4. Nội dung nghiên cứu và kết quả đối chiếu

| Thành phần | Nội dung và bằng chứng |
|---|---|
| Mục tiêu | Chuẩn hóa danh mục nền8KCN và tái lập12điểm được chọn cho nghiên cứu; tách gate/berth/reference access |
| Input | rawCSV, report thu thập, snapshots/quote, processed locations; selection/schema/approval, registry/identity, nodes và endpointcomparison |
| Thu thập | Đọc lịch sử URL/accessed_at/SHA/evidence đã có; không tải mới, không tự nhận đã kiểm Google Maps hoặc thực địa |
| Phương pháp | Producer gốc chuẩn hóa NFC/diện tích và field verification; selection lấy cặp lat/lon theo ID, quote và vai trò |
| Python | Mỗi bước có giải thích, gọi hàm tính trong bộ nhớ, bảng minh họa và đối chiếu saved CSV |
| Output | Bảng dữ liệu tái tạo/kiểm tra và output notebook; các artifact lịch sử chỉ được đọc, không xuất lại |
| Validation |13checks thực chạy, schema nodes, identity/scope/CRS, old/new và missing flags; hash preservation độc lập |
| Giới hạn | Pending/source gaps không thành VERIFIED; không xác nhận cổng container, connector, access, snap hoặc routing |

Hai kernel cho cùng kết quả:

| Chỉ số | Kết quả |
|---|---:|
| Danh mục nền tái chuẩn hóa |8KCN, toàn bộ records khớp `data/processed/locations.csv` |
| Điểm nghiên cứu tái tạo |12; mọi trường khớp `nodes.csv` |
| Dòng nguồn tọa độ |24 =2trường latitude/longitude ×12điểm |
| Endpoint comparison |12records;8điểm đổi tọa độ, khớp old/new và cờ nguồn |
| Kiểm tra thực chạy |13/13PASS mỗi kernel |
| Code cells |8/8, count tuần tự1–8 mỗi kernel |
| Error/traceback output |0 |
| Thiếu source_url |11điểm, giữ nguyên; không tự tạo URL |
| Thiếu accessed_at |12điểm, giữ nguyên; không dùng ngày quyết định thay ngày truy cập |
| Research approval/verification |12điểm RESEARCH_APPROVED, đồng thời PENDING |
| logistics_ready |false ở mọi điểm |
| Phạm vi KCN005 |Chỉ Yên Phong II-C |

Kết quả khớp report/schema/approval nguồn:8KCN +2gate +2berth. Không dùng dữ liệu normalized cũ như xác nhận cổng xe thật; không gán thiếu bằng0 hoặc nâng độ tin cậy của nguồn.

## 5. Safety, thực thi và toàn vẹn

Hai lần clean execution dùng fresh kernel độc lập, từ root inputview và từ `inputview/notebooks/tv2_research_workflow`. Thời gian ghi trong `execution.json` là thời gian thực thi notebook, **không phải thời gian vận chuyển logistics**.

Trước chạy đã đọc toàn bộ notebook/hàm liên quan: không gọi writer/main/crawler/geocoder/graph search. Runner còn kiểm AST các thao tác ghi phổ biến. Policy Python audit hook chặn ghi ngoài runtime/cache riêng, chặn mọi ghi vào inputview, chặn kết nối ngoài loopback và subprocess ngoài `git show` chỉ đọc. Đây là lớp kiểm trong Python, **không tuyên bố thay thế sandbox hệ điều hành**; snapshot hash độc lập kiểm hậu điều kiện.

Kết quả integrity: **3.240 file được bảo vệ giữ nguyên**, `changed=[]`, `unexpected_added=[]`, gồm tracked/source files ở repair worktree, dữ liệu/notebook root chính, các file worktree F5 có trong inventory và toàn bộ inputview. Các notebook khác đều nằm trong tập này. Không tạo dữ liệu giả hoặc ghi nguồn để vượt guard. Các nguồn mới của NB02 không cần web truy cập, nên không tự tạo accessed_at.

Notebook cuối lưu **161.414bytes (~158KiB)**, không có traceback, không nhúng GraphML hoặc binary evidence. Dung lượng phù hợp để review/commit sau khi người dùng quyết định; chưa commit/push. SHA256 notebook được khóa bằng bằng chứng execution mới, không sửa hash kỳ vọng của dữ liệu lịch sử.

## 6. Cách mở và tái kiểm

Mở notebook từ **repair worktree** trong IDE; không lấy đường dẫn notebook thiếu trên main để thay thế. Chọn kernel TV2 Python3.11 có requirements đã khai báo. Việc chỉ chọn đúng kernel **không** sửa9HTML drift của checkout.

Lệnh chạy an toàn từ repair worktree:

```powershell
E:/DATTSM/.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/qa/nb02-repair-2026-12-04/validate_nb02.py
```

Lệnh này tạo/kiểm source view đã xác thực, chạy **riêng NB02** hai fresh kernel và cập nhật bằng chứng NB02; nếu cần kernel process permissions thì dùng môi trường thực thi được phép. Không sửa source, không chạy notebook khác. Nếu không còn bản nguồn khớp SHA thì runner dừng, không đoán khôi phục.

Kiểm lại output/hash đã lưu mà không thực thi kernel:

```powershell
E:/DATTSM/.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/qa/nb02-repair-2026-12-04/validate_nb02.py --check
```

Kernel spec riêng/cache nằm ngoài các source đã bảo vệ. Không đăng ký hoặc sửa kernel toàn cục. Requirements chung không đổi vì đã khai báo đủ; không cần bỏ pyproj khỏi producer để né lỗi.

Kiểm tra cuối ngày 05/12/2026: lệnh `--check` **PASS** (hash file bảo vệ, output và SHA notebook khớp bằng chứng đã lưu); Ruff cho runner mới **PASS**, `git diff --check` **PASS**. `acceptance.json` ghi phạm vi nghiệm thu và SHA-256 của từng file bằng chứng/script mới. Việc format runner và lấy đường dẫn checkout chính từ Git common directory không thay đổi thuật toán notebook hoặc output đã thực thi. Checkout chính vẫn ở `docs/tv2-notebook-audit`/`bc6680d`, chỉ có `scratch/` chưa tracked như trước; stash không đổi.

## 7. Trả lời nghiệm thu

1. **Notebook nằm nhánh nào?** Nguồn trên `test/optimizer-f5-base-audit`/47dbb40; bản sửa trên `fix/data-tv2-nb02-validation` trong worktree riêng.
2. **Lỗi ban đầu?** ModuleNotFoundError pyproj; output PASS cũ còn sót sau cell lỗi.
3. **Nguyên nhân chính xác?** Python3.13 toàn cục thiếu pyproj; dependency đã khai báo và môi trường TV2 đúng có sẵn. Sau đó phát hiện độc lập lỗi hash9HTML của checkout mới, không phải lỗi thuật toán.
4. **Sửa file nào?** Chỉ Notebook02 là notebook hiện hữu bị sửa; thêm runner/evidence NB02, báo cáo này và ghi mốc memory riêng. Không sửa helper/requirements chung hoặc notebook khác.
5. **Đổi thuật toán?** Không; producer và guards giữ nguyên, chỉ thêm preflight, nội dung giải thích và validation.
6. **Đổi dữ liệu nguồn?** Không. Dùng bản sao đã chứng minh đúng SHA để chạy an toàn; mọi bản gốc và expected hashes giữ nguyên.
7. **Thực thi sạch?** Có, hai fresh kernel,8/8cell,13/13check,0traceback.
8. **Output khớp nguồn?** Có: toàn bộ8location và12nodes,24nguồn tọa độ, endpointcomparison và flags khớp; không hardcode kết quả.
9. **INPUT→PROCESSING→OUTPUT đầy đủ?** Có, kèm nguồn/đơn vị/bằng chứng và giới hạn ở từng bước.
10. **Đủ PASS?** **Có, với phạm vi `NB02_PASS_AUTHENTICATED_INPUT_VIEW`.** Chưa có cơ sở gọi checkout trực tiếp hoặc toàn bộ15notebook PASS. Nguồn checkout drift cần tác vụ riêng nếu muốn phục hồi tại chỗ; NB03/04 chưa được sửa/chạy/nghiệm thu trong tác vụ này.
