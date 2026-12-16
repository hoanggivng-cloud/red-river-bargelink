# F5 STRESS TEST — FINAL MULTI-SEED BENCHMARK (synthetic)

**Phạm vi:** đánh giá tính đúng, hiệu quả tương đối và khả năng mở rộng của F5 MILP so với GREEDY / ALL_ROAD / ALL_MULTIMODAL trên 480 instance synthetic. **Mọi số tiền, CO₂e, xác suất là giá trị giả định của bộ sinh; không có kết luận nào về tiết kiệm chi phí vận hành thực.**

## 1. Cấu hình đã đóng băng và truy vết
| Mục | Giá trị |
|---|---|
| Seed | 20261201–20261230 (30), chạy một lượt |
| Regime | A_loose, B_capacity, C_fixed_cost, D_emission |
| Quy mô | 10 / 30 / 60 / 120 lô → **480 trường hợp** |
| Giới hạn solver | 60 s/trường hợp, tuần tự, 1 luồng |
| Môi trường | Python 3.11.17, OR-Tools 9.15.6755, SCIP 10.0.0 (SoPlex 8.0.0), Pydantic 2.14.1, Windows |
| Hash cấu hình | `36448d46…ad5eaf` (`final/config.sha256`); hash mã stress + 17 file F5 (`config.frozen.json`) |
| Git lúc chạy | nhánh `test/optimizer-f5-base-audit`, F5 worktree `b192e68` |

- `run_final.py run` chỉ chạy khi cấu hình, hash mã và môi trường trùng file đóng băng; sau khi chạy kiểm tra lại: không đổi.
- **Lưu ý minh bạch:** cấu hình được đóng băng hai lần. Lần đầu tôi phát hiện còn một lỗi style (E501) trong `run_final.py` sau khi freeze; tôi sửa đúng dòng đó, xóa file freeze và freeze lại **trước khi chạy bất kỳ trường hợp nào** (khi đó chưa có `results.jsonl`). Seed/regime/quy mô/limit không đổi.
- CLI: `run_stress.py random --n N --seeds final` chỉ chạy **một quy mô** và mặc định `--limit 3` seed (docstring cũ gây hiểu nhầm). Benchmark này chạy bằng `run_final.py` mới, không dùng lệnh đó.
- `analyze_final.py` viết sau khi chạy bắt đầu, nhưng các chỉ số đã nêu trước trong `design.md` và yêu cầu; không seed nào bị bỏ hay chạy lại.
- Tái lập: 480/480 input sinh lại khớp hash đã lưu; chạy lại ngẫu nhiên 13 trường hợp (kể cả case 120 lô chậm nhất) cho cùng status và chi phí của MILP và cả ba baseline.

## 2. Kết quả tổng thể
| Chỉ số | Kết quả |
|---|---|
| Hoàn thành | **480/480** |
| Trạng thái MILP | **OPTIMAL 480**, INFEASIBLE chứng minh được 0, timeout 0, feasible-chưa-chứng-minh 0, lỗi solver 0 |
| Gap SCIP | lớn nhất 0,00997% (có vẻ là ngưỡng gap tương đối mặc định ~0,01% của OR-Tools, chưa kiểm tra riêng; "OPTIMAL" nghĩa là trong ngưỡng solver) |
| Kiểm tra độc lập (R1–R7 + chi phí Fraction) | 1.418 kế hoạch (480 MILP + 938 baseline hợp lệ): **0 vi phạm, 0 lệch chi phí so với F5 validator** |
| Runtime tổng | 1.214 s cho toàn bộ pipeline (sinh, giải, baseline, kiểm tra) |

**Ghi chú:** final run không có trường hợp vô nghiệm; đường INFEASIBLE chỉ được kiểm bởi fixture lõi S05.

## 3. MILP so với baseline
| Baseline | Kế hoạch hợp lệ | MILP thắng / hòa / thua | Cải thiện trung bình (CI95) | Trung vị | Lớn nhất |
|---|---:|---|---|---:|---:|
| GREEDY | 479/480 | **339 / 140 / 0** (1 cặp không có) | 1,53% (1,36–1,71) | 0,27% | 8,30% |
| ALL_ROAD | 360/480 | 350 / 10 / 0 | 8,38% (7,98–8,79) | 7,87% | 17,24% |
| ALL_MULTIMODAL | 99/480 | 99 / 0 / 0 | 1,16% (0,90–1,44) | 0,43% | 4,60% |

Cải thiện = (chi phí baseline − chi phí MILP)/chi phí baseline, chỉ tính cặp cùng hợp lệ. MILP chưa lần nào đắt hơn GREEDY.

Nguyên nhân baseline không hợp lệ (không gọi là "vô nghiệm" nếu chưa chứng minh):
- **ALL_ROAD (120 lần):** toàn bộ regime D; kế hoạch cố định vi phạm R7 (ε thấp hơn tổng CO₂e toàn đường bộ theo thiết kế regime).
- **ALL_MULTIMODAL (381 lần):** 342 trường hợp **chứng minh bất khả** (có ≥1 lô không có chuyến nào qua R3/R4); 39 trường hợp không tìm được kế hoạch và **chưa chứng minh vô nghiệm** (có thể do sức chở/R7).
- **GREEDY (1 lần):** D_emission N=30 seed 20261211: GREEDY thất bại trong khi MILP tìm được kế hoạch hợp lệ ⇒ heuristic thất bại thật.

## 4. Theo regime và quy mô (GREEDY − MILP, trung bình % chi phí GREEDY; thắng/hòa trên 30 seed)
| Regime | n=10 | n=30 | n=60 | n=120 |
|---|---|---|---|---|
| A_loose | 0,00% (0/30) | 0,12% (13/17) | 0,20% (21/9) | 0,15% (29/1) |
| B_capacity | 0,65% (15/15) | 2,40% (30/0) | 3,09% (30/0) | 3,75% (30/0) |
| C_fixed_cost | 0,68% (18/12) | 3,58% (30/0) | 4,82% (30/0) | 4,59% (30/0) |
| D_emission | 0,05% (5/25) | 0,11% (9/20) | 0,11% (19/11) | 0,18% (30/0) |

(Khoảng tin cậy từng ô: `summary_by_cell.csv`.) Thua = 0 ở mọi ô.
- **Hiệu quả tập trung ở B (capacity chặt) và C (chi phí thuê chuyến)**: trung bình 2,4–4,8% từ n ≥ 30, tối đa 8,3%.
- **A và D gần như hòa**: trung bình 0,05–0,2%; trung vị gần 0. GREEDY hầu như tối ưu khi sức chở dư và ε không chặt mạnh.
- Tỉ lệ hòa giảm khi n tăng (A: 30/30 → 1/30) (nguyên nhân chưa được kiểm chứng); mức chênh tuyệt đối vẫn nhỏ.

## 5. Runtime MILP theo quy mô (giây)
| n | Trung vị | P95 | Max |
|---:|---:|---:|---:|
| 10 | 0,010 | 0,020 | 0,027 |
| 30 | 0,042 | 0,086 | 0,162 |
| 60 | 0,198 | 0,545 | 1,251 |
| 120 | 0,754 | 3,455 | **10,020** (C_fixed_cost, seed 20261229) |

Ở 120 lô, cả 120 trường hợp giải xong ≪ 60 s (mục tiêu nghiệm thu ≤ 60 s đạt trên máy này, 1 luồng). P95 theo `numpy.percentile` nội suy tuyến tính. Regime C có đuôi dài nhất.

## 6. So sánh với F7 benchmark cũ
Chỉ dùng seed **validation** của F7 (20270101–10), không dùng seed calibration đã tinh chỉnh. Chênh lệch giữa trung bình chi phí GREEDY và MILP của F7: 4,1% (n=10), 11,4% (30), 12,8% (60), 13,1% (120). Lớn hơn nhiều so với 0,05–4,8% ở đây. Hai bộ sinh khác nhau (cách rút chi phí, cutoff, số chuyến, tham số p), nên **không so được 1:1**; không kết luận bộ nào gần thực tế hơn. Đây là dấu hiệu mức cải thiện phụ thuộc mạnh vào giả định bộ sinh.

## 7. Có đủ bằng chứng chuyển sang F7 Final Evaluation chưa?
- **Tính đúng:** đủ cho phạm vi synthetic: 480/480 OPTIMAL, 0 timeout, 0 lỗi validator/chênh chi phí, brute force khớp trên 45 fixture lõi (đợt trước), tái lập mẫu 13/13.
- **Khả năng mở rộng:** đạt đến 120 lô (max 10 s).
- **Giá trị MILP:** MILP không bao giờ tệ hơn GREEDY; hơn rõ ở capacity/fixed-cost, gần như không hơn ở A/D. Chưa kết luận cho dữ liệu TV2 thật.
- Kết luận đề xuất: có thể ghi nhận `F5_STRESS_FINAL_COMPLETED_SYNTHETIC` về đúng đắn và mở rộng, và chuyển sang F7 Final Evaluation **với điều kiện** F7 báo cáo theo regime (không dùng một con số trung bình) và ghi các giới hạn dưới đây. Việc đóng dấu cuối do bạn quyết định.

## 8. Giới hạn khoa học cần ghi vào báo cáo
1. Toàn bộ dữ liệu synthetic; mức chênh phụ thuộc định nghĩa regime và phân phối của bộ sinh. Không suy ra tiết kiệm thực.
2. Chỉ ba baseline của F7; GREEDY là luật marginal-cost theo cutoff, chưa có heuristic mạnh hơn (local search, DP). Mức "giá trị MILP" là so với các baseline này.
3. 30 seed mỗi ô; CI bootstrap chỉ mô tả sai số theo seed, không hiệu chỉnh so sánh bội; cell n=10 nhiều hòa.
4. "OPTIMAL" nằm trong ngưỡng gap ≈ 0,01%; không phải bằng chứng gap = 0 tuyệt đối.
5. Mô hình đơn giản: lô không chia nhỏ, một cảng/ICD, p_lj cố định (chưa Monte Carlo), CO₂e là hệ số giả định, không mô hình tải trục/xe/tài xế/hạn ngạch cảng.
6. Runtime đo trên một máy Windows, 1 luồng, OR-Tools 9.15.6755; không đại diện cho CI/Linux.
7. Final run không có trường hợp INFEASIBLE; 39 trường hợp ALL_MULTIMODAL không được chứng minh vô nghiệm.
8. Cấu hình đã freeze hai lần (trước khi chạy), mã phân tích viết sau khi chạy bắt đầu.
9. Chưa chạy lại trên dữ liệu TV2 thật (PENDING, `logistics_ready=false`).

## 9. Tệp bàn giao (`final/`)
`config.frozen.json`, `config.sha256`, `preflight.json`, `inputs/*.json.gz` (480), `results.jsonl` (480), `case_table.csv`, `summary.json`, `summary_by_cell.csv`, `charts/runtime_by_size.png`, `charts/improvement_by_size.png`, `manifest.json` (SHA256), `run.log`. Mã: `run_final.py`, `analyze_final.py`, `stress_suite.py`, `stress_lib.py`, `run_stress.py`.
