
# TV4 SELF-REVIEW & HANDOVER – RED RIVER BARGELINK

- Mã tài liệu: TV4-12
- Phiên bản: 0.1
- Người thực hiện: TV4 – BA/QA
- Trạng thái: DRAFT – READY_FOR_REVIEW
- Nhánh làm việc: tv4/ba-srs-uat

---

## 1. Mục đích

Tài liệu ghi nhận kết quả tự rà soát các sản phẩm BA/QA do TV4 chuẩn bị, kiểm tra tính nhất quán giữa các tài liệu và tổng hợp nội dung cần bàn giao cho nhóm dự án.

Việc tự rà soát tài liệu không đồng nghĩa với xác nhận các chức năng phần mềm đã được triển khai hoặc kiểm thử thành công.

## 2. Danh sách tài liệu bàn giao

| STT | Mã | Tài liệu | Đường dẫn | Trạng thái |
|---|---|---|---|---|
| 1 | TV4-01 | Source Baseline and Gaps | docs/ba/source-baseline-and-gaps.md | CREATED |
| 2 | TV4-02 | Decision Register | docs/ba/decision-register.md | CREATED |
| 3 | TV4-03 | Business Glossary and Data Dictionary | docs/ba/business-glossary-and-data-dictionary.md | CREATED |
| 4 | TV4-04 | Software Requirements Specification | docs/ba/srs-v0.1.md | CREATED |
| 5 | TV4-05 | Use Case Specifications | docs/ba/use-case-specifications.md | CREATED |
| 6 | TV4-06 | Business Workflows | docs/ba/business-workflows.md | CREATED |
| 7 | TV4-07 | Road Routing Business Rules | docs/ba/road-routing-business-rules.md | CREATED |
| 8 | TV4-08 | UI Acceptance Specification | docs/ba/ui-acceptance-spec.md | CREATED |
| 9 | TV4-09 | UAT Test Cases | docs/qa/uat-test-cases.csv | CREATED |
| 10 | TV4-10 | Requirements Traceability Matrix | docs/qa/requirements-traceability-matrix.csv | CREATED |
| 11 | TV4-11 | Open Questions and Risks | docs/ba/open-questions-and-risks.md | CREATED |
| 12 | TV4-12 | Self-review and Handover | docs/ba/tv4-handover-review.md | IN_PROGRESS |

## 3. Kết quả tự rà soát

### 3.1. Kiểm tra phạm vi chức năng F1–F15

| Nhóm chức năng | Nội dung rà soát | Kết quả |
|---|---|---|
| F1–F3 | Danh mục, thông tin lô hàng, OCR EIR | Có tài liệu đặc tả và test case |
| F4–F5 | Tính hòa vốn và lập kế hoạch tuần | Cần đối chiếu công thức và quy tắc với nguồn được phê duyệt |
| F6–F7 | Hiển thị phân bổ và so sánh phương án | Cần xác nhận dữ liệu và tiêu chí so sánh |
| F8–F10 | Khóa lô, phân bổ chi phí, thống kê thời gian | Cần xác nhận quy tắc và dữ liệu đầu vào |
| F11–F13 | Dashboard CO2e, What-if, xuất báo cáo | Cần xác nhận công thức, dữ liệu và định dạng đầu ra |
| F14 | Phân quyền người dùng | Thuộc phạm vi Optional |
| F15 | Tích hợp trực tiếp ePort | OUT_OF_SCOPE |

Lưu ý: Có tài liệu đặc tả không đồng nghĩa chức năng đã được triển khai.

### 3.2. Các điểm cần kiểm tra tính nhất quán

| STT | Nội dung | Vấn đề cần rà soát | Hướng xử lý |
|---|---|---|---|
| 1 | Q2 – Tuyến KCN004/KCN005 | Trạng thái vẫn PENDING_APPROVAL | Không xác nhận tuyến VERIFIED khi chưa có bằng chứng |
| 2 | duration_h | Chưa có dữ liệu thời gian di chuyển | Không tự suy diễn thời gian từ khoảng cách |
| 3 | ISO 6346 | Cần phân biệt kiểm tra check digit với chức năng OCR và tự động lưu | Đối chiếu với chức năng thực tế |
| 4 | F4 – Break-even | Cần xác nhận công thức và tham số tính toán | Chờ nguồn hoặc phê duyệt |
| 5 | F5 – Weekly Planning | Cần xác nhận các quy tắc lập kế hoạch R1–R7 | Không tự đặt quy tắc thay nhóm kỹ thuật |
| 6 | UAT | Test case mới được chuẩn bị, chưa có kết quả chạy thực tế | Giữ execution_status = NOT_RUN |

## 4. Giới hạn và vấn đề còn tồn tại

1. Một số quyết định Q1–Q7 và P1–P6 vẫn đang chờ xác nhận.
2. Chưa có đủ bằng chứng để xác nhận toàn bộ chức năng F1–F15 đã được triển khai.
3. Dữ liệu thời gian di chuyển duration_h chưa được cung cấp.
4. Một số công thức và quy tắc nghiệp vụ cần được đối chiếu với tài liệu nguồn chính thức.
5. Các test case UAT chưa được thực thi trên phiên bản hệ thống sẵn sàng nghiệm thu.

## 5. Nguyên tắc bàn giao

- Bàn giao tài liệu dưới dạng bản nháp để nhóm xem xét.
- Không tự phê duyệt các quyết định thuộc trách nhiệm của TV1 hoặc thành viên khác.
- Không thay đổi mã nguồn hoặc API khi thực hiện nhiệm vụ BA/QA.
- Không đánh dấu UAT PASS khi chưa thực hiện kiểm thử và lưu bằng chứng.
- Dữ liệu giả lập phải được ghi rõ là SYNTHETIC.
- Các vấn đề chưa được xác nhận phải tiếp tục theo dõi trong Decision Register và Open Questions & Risks.

## 6. Công việc cần tiếp tục

| STT | Công việc | Người/vai trò phối hợp | Trạng thái |
|---|---|---|---|
| 1 | Xác nhận các quyết định Q1–Q7 | TV1 | PENDING_APPROVAL |
| 2 | Xác nhận chính sách P1–P6 | TV1 | PENDING_APPROVAL |
| 3 | Đối chiếu công thức và quy tắc lập kế hoạch | TV1/nhóm dự án | PENDING_APPROVAL |
| 4 | Xác nhận dữ liệu và giao diện thực tế | TV2/TV6 | PENDING |
| 5 | Xác nhận API và phạm vi tích hợp | TV5 | PENDING |
| 6 | Thực hiện UAT khi hệ thống sẵn sàng | TV4 phối hợp nhóm | NOT_RUN |

## 7. Kết luận bàn giao

TV4 đã chuẩn bị bộ tài liệu BA/QA phiên bản 0.1 gồm các tài liệu về cơ sở yêu cầu, quyết định, thuật ngữ, SRS, Use Case, quy trình nghiệp vụ, quy tắc định tuyến, tiêu chí nghiệm thu giao diện, UAT Test Cases, RTM và danh sách câu hỏi/rủi ro.

Bộ tài liệu được bàn giao ở trạng thái DRAFT – READY_FOR_REVIEW. Các nội dung còn chờ xác nhận được giữ nguyên trạng thái phù hợp, không được xem là quyết định đã phê duyệt hoặc chức năng đã hoàn thành.

**Trạng thái chung: READY_FOR_REVIEW – CHỜ NHÓM RÀ SOÁT VÀ XÁC NHẬN.**
