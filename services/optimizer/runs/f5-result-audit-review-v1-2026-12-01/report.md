# Xác nhận hoàn tất F5 RESULT AUDIT — 01/12/2026

**Đã hoàn thành kiểm toán. Có thể chốt `F5_BASE_RUN_VALIDATED_SYNTHETIC`.** Kiểm tra lại ngày01/12 đọc kết quả, tính lại chi phí/CSV/validator và tái dựng GREEDY; không chạy solver, không thay BASE hoặc sửa manifest lịch sử. Đối chứng và BASE replay đã được chạy/lưu trong audit24/11; lần này kiểm lại các file đó. Báo cáo này bổ sung và đính chính báo cáo audit trước, không ghi đè kết quả của công việc stress/F7 khác đã có trong workspace.

| Kết quả | BASE MILP | GREEDY | Đối chứng R7 không còn tác động |
|---|---:|---:|---:|
| Chi phí kỳ vọng VND | 152.556.800 | 152.556.800 | 151.915.200 |
| CO₂e kg | 3.000 | 3.000 | 3.360 |
| Container20ft đi sà lan | 7 | 7 | 7 |
| Container40ft đi sà lan | 4 | 4 | 0 |
| Container20ft đi ROAD | 5 | 5 | 5 |
| Container40ft đi ROAD | 9 | 9 | 13 |

Tổng16shipment,25container,38TEU khớp; cả16dòng shipment và25dòng container khớp assignment/đơn giá/risk/CO₂. Tiền mặt BASE/GREEDY151.686.800 + expected penalty870.000 =152.556.800VND. ValidatorR1–R7 hợp lệ cho cả hai. GREEDY được tính lại từ code và trùng assignment đã lưu, dồn15TEU vàoJ1; MILP chiaJ1=5/J2=10TEU. Cùng các lô được chọn, hai trip có thông số giống nhau và fixed0 nên có cùng mục tiêu. Không có lỗi tính tổng GREEDY, và BASE không chứng minh MILP tốt hơn GREEDY.

## Đính chính phần CO₂e và gross

**3.060kg có thể tái tạo bằng phép tính3780−12×60**, tương đương cho cả12container20ft đi sà lan và13container40ft điROAD. Nhưng5container20ft nằm trong các lô không đạtR3/R4. Chỉ7container20ft đi được sà lan khi không có R7, nên **3780−7×60=3360kg** mới đúng. Câu “8container20ft,3060kg” trong báo cáo BASE sai cả số container lẫn phép tính:8container chỉ cho3300kg. Câu audit trước “không cách nào cho ra3060” quá rộng; phải viết “3060 không thể là kết quả của phương án hợp lệ khi giữR3/R4”.

Đối chứng giữ nguyên model, chỉ nớiε lên3780 (all-ROAD là cận trên mọi assignment vì mỗi hệ số sà lan≤ROAD), nên R7 dư thừa, tương đương bỏR7 trong fixture này. Đối chứng đã trảOPTIMAL151.915.200VND/3360kg; kiểm dưới BASE chỉ vi phạmR7. R7 của BASE làm chi phí tăng641.600VND và giảm360kgCO₂e, bằng cách chuyển thêm4container40ft. R7 có tác động nghiệm nhưng không chạm equality:3000<3024, dư24kg do quyết định rời rạc.

`independent_verification.json` gốc dùng18.200/26.300kg/container nên ra**232.600kg**, khác giả định được duyệt18.000/26.000. Đúng theo input được duyệt là **230.000kg tổng**, BASE chia**J1=90.000/J2=140.000kg**, GREEDY dồn230.000kg lênJ1. Đây là hai phép kiểm theo trip, không dùng tổng ngân sách hai chuyến. Báo cáo audit trước chưa giải thích đúng nguồn chênh232,6/230tấn. Không có cơ sở cho cờ `road_axle_pass=true`; tải trục/gross tổ hợp xe tiếp tục NEEDS_VERIFICATION.

## Diễn giải phải dùng

- ROAD elapsed **8h synthetic**, gồm chạy/chờ/xử lý/buffer; cửa sổ deadline **11–77h**, không phải xe chạy thực tế2,5–3,5h hoặc cửa sổ17–77h.
- ETD24/11/2026 03:00UTC, ETA24/11 17:00UTC; terminalbuffer6h; drayage27/11h gồm chờ chuyến. Không dùng ETD23/11 18:00 hoặc buffer12h từ báo cáo gốc.
-16kiểm tra deadline đại diện25container chỉ theo giả định các container cùng lô chung thông số và không tách lô; không chứng minh25xe có sẵn hoặc chạy được ngoài thực tế.
- ALL_MULTIMODAL bỏ qua eligibility có1890kg, không phải1620; phương án đó không hợp lệ trong fixture doR3/R4. ALL_ROAD vi phạmR7 chỉ nói chiến lược này không đạt, không nói cả bài toán vô nghiệm.
- Dùng “thỏa mô hình trên dữ liệu synthetic”, “thời gian giả định”, “gross theo giả định”; không dùng “khả thi vận hành”, “bảo đảm vật lý” hay “thời gian chạy thực tế”. Report BASE giữ nguyên để bảo toàn hash; hai báo cáo audit thay thế phần giải thích sai.

## Kiểm tra và phạm vi chốt

`audit.py --check` của audit trước PASS. Review mới tính lại schema, CSV, R1–R7, cost, GREEDY, ROADdeadline/ICDcutoff và gross theo từng chuyến; hashBASE9/9 và hashpackageaudit10/10 khớp. Kết quả trong review.json; code review.py chỉ đọc, không gọi solve_plan. Không lấy số321tests ở báo cáo lịch sử thành kết quả tests mới trong phiên này.

Stress test để chứng minh giá trịMILP cần capacity chặt/nhiều chuyến khácgiờ, fixedcost/charter/K, locks, riskβ/penalty, CO₂ε mâu thuẫn chi phí, và các seed/quy mô10–120lô. So mục tiêu/feasibility/runtime dưới cùngvalidator; không chỉnh fixture để buộcMILP thắng, không suy tiết kiệm thực từsynthetic. Workspace đã có các thư mục stress/F7 ngày29/11; phiên này không chạy lại hoặc thay đổi chúng, không tự tuyên bố đã kiểm toán các kết quả ấy.

Kiểm tra bổ sung phiên này: **5/5 tests review PASS**, gồm kiểm lỗi CSV giả lập, tái dựng GREEDY và đối chứngR7; xem tests.log. Code/outputs/nguồn tham chiếu có SHA256 trong manifest.json. Số liệu tính lại được ghi registry riêng source_registry.csv với nguồn local, quote chỉ vị trí trong review.json; accessed_at để trống vì không thu web. Không thêm/sửa registry nguồnTV2 lịch sử. Manifest cũ không được cập nhật để che sai khác.

Giữ logistics_ready=false. Không sửa MILP, nguồnTV2, BASE, stash, commit hoặc push.
