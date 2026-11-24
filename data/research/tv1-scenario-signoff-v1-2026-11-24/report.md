# TV1 SCENARIO SIGN-OFF v1 — 24/11/2026

**Chưa ký duyệt xuất dữ liệu.** Bộ input đủ về schema và có một phương án phân bổ dựng tay vượt qua validator R1–R7, nhưng `research_approved=false` vẫn được giữ. APPROVABLE dưới đây nghĩa là có thể trình người phụ trách duyệt **cho nghiên cứu synthetic**, không phải đã được phê duyệt hoặc đã xác minh vận hành. Không gọi solver/MILP, không xuất f5_input.json.

Đọc DATA CONTRACT, RESEARCH DATASET và TV1 SCENARIO INPUTS cùng code thực `f5_models.py`, `toy_milp.py`, `toy_validator.py`, pipeline và snapshot TV2. Root hiện không có AGENTS.md/PROJECT_MEMORY.md; đọc bản tham khảo trong pre-contract audit, không khôi phục hay sửa root. Giữ branch feat/tv2-logistics-data và worktree F5 hiện có; không sửa F4/F5, nguồn TV2, baseline, stash hoặc manifest lịch sử. Các kết quả mới nằm riêng phiên bản sign-off này.

## Quyết định từng nhóm

| Nhóm | Đánh giá | Điều kiện/việc cần chốt |
|---|---|---|
| Schema, IDs, seed, complete matrix | APPROVABLE | 53/53 đường dẫn; F5Input thật PASS; 16 shipment × 2 trip = 32 pair |
| Shipment/deadline và BASE time/trip | APPROVABLE | Ghi đúng 25 container, 38 TEU; synthetic, không phải booking/lịch thật |
| Công thức và số học chi phí | APPROVABLE | Khớp COST_MODEL BASE và ledger; gross cash cost trong boundary nghiên cứu |
| Phạm vi thương mại/phí chung/MSC | NEEDS_REVISION | Biên bản chốt rõ các giả định ở dưới; không cần sửa giá nguồn |
| Risk, bps, β và penalty | APPROVABLE | Dùng heuristic để thử mô hình, không trình bày như xác suất hiệu chỉnh |
| CO₂e và ε | APPROVABLE | Hệ số tác giả có tác động R7; không phải kiểm kê phát thải thực/GLEC |
| Capacity và độ bao phủ thí nghiệm | NEEDS_REVISION | Đính chính 24 TEU; BASE là control dư chỗ, phải có tests sức chở riêng |
| K=0 và không locks | APPROVABLE | Hợp mô hình mua slot, nhưng không kiểm được tác động R5/R6 |
| ROAD ACCESS | APPROVABLE | Chỉ allowlist mô phỏng cụ thể; không cho phép OSM_RESTRICTED |
| ROAD deadline, ICD cutoff, gross | APPROVABLE | Đạt với input đóng băng hiện tại; tính lại khi thay lô hoặc thời gian |
| Xuất dataset được duyệt | BLOCKED | Chưa có quyết định người phụ trách; không tự đổi approval |

Chi tiết máy đọc: signoff.csv, field_audit.csv (53 trường), cost_audit.csv (16 lô), pair_audit.csv (32 cặp), audit.json.

## Đính chính sức chở và tác động ràng buộc

Đọc trực tiếp shipment: **12 container20 + 13 container40 = 25 container = 12 + 2×13 = 38 TEU**, không phải 24 TEU. Không đổi dữ liệu để khớp con số nêu trong yêu cầu. Cả 38 TEU cũng nhỏ hơn **một** chuyến48; sau R3/R4 còn 9 lô, 14 container, **21 TEU** đủ điều kiện mỗi chuyến. Không được lấy2×48 làm một sức chở gộp, nhưng ở bộ hiện tại ngay từng chuyến cũng dư chỗ.

R2 vẫn có tác dụng liên kết x≤z/mở chuyến, nhưng **giới hạn số TEU không thể chạm48 khi z=1**. Hai trip cùng ETD/ETA, capacity, hệ số và fixed0 tạo đối xứng; phân bổ giữa J1/J2 có thể không duy nhất, không nên so kế hoạch nghiệm theo từng dòng tuyệt đối khi thử solver sau này. Chỉ kiểm invariants/mục tiêu và feasibility. Gross cũng dư lớn: 308.000kg tất cả lô eligible/chuyến <1.000.000kg giả định. R5 là0≤K vì cả hai trip chartered=false; K=0 không cấm mua slot. R6 không tác động vì locks rỗng.

## Chi phí, VAT và khoản có thể tính trùng

Đối chiếu trực tiếp breakdown qua recovery Snapshot, giữ đúng các khoản tăng thêm BASE:

| VND/container | 20ft | 40ft |
|---|---:|---:|
| Xe ROAD gross giả định | 4.500.000 | 5.000.000 |
| HICT nhận xe gross | 1.242.000 | 1.728.000 |
| Nhiên liệu bãi–xe gross | 108.000 | 151.200 |
| **ROAD** | **5.850.000** | **6.879.200** |
| Xe feeder gross giả định | 2.000.000 | 3.200.000 |
| ICD nhận xe ngoài bundle gross | 820.800 | 1.209.600 |
| MSC có điều kiện 70/100USD × FX26000 | 1.820.000 | 2.600.000 |
| **MULTIMODAL** | **4.640.800** | **7.009.600** |

Các khoản ICD chưa VAT sử dụng VAT giả định8%; chọn cột HICT gross tương ứng trong COST_MODEL. Xe đã giả định gross gồm VAT/BOT/phụ phí/vỏ rỗng trong boundary; không cộng thêm VAT trên hệ số đó. MSC tax-inclusive không cộng VAT lần hai, không bóc thuế suất chưa biết. Không cộng ICD xếp sà lan/HICT dỡ lần nữa vì BASE giả định đã trong MSC; ledger vẫn giữ giá nguồn và treatment, không coi dịch vụ giá0. fixed0 là không thuê nguyên tàu riêng, không phải cước sà lan miễn phí.

**Cần ghi rõ trong quyết định cuối**: xe chưa có báo giá đúng OD, bundle MSC chưa được nguồn xác nhận đủ, phí chung THC/xếp tàu biển/hạ tầng/seal/chứng từ/cước biển được loại khỏi cả hai phương án **theo giả định bằng nhau**. Các tổng trên là chi phí so sánh, không phải tổng hóa đơn thực. Nếu các khoản chung khác nhau hoặc bundle không như giả định thì phải làm scenario mới; không sửa dữ liệu nguồn để hợp thức hóa. Không có lỗi số học cần sửa ở cấu hình hiện tại, nhưng cần chốt phạm vi chấp nhận nghiên cứu; 32 giá ROAD_PRICE gốc vẫn MISSING.

F5 cộng expected penalty riêng: n×π×p_bps/10000. Với π1.500.000, các mức risk tạo30.000/120.000/210.000VND/container, không cộng trước vào cước rồi cộng lại trong mục tiêu. 20ft vẫn có lợi cục bộ ở các mức này; 40ft có chênh cơ sở +130.400 trước penalty, nên tăng thêm chi phí khi chuyển sà lan trong giả định hiện tại.

## β, K, ε và bằng chứng không chạy MILP

Code F5 dùng bps integer: p=probability×10.000, hoặc phần trăm×100. **2%=200bps;8%=800bps;14%=1.400bps;β10%=1.000bps**. Không có làm tròn. β là ngưỡng eligibility R4, p>β bị cấm; equality cho phép. Nó không phải penalty, độ tin cậy1−β hay quota trung bình toàn kế hoạch.

R3 loại4 lô vì ETA+buffer quá deadline: SYN_KCN003_20, SYN_KCN007_40, SYN_KCN008_20, SYN_KCN008_40. R4 **loại độc lập thêm3 lô vẫn đạt R3**: SYN_KCN001_40, SYN_KCN002_40, SYN_KCN004_20. Ba lô SHORT_CY có1h dư sau HICTbuffer6h, nên heuristicp14% vượtβ10%; hai trip giống nhau nên mỗi lô bị loại cả2pair. Nớiβ lên1.400 sẽ mở thêm3lô; β có tác động tập phương án, chưa tuyên bố tác động chính xác tới nghiệm tối ưu khi chưa solve.

R7 là tổng kgCO₂e **cả lô** ≤ε; không nhân container lần hai, không có phát thải fixed/trip trong contract này. AllROAD=3.780>3.024 nên bị cấm. Chỉ chuyển các20ft eligible sang sà lan còn3.360>3.024; do đó ε buộc phải chuyển thêm40ft dù chi phí cao hơn. Cần giảm thêm336kg, mỗi40ft giảm90kg; ít nhất4container40ft và tính nguyên lô vẫn cho phép chọn2lô×2container. Với mức giảm tối đa hiện có, cận dưới bỏ qua capacity là **2.730kg**; ε<2.730 chắc chắn không khả thi trong input hiện tại, không cần gọi solver để chứng minh.

Đã dựng tay một witness: chuyển5lô20ft eligible và SYN_KCN003_40 + SYN_KCN005_40 lênJ1, các lô khácROAD, J2đóng. TảiJ1=15TEU, emissions=**3.000kg**, validator F5 độc lập trả **không vi phạm R1–R7**. Đây là chứng cứ tồn tại phương án trong mô hình synthetic, **không phải nghiệm tối ưu**, không phải tính khả thi vận hành. ε3.024 có tác động nhưng không nhất thiết đạt equality: witness còn dư24kg do tính rời rạc. Không gọi ε “binding tại nghiệm tối ưu” khi chưa solve.

## Thời gian, ROAD ACCESS và prechecks

COST/TIME/CAPACITY chọn BASE bằng version + rowkey, không chỉ nhãn. Hai trip từ hai tàu giả định riêng, cùng ETD24/11 10:00VN/ETA25/11 00:00VN. `drayage_h`27/11h bao gồm chờ ETD; arrival là trước xử lýHICT, terminal_buffer6h chỉ cộng một lần. Deadline ROAD16/16 đạt; ICD nhận ready+4,5h≤24/11 08:00VN đạt16/16; gross2/2 đạt. ICDcheck là phép kiểm bổ sung trong TV1 generator, không phải trường được MILP/prepare tự kiểm; cần chạy lại audit/precheck khi sửa input. F5 không tự kiểm deadlineROAD hoặc gross xe/booking/stowage.

32 allowlist entries là16OD×2profile, chỉ candidate của ROAD ACCESS; giữ classification gốc. NEEDS_VERIFICATION/OSM_NO_RESTRICTION_FOUND không trở thành giấy phép. Scope đề xuất chỉ mô phỏng; cấm OSM_RESTRICTED. Khối lượng18/26t là container gross, không đủ chứng minh gross đầu kéo/mooc phù hợp cầu/đường. SOURCE_DATA tiếp tục giữ thiếu/chưa xác minh.

## Cấu hình cuối đề xuất và tests bổ sung

Đề xuất duyệt **BASE_CONTROL giữ nguyên mọi numeric value v1**, xác nhận quy mô **25container/38TEU**,2×48TEU,β1000,K0,ε3024 và seed20261124. Đây là control kiểm trade-off cost/risk/CO₂, không phải thí nghiệm tắc nghẽn sức chở. Chốt rõ boundary phí và policy allowlist synthetic trong quyết định. Không cần hạ capacity trong BASE để tạo vẻ có ràng buộc; không sửa binding CAPACITY gốc.

Để kiểm riêng capacity, đề xuất fixture stress8TEU/chuyến, witness15TEU phải chia7/8; dồn15lênmộtchuyến phảiFAILR2. Đây là testcopy trong bộ nhớ hoặc fixture nghiên cứu mới cần quyết định riêng; **không thể sửa48→8 trên request hiện tại rồi giữ sourcebinding BASE48**, pipeline sẽ lấy lại48. Không sửa TV2 capacity hoặc bỏ binding để lách contract.

Đã bổ sung6tests không solver: đếm38TEU/witness; capacity14/16 và boundary14TEU (schema yêu cầu capacitychẵn); emissions equality3000/vi phạm2999 và chứng minh cap2729 bất khả thi; chuyển bps/β; deadlineHICT vàICD equality/+1giây; approval vẫnfalse. Cần thực hiện thêm khi mở task chạyMILP: stress8/8 chia tải; cảhai6/6 chỉ12TEU (dưới15TEU tối thiểu để đạtε hiện tại) để thử infeasible do kết hợpcapacity–CO₂; khóa lô không đạtR3; chartered=true/K0; ε3780 đối chứng bỏ áp lựcCO₂; β1400 đối chứng risk. Các biến thể là syntheticfixtures mới, không phải thay dữ liệu đã chốt. Test mong đợi solver status chưa chạy trong sign-off này.

**Kết luận xuất dữ liệu: BLOCKED bởi quyết định phê duyệt**, không bởi thiếu53trường hay lỗi tính tổng. Người phụ trách có thể chốt BASE_CONTROL sau khi xác nhận đính chính quy mô, boundary phí và mục đích nghiên cứu; sau đó tạo bản cấu hình được ký duyệt riêng, giữ nguyên v1 và chạy pipeline trước khi chạyMILP. Sign-off này không tự ký thay người dùng.
