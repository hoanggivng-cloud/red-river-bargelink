# Kiểm toán trước TV2 DATA CONTRACT — 24/11/2026

Kết luận: ROAD ACCESS tái lập được riêng, nhưng hồi quy và provenance của các bộ nghiên cứu cũ chưa đạt. Không sửa code/tests cũ, dữ liệu nguồn, baseline, bộ đã chốt hoặc hash để làm tests PASS. Không commit/push/merge/force-push/stash. Tất cả logistics_ready=false.

AGENTS.md và PROJECT_MEMORY.md không có trong checkout TV2. Đã đọc bản lưu trong origin/main qua git show để tham khảo, lưu vào reference-main-*.md của audit này, không khôi phục vào root hoặc coi là trạng thái mới nhất của nhánhTV2. Các ghi chú PASS cũ không thay kết quả chạy hôm nay.

## 1. Nguyên nhân 2 failures và 8 errors

Bằng chứng chi tiết từng test và file trong test_failures.csv; traceback đầy đủ tại baseline-tests.log và baseline-tests.json.

| Nhóm | Số lỗi | Điểm dừng đầu tiên | Giải thích |
|---|---:|---|---|
| HANDLING: test_duplicate_facts_rejected | 1 failure | hict-price-index.html không khớp SHA256 acquisition | Test mong lỗi Duplicate fact, nhưng validator chặn nguồn hỏng trước khi kiểm duplicate |
| HANDLING: test_wrong_value_rejected_even_if_token_exists | 1 failure | Cùng HTML trên | Test mong lỗi transcription, nhưng chưa đi qua kiểm nguồn |
| HANDLING: artifacts/local_sources/registries | 3 errors | Cùng HTML trên | Acquired source bytes changed; không phải lỗi tính giá/nâng hạ mới |
| ROAD_PRICE setUpClass | 1 error | ttl-regional.html; thêm ttl-bacninh/antvina/hlshipping cũng sai hash | Source hash mismatch trước khởi tạo lớp; 12 test của lớp không được chạy |
| BARGE_PRICE reproduce | 1 error | handling-price/acquisition.json | Protected manifest lệch byte do EOL đã chứng minh |
| COST_MODEL reproduce | 1 error | barge-price/acquisition.json | Protected manifest lệch byte do EOL đã chứng minh |
| SCHEDULE_TIME reproduce | 1 error | Cùng barge acquisition | Lỗi kiểm input trước phần tính thời gian |
| CAPACITY reproduce | 1 error | Cùng barge acquisition | Lỗi kiểm input trước phần tính tải |

Hai failures là kỳ vọng thông báo lỗi bị che bởi provenance guard, không có căn cứ rằng duplicate detection hoặc transcription check bị sai. Guard đang fail-closed đúng mục đích; không đổi thứ tự validation, regex test hoặc bỏ kiểm SHA để né lỗi. Muốn hai test tới nhánh mong đợi cần fixture nguồn hợp lệ; thay đổi test cũ hoặc tách pure semantic validator chỉ nên làm trong nhiệm vụ được duyệt riêng sau khi nguồn được xử lý.

### Có tồn tại trước ROAD ACCESS không?

**Có, với trạng thái dữ liệu tại commit6a98e5e và snapshot đầu ROAD ACCESS.** Cả38file lệch hash giống byte của blob HEAD6a98e5e và protected_inputs ROAD ACCESS trước khi có tính tuyến mới. Các file test liên quan cũng giống blob HEAD. Bộ tests baseline chạy riêng chỉ discover các file cũ, không import test_road_access.py: chọn121test, thực chạy109test do ROAD_PRICE setUpClass chặn12test, vẫn đúng2failures/8errors. Tests ROAD ACCESS chạy process riêng17/17PASS.

Điều này chứng minh lỗi không do code/tests ROAD ACCESS tạo ra. Không suy rằng lỗi tồn tại trước lúc commit/checkout: báo cáo lịch sử ghi121PASS trước đó, còn trạng thái byte được commit hiện nay không khớp một số digest đã đóng băng. Không có bản raw gốc để kết luận chính xác thời điểm hay tác nhân cho6mismatch chưa giải thích.

## 2. Phân tích 38 sai khác provenance

provenance_38.csv có expected historical SHA, observed SHA, blob HEAD SHA, đối chiếu snapshot đầu ROAD ACCESS, sốLF/CRLF/BOM và phép thử tái tạo CRLF trong bộ nhớ. Không ghi lại file nguồn.

- **32 PROVEN_EOL_ONLY**: chuyển LF hiện tại thành CRLF trong bộ nhớ cho hash đúng historical expected. Chứng minh khác byte do xuống dòng cho từng file, không chỉ suy từ Git config. Phần lớn là acquisition/creation/protected JSON và log lịch sử. Global `* text=auto eol=lf` không bảo vệ hết research files giải thích được cơ chế chuẩn hóa khi lưu/checkout. Không coi đổi EOL là đổi số liệu, nhưng digest byte vẫn phải thất bại đúng thiết kế.
- **5 HTML chưa giải thích**: handling-price/evidence/hict-price-index.html; road-price/evidence/ttl-regional.html, ttl-bacninh.html, antvina.html, hlshipping.html. Cả5hiệnLF và giống blob6a98e5e. Đổi toàn bộLF→CRLF không khớp hash cũ. Có thể mất cấu trúc EOL hỗn hợp hoặc có thay đổi byte khác, nhưng chưa có nguyên bản để phân biệt; không xác nhận là chỉ đổi dòng hoặc nội dung đã sai.
- **1 JSON chưa giải thích**: identity-routing-v1-2026-11-22/protected_inputs.json. File hiện có UTF8 BOM, nhưng thử các biến thể BOM/EOL và serialization phổ biến cũng không tái tạo expected hash. Không kết luận nguyên nhân chỉ là BOM. Cần bản JSON gốc đúng hash hoặc lịch sử sửa đổi độc lập. Không chỉnh các expected digests bên trong.

### Phương án xử lý nguồn cần duyệt riêng

1. Nếu còn bản lưu raw/JSON gốc: phục hồi **đúng byte có SHA trùng expected** và bảo vệ chúng khỏi EOL normalization trong một thay đổi riêng được review. Việc phục hồi sửa file được bảo vệ nên audit này không thực hiện.
2. Với32file EOL-only, có thể tạo bản ứng viên khôi phục ở thư mục staging riêng, đối chiếu hash trước khi đề nghị phục hồi; không cập nhật hash lịch sử sang byte mới.
3. Với6file chưa rõ, tìm archive/download backup hoặc bản gốc từ tác giả. Tải lại web hôm nay không chứng minh bằng byte của lần cũ, không được gán accessed_at cũ. Nếu không tìm được, lập phiên bản evidence/provenance mới có timestamp thực, so lại facts/quote và migration rõ ràng; giữ phiên bản cũ ở trạng thái unresolved.
4. CAPACITY còn một dependency tiềm ẩn: AGENTS.md root hiện thiếu nhưng nằm trong manifest với SHAa474580e6004be2fb82c9efdba1a37b1e9a36e6cabf66d511f7ac4086e01aecc. Khi lỗi hash trước đó được giải quyết, missing input này có thể tiếp tục chặn tái lập. Không tự chép bản main vào vì chưa chứng minh đúng SHA. missing_manifest_inputs.json lưu bằng chứng.

Không có căn cứ sửa thuật toán giá, COST, TIME hoặc CAPACITY trong bước này. Tái ký expected hash cho current bytes chỉ để PASS sẽ làm mất khả năng phát hiện source drift.

## 3. 174 quan hệ rẽ chưa hỗ trợ và ảnh hưởng

Phân nhóm cấu trúc chính loại trừ lẫn nhau; không phải số lệnh cấm đang tác động lên16tuyến:

| Nhóm | Số | Giới hạn |
|---|---:|---|
| Có via-way | 146 | Cần giữ tiến trình trên chuỗi nhiều cạnh, hướng và thứ tự from→via ways→to; router simple-via-node chưa làm |
| Không via-way nhưng nhiều from/to | 3 | Cấu trúc không đạt giả thiết1from/1to; cả3có multiple-to và còn thiếu from trong dữ liệu trích, chưa được coi là quan hệ đầy đủ |
| Thiếu/nonstandard members còn lại | 25 | Thiếu from/to/via hoặc khác dạng yêu cầu; không thể suy thành viên từ tọa độ hoặc cạnh gần nhất |

Các cờ bổ sung có thể trùng nhau trong174:19thiếufrom,14thiếuto,7thiếuvia,2multiple-from,3multiple-to,13multiple-via,25cóconditional tag. Không cộng chúng thành174. Nguồn PBF là extract có ranh giới; chưa đủ chứng cứ phân biệt quan hệ thiếu do trích vùng với dữ liệu OSM vốn thiếu. Không chữa bằng cách tự thêm from/to/via. Conditional cần thời điểm qua giao lộ và đúng mode/except; có tag chỉ cho motorcar không mặc định áp HGV.

### Đối chiếu trực tiếp16đường raw và16candidate

turn_route_summary.csv có32dòng không đếm đôi profile20/40; turn_route_impacts.csv lưu16dòng overlap. Chỉ **2relation** trong174có member trùng route:

- **16611490, no_u_turn**: from1219002074 → via1219104873 → to1219104875. KCN004/005/008→HICT, raw lẫn candidate, chỉ chứa from way; via và to đều không có trong danh sách OSM way của path.
- **19377035, no_u_turn** (except xe hai bánh): from1416447605 → via934213787 → to1416447606. KCN004/005/006/007/008→HICT, raw lẫn candidate, chỉ chứa to way; from và via không có trong path.

Vì thiếu from/via/to cần thiết, không xuất hiện chuỗi hoàn chỉnh của hai restriction trên các path hiện lưu. **Overlap không phải vi phạm**, không có căn cứ tăng quãng đường hay cấm5OD chỉ vì những overlap này.11OD còn lại không có member-way hoặc visible-node overlap với174relations. Kiểm này dựa trên path OSM IDs và cácnode đượcgiữ, chưa phải chứng nhận giao thông hiện tại/connector. Nó không thay việc mở rộng router via-way cho mọi chuyến/ngữ cảnh tương lai.

Hạn chế no_right_turn20128497 làm tăng76,385m ởKCN001/002/003→HICT thuộc nhóm đã hỗ trợ, **không nằm trong174**. Không trộn ba tuyến này với hai U-turn chưa hỗ trợ nói trên. Cácunknown-turn from=to/merged-way khác cũng không tự nằm trong174; chúng vẫn được ghi riêng ở turn_checks của ROAD ACCESS.

## 4. Tests, validation và tái lập

- Baseline process không import ROAD ACCESS tests:121tests được chọn,109thực chạy,2failures/8errors. baseline-tests.log là lần chạy cuối; không báo12test bị setUpClass chặn làPASS.
- ROAD ACCESS17/17PASS. Tách riêng để chứng minh không có regression mới từ suite này, không dùng kết quả đó làm PASS chung.
- ROAD ACCESS fullgraph --check đã chạy lại:45artifacts byte-identical;520protected hashes không đổi; graph/PBF đúng bản gốc,32path và10snap khớp. Không sửa manifest hoặc outputs ROAD ACCESS đã chốt.
- extract_turns.py --check:1047relations tái trích khớp. Các --check củaHANDLING/ROAD/BARGE/COST/SCHEDULE/CAPACITY đều exit1 đúng source/protected-hash guards; legacy_validation.json lưu trạng thái vàlog riêng. Không coi validation cũ đã đạt.
- audit.py --check kiểm lại các bảng kiểm toán mới không ghi file; manifest audit ghihash đầu vào, báo cáo, logs và bảng kết quả. Các số đếm và SHA giữ nguyên; thời gian chạy tests là kết quả lần chạy thật, không phải đầu ra cần deterministic byte giữa các lần chạy.
- WindowsPython3.13.5, chưaPython3.11/Linux/CI/integrationF5. Không chạy solver hoặc thayF4/F5.

## 5. Git và cách đồng bộ an toàn

LocalTV2:6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7. RemoteTV2 đọc thực từ GitHub:755a40ec7e21431a60ec57163033c6abbf2b64b0. So origin/TV2...HEAD:behind0/ahead1; **không diverged với nhánhTV2 remote**. Commit thiếu trênremote là6a98e5e. Main remote db6d561 thuộc lịch sử khác; so main...TV2 là36/3commits, không thể dùng main thay nhánhTV2 hoặc fast-forward main bằngnhánh này.

Reflog local cho thấy: commit6a98e5e được tạo trênTV2, sau đó checkout main, tạo7ee9180 rồi amend thànhdb6d561. Remote-tracking main có ghi `update by push` cho db6d561. Tree main không có data/research; vì vậy push main không đưa bộ nghiên cứu ở nhánhTV2 lên nhánhTV2. Không có bằng chứng push thành công6a98e5e tới remoteTV2. Không suy đoán lỗi xác thực hoặc file lớn là nguyên nhân của một push không có log. HaiGraphML khôngtracked trongHEAD; chỉignore không đủ nếu tương lai vô tìnhstageforce, cần kiểm lại index thực trước push.

**Phương án, chưa thực hiện:** kiểm lại ls-remote/fetch có phê duyệt trước bước xuất bản, xem đầy đủ diff6a98e5e và khắc phục/bàn giao provenance rõ; kiểm index khôngGraphML/private/generatedfiles. Nếu remote vẫn755a40e vàhistorygiữquan hệancestor, push bình thường đúngnhánh `git push origin feat/tv2-logistics-data` làfast-forward, khôngcầnforce/merge/rebase. Đây chỉ là lệnh dự kiến cho khi người dùng duyệt xuất bản. Audit vàROAD ACCESS vẫnuntracked, nên push6a98e5e sẽ **không** đưa các file mới này lênremote; cầnreview/stage/commitriêng trước khi xuất bản chúng. Không `git add .` khi chưa review phạm vi. Nếu remote tiến thêm, dừng và xemlại ancestry, không force hoặc merge tự động.

Không có commit/push/merge/stash operations trong audit. Stashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 giữ nguyên.

## 6. Những vấn đề còn chặn F5 mức kịch bản

1. Provenance gate của các bộ tham số vẫn fail,6mismatch chưa biếtnguyênnhân; dependencyAGENTS củaCAPACITY thiếu. Chưa thể coi snapshot đầu vào là bộ được tái lập/duyệt chỉ vì trịsốCSV đọc được.
2. ROAD ACCESS chỉ có candidate; thiếu xeactualgross/dimensions/axles, thời điểm ápconditional, quyền vào/connector vàcoverageturns. Contract sau này cần giữUNKNOWN/UNROUTABLE vàkhông đưa candidate thànhfeasible mặc định.
3. ROAD_PRICE32ô thật cònMISSING; COST là biểu thức/ngưỡng và giả định bundle/FX, không tự thành cước đầyđủ. Không thaymissing bằng0 hoặc ghép tham khảo khácOD thành báo giá.
4. LịchđúngOD vàbookablecapacity thực cònMISSING; giả định trip/scenario cầnID riêng, UTC, gross+TEU, cutoff vàboundary xử lý. Không gán lịch/quyềnkhai thác thật cho fixture.
5. Kịch bản có thể được thiết kế bằng fixture synthetic độc lập với provenance mới rõràng; điều này **không** giải quyếtviệc duyệtnguồn hoặc cho phéptíchhợp các bộ cũ hiệnđangfail. Giữapproved_for_model/sourceflags/logistics_ready nhưcũ, không tíchhợpF5 trong tácvụnày.

Có thể tiếp tục thiết kế schema DATA CONTRACT theo các trạng thái trên, nhưng chưa thông qua gate nhập các bộ dữ liệu hiện tại vàoF5. Kế hoạch sửa nguồn/Git cần là bước riêng córeview, không thực hiện trong audit.
