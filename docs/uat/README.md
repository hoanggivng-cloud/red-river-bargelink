# UAT — kế hoạch và trạng thái thực thi

Danh sách test case có mã và traceability nằm trong phần [UAT của BA-TV4](../ba/BA-TV4.md#uat). TC024–TC037 là các case overlay cho [F3 MVP Contract Baseline v1](../ba/f3-mvp-contract-v1.md); toàn bộ đang `NOT_RUN`. Không suy diễn trạng thái PASS từ việc có test tự động của Backend/OCR.

TV4 sở hữu việc chuẩn bị và nghiệm thu UAT; TV5/TV6/TV3 cung cấp môi trường và bằng chứng theo phần việc. Chỉ đổi trạng thái sau khi có execution result và evidence được ghi vào đúng test case.

## Chỉ tiêu mục tiêu

Đây là tiêu chí mục tiêu, chưa phải kết quả PASS:
- 100% P0 chạy trong demo; khớp tính tay 3 lô, 1–2 chuyến; 0 vi phạm ràng buộc.
- ≤120 lô giải ≤60 giây; OCR một phiếu ≤5 giây.
- Số container đúng ≥95% trên ≥100 phiếu; sai ISO 6346 luôn chặn chờ sửa.
- So sánh trên 30 tuần kịch bản: 3 mức demand × 2 mùa × 5 seed, không cam kết trước mức tiết kiệm.

TV4 lập test case/acceptance evidence; TV1 đo solver, TV3 đo OCR, TV2 nguồn dữ liệu, TV5 API và TV6 UI. Foundation chỉ có các kiểm tra trong [verification](../verification.md).
