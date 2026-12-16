# Bộ14 notebook quy trình nghiên cứu TV2

Rà soát ngày **16/12/2026** trên checkout từ `origin/main@18cb942`. Bộ này giải thích **nguồn → tái tính/kiểm tra → artifact → lineage → giới hạn**. Mỗi file chạy độc lập trong kernel mới, không phụ thuộc output/biến notebook trước. 01→14 là thứ tự đọc, không phải crawler/solver tự chạy nối tiếp.

## Luồng và danh mục

```mermaid
flowchart TD
  S[01 Nguồn / evidence] --> N[02 Danh mục / điểm]
  N --> R[03 Proof OSM]
  R --> A[04 Access / profile / turn]
  N --> P[05 Eligibility giá xe]
  S --> H[06 Phí ICD / HICT]
  S --> B[07 Cước slot sà lan]
  S --> T[08 Thời gian / deadline]
  S --> K[09 TEU / gross]
  P --> C[10 Chi phí / độ nhạy]
  H --> C
  B --> C
  A --> V[11 Provenance / Source Lock]
  T --> V
  K --> V
  C --> V
  V --> D[12 Active schema / mapping]
  D --> E[13 BASE prepare / ledger]
  E --> L[14 Sổ nguồn / SHA hiện tại / DATA-18C]
```

| Notebook | Kiểm thực thi | Giới hạn/đối chiếu mới |
|---|---|---|
| [01 Nguồn](01_Source_Collection.ipynb) | Metadata, quote và evidence bytes | Không thu web mới; inventory DATA-19/20A/TLC riêng |
| [02 Địa điểm](02_Logistics_Locations.ipynb) | Normalize raw, tái tạo selection và comparison | DATA-18C tách riêng; reference point không phải cổng đã xác minh |
| [03 Routing](03_Road_Routing.ipynb) | Continuity, tổng length, coverage route ID | Không chạy graph/snap lại; tọa độ mới không tự đổi geometry |
| [04 Quyền đường](04_Road_Access.ipynb) | Classify, candidate/profile và turn evidence | Thiếu context xe vẫn UNKNOWN; ROAD-FINAL/LEGAL không là giấy phép |
| [05 Giá xe](05_Road_Price_Eligibility.ipynb) | Tái build_prices, mọi trường/lý do loại | Giá đúng OD còn MISSING; Hybrid/TLC dùng giả định riêng |
| [06 Nâng hạ](06_Handling_Cost.ipynb) | Tái build_fee_rows, VAT/unit/auto_include | Không tự cộng trùng phí hoặc xác nhận all-in |
| [07 Sà lan](07_Barge_Transportation_Cost.ipynb) | Hiệu lực theo ngày snapshot, slot candidates | Slot khác charter; giá lịch sử không là báo giá hiện hành |
| [08 Thời gian](08_Schedule_Transit_Time.ipynb) | Evaluate mọi fixture, kiểm cột actual thiếu, ledger hoàn tất | Case lỡ chuyến giữ thiếu tổng; DATA-19 không là số đo EIR |
| [09 Sức chở](09_Barge_Capacity.ipynb) | Derive_available và check_trip mọi case/scenario/voyage | TEU/gross đồng thời; nominal/DWT khác bookable |
| [10 Chi phí](10_Cost_Model_Sensitivity.ipynb) | Tái ledger/Delta Decimal và mọi sensitivity | G_crit là VND/container, không phải ngưỡng container F5 |
| [11 Provenance](11_Provenance_Validation.ipynb) | ZIP, BASE pins, workspace và Source Lock v2 | MATCH snapshot không chứng minh workspace/source toàn bộ PASS |
| [12 Contract F5](12_F5_Data_Contract.ipynb) | Active F5Input, toàn bộ schema leaves/source fields | Private-worktree pins là lịch sử, không tự tạo checkout để vượt guard |
| [13 Dataset](13_Approved_Research_Dataset.ipynb) | Pure prepare và ledger BASE đúng snapshot | Legacy root verifier/loader giữ BLOCKED nếu drift; Hybrid riêng |
| [14 Sổ nguồn](14_Source_and_Coordinate_Ledger.ipynb) | Ledger04/12, băm evidence hiện tại, registry và DATA-18C | Không gọi PASS đã lưu là kiểm web/visual mới |

## Nguồn lịch sử và hiện trạng

- Gói tháng11 tái lập snapshot. Helper ghi lineage ZIP/Git blob/EOL recovery trong bộ nhớ/workspace; recovery phải khớp digest, không sửa byte nguồn hoặc pin. Git fallback cần commit tương ứng đã có trong clone, không tự fetch.
- Phần12 của notebook01–13 đọc gói hiện hành riêng. DATA-18C không tự thay geometry tháng11; LOW/BASE/HIGH khác gói không join chỉ bằng tên. Notebook14 tách audit04/12 với kiểm bytes lúc chạy.
- Source Lock v2 còn registry pin cũ sau bổ sung TLC; giữ HASH_MISMATCH/NOT_VERIFIED đến khi có transition/version được owner review. Không áp ZIP hoặc đổi hash để làm execution xanh.
- Luồng ứng dụng Hybrid → PostgreSQL → NestJS → MILP/validator → lưu → F6/F7 đã có. F4/TLC độc lập F5; n* không chặn chuyến. LEGACY mặc định, TLC opt-in; ALL_ROAD vi phạm R7 chỉ là tham chiếu có cảnh báo, không tạo heuristic mới.
- F14 có session/RBAC, không có wildcard ADMIN ghi nghiệp vụ, upload/review EIR tách quyền và cấm self-review. D1–D9 vẫn IMPLEMENTER_DECIDED. Không mở gate, không nâng synthetic/PENDING/logistics_ready=false, không xin báo giá/phỏng vấn doanh nghiệp.

## Chạy và kiểm tra

`requirements.txt` ghim môi trường Windows/Python3.11.17 đã có; không cần solver. Pyproj/networkx/BeautifulSoup là dependency thật của producer, không bỏ import để che sai kernel. Từ repo root:

```powershell
py -3.11 -m venv .cache/tv2-notebooks-env
.cache/tv2-notebooks-env/Scripts/python.exe -m pip install -r notebooks/tv2_research_workflow/requirements.txt
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/verify_notebooks.py
```

Runner dùng đúng `sys.executable` cho kernel riêng trong `.cache`, không sửa Jupyter của người dùng. Trong VS Code chọn interpreter đã cài dependencies. Chạy một file bằng `--only 09_`; lượt scoped không chứng nhận cả bộ.

Mỗi lượt lưu `qa/runs/<UTC>/verification.json`. [qa/latest.json](qa/latest.json) trỏ đúng lượt **đầy đủ14**; scoped dùng pointer riêng. Chỉ notebook chạy thành công mới được ghi output mới; bản failed được lưu trong thư mục run, không để bảng PASS cũ dưới lỗi mới.

Sau lượt đầy đủ:

```powershell
python notebooks/tv2_research_workflow/final_review.py
python notebooks/tv2_research_workflow/write_documentation.py
```

[QA_REPORT.md](QA_REPORT.md) tạo từ evidence mới với kiểm digest source/output. PASS là execution/cấu trúc/phép tính đúng phạm vi; findings BLOCKED/NOT_VERIFIED và network/graph/solver/DB E2E/UAT NOT_RUN vẫn riêng. Các `qa/verification.json`, `qa/final_review.json` và ledger ngoài `qa/runs` là lịch sử, không phải kết quả hiện tại.

`run_existing_tests.py` là selection unit test riêng; không tính test bị loại là PASS. Full producer CLI có thể bị chặn bởi lock lịch sử; không thay guard hoặc nguồn để chạy qua.

Selection regression hiện chạy40 test (14 thời gian, 16 capacity, 10 dataset). Các test dataset cũ tìm fixture qua private-worktree constant; harness chỉ ánh xạ **đường dẫn fixture trong context test**, sau khi chứng minh đủ8 file active có hash bằng pin lịch sử. Không sửa payload, assertion, source guard hoặc validation result; constant được phục hồi sau test. Kết quả và hashes adapter nằm trong `existing-tests-<UTC>.json`, pointer ở thư mục run. Lượt lỗi trước khi thêm adapter được giữ để truy vết, không tính là PASS. Sáu regression test offline trong `test_workflow_tools.py` kiểm import không gọi mạng, robots và redirect/manual-only; chúng dùng HTTP giả lập, không phải lượt thu nguồn mới.

## Script tạo bản sao và refresh

Notebook `.ipynb` đã review là bản chuẩn. `build_notebooks.py --output-dir .cache/tv2-notebook-copies` chỉ xuất bản sao sạch sang thư mục mới, không ghi đè hoặc sinh lại template lỗi thời. `source_ledger/build_notebook.py` xuất riêng bản14.

Các script refresh ledger không chạy khi import, phải chỉ định output-dir **mới dưới `.cache`**; từ chối ghi đè evidence/CSV lịch sử. Script tải web cần thêm `--refresh-network`, vẫn tuân robots/manual-only với `*.bacninh.gov.vn`. Các lệnh mạng không được chạy trong lượt rà này; underlying refresh/network chưa được tính là PASS.

Dependency refresh tùy công cụ gồm `requests`/`pdfplumber`; chúng không cần để chạy14 notebook và không được tự cài hoặc coi đã nghiệm thu trong môi trường reader. `test_workflow_tools.py` cần môi trường có `requests` để mock transport; lượt offline đã chạy bằng Python3.13.5 riêng, còn14 notebook/selection regression dùng Python3.11.17 như requirements.

Không dùng output notebook như approval vận hành hoặc kết quả UAT; không đưa dữ liệu cá nhân vào báo cáo.
