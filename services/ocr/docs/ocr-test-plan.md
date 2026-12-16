# OCR – kế hoạch kiểm thử (TV3)

## Phương án dữ liệu

Quyết định nhóm 19/10/2026 (ghi trong `AGENTS.md` trên nhánh chưa merge `feature/optimizer-f4`): không phỏng vấn/xin báo giá doanh nghiệp. Vì vậy mặc định là **phương án B – EIR synthetic**. Phương án A (có EIR thật) chỉ kích hoạt nếu TV2/TV4 xác nhận có file; khi đó báo cáo tách riêng `real` và `synthetic`.

**Giới hạn bắt buộc phải ghi trong mọi báo cáo:** với phương án B, độ chính xác đo trên phiếu do chính nhóm thiết kế bố cục và sinh ra; **không suy ra độ chính xác trên phiếu thật**. Các tham số thời gian trong phiếu mô phỏng là placeholder, không phải thời gian vận chuyển thực.

## Tập kiểm tra

≥100 phiếu, sinh bằng seed cố định (T03/T12): mục tiêu 40 `pdf_text`, 30 `pdf_scan`, 30 `image`; có tỉ lệ cấu hình được phiếu cố tình sai check digit và phiếu thiếu trường. Mỗi phiếu có ground truth JSON và sha256 trong `datasets/manifest.csv`.

## Chỉ số và công thức

Gọi N = số phiếu đánh giá; so sánh với ground truth sau chuẩn hóa.

| Chỉ số | Công thức |
|---|---|
| Exact match số container | số phiếu có `container_number` trích = ground truth / N (mục tiêu ≥95%) |
| Tỉ lệ lỗi ký tự (CER) số container | tổng khoảng cách Levenshtein / tổng độ dài ground truth |
| Độ chính xác từng trường | số phiếu trường khớp ground truth / N; null chỉ khớp khi ground truth cũng null |
| Exact match thời điểm | `event_time_utc` bằng nhau đến giây / N |
| Tỉ lệ phải sửa tay | số phiếu có ít nhất một trường sai **hoặc** `can_confirm=false` / N |
| Tỉ lệ chặn số sai check digit | số phiếu có số container trích không hợp lệ ISO 6346 mà `can_confirm=false` / số phiếu đó (kỳ vọng 100%) |
| Thời gian xử lý | p50, p95, max mili-giây mỗi phiếu, đo riêng lần nạp mô hình đầu và các lần sau (mục tiêu ≤5 giây) |

Báo cáo tách theo `data_label` và theo `source_kind`, ghi cấu hình máy, phiên bản Python/engine, sha256 manifest. Mọi con số do `eval/run_eval.py` sinh ra.

## Ca kiểm thử bắt buộc (không phụ thuộc dữ liệu thật)

1. Số container hợp lệ → `can_confirm=true`, vẫn `status=pending`.
2. Một ký tự sai → `can_confirm=false`; có đúng một gợi ý thì trả gợi ý, không tự áp dụng.
3. Hai phương án sửa cùng hợp lệ → không gợi ý.
4. Thiếu trường, nơi phát lạ, ngày giờ không hợp lệ.
5. File sai loại / quá lớn / quá nhiều trang bị từ chối.
6. Ảnh hoặc scan khi thiếu extra `[ocr]` → 503.
7. Bản ghi không `confirmed` không bao giờ vào cặp thời gian vận chuyển.
8. Output, log, fixture không chứa biển số.
9. Ngày lịch không tồn tại, offset múi giờ không hợp lệ, ngưỡng đảo ngược/không hữu hạn, ID trùng đều bị từ chối có kiểm soát.
10. Trang PDF quá lớn bị chặn trước raster; lỗi nạp model trả 503, không lộ chi tiết; request đồng thời chỉ nạp một predictor.
11. Hash phiếu không khớp manifest làm dừng đánh giá; p95 nhanh không được che một mẫu vượt 5 giây.

## Giới hạn đã biết

Chưa có mẫu phiếu thật nên chưa biết bố cục, chất lượng ảnh và font thật. Kết quả đạt/không đạt chỉ có nghĩa trong bộ synthetic.
