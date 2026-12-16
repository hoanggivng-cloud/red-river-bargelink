# QA bộ14 notebook TV2 — lượt kiểm hiện hành

HEAD: `18cb942e7c965f966d46104b041f2efbcae3e59e`; Python `3.11.17`. Báo cáo: [verification.json](qa/runs/20261216T063959309147Z/verification.json).

Chỉ PASS execution/cấu trúc/số học đúng phạm vi từng notebook. Findings nguồn/legacy BLOCKED/NOT_VERIFIED không được đổi thành PASS. Không chạy mạng, graph rebuild, MILP, DB E2E hoặc UAT.

| Notebook | Code cells | Checks | Execution | Findings riêng |
|---|---:|---:|---|---|
| [01_Source_Collection](01_Source_Collection.ipynb) | 9 | 4 | PASS | Không có findings bổ sung; không phải approval |
| [02_Logistics_Locations](02_Logistics_Locations.ipynb) | 9 | 14 | PASS | Không có findings bổ sung; không phải approval |
| [03_Road_Routing](03_Road_Routing.ipynb) | 9 | 7 | PASS | Không có findings bổ sung; không phải approval |
| [04_Road_Access](04_Road_Access.ipynb) | 8 | 5 | PASS | Không có findings bổ sung; không phải approval |
| [05_Road_Price_Eligibility](05_Road_Price_Eligibility.ipynb) | 8 | 3 | PASS | Không có findings bổ sung; không phải approval |
| [06_Handling_Cost](06_Handling_Cost.ipynb) | 8 | 3 | PASS | Không có findings bổ sung; không phải approval |
| [07_Barge_Transportation_Cost](07_Barge_Transportation_Cost.ipynb) | 8 | 3 | PASS | Không có findings bổ sung; không phải approval |
| [08_Schedule_Transit_Time](08_Schedule_Transit_Time.ipynb) | 8 | 8 | PASS | Không có findings bổ sung; không phải approval |
| [09_Barge_Capacity](09_Barge_Capacity.ipynb) | 8 | 11 | PASS | Không có findings bổ sung; không phải approval |
| [10_Cost_Model_Sensitivity](10_Cost_Model_Sensitivity.ipynb) | 9 | 8 | PASS | Không có findings bổ sung; không phải approval |
| [11_Provenance_Validation](11_Provenance_Validation.ipynb) | 8 | 4 | PASS | NOT_VERIFIED: Current Source Lock v2; NOT_RUN: External graph |
| [12_F5_Data_Contract](12_F5_Data_Contract.ipynb) | 8 | 9 | PASS | HISTORICAL_ONLY: Historical private-worktree pins |
| [13_Approved_Research_Dataset](13_Approved_Research_Dataset.ipynb) | 9 | 18 | PASS | BLOCKED: Legacy rd.verify_contract; BLOCKED: Legacy root source loader |
| [14_Source_and_Coordinate_Ledger](14_Source_and_Coordinate_Ledger.ipynb) | 10 | 4 | PASS | NOT_RUN: Fresh URL/quote/visual recheck; PENDING_HUMAN_REVIEW: Visual approval; VERSIONED: Registry scope |

## Bảo toàn và giới hạn

Inventory ngoài thư mục notebook: `PASS` (2237 files).

Source Lock v2/BASE/ledger có phạm vi phiên bản riêng. Đọc ZIP/Git/EOL trong bộ nhớ được ghi lineage, không xác nhận bytes workspace khớp. D1–D9 F14 vẫn IMPLEMENTER_DECIDED; synthetic/PENDING/logistics_ready=false giữ nguyên.

Các qa/verification.json, qa/final_review.json và ledger CSV ngoài qa/runs là evidence lịch sử, không phải kết quả lượt mới. qa/latest.json trỏ đúng lần chạy đầy đủ mới nhất; chạy scoped không ghi đè pointer đó.

## Regression selection riêng

Kết quả [existing-tests-20261216T064212056203Z.json](qa/runs/20261216T063959309147Z/existing-tests-20261216T064212056203Z.json): 40 test đã chạy; failures=0; errors=0.

Không cộng các test bị loại vào PASS. Dataset tests dùng fixture lookup adapter tường minh trong context test, chỉ sau khi8 file active khớp hash lịch sử; không patch guard, payload hoặc kết quả. Lượt lỗi private path trước adapter được giữ trong thư mục run. Sáu unit test refresh-policy/import chạy offline bằng transport giả, không chứng minh thu web mới.
