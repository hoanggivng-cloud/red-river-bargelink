# F7 FINAL EVALUATION — F5 MILP so với GREEDY / ALL_ROAD / ALL_MULTIMODAL (synthetic)

**Nguồn:** 480 trường hợp đã khóa của `f5-stress-design-v1-2026-11-29/final/` (30 seed × 4 regime × 4 quy mô). Không chạy lại benchmark, không đổi generator, không sửa MILP/BASE/dữ liệu TV2.
**Tuyên bố giới hạn:** toàn bộ dữ liệu synthetic. Báo cáo này **không** nêu và không cho phép suy ra mức tiết kiệm chi phí vận hành thực. MILP **không** luôn vượt GREEDY: trong 480 cặp nó không thua, nhưng hòa 140 lần và ở hai regime gần như hòa.

## 1. Kiểm tra toàn vẹn và tái lập
| Kiểm tra | Kết quả |
|---|---|
| Hash 490 file trong `final/manifest.json` | khớp 490/490, không có file lạ |
| 480 input `.json.gz` so với `input_sha256` trong kết quả | 480/480 khớp |
| Lưới đủ 480 (30 seed × 4 × 4), id không trùng | có |
| Hash cấu hình đóng băng (`config.sha256`) | khớp; giới hạn 60 s, SCIP 10.0.0 |
| `case_table.csv` khớp `results.jsonl` | có |
| Tái dựng kế hoạch GREEDY từ input đã lưu: chi phí trùng kết quả đã khóa | 479/479 kế hoạch hợp lệ (ca còn lại GREEDY thất bại) |
| Phân tích F7 chạy lại hai lần: `eval.json` giống hệt byte | có (RNG bootstrap cố định) |
| Test optimizer (worktree F5 `b192e68`) | **321 passed, 1 xfailed**; ruff, mypy sạch |
| Fixture lõi `run_stress.py check`/`core` | 45/45, 0 kỳ vọng sai |
| `audit.py --check` (audit BASE) | PASS |

Ghi chú: để kiểm tra hồi quy tôi đã chạy lại `run_final.py analyze`; lệnh này chỉ tái tạo bảng/biểu đồ dẫn xuất trong `final/`, không ghi `results.jsonl`, `inputs/` hay `config*`. Phần chẩn đoán GREEDY chạy lại **heuristic GREEDY** trên input đã lưu (không giải lại MILP; MILP lấy từ kết quả khóa).

## 2. Chất lượng nghiệm
**Phân loại trạng thái** (tách rõ, không gộp):
| Loại | MILP | Ghi chú |
|---|---:|---|
| OPTIMAL (trong ngưỡng gap solver) | 480 | gap lớn nhất 0,00997%; 16,3% trường hợp có gap > 0 (< 0,01%) |
| FEASIBLE chưa chứng minh tối ưu (chạm giới hạn) | 0 | |
| INFEASIBLE đã chứng minh | 0 | không xuất hiện ở final run; đường này chỉ được kiểm bởi fixture lõi S05 |
| UNKNOWN / timeout không nghiệm / lỗi solver | 0 | |

**Kế hoạch hợp lệ** (kiểm tra độc lập R1–R7, 120 trường hợp/regime; biểu đồ `charts/01_valid_rate.png`):
| Phương pháp | A | B | C | D | Tổng |
|---|---:|---:|---:|---:|---:|
| MILP | 120 | 120 | 120 | 120 | 480 |
| GREEDY | 120 | 120 | 120 | 119 | 479 |
| ALL_ROAD | 120 | 120 | 120 | 0 | 360 |
| ALL_MULTIMODAL | 37 | 0 | 27 | 35 | 99 |

Lý do không hợp lệ: ALL_ROAD 120 lần do kế hoạch cố định vi phạm R7 (toàn bộ regime D). ALL_MULTIMODAL: 342 lần **chứng minh bất khả** (có lô không có chuyến qua R3/R4), 39 lần **không tìm được kế hoạch và chưa chứng minh vô nghiệm** (loại UNKNOWN, chủ yếu regime B/C). GREEDY: 1 lần thất bại thật (D, n=30, seed 20261211) trong khi MILP có nghiệm hợp lệ.

## 3. Hiệu quả so với baseline (cặp cùng hợp lệ)
Cải thiện = (chi phí baseline − chi phí MILP)/chi phí baseline.
| Baseline | Cặp | MILP thắng/hòa/thua | Trung bình (CI95 theo seed) | Trung vị | Lớn nhất |
|---|---:|---|---|---:|---:|
| GREEDY | 479 | 339 / 140 / **0** | 1,53% (1,46–1,61) | 0,27% | 8,30% |
| ALL_ROAD | 360 | 350 / 10 / 0 | 8,38% (8,23–8,54) | 7,87% | 17,24% |
| ALL_MULTIMODAL | 99 | 99 / 0 / 0 | 1,16% (0,99–1,34) | 0,43% | 4,60% |

Lưu ý: dòng "tổng" trộn bốn regime và bốn quy mô có kích thước hiệu ứng rất khác nhau; nó chỉ mô tả lưới này, không phải một "mức cải thiện kỳ vọng". Dùng bảng theo ô bên dưới.

**MILP so với GREEDY theo regime × quy mô** (trung bình %, khoảng tin cậy bootstrap 95% theo 30 cặp, thắng/hòa; `charts/02_win_tie_loss.png`, `03_improvement_distribution.png`; đầy đủ ở `table_greedy_by_cell.csv`):
| Regime | n=10 | n=30 | n=60 | n=120 |
|---|---|---|---|---|
| A_loose | 0,00 [0,00–0,00] (0/30) | 0,12 [0,05–0,20] (13/17) | 0,20 [0,12–0,29] (21/9) | 0,15 [0,11–0,21] (29/1) |
| B_capacity | 0,65 [0,32–1,05] (15/15) | 2,40 [2,12–2,70] (30/0) | 3,09 [2,77–3,39] (30/0) | 3,75 [3,51–4,00] (30/0) |
| C_fixed_cost | 0,68 [0,37–1,04] (18/12) | 3,58 [3,00–4,19] (30/0) | 4,82 [4,30–5,34] (30/0) | 4,59 [4,15–5,04] (30/0) |
| D_emission | 0,05 [0,00–0,13] (5/25) | 0,11 [0,04–0,19] (9/20)† | 0,11 [0,07–0,16] (19/11) | 0,18 [0,14–0,23] (30/0) |

† 29 cặp (một ca GREEDY thất bại).
Theo quy mô (trung bình, CI95 theo seed): n=10 0,35% (0,24–0,47); n=30 1,56% (1,40–1,73); n=60 2,06% (1,91–2,20); n=120 2,17% (2,03–2,30). Theo regime: A 0,12% (0,09–0,15); B 2,47% (2,31–2,67); C 3,42% (3,14–3,68); D 0,11% (0,09–0,15).

Mức lớn (≥ 1% chi phí) gần như chắc chắn ở B và C với n ≥ 30 (97–100% instance), và **không** xảy ra ở A và D (≤ 3%).

## 4. Khoảng tin cậy và phụ thuộc giữa các quan sát
1. **Đơn vị phân tích là hiệu số theo cặp**: MILP và GREEDY chạy trên cùng một instance nên so sánh là so sánh cặp.
2. **Seed dùng chung giữa các ô:** `random_instance` khởi tạo `Random(f"{regime}:{n}:{seed}")`, nên số seed chỉ là nhãn, các ô không chung dòng ngẫu nhiên. Kiểm chứng thực nghiệm: trên 105 cặp ô tính được hệ số Spearman giữa hai ô qua 30 seed (15 cặp không xác định vì cột hằng), trung vị ρ = −0,007, trung bình |ρ| = 0,154, chỉ 7,6% cặp có |ρ| > 0,36 (ngưỡng ≈ p<0,05 chưa hiệu chỉnh; kỳ vọng ~5% nếu độc lập). **Không có bằng chứng phụ thuộc đáng kể.**
3. CI cho các số gộp (theo regime, theo quy mô, tổng) tính bằng bootstrap **cụm theo seed** (lấy mẫu lại cả seed cùng lúc). CI này hẹp hơn bootstrap iid trên toàn bộ dữ liệu gộp (ví dụ B: cụm 2,31–2,67 so với iid 2,22–2,73) vì thiết kế chéo (mọi seed có mặt ở mọi ô) loại bỏ phương sai giữa ô; số gộp là trung bình có trọng số của lưới cố định, không phải trung bình của một quần thể thực.
4. CI theo ô là bootstrap phân vị của 30 cặp; ở ô nhiều giá trị 0 (n=10) phân phối lệch nên CI chỉ mang tính mô tả.
5. Kiểm định dấu một phía (hòa bị loại) cho p < 10⁻⁹ ở mọi ô B/C n ≥ 30 và D n=120; p-value nhiều ô không hiệu chỉnh bội và chỉ mang tính mô tả, không dùng làm bằng chứng suy diễn tổng quát.

## 5. Vì sao MILP có lợi thế ở B và C, gần như hòa ở A và D
Các con số dưới đây là chẩn đoán **mô tả** (tương quan, không nhân quả), tính trên instance n ≥ 30 trừ khi ghi khác; xem `charts/05_mechanism.png`, `eval.json → mechanism`.

- **B_capacity (tổng sức chở = 32% nhu cầu):** các chuyến sà lan bị lấp gần hết (hệ số lấp đầy 93%; 95% kế hoạch MILP có ≥ 1 chuyến đầy). Chỉ 12,5% instance MILP và GREEDY chọn cùng tập lô đi sà lan. GREEDY xét lô theo cutoff sớm nhất và lấp chỗ trống theo thứ tự đó, còn MILP chọn tập lô tiết kiệm nhiều nhất trên chỗ khan hiếm (bài toán ba lô – knapsack, đúng cơ chế của fixture S03). F_j = 0 nên toàn bộ chênh lệch nằm ở phần chi phí biến đổi.
- **C_fixed_cost (F ∈ {2,4,6} triệu; chuyến thuê nguyên):** MILP mở **nhiều chuyến hơn** (4,45 so với 2,76) và trả phí cố định cao hơn (14,8 triệu so với 6,0 triệu), nhưng đưa 62% TEU lên sà lan so với 31% của GREEDY. GREEDY tính cả phí cố định lên lô đầu tiên của một chuyến nên ngại mở chuyến, bỏ lỡ việc chia phí cho nhiều lô (cơ chế của fixture S01). Phần biến đổi giảm nhiều hơn phần cố định tăng (trung bình 43,9 triệu so với 11,0 triệu, n ≥ 30). Tương quan Spearman giữa mức cải thiện và chênh phí cố định: −0,49.
- **A_loose (F = 0, sức chở gấp 2,2 lần nhu cầu, ε lỏng, headroom 39%):** quyết định của từng lô gần như tách rời, GREEDY gần tối ưu. 57/120 trường hợp hòa; mọi ca hòa đều có cùng lựa chọn xe/sà lan cho từng lô, và 76% ca hòa trùng cả kế hoạch. Chênh nhỏ còn lại đến từ va chạm sức chở cục bộ (40% kế hoạch MILP vẫn có một chuyến đầy).
- **D_emission:** ε = min + 25%·(toàn đường bộ − min) loại ALL_ROAD hoàn toàn (0/120 hợp lệ) nhưng **hầu như không ràng buộc nghiệm tối ưu**: headroom trung bình 10,3%, chỉ 5,9% kế hoạch MILP trong 1% sát ε, và MILP/GREEDY có cùng tỉ lệ TEU lên sà lan (77,8%). Trong bộ sinh này sà lan vừa rẻ hơn (20ft) vừa ít CO₂e hơn, nên chi phí và phát thải cùng chiều; luật nhìn trước R7 của GREEDY đủ dùng. Đây là đặc điểm của bộ sinh, không phải tính chất chung: fixture S06 cho thấy R7 làm tăng chi phí khi chi phí và CO₂e đối nghịch.

## 6. Runtime, gap và khả năng mở rộng (`charts/04_runtime_scaling.png`)
| n | Trung vị (s) | P95 (s) | Lớn nhất (s) |
|---:|---:|---:|---:|
| 10 | 0,010 | 0,020 | 0,027 |
| 30 | 0,042 | 0,086 | 0,162 |
| 60 | 0,198 | 0,545 | 1,251 |
| 120 | 0,754 | 3,455 | 10,020 |

- Lớn nhất toàn bộ = 10,02 s ≈ 17% giới hạn 60 s (regime C, seed 20261229). Ở 120 lô, trung vị theo regime 0,6–0,9 s.
- Độ dốc log-log theo quy mô trong khoảng 10–120 lô: trung vị ≈ 1,75, P95 ≈ 2,07, nghĩa là thời gian tăng gần như theo lũy thừa 1,7–2,1 của n **trong khoảng đã đo**; không ngoại suy ngoài 120 lô.
- Runtime đo trên một máy Windows, 1 luồng, OR-Tools 9.15.6755/SCIP 10.0.0; chưa kiểm trên CI/Linux.

## 7. Tác động từng loại ràng buộc (tóm tắt)
| Ràng buộc | Khi nào tạo khác biệt với GREEDY | Bằng chứng |
|---|---|---|
| R2 sức chở | khi chỗ khan hiếm (B) | thắng 105/120, trung bình 2,47% |
| Chi phí chuyến cố định (liên quan R5) | khi F_j > 0 và phải chia sẻ chuyến (C) | thắng 108/120, trung bình 3,42% |
| R7 phát thải | loại ALL_ROAD; không tách MILP khỏi GREEDY khi chi phí và CO₂e cùng chiều (D) | D: ALL_ROAD 0/120, GREEDY gần hòa |
| R3/R4 | loại lô khỏi sà lan: 342 ca ALL_MULTIMODAL bất khả chứng minh | `lots_without_eligible_trip` ≈ 1,8–2,1 lô/instance |

## 8. Tính ổn định
- **Hai nửa seed** (seed lẻ và chẵn; `charts/06_stability_split_half.png`): các điểm nằm gần đường chéo ở B, C, D và A khi n ≥ 30 (ví dụ B n=120: 3,90 so với 3,59; C n=120: 4,64 so với 4,53); lệch lớn nhất ở C/B n=10 và n=60 (ví dụ B n=60: 3,42 so với 2,77).
- **Phân vị:** B n=120: P10–P90 = 3,06–4,68%; C n=120: 2,85–6,30%; A/D n=120: dưới 0,6%.
- **Jackknife:** loại từng seed một đổi trung bình ô trong khoảng hẹp (rộng nhất 0,22 điểm % ở C n=60: 4,70–4,91); không seed đơn lẻ nào chi phối kết quả.
- Xếp hạng regime ổn định: C ≥ B ≫ A ≈ D ở mọi n ≥ 30.

## 9. So sánh thận trọng với F7 benchmark cũ
Chỉ dùng seed **validation** (20270101–10; 10 instance/quy mô) của bộ sinh cũ `f7-gen.1`; seed calibration đã tinh chỉnh **không** dùng. Hai bộ sinh khác nhau nên các số **không được gộp**; bảng chỉ đặt cạnh nhau.
| n | F7 cũ: GREEDY − MILP (trung bình theo instance, CI95) | Bộ stress mới: tổng 4 regime (CI95 theo seed) | Mới: B | Mới: C |
|---:|---|---|---|---|
| 10 | 4,0% (1,7–6,5) | 0,35% (0,24–0,47) | 0,65% | 0,68% |
| 30 | 11,1% (8,1–14,6) | 1,56% (1,40–1,73) | 2,40% | 3,58% |
| 60 | 12,4% (9,5–15,6) | 2,06% (1,91–2,20) | 3,09% | 4,82% |
| 120 | 13,1% (11,7–14,7) | 2,17% (2,03–2,30) | 3,75% | 4,59% |

Mức cải thiện của F7 cũ cao hơn gấp nhiều lần. Theo cấu hình đã lưu, bộ cũ luôn có phí thuê chuyến 4–8 triệu cho mỗi chuyến (một nửa là chuyến thuê nguyên, K = max(1, ⌊số chuyến thuê/2⌋)), penalty 10 triệu/container, xác suất lỡ tàu tới 1.200 bps, ε = 1,1 × toàn đường bộ (không chặt) và khoảng chênh giá xe–sà lan lớn. Bộ mới tách các cơ chế thành regime riêng. **Giả thuyết** (chưa tách ảnh hưởng từng tham số): khác biệt chủ yếu đến từ phí chuyến và khoảng chênh giá. Không kết luận bộ nào gần thực tế hơn.

## 10. Giới hạn nghiên cứu
1. Dữ liệu synthetic; độ lớn lợi thế phụ thuộc định nghĩa regime và tham số của bộ sinh (như mục 9). Không suy ra tiết kiệm thực.
2. Chỉ ba baseline đơn giản của F7; GREEDY là luật chi phí biên theo cutoff. Chưa có heuristic mạnh hơn (local search, DP, tham lam theo tiết kiệm/TEU), nên "lợi thế MILP" là so với các luật này.
3. 30 seed/ô; không hiệu chỉnh so sánh bội; ô n=10 nhiều hòa.
4. "OPTIMAL" nằm trong ngưỡng gap của solver (tối đa 0,00997%).
5. Mô hình đơn giản: lô không chia nhỏ, một cảng/ICD, p_lj cố định (chưa Monte Carlo), hệ số CO₂e là giả định, không có tải trục/xe/tài xế/hạn ngạch cảng.
6. Final run không có INFEASIBLE; 39 ca ALL_MULTIMODAL chưa chứng minh vô nghiệm; 1 ca GREEDY thất bại.
7. Chẩn đoán cơ chế mang tính mô tả/tương quan.
8. Mã F5/F7 nằm ở worktree nhánh `feature/optimizer-f4` (commit `b192e68`), không nằm trong nhánh hiện tại; muốn người khác tái lập cần cùng commit đó.
9. Môi trường chạy là venv ở thư mục tạm của phiên (thông tin phiên bản trong `config.frozen.json`), chưa có file khóa phụ thuộc trong repo.
10. Chưa chạy trên dữ liệu TV2 thật (PENDING, `logistics_ready=false`).

## 11. Kết luận
- Đánh giá F7 trên dữ liệu synthetic đã hoàn tất: MILP đúng (480/480 OPTIMAL, 0 lỗi kiểm tra độc lập), mở rộng được đến 120 lô trong giới hạn 60 s, không thua GREEDY lần nào, và vượt trội rõ ở các điều kiện sức chở khan hiếm hoặc chi phí chuyến cố định; ở điều kiện lỏng hoặc khi phát thải cùng chiều chi phí thì lợi thế không đáng kể.
- Kết luận phù hợp khi bảo vệ: "MILP là phương pháp chính xác, nhất quán không tệ hơn heuristic và có giá trị khi có ràng buộc cạnh tranh tài nguyên", **không** phải "MILP tiết kiệm X% chi phí thực".

## 12. Tệp bàn giao
`report.md`, `eval.json`, `integrity.json`, `diagnostics.jsonl`, `table_greedy_by_cell.csv`, `charts/01…06_*.png`, `f7_final_eval.py`, `manifest.json`. Lệnh: `python f7_final_eval.py verify|diag|analyze|manifest`.
