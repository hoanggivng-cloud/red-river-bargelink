# UAT — TODO TV4

Đây là tiêu chí mục tiêu, chưa phải kết quả PASS:
- 100% P0 chạy trong demo; khớp tính tay 3 lô, 1–2 chuyến; 0 vi phạm ràng buộc.
- ≤120 lô giải ≤60 giây; OCR một phiếu ≤5 giây.
- Số container đúng ≥95% trên ≥100 phiếu; sai ISO 6346 luôn chặn chờ sửa.
- So sánh trên 30 tuần kịch bản: 3 mức demand × 2 mùa × 5 seed, không cam kết trước mức tiết kiệm.

TV4 lập test case/acceptance evidence; TV1 đo solver, TV3 đo OCR, TV2 nguồn dữ liệu, TV5 API và TV6 UI. Foundation chỉ có các kiểm tra trong [verification](../verification.md).
