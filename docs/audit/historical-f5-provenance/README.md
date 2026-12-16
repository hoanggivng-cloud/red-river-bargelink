# Provenance P04 lịch sử chưa được nhận vào registry hiện hành

Hai CSV đi kèm trích nguyên trường của **76 param_id P04** có trong `stash@{1}` tại lượt kiểm tra16/12 nhưng chưa có trong `data/param_catalog.csv` và `data/source_registry.csv` của nhánh bàn giao. Cả76 dòng nguồn mang `status=synthetic`; không phải số liệu vận hành hoặc nguồn công khai mới. Không sửa giá trị, quote, source_id hoặc đơn vị khi trích.

Đưa bản này lên repo để TV1/TV2 có thể review mà không cần stash trên máy người bàn giao. Đây là hồ sơ lịch sử, **không phải registry được ứng dụng hoặc Source Lock sử dụng**. Không nối CSV này vào registry gốc hoặc đổi pin để làm test xanh. Việc tiếp nhận cần được xem cùng fixture/test P04, quy tắc dữ liệu và transition/version của khóa nguồn.

Memory cũ ghi `test_synthetic_provenance_registry` từng xfail do thiếu các dòng này. Lượt bàn giao chỉ so sánh param_id và trích CSV, chưa chạy lại test đó; không kết luận trạng thái test hiện tại từ báo cáo cũ. Registry chính, manifest và dữ liệu BASE/Hybrid/TLC giữ nguyên byte.
