# ROAD ACCESS v1 — Red River BargeLink

Mốc kiểm tra23/11/2026. Phiên bản độc lập; không sửa16tuyến ROUTINGv1, baseline hoặc dữ liệu PRICE/COST/SCHEDULE/CAPACITY/F4/F5. Giữlogistics_ready=false, không dùng VERIFIED cho lưu thông thực tế.

## Git và provenance

Đầu phiên ởmain db6d561, working tree sạch. Đã chuyển về feat/tv2-logistics-data HEAD6a98e5e. Đọc trực tiếp GitHub bằng git ls-remote: nhánhTV2 remote vẫn755a40e; main remote db6d561. **Commit nghiên cứu v1 local6a98e5e chưa được push lên remoteTV2**; origin/main tree cũng không có bộ research. Không tự push vì user cấm; điều kiện xác nhận đãpush chưa đạt. Không dựa vào remote-tracking cũ để tuyên bố đãđồngbộ. Stashd8dcb7 giữ nguyên.

Graph gốc còn đủ và hash khớp manifest. Hai GraphML lớn không tracked, không upload/copy vào bộ mới. Xem graph_reproduction.md về cách phục hồi đúngsnapshot; không dùng một graph mới làm tương đương. Graph/PBF là snapshot23/10/2026, không là biển báo cập nhật23/11.

Có 38 file trong protected_inputs lịch sử CAPACITY lệch hash: 32 file chứng minh được do CRLF/LF, 6 file chưa xác định nguyên nhân (5 HTML nguồn và 1 protected_inputs.json). historical_hash_drift.json ghi expected/observed; không sửa file/hash lịch sử để làm xanh kiểm tra. Bộ mới snapshot 520 file ở trạng thái thực đầu phiên, bao gồm graph và bộ cũ. Trước tính mới, đối chiếu 32 path evidence cũ (raw+no/private), từng u/v/key/osmid/tag/length/direction và tổng distance với graph.

## Những hạn chế cần xử lý

- KCN004/005→ICD: tuyến raw có13cạnh access=no mỗiOD. Rule mới xét hgv/vehicle precedence vàconditional trước khi kết luậnBLOCKED, không tự dùng rule cũ bất kỳno/private làcấm.
- Cả8OD→HICT: cómaxweight=20, nghĩa metric tonne của **tổng actual tổ hợp xe**. Không có gross đầu kéo+mooc+container+hàng nên không thể coi đủ/khôngđủ;20ft/40ft không xác định trọng lượng.
- KCN004/005/006/008→HICT: hgv:conditional `no @ (weight>=15)`; thiếugross nênUNKNOWN, không tự bỏ cạnh hay cho phép. Đúng15t đã thuộc điều kiệncấm; khác với dấu≤ của maxweight20.
- KCN004/005→HICT: maxheight4.75m; cần chiều cao cả tổ hợp khi xếpcontainer, không lấy chiều cao vỏcontainer thay thế.
- width/est_width là bề rộng đường, không tự biến thành legalmaxwidth. Các tagaccess/mode/dimension khác có trong graph cũng được kiểm; inventory/tag_coverage lưu rõ thiếuvehicle/maxlength cùng nhiềuconditional trongschema. Thiếu không là không có hạn chế.

Các hạn chế raw đầy đủ theo16OD×2profile ở route_access.csv; restricted_edges.csv lưu cạnh cótag,sequence,u/v/key/osmid/length/tagraw và lýdoBLOCKED/UNKNOWN cho cả raw/candidate. Không tuyên bố hai profile xe đã được xác minh: vehicle_profiles.json giữ trống kích thước, tổngtải, quyềnvào và thời điểm đi qua cạnh. Xem rules.md về quy tắc và ngữ nghĩa OSM.

## Rẽ, snap và kết nối cổng

Tái tính nearestnode EPSG32648 tại10điểm đường bộ từ12tọa độ nghiên cứu; khớp node/snapdistance cũ. Snap5,109–98,206m; QC500m chỉ là ngưỡng nghiên cứu. Không resnap để né cấm; không cộng khoảng cách nối vào distancekm. Chưa có proof đường nối/gate/right of access, vì vậy tất cả16OD còn NEEDS_VERIFICATION khi xét vận hành. KCN005 chỉ đại diệnYênPhongII-C.

GraphML cũ không chứa turn relations; PBF gốc cùnghash còn trênmáy nên đã trích1047quan hệ. Router edge-state xét simple via-node no/only restrictions chắc chắn, direction vàparallelkey. Via-way, conditional, mergedosmid hoặcfrom=to cần hìnhhọc cònUNKNOWN/chưa được thực thi đầyđủ, ghi trongvalidation/turn_checks. Không kết luận không có rẽcấm chỉ vì graph không lưu. Điều này bổ sung kiểmtra thật so với chỉlọcedge.

## Tuyến ứng viên và so sánh

Đọc [distance_comparison.md](distance_comparison.md) để xem cả16OD, khoảngcáchROUTINGv1, ứngviên mới vàdelta. alternative_routes.csv có32dòng (hai profile cho16OD), trạngtháitìmđường/sốtag/cạnhBLOCKED/UNKNOWN/turn cùngchênhlệchkm/%. Các profile hiện cùngcontext thiếu thôngsố nên không được coi là có hai kết quả vận hành riêng.

Chỉ loại cạnh/nút/turn chắc chắn bịcấm theoOSM vàcontext. Các cạnh conditional/vehiclelimit chưa đủ dữliệu vẫnUNKNOWN. Search trêntopology còn lại chỉ sinh **ứngviên cần kiểmtra**, không tuyên bố UNKNOWN làallowed và không đưa khoảngcách đó vàoF5. `CANDIDATE_FOUND` khác với tuyếnđượclưuthông. Nếu khôngcópath thìUNROUTABLE theo graph/filter, không khẳngđịnh ngoàithựctếkhôngcóđường.

Ba nhãn OSM_RESTRICTED / OSM_NO_RESTRICTION_FOUND / NEEDS_VERIFICATION chỉ đánh giá dữ liệu được giữ. Operationalstatus của tấtcảraw/candidate vẫn NEEDS_VERIFICATION vì cổng, xe, thờiđiểm, biểnbáo vàcoverage chưađủ. Không sửa16khoảngcách cũ, không thay hash graph vàkhông chỉnh code/dataset nguồn.

## Điều kiện trước F5

Xem data_gaps.csv. Cần xe thật vàgross/height/width/length/axles/ratedweight, thờiđiểmqua từngcạnh nếu cấmgiờ; chứngminh cổng/đườngnối vàquyềnđi; kiểmbiểnbáohiệnhành/giớihạnrẽ/directional; bổsung dữliệu chưa giữ tronggraph bằng phiênbản riêng nếuđượcgiao. Không dùng grossbox synthetic từCAPACITY thay grossxe. Chọn policy xửlýUNKNOWN vàngoạilệ cóbằngchứng trướckhi coiODfeasible. Mốc nghiêncứu chưa push và sai khácEOL cần được giải quyết riêng cóphêduyệtGit; tácvụ này khôngcommit/push hoặc sửa bộnguồn.

## Tái lập và tests

Chạy `.tools/road-routing/Scripts/python.exe data/road_routing/road_access.py`; thêm `--check` để đọc graphgốc, tính lại snap/path/turn/filter và so byte mọiartifact. Mọioutputmới dùngLF để tránh chuẩnhoáEOL khi checkout; không đổi attributes của bộcũ. `extract_turns.py --check` đối chiếu PBF gốc với bảntrích. Không có lời gọi mạng khi build/check. Manifest lưuSHA256 code/config/evidence/outputs và protected snapshot; local-calculationUTC là sựkiện tạo môhình, khôngphảiOSMwebaccess.

Tests và giới hạn chạy thật ghi verification.md/tests.log. Phân biệt testsROAD ACCESS với hồi quy bộcũ có thể lỗi hashEOL; không đánhPASS thay cho kiểm chưa chạy hoặc sửahash để épPASS. Không sửaF4/F5/stash, khôngcommit/push.

## Kết quả tính thực chạy

Tìm được 16/16 OD ứng viên; không có OD UNROUTABLE theo bộ lọc này. Có 5 OD đổi khoảng cách: KCN004→ICD tăng 0,018289651 km; KCN005→ICD tăng 0,025062550 km để tránh 13 cạnh access=no. KCN001/002/003→HICT mỗi OD tăng 0,076385137 km vì quan hệ no_right_turn 20128497 tại node 10923924778, from way1175593006 đến way1175593007 trong PBF gốc. Các 11 OD khác giữ khoảng cách. Không ghi đè baseline.

Theo OD không đếm đôi profile: raw có 6 OSM_NO_RESTRICTION_FOUND / 5 OSM_RESTRICTED / 5 NEEDS_VERIFICATION; candidate có 8 OSM_NO_RESTRICTION_FOUND / 8 NEEDS_VERIFICATION. Tất cả 16 OD vẫn operational NEEDS_VERIFICATION. Có 174 quan hệ rẽ chưa hỗ trợ đầy đủ; candidate không bảo đảm hợp lệ cho mọi via-way, geometry hoặc điều kiện chưa xác định.

Hoàn tất kiểm tra trong phiên tiếp tục 24/11/2026; tên thư mục giữ ngày khởi tạo 23/11 để không đổi định danh phiên bản.
