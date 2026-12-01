# Tiến độ TV3 – OCR (bản bàn giao)

**Trạng thái hiện tại sau hardening:** xem [handoff-tv3.md](handoff-tv3.md) và phần bổ sung đầu [verification-ocr.md](verification-ocr.md). Các bảng dưới là lịch sử trước hardening, không còn là kết quả test mới nhất. Hoàng đã cho phép không bắt buộc Python 3.11; không coi phiên bản 3.13.3 là blocker nữa. Dataset synthetic là phương án được phân công cho phép, không bắt buộc phải có EIR thật để đóng T12. Nghiệm thu toàn hệ thống vẫn còn hiệu năng, Docker, tích hợp và review.

Kế hoạch gốc: `docs/plans/tv3-hoang-ocr-plan.md` (file này **chưa được git track**; nằm ngoài `services/ocr` nên không commit cùng nhánh). Nhánh: `feature/ocr-tv3-all`, mỗi việc một commit, **chưa push, chưa PR**. Bằng chứng, lệnh và kết quả thật: [verification-ocr.md](verification-ocr.md). Chương báo cáo: [report-ocr-chapter.md](report-ocr-chapter.md).
Cập nhật lần cuối: 15/11/2026.

Môi trường đo: Windows 11, **Python 3.13.3 (không có 3.11)**, venv `services/ocr/.venv` có extra OCR; không có Docker. Mọi kết quả chạy trên đây.

| Việc | Trạng thái | Commit | Ghi chú |
|---|---|---|---|
| T00 | DONE | 155cd42 | baseline |
| T01 | DONE | 572b998 | field mapping, test plan, registry |
| T02 | DONE | 3796836, c40e930 | contract v0.2-proposed, schema, ví dụ JSON. **TV5 chưa duyệt** |
| T03 | DONE | 88ed030 | generator synthetic tái lập (nhãn không dấu) |
| T04 | DONE | e6ff8e6 | detect theo nội dung + pdfplumber |
| T05 | DONE | 3be26d7 | extractor, danh mục nơi phát TẠM, redaction (chịu lỗi OCR: commit T08) |
| T06 | DONE | eeb3fe3, 48a5c2b | validation, gợi ý O/0… cho container và nơi phát (chỉ gợi ý) |
| T07 | DONE | 4702e53 | `/v1/extract`, `/v1/validate` |
| T08 | PARTIAL | 0981a9d | PaddleOCR + OpenCV chạy thật. **Chưa**: Docker build, VietOCR, Python 3.11 |
| T09 | DONE | e4cbd14 | `/v1/travel-times`, chỉ `confirmed` vào cặp |
| T10 | PARTIAL | 01ce385 | TV5/TV6 chưa có EIR → luồng thật **BLOCKED**; có `simulate_backend_flow.py` |
| T11 | DONE | 5d8d16c, 48a5c2b | harness; báo cáo 4 lần chạy trong `eval/reports/2026-11-15-*` |
| T12 | PARTIAL | a15de8d | 120 phiếu **synthetic**; không có EIR thật |
| T13 | PARTIAL | 7d40cdf | đo xong; **scan/ảnh không đạt ≤5 s** |
| T14 | DONE | 9d5d1ec | riêng tư + upload; sửa lỗi pdfminer log nội dung |
| T15 | DONE | b7168d7 | F10 `summary[]` (định dạng chưa chốt với TV1) |
| T16 | DONE | (commit cuối nhánh) | README, chương báo cáo, lock file, demo, báo cáo đánh giá |
| (sửa lỗi) | — | 2a58daa | `now` không có múi giờ |

Kết quả chính (chi tiết ở chương báo cáo): `medium` container đúng **95,0%** (114/120, đúng ngưỡng; riêng ảnh/scan 91,7%), `mobile` 91,7%; mọi số sai check digit bị chặn; 0 bản ghi "xác nhận được nhưng sai trường"; PDF có chữ ~0,03–0,12 s; ảnh/scan 10–100+ s → **chưa đạt 5 s**. 274 test (có engine) / 258 passed + 2 skipped (venv sạch).

## Checklist nghiệm thu C1–C25 (đã chạy thật)

| # | Kết quả | Bằng chứng / ghi chú |
|---|---|---|
| C1 | **ĐẠT** | 15/11: `ruff check`, `ruff format --check`, `mypy src tools eval` PASS; `pytest` 274 passed (có engine) và 258 passed + 2 skipped (venv sạch). Trên Python 3.13, không phải 3.11 |
| C2 | **CHƯA KIỂM** | chưa push nên chưa có CI GitHub; CI sẽ chạy Python 3.11 |
| C3 | **ĐẠT một phần** | tài liệu có (`eir-field-mapping.md`, `ocr-test-plan.md`, registry); **chưa có review** TV4/TV2 |
| C4 | **CHƯA ĐẠT** | contract `v0.2-proposed`, chờ TV5 duyệt |
| C5 | ĐẠT | `test_contract_examples.py` (8 ví dụ khớp schema) |
| C6 | ĐẠT | PDF có chữ: 6 trường đúng (fixture + 48 phiếu: 100%) |
| C7 | ĐẠT | `test_engine_optional.py` 7 passed, không skip (Python 3.13) |
| C8 | ĐẠT | thiếu extra ⇒ 503, không có `records` (`test_engine_unavailable_returns_503...`) |
| C9 | ĐẠT | 16/16 và 20/20 số sai bị chặn trong đánh giá thật + test |
| C10 | ĐẠT | gợi ý chỉ khi duy nhất, không tự áp dụng (test, demo ca 5) |
| C11 | ĐẠT | `status=pending` luôn; demo, API test |
| C12 | ĐẠT | `test_matching.py` (pending/rejected không vào cặp), mô phỏng backend |
| C13 | ĐẠT | `test_privacy.py`; lỗi log pdfminer đã sửa. Giới hạn: che theo mẫu |
| C14 | ĐẠT | `test_upload_security.py`, `test_detect.py` |
| C15 | ĐẠT (chỉ synthetic) | manifest 120 dòng, nhãn `synthetic`, sha256 |
| C16 | ĐẠT | mọi phiếu có banner và nhãn synthetic |
| C17 | ĐẠT | `eval.run_eval` sinh `report.json/md`; 4 báo cáo + 2 bench |
| C18 | **ĐẠT sát ngưỡng, có điều kiện** | medium 95,0% (114/120) nhưng ảnh/scan 91,7%; mobile 91,7% (không đạt); chỉ synthetic |
| C19 | **CHƯA ĐẠT** cho ảnh/scan | PDF có chữ đạt; ảnh/scan p50 10–96 s, có ca 108–671 s |
| C20 | **KHÔNG CHẠY ĐƯỢC** | máy không có Docker; Dockerfile đã sửa nhưng chưa build |
| C21 | **BLOCKED** | TV5/TV6 chưa làm EIR; chỉ có mô phỏng |
| C22 | ĐẠT | `test_idempotent_same_file_same_result` |
| C23 | ĐẠT (P1) | `test_stats.py` |
| C24 | **ĐẠT một phần** | README + lock + demo có; **chưa có ai khác clean install** theo README |
| C25 | **CHƯA** | chưa push/PR/review (theo yêu cầu: không push, không tạo PR) |

Tổng: **16/25 ĐẠT** (C1, C5–C17, C22, C23), **1 đạt có điều kiện** (C18), **2 đạt một phần** (C3, C24), **6 không đạt/bị chặn/chưa kiểm** (C2, C4, C19, C20, C21, C25).

## Bàn giao: việc Hoàng làm trước khi push

1. `git push -u origin feature/ocr-tv3-all` rồi tạo PR; **nên tách thành nhiều PR** (mỗi mã việc là một commit nên cherry-pick được). Cần ít nhất 1 reviewer khác tác giả (DoD).
2. Chạy CI trên GitHub (Python 3.11): kiểm `ruff`, `mypy`, `pytest`. Nhánh `origin/feature/optimizer-f4` cũng sửa `services/ocr/pyproject.toml` (thêm `mypy`) — **sẽ xung đột nhỏ**, giữ cả hai thay đổi.
3. `docs/plans/tv3-hoang-ocr-plan.md`, `phan_cong.md`, `Project chính.md` chưa track; quyết định có commit không (nằm ngoài `services/ocr`).
4. Không commit `.venv`, `.cache`, `datasets/samples/` (đã gitignore). Sinh lại mẫu bằng lệnh trong README nếu cần.
5. Có Docker + Python 3.11 thì chạy lại: `docker compose build --build-arg INSTALL_OCR=true ocr`, và `pytest` trên 3.11.

## Việc cần người khác
- **TV5**: duyệt contract (C4); route `/eir/upload`, `/eir/:id/xac-nhan`; timeout riêng cho `/v1/extract` (đã thấy 108 s, 671 s, 2706 s); build Docker (C20); chính sách lưu/che biển số ảnh gốc; bổ sung `redaction_boxes` nếu cần.
- **TV6**: màn hình EIR dùng `contract/examples/*.json`; hiển thị `suggestions` dạng nút tự bấm; khóa xác nhận khi `can_confirm=false`.
- **TV2**: có EIR thật không; danh mục nơi phát thật (đang tạm `ICD001`/`PORT001`); định nghĩa mùa; khoảng thời gian min/mode/max có nguồn; gán nhãn chéo nếu có phiếu thật.
- **TV1**: định dạng `time_distributions` (đề xuất `summary[]`); hướng xử lý tốc độ OCR (GPU/runtime khác/bất đồng bộ/chỉ áp 5 s cho PDF có chữ); merge cấu hình mypy.
- **TV4**: xác nhận lịch tuần/gate; ghi nhận F3 chưa xuyên suốt qua web; review `eir-field-mapping.md`, `ocr-test-plan.md`.

## 5 điểm cần kiểm tra kỹ nhất
1. **Dữ liệu 100% synthetic** — mọi số liệu độ chính xác không suy ra được cho phiếu thật; đừng trích 95,0% mà không kèm "synthetic, ảnh/scan 91,7%".
2. **Tốc độ** — ảnh/scan chưa đạt 5 s; có ca treo hàng trăm giây; cần timeout phía NestJS.
3. **Python 3.13 chứ không phải 3.11**, và Docker chưa build — CI/Docker có thể lộ lỗi chưa thấy.
4. **Contract chưa được TV5 duyệt**; mã lỗi/lý do loại đã được đồng bộ vào `docs/api/ocr-contract.md` nhưng TV5 có thể đổi.
5. **Đọc sai nhưng chữ số kiểm tra vẫn đúng** (~1/10 mỗi lỗi) sẽ không bị chặn tự động; chỉ bước người dùng xác nhận bảo vệ được. Chưa gặp trong 120 phiếu, nhưng mẫu nhỏ.
