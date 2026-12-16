# TV2 — HANDLING_PRICE v1

Mốc đánh giá: **22/11/2026**. Hoàn thiện kiểm tra offline ngày **23/11/2026**.
Trạng thái: **PARTIAL_UNVERIFIED; logistics_ready=false**. Đã thu được biểu giá công khai và điều kiện; chưa đủ để coi là chi phí phải trả của một lô hàng cụ thể. Giá dưới đây áp dụng ô **container khô có hàng**, đơn vị **VND/container mỗi tác nghiệp**, trừ dòng lưu bãi.

## Giá nâng hạ chính

| Đơn vị / dịch vụ được ghi trong nguồn | 20ft | 40ft | VAT | Hiệu lực nguồn / vị trí |
|---|---:|---:|---|---|
| ICD Quế Võ: Sà lan – Bãi/Xe khách hàng | 470.000 | 690.000 | Chưa VAT; chưa xác định thuế suất hóa đơn | 01/02/2024; 21/KD-CNMB, PDF p1 §1 Bảng1 |
| ICD Quế Võ: Bãi – Xe khách hàng | 760.000 | 1.120.000 | Chưa VAT | 15/04/2025; 1548/QĐ-TCg, phụ lục PDF p2 Bảng01 dòng1 |
| ICD Quế Võ: Xe khách hàng – Xe khách hàng | 490.000 | 890.000 | Chưa VAT | 15/04/2025; cùng phụ lục, dòng2 |
| TC-HICT: Tàu/Sà lan ↔ Bãi, cột VAT8% | 461.160 | 677.160 | Đã VAT8% | 01/02/2026; 128/QĐ-HICT, PDF p7 §4.1 |
| TC-HICT: Tàu/Sà lan ↔ Bãi, cột VAT10% | 469.700 | 689.700 | Đã VAT10% | Cùng bảng; giữ riêng, không mặc định chọn một cột |
| TC-HICT: Bãi ↔ Xe, cột VAT8% | 1.242.000 | 1.728.000 | Đã VAT8% | 01/02/2026; PDF p7 §4.2 |
| TC-HICT: Bãi ↔ Xe, cột VAT10% | 1.265.000 | 1.760.000 | Đã VAT10% | Cùng bảng |
| TC-HICT: phụ thu nhiên liệu bãi–xe, bậc tham chiếu ngày đánh giá | 100.000 | 140.000 | Chưa VAT; thuế suất chưa xác nhận | 13/04/2026; 532/QĐ-HICT, PDF p1 Điều1, p2 dòng2/Điều2–3 |

- **Nâng/hạ bãi–xe**: dùng thiết bị terminal đưa nguyên container giữa xe và bãi. Tại Quế Võ, nhãn bảng là “Bãi – Xe khách hàng”, chưa nêu rõ chiều xe→bãi cho lô xuất; giữ mapping chiều nhận hàng là UNVERIFIED. Giá cũ 2024 của chính tác nghiệp bãi đã được phụ lục 2025 điều chỉnh, không dùng song song hai mức.
- **Sà lan–bãi/xe ở ICD**: thao tác đưa nguyên container qua cầu bến giữa sà lan và bãi hoặc xe. Văn bản dùng dấu nối, chưa diễn đạt rõ chiều xếp lên sà lan; không tự coi giá dỡ từ sà lan cũng đã xác nhận cho chiều xuất. Giữ đơn giá công bố làm ứng viên, chiều áp dụng UNVERIFIED.
- **Tàu/sà lan↔bãi ở HICT**: §4.1 nêu rõ cả hai chiều. Có thể ghép tác nghiệp dỡ sà lan vào bãi nếu đúng dịch vụ và bên chịu phí. Lần xếp tiếp lên tàu biển là sự kiện khác, nhưng phải kiểm ai trả và đã nằm trong THC/cước hãng tàu hay chưa trước khi tính cho forwarder.
- **Phụ thu nhiên liệu HICT**: chỉ cho bãi–xe theo văn bản bổ sung, không áp vào §4.1 sà lan–bãi. HICT dùng DO0,05S-II vùng1 của Petrolimex, cập nhật lúc 09:00 hằng ngày. Thông cáo Petrolimex từ 15:00 ngày19/11/2026 công bố 26.340 VND/lít, nằm ở bậc 25.001–30.000. Chưa có bằng chứng bảng áp dụng HICT/ngày và VAT hóa đơn nên vẫn CONDITIONAL, không gán “đã trả”. Đã lưu toàn bộ các bậc nguồn trong `fuel_tiers.csv`; giá vượt bậc công bố phải để MISSING, không ngoại suy.

## Khoản phụ có thể phát sinh

| Khoản | 20ft | 40ft | Điều kiện / đơn vị / vị trí |
|---|---:|---:|---|
| Quế Võ: lưu bãi có hàng | 15.000 | 25.000 | Chưa VAT; PDF2024 p2 §3.2. Header chỉ ghi VND/container, kỳ tính tiền chưa rõ nên không tự ghi /ngày |
| Quế Võ: miễn lưu bãi hàng khô xuất | 5 ngày | 5 ngày | PDF2024 p2 §3.1; không dùng làm free time HICT |
| HICT: lưu bãi mức1, ngày1–7 | 43.200 / 44.000 | 64.800 / 66.000 | VND/container/ngày; lần lượt đã VAT8%/10%; PDF p13 §8.1 |
| HICT: lưu bãi mức2, ngày8–14 | 54.000 / 55.000 | 82.080 / 83.600 | Cùng đơn vị/VAT; cần kiểm clock tính bậc và thời gian miễn |
| HICT: lưu bãi mức3, từ ngày15 | 82.080 / 83.600 | 125.280 / 127.600 | Không cộng cả ba mức cho cùng một ngày |
| HICT: chuyển bãi nội bộ | 334.800 / 341.000 | 486.000 / 495.000 | Đã VAT8%/10%; PDF p12 §7.1; đã gồm nâng lên xe trung chuyển, chuyển và hạ xuống bãi |
| HICT: cân bằng xe khách hàng | 120.960 / 123.200 | 120.960 / 123.200 | Đã VAT8%/10%; PDF p15 §10 dòng1; không phân biệt kích cỡ |
| HICT: cân bằng xe cảng kết hợp xuất tàu/hạ bãi | 226.800 / 231.000 | 226.800 / 231.000 | §10 dòng2; lựa chọn cách cân, không cộng với dòng1 cho cùng lần cân |
| HICT: đã ở bãi, xe cảng đi cân rồi hạ lại theo yêu cầu | 1.015.200 / 1.034.000 | 1.015.200 / 1.034.000 | §10 dòng3; có vận chuyển đi/về, chỉ khi thực hiện |

**Lưu bãi** là tiền chiếm chỗ trong bãi theo thời gian; khác phí nâng/hạ một lần và khác detention/demurrage của hãng tàu. HICT nói lấy thời gian thực tế trừ thời gian miễn; chưa tìm đủ số ngày miễn và điều khoản của lô nên không tính tổng lưu bãi.

**Cân** là dịch vụ đo khối lượng thực tế; có thể phục vụ VGM, nhưng không mặc định mọi lô phải trả một lần cân tại terminal nếu đã có VGM hợp lệ.

**Chuyển bãi** là tác nghiệp di chuyển thêm trong terminal; chỉ phát sinh khi có yêu cầu/thực hiện. Không cộng lại hai lần nâng hạ đã bao gồm trong gói chuyển bãi. Tương tự, §5 HICT quy định giá đóng/rút đã gồm nâng hạ và vận chuyển container trước/sau; không thêm gói đó cho container nguyên đã đóng kín nếu không đóng/rút thật.

Các khoản kiểm hóa/hun trùng/vệ sinh, lạnh/DG/OOG và tàu dịch vụ chỉ phù hợp sự kiện riêng. §14 HICT là dịch vụ cho đơn vị cung ứng đến tàu, không phải một “phí sà lan” mặc định cho container xuất. Phí cầu bến, lai dắt, buộc cởi dây là cấp tàu/GT/thời gian; không phân bổ thành VND/container nếu thiếu thông số tàu và điều khoản cước/thuê.

## Phí hạ tầng công cộng tách khỏi terminal

- Mức **250.000 VND/container20ft; 500.000 VND/container40ft** có trong bài Báo Chính phủ năm2017 dẫn NQ148/2016. Bộ này lưu mức nguồn lịch sử dưới `article/estimated/medium`, **UNVERIFIED cho số phải nộp tại ngày đánh giá**, không gán đã xác minh văn bản gốc đang hiệu lực.
- Bài Báo Chính phủ năm2022 dẫn NQ21/2022 nêu giảm50% từ01/01/2023 cho hàng đáp ứng điều kiện vận tải thủy nội địa. Đã lưu tỷ lệ nguồn, nhưng chưa tự xuất mức đã giảm hoặc mặc định lô sà lan được hưởng; còn thiếu toàn văn gốc/thủ tục/chứng từ đủ điều kiện.
- NQ52/NQ-HĐND26/10/2025, PDF p2 và phụ lục p7 mục29/30, có bằng chứng tiếp tục áp dụng NQ148/2016 và NQ21/2022 đến01/03/2027 hoặc khi văn bản thay thế có hiệu lực, tùy mốc đến trước. Đây là bằng chứng chuyển tiếp, chưa thay việc đối chiếu toàn bộ sửa đổi và biểu thu gốc.
- Công báo số28 ngày24/04/2026 chứa NQ01/2026, PDF p3–4, chỉ quy định riêng xăng/dầu/khí từ01/04 đến31/12/2026. Không suy miễn phí cho container khô.
- VAT của khoản thu hạ tầng chưa được nguồn đã lưu làm rõ; để `NOT_STATED`, không tự cộng VAT hay khẳng định VAT0%.

Phí **terminal** trả cho công đoạn khai thác thiết bị/bãi của ICD/cảng. Phí **hạ tầng** là khoản thu công cộng theo quy định địa phương. Hai nhóm khác nhau; việc đơn vị vận chuyển thu hộ phí công cộng không làm phát sinh thêm một khoản tương tự. THC của hãng tàu cũng phải đối chiếu phạm vi, không cộng máy móc với mọi dòng terminal.

## Tránh tính trùng và điều kiện áp dụng

`event_mapping.csv` tách kịch bản đi thẳng bằng xe và qua ICD/sà lan. Mỗi sự kiện chỉ tính một lần cho bên thực sự chịu phí. Chuyển trực tiếp xe↔sà lan và đi qua bãi là hai luồng cần làm rõ; không cộng đủ cả hai một cách mặc định. Các phương án cân là lựa chọn thay thế cho một lần cân. Hai cột VAT của HICT cũng là lựa chọn thay thế.

Cả biểu Quế Võ và HICT có điều khoản giá hợp đồng. Chưa có nguồn công khai chỉ rõ all-in ROAD_PRICE/BARGE_PRICE bao gồm gì và ai trả từng công đoạn; vì vậy **mọi dòng `auto_include=false`, `payer=UNVERIFIED`, `all_in_inclusion=UNVERIFIED`**. Không xuất tổng chi phí hoặc đưa thẳng giá vào F4/F5.

## Cần bổ sung để hoàn tất HANDLING_PRICE

1. Nguồn công khai xác nhận chiều nhận xe xuất tại Quế Võ và chiều xếp lên sà lan; chốt luồng trực tiếp hay qua bãi.
2. Phạm vi cước trọn gói công khai và bên chịu từng phí tại hai đầu; đặc biệt THC/xếp tàu biển và phí thu hộ. Không yêu cầu hỏi báo giá riêng doanh nghiệp.
3. Thuế suất hóa đơn phù hợp Quế Võ, lựa chọn cột VAT HICT và VAT phụ thu; bảng phụ thu thực áp dụng HICT ngày dịch vụ.
4. Toàn văn phí hạ tầng gốc và các sửa đổi còn áp dụng, thủ tục hưởng giảm đường thủy. Đang thiếu bản tải NQ148/NQ24 và toàn văn NQ21, không lấy bài báo làm thay thế.
5. Thời gian lưu bãi/free time/cách tính bậc, kỳ thu lưu bãi ICD; yêu cầu thực tế về cân, kiểm hóa, chuyển bãi hoặc các tác nghiệp bổ sung.

Chi tiết có trong `data_gaps.csv`; ô giá còn thiếu giữ trống, không dùng số0 thay MISSING.

## Dữ liệu, provenance và kiểm chứng

- `facts.json`: ô số, token chép từ bảng và điều kiện nguồn, từng trang/dòng/cột. `sources.csv`: tài liệu, thời điểm ban hành/hiệu lực, URL, accessed_at thật, file gốc và SHA256. `fees.csv`: giá, đơn vị, VAT, điều kiện, bao gồm/loại trừ và cờ áp dụng.
- Registry/catalog riêng cùng schema TV2, namespace `HANDLING_V1`; không ghi đè main registry/catalog vì chúng là input đã hash của baseline và routing v1. Bộ này là staging nghiên cứu, chưa tích hợp production.
- `manifest.json` kiểm SHA256 file nguồn, trích xuất, mã tái lập, tests, báo cáo và CSV đầu ra. `validation.json` lưu phạm vi/kết quả validation offline; không đồng nghĩa xác nhận hóa đơn, pháp lý hay logistics_ready.
- Quote được chia rõ: 3 ô số đối chiếu được với nội dung HTML đã tải; 71 ô số trong PDF/ảnh được đọc thủ công và kiểm token/số/trang/cột. Chưa chạy đối chiếu bản chép scan độc lập; không báo PASS tự động cho bước tìm nguyên văn trong byte PDF scan. Các cảnh báo này giữ nguyên, không coi toàn bộ checklist nguồn hoặc Gate thực tế đã đạt.
- Nhánh đích `feat/tv2-logistics-data`, HEAD755a40e. Trong lúc làm đã phát hiện một thao tác ngoài lượt chuyển sang main/pull; đã trở lại nhánh TV2 bằng git switch, giữ sửa đổi chưa commit. Không merge/cherry-pick/commit/push hoặc tác động stash.
- Kiểm routing chỉ đọc manifest và đối chiếu hash các output cùng142 input bảo vệ, không tính lại tuyến trong tác vụ phí. Bộ v1 vẫn gồm12 điểm nghiên cứu,16 tuyến gốc và16 tuyến lọc đối chiếu; không nâng VERIFIED.

Lệnh tái lập offline:

```powershell
.tools/road-routing/Scripts/python.exe data/handling_price.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p test_handling_price.py -v
.tools/road-routing/Scripts/python.exe data/pipeline.py --check
```

Kết quả thực chạy và môi trường được ghi trong `verification.md` sau khi chạy; không lấy trạng thái lịch sử làm PASS cho lượt này.

## Nguồn truy cập

- [Chỉ mục biểu giá Quế Võ/SNP](https://saigonnewport.com.vn/bang-gia); URL download chính xác của từng PDF ở `sources.csv` và `acquisition.json`.
- [Chỉ mục TC-HICT](https://hict.net.vn/ho-tro-khach-hang/pages/bang-gia-dich-vu.aspx), bản đối nội02/2026 và bổ sung04/2026.
- [Petrolimex19/11/2026](https://www.petrolimex.com.vn/ndi/thong-cao-bao-chi/petrolimex-dieu-chinh-gia-xang-dau-tu-15-gio-00-phut-ngay-19-11-2026.html).
- [NQ52/NQ-HĐND](https://dbndhaiphong.gov.vn/SiteFolders/dbndhp/2472/Documents/NQ-52.pdf); [Công báo số28/2026](https://congbao.haiphong.gov.vn/upload/105430/20260424/Signed_Announcement_3bfb2366fc3060aadcc525ae656200c9.pdf).
- [Mức phí được Báo Chính phủ dẫn năm2017](https://baochinhphu.vn/doanh-nghiep-nhat-soc-vi-phi-cang-bien-hai-phong-102216625.htm); [thông tin giảm phí năm2022](https://xaydungchinhsach.chinhphu.vn/tu-1-1-2023-hai-phong-giam-50-phi-ha-tang-cang-bien-119221220170904372.htm).
