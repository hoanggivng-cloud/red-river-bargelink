# Kiểm chứng OCR (TV3)

## Bổ sung hardening ngày 15/11/2026

Trạng thái hiện tại: [handoff-tv3.md](handoff-tv3.md). Các mục T00–T16 bên dưới là **lịch sử**, không phải kết quả chạy lại sau thay đổi này. Hoàng đã cho phép dùng phiên bản Python bất kỳ phù hợp; module hiện khai báo 3.11–3.13, đã chạy trên 3.13.3, không còn yêu cầu phải đổi về 3.11.

- Tái hiện trước sửa: 6 failed / 26 passed trong `test_api_validate.py` + `test_matching.py` (ngày lịch không có thật, ID trùng, ngưỡng đảo ngược/vô hạn).
- Sau sửa ban đầu: 101 passed (validate, matching, validation, extract); bộ không chạy model: 269 passed. Lint và mypy PASS.
- Bổ sung sau đó: chặn raster PDF >25 MP trước cấp phát, lỗi raster/khởi tạo model không lộ chi tiết; khóa khởi tạo predictor; confidence theo dòng OCR; kiểm hash trước đánh giá; lưu kết quả từng mẫu; thêm verdict thời gian **mọi mẫu** ≤5 giây, ngoài p95.
- Lần full suite đầu: 287 passed / 2 failed, 199.81 s. Hai lỗi do test stub mới thiếu `name/version`; đã sửa stub, 60 tests upload/extract PASS. Không che hoặc bỏ hai test đó.
- Cài mới thật: tạo `.cache/clean-venv`, `pip install -e ".[dev]"` thành công, Python 3.13.3; app import được. Không dùng `--ignore-requires-python`.
- HTTP thật trên localhost: uvicorn cổng 18082 và `scripts/simulate_backend_flow.py --url http://127.0.0.1:18082` PASS; upload, chặn ISO, revalidate, ghép một cặp 18 giờ; pending bị loại. **Backend vẫn là script mô phỏng**, không phải NestJS/UI. Server tạm đã tắt.
- GitHub chỉ đọc: `git ls-remote --heads origin feature/ocr-tv3-all main` trả main `33a134d...`, không có nhánh TV3; không push/PR trong đợt này.
- Kết quả test cuối lưu ở `eval/reports/2026-11-15-hardening-checks/`; báo cáo clean ở `eval/reports/2026-11-15-hardening-clean/`.
- Chốt lần cuối: **293 passed** / 194.43 s có engine; **277 passed + 2 skipped** / 30.31 s ở venv mới (skip vì không cài extra); cả hai có JUnit XML. Lint/format/mypy PASS, `pip check` PASS ở cả hai venv. CPU đọc được bằng CIM: **Intel Core i5-1235U, 10 cores / 12 logical processors**.
- RAM đọc bằng CIM: **16,850,161,664 bytes** (~15.7 GiB). Dockerfile thêm `libgl1` cho dependency OpenCV có thể được PaddleX kéo theo; vẫn chưa có Docker engine để kiểm chứng build.

Thử hiệu năng trong đợt này (fixture synthetic, không phải đánh giá ≥100 mẫu):

| Thử nghiệm | Kết quả | Quyết định |
|---|---|---|
| Medium, 1 CPU thread, oneDNN tắt | ảnh 20.828/20.954 s; PDF scan 44.290 s; hai số container fixture đúng | Không đạt 5 s, không thay mặc định |
| Mobile, 2 threads, oneDNN bật | lỗi `ConvertPirAttribute2RuntimeAttribute` khi inference | Không dùng |
| Mobile + oneDNN, `enable_new_ir=False`, giới hạn detector 960 | vẫn lỗi oneDNN | Không dùng |
| Mobile, 2 threads, oneDNN tắt, detector tối đa 960 | ảnh 3.919/4.036 s nhưng đọc sai container `VGDU993G844`, sai nơi phát và mất giờ; scan 4.547 s đọc đúng fixture | Không dùng làm mặc định, không tuyên bố đạt ≥95% |
| PaddlePaddle 3.2.2 thử riêng, medium, 2 threads, oneDNN bật | nạp model 1.36 s; ảnh 23.174/24.941 s; scan 39.997 s; container fixture đúng | Không đạt 5 s, không đổi runtime chính 3.3.1 |

Các thử nghiệm thất bại không được đưa vào cấu hình chạy chính. Model medium đã được chỉ định tên rõ ràng, tránh mặc định thư viện tự đổi phiên bản model sau này. Tham khảo tham số CPU: [PaddleOCR OCR pipeline](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/pipeline_usage/OCR.en.md); lỗi runtime đã tái hiện tại máy, cũng được báo trên [Paddle issue 79749](https://github.com/PaddlePaddle/Paddle/issues/79749).

Ghi kết quả **thật** của lệnh đã chạy, kể cả FAIL. Không ghi PASS cho lệnh chưa chạy.
`[CHUẨN]` = `ruff check .`, `ruff format --check .`, `mypy src`, `pytest` trong `services/ocr/` bằng `.venv\Scripts\...`.

## Môi trường đo

| Mục | Giá trị |
|---|---|
| Máy | Windows 11 Home, PowerShell/Git Bash |
| Python | **3.13.3** (máy không có Python 3.11 và không có `uv`). Dự án khai báo `>=3.11,<3.12`. |
| Cách cài | `python -m venv .venv` rồi `pip install --ignore-requires-python -e ".[dev]" "mypy>=1.15,<2"` |
| Hệ quả | Mọi kết quả dưới đây chạy trên 3.13, **chưa được kiểm chứng trên 3.11** như CI sẽ chạy. Ruff `target-version = py311` giúp bắt cú pháp không tương thích, nhưng không thay thế chạy thật trên 3.11. |

## T00 – Baseline trước khi sửa code (nhánh `feature/ocr-tv3-all`, từ `main` 33a134d)

| Lệnh | Kết quả |
|---|---|
| `ruff check .` | PASS (All checks passed) |
| `ruff format --check .` | PASS (6 files already formatted) |
| `mypy src` | PASS (3 source files). `main` chưa có cấu hình mypy; chạy với mặc định. |
| `pytest -q` | PASS, **14 passed**, 1 warning (Starlette TestClient + httpx deprecated) |

Ghi chú: kế hoạch ghi "15 test"; thực tế là 14 (13 ca ISO 6346 + 1 health).

## T02 – Contract v0.2-proposed và schema

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_contract_examples.py -q` | PASS, 20 passed (8 ví dụ JSON khớp schema, không có trường biển số/khách, record luôn pending, lỗi chặn ⇒ `can_confirm=false`) |
| `ruff check .`, `ruff format --check .`, `mypy src` | PASS |

Giới hạn: contract **chưa được TV5 duyệt** (C4 chưa đạt). Thêm `mypy` vào extra `dev` của `pyproject.toml` (cùng dòng với nhánh `feature/optimizer-f4` để tránh xung đột).

## T03 – Bộ sinh EIR synthetic (`tools/synth_eir`)

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_synth_eir.py -q` | PASS (11 test: tái lập theo seed cả GT lẫn byte, đủ 3 dạng, magic bytes, nhãn synthetic + banner trên mọi phiếu, PDF-text có lớp chữ, PDF-scan không có lớp chữ, check digit đúng trừ khi cố ý lỗi, cặp ICD→cảng cùng container, không có chuỗi giống biển số) |
| `python -m tools.synth_eir --seed 1 --count 5 --out .cache/synth` chạy 2 lần | `manifest.csv` giống hệt (so bằng `diff`), gồm sha256 từng file |
| `[CHUẨN]` + `mypy src tools` | PASS; toàn bộ suite: 45 passed (~38 s vì mỗi phiếu scan/ảnh phải raster hóa) |

Giới hạn:
- Nhãn đầu phiếu **chỉ dùng ASCII** (không dấu tiếng Việt) vì không bundle font Unicode; do đó dữ liệu synthetic **không kiểm tra được khả năng đọc dấu tiếng Việt** (phần VietOCR chưa được đánh giá bởi bộ này).
- sha256 của file mẫu chỉ tái lập với đúng phiên bản fpdf2/Pillow/pdfplumber/Python ghi trong `generator_env.json`; ground truth thì không phụ thuộc phiên bản.
- Khoảng giờ giữa phiếu xuất ICD và hạ bãi cảng là **placeholder** (8–30 giờ, đều) để kiểm thử ghép phiếu, không phải thời gian vận chuyển đo được. TV2 chưa cấp khoảng min/mode/max (xem yêu cầu phụ thuộc).
- Thêm `fpdf2` vào extra `dev` (kế hoạch ghi extra `synth`; chọn `dev` để CI chạy được test) và `pythonpath = ["."]` cho pytest.

## T04 – Phân loại đầu vào và đọc PDF có lớp chữ

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_detect.py tests/test_pdf_text.py -q` | PASS, 18 passed: phân loại đúng pdf_text / pdf_scan / jpeg / png trên fixture; file không phải PDF/JPEG/PNG (kể cả `.pdf` giả) bị 400; PDF hỏng/ảnh hỏng 422; >10 MB 413; >10 trang `TOO_MANY_PAGES`; PDF hỗn hợp tính là `pdf_scan` |
| `[CHUẨN]` + `mypy src tools` | PASS |

Giới hạn: fixture là phiếu synthetic do `tools/make_fixtures.py` sinh (seed 20261114); chưa thử PDF thật từ phần mềm khác ngoài fpdf2.

## T05 – Trích trường EIR (template/regex) và che biển số

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_extract_fields.py tests/test_redaction.py -q` | PASS, 44 passed. Trên 4 fixture PDF-text cả 6 trường khớp ground truth (kể cả TEU, đổi UTC+7→UTC, loại phương tiện); trường thiếu → null, không đoán; nơi phát lạ giữ nguyên chuỗi thô để T06 báo `UNKNOWN_ISSUER`; giao dịch mơ hồ → null + lỗi; nhãn có dấu tiếng Việt được hiểu (kiểm bằng chuỗi gõ tay, **không** phải phiếu thật) |
| Redaction | 5 dạng biển số giả + dòng nhãn nhạy cảm (biển số, tài xế, khách hàng, người nhận/gửi) bị thay `[REDACTED]` trước khi trích; dump `ExtractedFields` không chứa biển số/tên |
| `[CHUẨN]` + `mypy src tools` | PASS |

Giới hạn: template do nhóm tự thiết kế (xem `docs/eir-field-mapping.md`), regex/nhãn chưa đối chiếu phiếu thật. Danh mục nơi phát `ICD001`/`PORT001` là **tạm** (chờ TV2). Redaction là khớp mẫu, không đảm bảo ẩn danh tuyệt đối với định dạng biển số lạ. Ngày giờ hiểu theo thứ tự ngày/tháng/năm.

## T06 – Kiểm tra trường, gợi ý sửa, `can_confirm`

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_validation.py tests/test_suggestions.py -q` | PASS, 35 passed. Sai check digit / sai cú pháp / thiếu trường / nơi phát lạ / thiết bị ngoài phạm vi / TEU lệch / giờ ngoài khoảng ⇒ `can_confirm=false`; xe-hay-sà-lan chưa rõ chỉ cảnh báo (không chặn); fixture sai check digit và thiếu giờ bị chặn, 2 fixture hợp lệ xác nhận được |
| `[CHUẨN]` + `mypy src tools` | PASS |

Phát hiện khi viết test: với bản đồ nhầm lẫn O/0, I/1, S/5, B/8 và cú pháp ISO 6346 (3 chữ + U/J/Z + 7 số), mỗi vị trí chỉ có một cách sửa khả dĩ nên **gần như không thể xảy ra** trường hợp hai phương án cùng hợp lệ; quy tắc "chỉ gợi ý khi duy nhất" vẫn được cài và test bằng monkeypatch, không bằng ví dụ thật. Gợi ý chỉ xuất hiện khi lỗi do ký tự nhầm làm sai **cú pháp**; một ký tự sai khác (không thuộc 4 cặp) hoặc sai check digit thuần thì không có gợi ý.

Mã lỗi mới ngoài danh sách contract v0.2-proposed: `TEU_MISMATCH`, `VEHICLE_UNKNOWN` (cần bổ sung vào contract; xem progress-tv3.md).

## T07 – `POST /v1/extract`, `POST /v1/validate`

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_api_extract.py tests/test_api_validate.py -q` | PASS, 26 passed: luôn `status=pending`; sai check digit và thiếu giờ ⇒ `can_confirm=false`; cùng file ⇒ cùng `content_sha256` và cùng `records` (idempotent); response không chứa tên phương tiện/biển số; ảnh/PDF scan khi thiếu extra ⇒ 503 `OCR_ENGINE_UNAVAILABLE` và không có `records`; engine giả (fake) cho scan/ảnh đi đúng đường OCR và mang `mean_confidence` vào `confidence_by_field`; lỗi engine ⇒ 422 không lộ nội dung lỗi; 400/413/422 đúng mã; `file_id` có ký tự lạ bị từ chối; `/v1/validate` từ chối trường lạ (không gửi được biển số) |
| `uvicorn bargelink_ocr.app:app --port 8002` + `python scripts/call_extract.py tests/fixtures/icd_valid_barge.pdf` | HTTP 200, JSON đúng schema, `source_kind=pdf_text`, 6 trường đúng, tổng ~64 ms (lần gọi đầu, máy dev). Gọi PDF scan khi chưa có extra ⇒ HTTP 503 (đúng thiết kế) |
| `[CHUẨN]` | PASS (xem tổng kết cuối) |

Giới hạn: đường scan/ảnh mới được kiểm bằng **engine giả**; engine thật là T08. Chưa chạy qua NestJS (T10).

## T09 – Ghép phiếu và tính thời gian vận chuyển (`POST /v1/travel-times`)

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_matching.py -q` | PASS, 19 test mới. Bản ghi `pending`/`rejected` **không bao giờ** vào `pairs` (kể cả khi chúng sẽ ghép được; đầu kia thành `MISSING_COUNTERPART`); có test cho: container sai check digit, trùng phiếu, thiếu đầu kia, cảng trước ICD (`NEGATIVE_TIME`), ngoài ngưỡng do **bên gọi** truyền, hai chuyến cùng container, nơi phát lạ/sai chiều, nhãn `synthetic` nếu một đầu synthetic, nhất quán `counts`; endpoint chạy đúng với file ví dụ contract và từ chối status lạ/trường thừa |
| `pytest -q` toàn bộ, `ruff`, `mypy src tools` | PASS (187 passed) |

Lý do loại mới ngoài contract v0.2-proposed: `UNKNOWN_ISSUER`, `NOT_APPLICABLE`. `summary` luôn rỗng cho tới T15. Record trùng `record_id` bị bỏ qua (giữ bản đầu) mà không báo — giới hạn ghi nhận.

## T12 – Bộ dữ liệu ≥100 phiếu có nhãn (phương án B – synthetic)

Sinh bằng `python -m tools.synth_eir --seed 20261114 --count 120 --out datasets --registry` (~8 s). Thành phần: 120 phiếu = 60 cặp (ICD GATE_OUT → cảng GATE_IN); `pdf_text` 48, `pdf_scan` 36, `image` 36; 103 phiếu sạch, 10 sai check digit, 7 thiếu giờ. **Không có phiếu thật nào.**

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_dataset_manifest.py -q` | PASS, 11 passed: ≥100 dòng, id/sha256 duy nhất, mọi dòng `data_label=synthetic`/`anonymized=true`, đủ 3 loại đầu vào, có ca lỗi, GT khớp manifest, registry khớp manifest, GT không có chuỗi giống biển số, tên phương tiện bắt đầu `SYN-`, sha256 file mẫu khớp (máy này), GT của 12 phiếu đầu tái lập từ seed |

Quyết định lưu trữ (mặc định Q9): commit `manifest.csv`, `sample_registry.csv`, `ground_truth/*.json`, `generator_env.json`; **không commit** `datasets/samples/` (36 MB, gitignore) — sinh lại bằng lệnh trên. Test kiểm hash sẽ `skip` nếu chưa sinh mẫu (ví dụ trên CI).

Giới hạn: (1) bố cục, font, ảnh đều do nhóm tự tạo nên độ chính xác đo trên bộ này **không suy ra được cho phiếu thật**; (2) chưa gán nhãn tay hay đối chiếu chéo với TV2 vì không có phiếu thật; (3) sha256 chỉ tái lập với đúng phiên bản thư viện trong `generator_env.json`.

## T11 – Bộ đánh giá OCR (`eval/`)

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_metrics.py -q` | PASS, 8 passed: Levenshtein, CER, percentile nearest-rank, tổng hợp tính tay (4 phiếu → 3/4 container đúng, 2/4 phải sửa tay, 1 phiếu "can_confirm nhưng sai trường"), và quy tắc verdict |
| `python -m eval.run_eval --manifest datasets/manifest.csv --out eval/reports/dev` | Chạy được, ghi `report.json` + `report.md`. **Kết quả trên máy này (chưa có engine OCR): 48/120 phiếu (toàn bộ `pdf_text`) đánh giá được: container exact 100%, mọi trường 100%, 3/3 số sai check digit bị chặn, 0 bản ghi "can_confirm nhưng sai trường", p95 ≈ 21 ms. 72 phiếu `pdf_scan`/`image` ở trạng thái NOT EVALUATED (`engine_unavailable`).** |

Cách đọc: 100% trên `pdf_text` synthetic chủ yếu cho thấy extractor khớp với template do chính nhóm viết — **không** phải bằng chứng về phiếu thật. Chỉ tiêu ≥95% trên ≥100 phiếu được báo **NOT EVALUABLE** (mới có 48), chỉ tiêu ≤5 s và "luôn chặn số sai" được báo **PARTIAL** (chỉ đúng trên phần đã đánh giá). Quy tắc: không bao giờ in "MET" khi còn phiếu chưa đánh giá. Chỉ tiêu thời gian định nghĩa là p95 ≤ 5000 ms (đồng thời in max).

Báo cáo bản `dev` không commit (`eval/reports/.gitignore`); báo cáo cuối được sinh và commit ở T16.

## T14 – Bảo mật và quyền riêng tư

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_privacy.py tests/test_upload_security.py -q` | PASS, 20 passed: PDF có biển số/tài xế/khách hàng (giả) → response, `ExtractedFields`, và log (mức DEBUG) không chứa chúng; schema không có trường cá nhân; kho dữ liệu/fixture/contract không có chuỗi giống biển số; ảnh "bom điểm ảnh" bị 413 mà không giải mã; file giả loại (exe, zip, svg, shell, gif) bị 400 dù khai MIME khác; tên file client không ghi đĩa; lỗi không phản chiếu input; PDF/ảnh cắt cụt không làm sập service |
| `[CHUẨN]` + `mypy src tools eval` | PASS |

**Lỗi thật phát hiện và đã sửa:** lần chạy đầu `test_logs_have_no_secrets` FAIL — `pdfminer` ghi nguyên văn nội dung PDF (kể cả biển số giả) ở mức DEBUG. Đã sửa bằng `logging_setup.quiet_content_loggers()` (ghim WARNING cho pdfminer/pdfplumber/PIL/paddle…); test chạy lại PASS. Giới hạn và việc cần TV5 ghi ở [privacy.md](privacy.md).

## T08 – Đường scan/ảnh: OpenCV + PaddleOCR (extra `[ocr]`)

Chi tiết cài đặt, quyết định và giới hạn: [ocr-engine-setup.md](ocr-engine-setup.md).

| Lệnh | Kết quả |
|---|---|
| `pip install --ignore-requires-python opencv-python-headless paddlepaddle paddleocr` (Python 3.13.3) | PASS: paddleocr 3.7.0, paddlepaddle 3.3.1, opencv-python-headless 4.14.0.94; mô hình PP-OCRv6 tải được |
| Lần thử đầu `PaddleOCR(...).predict` | **FAIL** `NotImplementedError ... ConvertPirAttribute2RuntimeAttribute` (oneDNN). Sửa bằng `enable_mkldnn=False`, chạy lại được |
| `pytest tests/test_preprocess.py -q` | PASS, 9 passed (deskew ±1.5°/±3° còn dư ≤0,5°; trang trống an toàn; thu nhỏ ảnh >2000 px) |
| `pytest tests/test_engine_optional.py -q` (extra đã cài, **không skip**) | PASS, 7 passed: ảnh JPEG đọc đúng container/nơi phát/giao dịch/giờ; PDF scan đọc đúng container; ảnh xoay 90/180/270° vẫn đọc đúng; phiếu ảnh sai check digit vẫn `can_confirm=false`, `status=pending`. Thời gian 25–51 s mỗi ca; ca xoay 90° đầu tiên mất 2706 s (có thể do tải mô hình, chưa rõ) |
| `pytest -q` toàn bộ, extra đã cài | PASS, 250 passed (3 phút 41 giây) |
| Venv sạch chỉ `.[dev]` (giống CI): `ruff`, `ruff format --check`, `mypy src tools eval`, `pytest` | PASS, 234 passed, **2 skipped** (file test engine/preprocess tự skip). Lần chạy đầu `mypy` **FAIL** vì `import numpy` khi không có extra → đã thêm `# type: ignore[...]` và `numpy` vào extra `ocr` |
| `docker compose build --build-arg INSTALL_OCR=true ocr` | **KHÔNG CHẠY ĐƯỢC**: máy không có Docker (`docker` không tồn tại). Dockerfile đã sửa nhưng **chưa kiểm chứng**. Việc cho TV5/TV1 |

Phát hiện từ OCR thật (đã sửa extractor và có test từ chính output đó): OCR bỏ dấu `:`, đọc `I`→`l`, `)`→`(`, `E`→`C`... Trường chịu lỗi tìm trường hơn là sửa giá trị: `HA BAl (GATE-(N)` vẫn nhận ra `GATE_IN`; giá trị đọc sai (ví dụ `3O54`) giữ nguyên để bước kiểm tra ISO 6346 chặn.

Giới hạn: chạy trên Python 3.13 (không phải 3.11); chỉ ảnh synthetic; VietOCR không tích hợp; Docker chưa build; tốc độ **chưa đạt** (xem T13).

## T13 – Hiệu năng (mục tiêu ≤5 giây/phiếu)

Máy: Windows 11, Intel64 Family 6 Model 154 (12 luồng), Python 3.13.3, paddleocr 3.7.0 / paddlepaddle 3.3.1, **chạy CPU, không dùng oneDNN** (`enable_mkldnn=False` bắt buộc, xem T08). Số đo do `python -m eval.bench --manifest datasets/manifest.csv --per-kind 4 --out ...` sinh ra, lưu ở `eval/reports/2026-11-14-bench-{medium,mobile}/bench.json` (mẫu đầu mỗi loại là lần gọi nguội, tính riêng; còn lại là 3 mẫu nóng, nên p95 = max).

| Loại | Profile | Nguội (ms) | p50 nóng (ms) | max nóng (ms) | Chỉ tiêu p95 ≤ 5000 ms |
|---|---|---|---|---|---|
| `pdf_text` (pdfplumber) | medium | 81 | 84 | 108 | **ĐẠT** |
| `pdf_text` | mobile | 39 | 39 | 41 | **ĐẠT** |
| `pdf_scan` | medium | 76 818 | 55 543 | 56 751 | **CHƯA ĐẠT** |
| `pdf_scan` | mobile | 15 837 | 20 673 | 20 865 | **CHƯA ĐẠT** |
| `image` | medium | 31 687 | 33 941 | **889 111** | **CHƯA ĐẠT** |
| `image` | mobile | 16 266 | 19 903 | 20 009 | **CHƯA ĐẠT** |

Khởi tạo engine: ~9,7 s (medium), ~7,1 s (mobile), tách riêng khỏi bảng.

Kết luận trung thực:
- **Chỉ đường PDF có lớp chữ đạt ≤5 s** (vài chục mili-giây). Đường scan/ảnh **không đạt** trên máy này với cả hai profile: mobile nhanh hơn ~1,7–2,7 lần nhưng vẫn ~20 s.
- Đã thử trước khi chốt: tắt phân loại hướng (không đổi), `cpu_threads` 6/12 (không đổi), mô hình PP-OCRv5 mobile (nhanh hơn ~3× nhưng đọc sai ký tự nhiều hơn, ví dụ `PORT001` → `PORTCO1`, `SYN-000006` → `SYN-0o0006`). Chưa thử: GPU, ONNX Runtime/OpenVINO, giảm độ phân giải thêm, chạy song song nhiều tiến trình. Nghi ngờ phần lớn thời gian do Paddle CPU không có oneDNN, nhưng **chưa đo để khẳng định**.
- **Có một lần đo ngoại lệ 889 s** (ảnh, profile medium) và trước đó một ca test mất 2706 s. Nguyên nhân **chưa xác định** (có thể treo cục bộ của runtime, hoặc tranh chấp CPU/mạng). Đây là rủi ro vận hành: **NestJS phải đặt timeout cho `/v1/extract`** và không chờ vô hạn; service OCR hiện chưa tự hủy tác vụ treo.
- Mặc định giữ profile `medium` (chính xác hơn); đổi bằng biến môi trường `BARGELINK_OCR_PROFILE=mobile`. Chọn profile dựa trên độ chính xác đo ở T16/báo cáo đánh giá, không dựa trên cảm giác.
- Khuyến nghị cho nhóm: nếu cần ≤5 s cho ảnh, cần phần cứng khác (GPU) hoặc chuyển sang runtime khác — quyết định ngoài phạm vi TV3; hoặc chấp nhận xử lý ảnh bất đồng bộ (TV5 làm job) và nói rõ chỉ tiêu 5 s chỉ áp dụng cho PDF có chữ.

## T10 – Hỗ trợ tích hợp (TV5/TV6)

| Hạng mục | Kết quả |
|---|---|
| Có endpoint/màn hình EIR của TV5/TV6 chưa? | **CHƯA.** `git fetch origin` ngày 14/11/2026: 6 nhánh remote (`main`, `docs/contract-decisions-d1-d14`, `feat/tv1-tv2-integration`, `feat/tv2-logistics-data`, `feature/data-locations`, `feature/optimizer-f4`) đều có 0 tệp liên quan EIR/OCR trong `apps/backend/src`. Backend chỉ gọi `GET /health` của OCR. → **BLOCKED** cho phần chạy qua NestJS/UI (checklist C21). |
| `uvicorn bargelink_ocr.app:app --port 8002` + `python scripts/simulate_backend_flow.py` | PASS (exit 0): 3 phiếu tải lên đều `pending`; số sai check digit bị chặn (`ISO6346_CHECK_DIGIT`); người dùng sửa → `/v1/validate` cho phép xác nhận; `/v1/travel-times` chỉ ghép bản ghi `confirmed` (1 cặp 18,0 giờ), bản ghi `pending` bị loại `NOT_CONFIRMED`, phiếu thiếu đầu kia `MISSING_COUNTERPART`. Kịch bản tự kiểm tra bằng `assert`. |
| `docker compose up` với backend thật gọi OCR | KHÔNG CHẠY: không có Docker trên máy này và backend chưa có route |

`simulate_backend_flow.py` chỉ chứng minh contract dùng được từ đầu đến cuối bởi một bên gọi giả; **không** chứng minh NestJS/UI hoạt động.

## T15 – Thống kê thời gian vận chuyển F10 (P1)

| Lệnh | Kết quả |
|---|---|
| `pytest tests/test_stats.py -q` | PASS: số liệu tính tay (min/max/median/p95 nearest-rank/histogram), ít hơn `min_samples` ⇒ `insufficient_data=true` và **không** có min/mode/max/histogram, `min_samples` do bên gọi truyền, nhóm theo (nơi đến, mùa, nhãn), không bao giờ trộn `real` với `synthetic`, bản ghi chưa xác nhận không vào thống kê |
| `[CHUẨN]` + `mypy src tools eval` | PASS |

Giới hạn: "mode" là ước lượng thô (tâm khoảng histogram đông nhất), không phải phân phối khớp; mùa do bên gọi gán (TV2 chưa định nghĩa mùa khô/lũ theo ngày); chưa có định dạng `time_distributions` chốt với TV1, nên `summary[]` là đề xuất. Dữ liệu synthetic ⇒ mọi dòng mang nhãn `synthetic`, không được trình bày như thời gian vận hành thực.

## T11/T16 – Đánh giá đầy đủ 120 phiếu với engine thật (15/11/2026)

Lệnh: `BARGELINK_OCR_PROFILE=<mobile|medium> python -m eval.run_eval --manifest datasets/manifest.csv --out eval/reports/2026-11-15-<profile>-run<1|2> --now 2026-11-15`. Báo cáo ở `eval/reports/2026-11-15-{mobile,medium}-run{1,2}/` (run1 chưa ghi danh sách trường sai; run2 có). Phân tích đầy đủ: [report-ocr-chapter.md](report-ocr-chapter.md).

| | medium run1 | medium run2 | mobile run1 | mobile run2 |
|---|---|---|---|---|
| Phiếu đánh giá được | 120/120 | 120/120 | 120/120 | 120/120 |
| Container đúng | 95,0% | 95,0% | 91,7% | 91,7% |
| CER container | 0,91% | 0,91% | 1,82% | 1,82% |
| Số sai bị chặn | 16/16 | 16/16 | 20/20 | 20/20 |
| Can_confirm nhưng sai trường | 0 | 0 | 0 | 0 |
| Thời gian p50 / p95 / max (s) | 26 / 59 / 113 | 42 / 122 / 671 | 8,3 / 13,9 / 31,7 | 10,9 / 21,1 / 108,8 |

- **Tái lập:** độ chính xác giống hệt giữa run1 và run2 cho cả hai profile (xác định theo cấu hình), thời gian thì dao động tới ~2 lần và có ca ngoại lệ rất dài (671 s, 108,8 s) chưa rõ nguyên nhân.
- **Chỉ tiêu ≥95% số container đúng:** `medium` = 95,0% (**đạt đúng ngưỡng**, 114/120) nhưng riêng 72 phiếu ảnh/scan chỉ **91,7%**; `mobile` **chưa đạt** (91,7%). Chỉ tiêu ≤5 s: **chưa đạt** ở cả hai profile cho ảnh/scan. Toàn bộ trên dữ liệu synthetic.
- Lần chạy đầu của `eval` chưa ghi lỗi từng phiếu; đã bổ sung `failures`/`overall_ocr_only` và chạy lại (run2), có test `test_run_eval_end_to_end_on_pdf_text_samples`.

## T16 – Báo cáo, README, đóng gói, demo

| Lệnh | Kết quả |
|---|---|
| `python -m demo.run_demo` (engine thật, ~1 phút 34 giây) | PASS (exit 0). Ca 1–5 (PDF): phiếu sạch xác nhận được; sai chữ số kiểm tra bị chặn, không có gợi ý; thiếu giờ bị chặn; typo O/0 bị chặn kèm **gợi ý chưa áp dụng** `PFEU5304579`. Ca 6 (ảnh JPEG): đọc đúng, `can_confirm=True`. Ca 7 (cùng ảnh xoay 90°): đọc đúng container nhưng nơi phát bị đọc sai (`PCRTC01`) nên bị chặn `UNKNOWN_ISSUER` — hành vi an toàn đúng thiết kế, không phải đọc đúng hoàn toàn |
| `ruff check .`, `ruff format --check .`, `mypy src tools eval` (venv có engine) | PASS |
| `pytest -q` (venv có engine, 5 phút 56 giây) | PASS, **274 passed** |
| Venv sạch chỉ `.[dev]` (giống CI, không extra OCR): ruff, format, mypy, `pytest -q` | PASS, **258 passed, 2 skipped** |
| `requirements-ocr.lock.txt` | tạo từ `pip freeze` (Python 3.13.3) |
| README, `docs/report-ocr-chapter.md` | viết xong; số liệu trong chương lấy từ `report.json` |

Giới hạn còn lại (không đổi): chưa Python 3.11, chưa Docker, TV5/TV6 chưa có EIR, contract chưa được duyệt, dữ liệu chỉ synthetic.
