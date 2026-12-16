# Notebook nghiên cứu

Notebook dùng để đọc kết quả và giới hạn nghiên cứu; không phải luồng vận hành hoặc công cụ phê duyệt dữ liệu.

| Notebook | Nội dung |
|---|---|
| [Thuật toán F4–F5 và hòa vốn](F4_F5_Planning_Algorithms_Report.ipynb) | Báo cáo riêng: kiểm chuyến, ledger và hòa vốn bậc số chuyến, MILP xe tải/sà lan, kiểm ALL_ROAD, giới hạn tối ưu tuyến |
| [TV2 Logistics](TV2_Logistics_Data_Research_v1.ipynb) | Phân tích dữ liệu lịch sử; đối chiếu DATA-18C/19/20A, Hybrid/TLC và pin nguồn; 14 code cell |
| [TV3 OCR](TV3_OCR_Evaluation_v1.ipynb) | Đối chiếu các report synthetic/real-public đến 14/12; ghép sample_id và kiểm ground truth; 11 code cell |
| [Quy trình TV2 — 14 notebook](tv2_research_workflow/README.md) | Nguồn → địa điểm → routing/access → giá/phí → thời gian/sức chở → cost/provenance → contract/dataset/ledger; tái lập lịch sử và đối chiếu main riêng |

Rà soát ngày **16/12/2026** trên `origin/main@18cb942`. Cả hai notebook đã chạy từ kernel mới, toàn bộ code cell hoàn tất và không có error output. Output mới là kết quả **đọc/đối chiếu artifacts**, không phải chạy lại MILP/OCR, Backend E2E hoặc UAT. Các ngày đo và nhãn nguồn trong report được giữ riêng.

Baseline main có **2 notebook tracked**. Theo yêu cầu tiếp theo, worktree rà soát này đã nhận thêm **bộ14 notebook quy trình** từ `tv2-nb02-repair`, gồm sửa đổi notebook03 đã có, để sửa và chạy trên main hiện hành. Bản gốc được giữ nguyên. Hiện có16 notebook chính trong worktree rà soát; file failed trong `qa/runs` chỉ là bằng chứng chẩn đoán, không phải notebook bàn giao. [QA bộ14](tv2_research_workflow/QA_REPORT.md) ghi119 code cells/101 checks thực thi; không gộp PASS này với approval nguồn hay UAT.

Đối chiếu [BA hiện hành](../docs/ba/BA-TV4.md#implementation-status) và README của từng gói khi đọc [mục lục dữ liệu](../docs/data/README.md). Một số trang chỉ mục/gói còn mô tả mốc cũ; BASE HTTP v1/v2 khác adapter Hybrid research-planning đã có lưu DB. Không lấy số trong notebook làm giá, thời gian hoặc phát thải vận hành đã xác minh.

## Kết quả kiểm tra và giới hạn còn lại

- TV2: lọc phí từ enum thật, không vẽ số hardcode; tách VAT/phạm vi; sắp nhãn capacity theo scenario/voyage; thời gian lấy từ ledger và giữ thiếu cho case lỡ chuyến. Tọa độ DATA-18C không ghi đè identity-routing lịch sử.
- Kiểm byte thực: Source Lock v2 có **395 MATCH, 1 HASH_MISMATCH** tại `data/source_registry.csv`. Pin cũ khớp registry trước `bf11600`; commit TLC này tăng registry từ 81 lên 180 dòng. Chưa có transition được lock chấp nhận nên vẫn báo mismatch, không tự đổi pin. Hybrid có **172 input/output pins MATCH**; profile F4 TLC có **14 input/output pins MATCH**. External graph không được kiểm, không tính PASS.
- TV3: report hardened 14/12 có p95 tổng thể khoảng **7,50 giây**, chưa đạt mục tiêu 5 giây; mẫu real-public ít, nhãn draft và phiếu lặp, không chứng nhận accuracy vận hành. Chỉ đọc report, không cần hoặc xác nhận image engine trong máy chạy notebook.
- Notebook chạy thành công **khác** dữ liệu nguồn toàn bộ PASS. Cần TV2 xử lý transition/version của registry bằng quy trình review riêng; OCR hiệu năng/dữ liệu thật và UAT vẫn cần nghiệm thu. Notebook không sửa dataset/manifest, tái sinh graph, mở gate hoặc phê duyệt D1–D9.

## Mở và chạy

Mở repo root trong VS Code, chọn notebook và kernel có các thư viện được cell import yêu cầu. Notebook TV2 đọc artifact có sẵn; đọc kết quả không yêu cầu dựng lại graph OSM.

Nếu cần môi trường riêng:

```text
python -m pip install pandas numpy matplotlib nbformat nbclient nbconvert ipykernel openpyxl
```

Cài thêm JupyterLab nếu muốn giao diện web. Để chạy headless từ repo root và giữ notebook gốc:

```text
python -m nbconvert --to notebook --execute --output TV2_Logistics_Data_Research_v1.executed.ipynb --output-dir .cache notebooks/TV2_Logistics_Data_Research_v1.ipynb
python -m nbconvert --to notebook --execute --output TV3_OCR_Evaluation_v1.executed.ipynb --output-dir .cache notebooks/TV3_OCR_Evaluation_v1.ipynb
```

Định vị repo hoạt động từ repo root hoặc thư mục `notebooks/`. Thiếu file/cột bắt buộc hoặc tập sample_id/nhãn không khớp sẽ báo lỗi, không tự thay bằng bảng rỗng/fixture. Kiểm integrity giữ trạng thái MATCH/MISSING/HASH_MISMATCH trong bảng riêng, không biến mismatch thành lỗi đọc bị che khuất.

Môi trường đọc đã chạy: Windows, Python 3.13.5; pandas 2.3.2, NumPy 2.3.2, Matplotlib 3.10.5, nbformat 5.11.0, nbclient 0.11.0, nbconvert 7.17.1, ipykernel 7.2.0, openpyxl 3.1.5. Đây là môi trường đọc artifacts, không thay yêu cầu Python 3.11 cho service Optimizer/OCR; chưa chứng nhận notebook trên mọi phiên bản/kernel.

Đọc các cell trước khi chạy; output là kết quả mới trong môi trường của người chạy, không tự thành bằng chứng nghiệm thu. Không điền MISSING, sửa artifact/manifest hoặc đổi trạng thái nghiên cứu. Cước mua chỗ sà lan khác chi phí thuê nguyên chuyến; RESEARCH_APPROVED khác logistics-ready. Ngưỡng hòa vốn trong notebook chỉ có giá trị cho đúng giả định/đơn vị đang xét, không chuyển thành ngưỡng container bắt buộc của F5.

Notebook thuật toán F4–F5 gọi mã gốc TypeScript và Python, cần **Python 3.11**, dependency Optimizer và `nbformat nbclient ipykernel matplotlib`; chạy `npm ci` trong `apps/backend` trước để có `tsx`. Từ repo root, cài `python -m pip install -e services/optimizer nbformat nbclient ipykernel matplotlib`, chọn kernel đó rồi Run All. Không cần DB, service HTTP hoặc graph OSM. Nó giữ riêng kết quả F4 TLC và MILP Hybrid gốc vì phạm vi phí/rủi ro khác nhau; không dùng fixture kiểm thử làm số liệu báo cáo.
