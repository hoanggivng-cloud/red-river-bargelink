# COST_MODEL v1 — Red River BargeLink

Ngày mô hình23/11/2026. **Đây là kịch bản nghiên cứu có giả định synthetic; không phải báo giá hoặc kết luận vận hành.** Bốn bộ nguồn giữ nguyên byte và trạng thái.32 ô ROAD_PRICE vẫn MISSING; approved_for_model của MSC vẫn false; logistics_ready=false và f5_ready=false.

## Dữ liệu và phương pháp

Đọc trực tiếp schemaJSON và CSV của ROUTING/ROAD_PRICE/HANDLING_PRICE/BARGE_PRICE v1; `input_schema_audit.csv` lưu số dòng/cột/hash. Nguồn gốc và thời điểm thu trước đây được giữ ở các registry gốc. Không tìm giá mới, không phỏng vấn, không hiệu chỉnh cước xe từ km. Biểu tham khảo TTL/VTM/ANT/HL chỉ được đọc để kiểm loại dữ liệu; không chuyển thành giá đúng OD, không dùng giá minh họa HL làm cước xe.

Phạm vi8 KCN×20ft/40ft×LOW/BASE/HIGH =48 trường hợp. KCN005 chỉ Yên PhongII-C. Đường bộ lấy ngữ cảnh từ16 tuyến đối chiếu đã lọc cấm rõ ràng trong routingv1, đồng thời giữ cảnh báo của16 tuyến raw. Không tính lại tuyến và không suy rằng lọc access=no/private là đã xác nhận quyền xe container.

Nguồn số dùng trong tính hệ số gồm các ô HANDLING_PRICE có đúng fee_id/cỡ/cộtVAT và2 ứng viên MSC đang trong window01/05–31/12/2026. Chúng chỉ áp dụng theo giả định phạm vi trong mô hình này, không làm nguồn được nâng VERIFIED. Giới hạn rawPDF/visual của BARGE_PRICE và việc chưa xác nhận chiều xuất trong nhãn nâng hạ Quế Võ tiếp tục được giữ.

## Công thức — chi phí tiền mặt gross mỗi container

Định nghĩa:

- `T_D`: cước xe gross KCN→HICT chưa biết. `T_I`: cước xe gross KCN→ICD chưa biết. Hai biến bao gồm VAT xe/nhiên liệu/BOT/vỏ rỗng-depot trong phạm vi hợp đồng cần chốt, **loại các tác nghiệp terminal đã được mô hình tính riêng**. Nếu báo giá tương lai đã gồm terminal phải điều chỉnh event ledger, không cộng lại.
- Có thể tách biểu thức xe thành `T_D = R_D_net + VAT_D + P_D` và `T_I = R_I_net + VAT_I + P_I`, vớiP là phụ phí xe gross đúng phạm vi chưa nằm trongR. Tất cả thành phần này hiện chưa có giá; không áp thuế suất giả định của terminal sang VATxe. Breakdown giữ net/VAT/gross xe trống và ký hiệuT_D/T_I, không coi phần chưa biết là0.
- `A_D`: hệ số ngoài xe của đường bộ, gồm HICT nhận xe→bãi và phụ thu nhiên liệu bãi–xe trong giả định tính riêng.
- `A_M`: hệ số ngoài xe của đa phương thức, gồm giáMSC nhân tỷ giá giả định và các tác nghiệp ICD/HICT được giả định chưa nằm trong góiMSC.
- `C_common`: các khoản chung chưa có số, ví dụ xếp tàu biển/THC/phí hạ tầng/seal/chứng từ/cước biển, **chỉ triệt tiêu nếu thực sự cùng phạm vi và cùng bên trả**. Không gán giá0 cho chúng.
- `U`: phần chi phí chênh lệch chưa mô hình hóa của đa phương thức so với đường bộ, gồm thay đổi phí chung hoặc dịch vụ phát sinh. MốcU=0 chỉ là giả định ngang nhau; độ nhạy thửU khác0.

```
C_D = T_D + A_D + C_common
C_M = T_I + A_M + C_common + U
G   = T_D - T_I                     (chênh lệch cước xe gross, chưa biết)
K   = A_M - A_D
Delta = C_M - C_D = K - G + U
```

Đa phương thức rẻ hơn **khi và chỉ khi G > K + U** trong cùng ranh giới dịch vụ. Hòa vốn khi bằng nhau. Không mặc định vận tải thủy rẻ hơn.

Giới hạn cước sà lan gross bằngUSD tại mộtG/U cho trước:

```
B_USD_max = (G + A_D - H_external - U) / FX
```

`H_external` là nâng hạ ngoài góiMSC của đa phương thức. Nếu ngưỡngUSD âm thì không có mức cước sà lan không âm nào hòa vốn dưới bộ giả định đó. Không quy ngưỡng theo km, không tạo giá thuê nguyên chuyếnF_j từ70/100USD.

## Ba kịch bản — giả định minh bạch

LOW/BASE/HIGH biểu thị mức gánh nặng ngoài xe của đa phương thức, **không phải dự báo giá thị trường hoặc khoảng tin cậy**.

| Giả định | LOW | BASE | HIGH |
|---|---:|---:|---:|
| FX giả địnhVND/USD | 24.000 | 26.000 | 28.000 |
| VAT giả định cho phí nguồn chưaVAT | 8% | 8% | 10% |
| Cột HICT đãVAT được chọn | 8% | 8% | 10% |
| ICD nhận xe→bãi | Giả định nằm trongMSC | Tính riêng | Tính riêng |
| ICD xếp sà lan | Giả định nằm trongMSC | Giả định nằm trongMSC | Tính riêng |
| HICT dỡ sà lan→bãi | Giả định nằm trongMSC | Giả định nằm trongMSC | Tính riêng |

**Các giả định bundle hoàn toàn chưa được nguồn xác nhận.** Dòng được giả định nằm trongMSC vẫn giữ giá nguồn tham khảo trong breakdown, nhưng incremental_gross=0 vì đã giả định được trả trong gói; đó không phải giá dịch vụ bằng0 hoặc không phát sinh tác nghiệp. Không tính đồng thời đi thẳng xe↔sà lan và đủ các lần qua bãi.

FX là bộ stress24k/26k/28k do tác giả chọn, không phải tỷ giá ngân hàng hiện hành; không có accessed_at web giả cho chúng. VAT8/10 trên phí chưaVAT là giả định kịch bản, tham chiếu hai cộtHICT để stress nhưng không suy ra thuế suất pháp lý của Quế Võ/phụ thu. `assumptions.csv` đánh synthetic và nêu rõ cách chọn; mô hình deterministic, không RNG.

## Phân rã phí và thuế

- GiáMSC70/100USD đã inclusiveofTAX được nhânFX giả định; không cộngVAT lần nữa, không tự bóc tỷ lệVAT. Phần thuế trongMSC giữ trống chưa rõ.
- HICT nhận xe và dỡ sà lan dùng đúng một cột giá đãVAT; tách net/VAT bằng phép chia của chính cột đó để minh họa, tổng gross giữ nguyên số nguồn. Không cộng8/10% lên giá đã gồmVAT.
- Quế Võ nhận xe760.000/1.120.000VND và xếp/dỡ sà lan470.000/690.000VND là giá nguồn chưaVAT. Chỉ phần giả định tính riêng mới làm tăngA_M và được áp VAT giả định.
- HICT bãi–xe dùng giá nguồn1.242.000/1.728.000 ở cột8%, hoặc1.265.000/1.760.000 ở cột10%. Phụ thu bậcHF2 nguồn100.000/140.000 chưaVAT được giả định áp dụng và tách thuế riêng; không áp phụ thu này cho sà lan–bãi. Việc terminal thực thu ngày dịch vụ vẫn chưa rõ.
- Giá HICT sà lan–bãi461.160/677.160 ở cột8%, hoặc469.700/689.700 ở cột10%, chỉ đại diện một lần dỡ sà lan trongHIGH. Lần xếp tàu biển/THC để trongC_common chưa có giá, không tự cộng thêm một lầnH_BARGE.
- Kết quả là so sánh **dòng tiền gross**, không phải chi phí sau khấu trừVAT. `separately_modelled_vat` chỉ là phầnVAT đã tách cho terminal/phụ thu trong giả định, không phải toàn bộVAT của lô; VATxe và phần thuếMSC vẫn chưa biết.

`event_mapping.csv` đối chiếu14 nhóm công đoạn/chi phí. `cost_breakdown.csv` giữ giá tham chiếu, net/VAT/gross, phần trả thêm, nguồnfee_id/source_id và trạng thái giả định; giá xe và chi phí chung chưa biết để trống. Các khoản lưu bãi/cân/kiểm hóa/chuyển bãi chỉ có thể thêm khi có sự kiện thực, không cộng toàn bộ bảng phí.

## Kết quả định lượng và ngưỡng hòa vốn

Đơn vịVND/container, làm tròn hai chữ số bằngDecimal. Bảng này là hệ số ngoài xe, **không phải tổng giá cửa-đến-cửa**.

| Cỡ | Kịch bản | A_D ngoài xe đường bộ | A_M ngoài xe đa phương thức | K: chênh cước xe tối thiểu khiU=0 |
|---|---|---:|---:|---:|
|20ft|LOW|1.350.000|1.680.000|330.000|
|20ft|BASE|1.350.000|2.640.800|1.290.800|
|20ft|HIGH|1.375.000|3.782.700|2.407.700|
|40ft|LOW|1.879.200|2.400.000|520.800|
|40ft|BASE|1.879.200|3.809.600|1.930.400|
|40ft|HIGH|1.914.000|5.480.700|3.566.700|

Ví dụ **chỉ để stress**, chọnG=2.000.000VND/container cho tất cả KCN vàU=0. Đây là chênh lệch giả định, không phải hai báo giá xe hoặc kết luận hiệu chỉnh theo địa điểm:

| Cỡ | DeltaLOW | DeltaBASE | DeltaHIGH |
|---|---:|---:|---:|
|20ft|-1.670.000|-709.200|+407.700|
|40ft|-1.479.200|-69.600|+1.566.700|

Số âm nghĩa đa phương thức thấp hơn trong giả định; số dương nghĩa đường bộ thấp hơn. Cả hai kết quả đều xuất hiện, nên không thể kết luận đa phương thức luôn rẻ hơn.

48 dòng kết quả cho8 KCN có cùng hệ số nếu cùng cỡ/kịch bản, vì dữ liệu hiện chưa cho phép cá thể hóa cước xe theoKCN. Không che giấu việc này bằng cách nhân khoảng cách để tạo giá mới. Các cột tổng thực tế và actual_delta luôn trống; actual_outcome=UNDETERMINED_MISSING_ROAD_PRICE.

## Độ nhạy

`sensitivity.csv` có624 dòng,13 phép thử one-at-a-time trên mỗi trường hợp: G từ0đến4triệu theo các mốc khai báo; FX24k/26k/28k; U=-500k/0/+500k. Các mốc là synthetic, không phải khoảng thống kê từ thị trường.

- G tăng500.000 làmDelta giảm đúng500.000 nếu các phần khác giữ nguyên.
- FX tăng2.000 làmDelta tăng140.000 cho20ft và200.000 cho40ft, với giáUSD70/100 không đổi.
- U tăng500.000 làmDelta tăng500.000. Ví dụBASE40ft tạiG2triệu từ-69.600 chuyển thành+430.400; kết luận đổi dấu chỉ bởi một khoản chênh chưa rõ.
- Bất định bundle được phản ánh qua ba kịch bản, không diễn giảiLOW/BASE/HIGH là độ tin cậy hoặc xác suất chiến thắng.

## Hạn chế tuyến và dữ liệu thiếu

Tất cả16 tuyến đường bộ vẫn truck_access_status=UNVERIFIED. `route_audit.csv` giữ cả raw/filtered restrictions. RawKCN004/KCN005→ICD có access=no; việc dùng tuyến lọc đối chiếu không chứng minh quyền đi. Các tuyến PORT có tagmaxweight20 và một số tuyến cóhgv conditional/maxheight; thiếu thông số tổ hợp xe/giờ chạy/quyền giao nhận. Không kết luận tính khả thi vận hành từ giá hoặc khoảng cách.

Còn thiếu32 báo giá đúngOD/cỡ, ranh giới xe/vỏrỗng/BOT/VAT; booking và bundleMSC; quyền/chiều tác nghiệpICD; thuế suất thực; tỷgiá cónguồn/chínhsách; phíTHC/hạtầng vàđiềukiệngiảm; sựkiệnlưubãi/cân/thờigian; đườngthủy/lịch/capacity vàmôhìnhthuêchuyến. Bộ nguồnBARGE còn hạn chế tải bytePDF/visualQA. Không có phỏng vấn hoặc xin báo giá riêng trong bước này.

## Tái lập và provenance

Mã mới `data/cost_model.py`, tests `data/tests/test_cost_model.py`, `model_config.json`, thời điểm tạo local thật trong `creation.json`. `source_registry.csv`/`param_catalog.csv` phiên bản riêng ghi giả địnhsynthetic và kết quảderived; evidence là phép tính local được ghi rõ, không giả quote/URLweb hoặc mốc truy cập doanh nghiệp. Nguồn chi phí gốc truy theo source_id/fee_id tới registry của bốn bộ, hash được bảo vệ trong `protected_inputs.json`. Mainregistry không sửa.

`calculation_context.json` giữ mốc bắt đầu build local thực tế, freeze để tái lập. Trường UTC trong registry tính toán tham chiếu sự kiện local đó, không phải thời gian truy cập lại website nguồn. Các nguồn web gốc vẫn giữ thời điểm thu của chính bộ nguồn.

```
.tools/road-routing/Scripts/python.exe data/cost_model.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_cost_model.py -v
```

Manifest kiểm hash code/config/đầu vào và mọi output sinh. `validation.json` chỉ xác nhận cấu trúc/phép tính/tái lập/bảo toàn dữ liệu, không xác nhận giá thị trường hoặc vận hành. Kết quả thực chạy ở `verification.md`.

Không tích hợp F4/F5, không sửa các bộ nguồn/baseline/stash, không commit/push. `logistics_ready=false`, `f5_ready=false` trên mọi kết quả.
