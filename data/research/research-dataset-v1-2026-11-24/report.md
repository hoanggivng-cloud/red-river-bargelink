# TV2 RESEARCH DATASET v1 — 24/11/2026

Đã tạo pipeline staging/validation và SOURCE_DATA catalog có provenance. **Chưa có F5 dataset hoàn chỉnh**: TV1 chưa cung cấp/phê duyệt shipment, deadline, chi phí xe, risk, CO₂ và policy. preparation.json giữ BLOCKED; không có f5_input.json giả hoặc giá trị mặc định để làm xanh validator. Không sửa optimizer/MILP/F4/F5/baseline/history/recoveryZIP/stash, không commit/push hay chuyển branch.

## Nguồn đọc và những trường đã chuẩn bị

Đọc DATA CONTRACTv1:53F5leaf fields,225source columns vàschemaF5Input thật. verify_contract kiểm SHAcode/schema/mapping/fixtures vàrecoverymanifest trước khiđọc. Snapshot đọc56ZIPmembers khớphistoricalhash vàunchangedfiles khớpprotectedmap; ROADACCESS đọcroot/versionriêng đãpin, không ép nó sangROOT đãoverlayEOL. source_lock.json ghihash cho từnginput, source_catalog.json giữ nguyên9nhómCSV vàmọiMISSING/UNVERIFIED. Có12identity,16routing,32routeprofile rows,48handling fees,32missing roadprice slots,2barge candidates,48cost scenarios,288time rows,6capacity scenarios.

Có thể chuyển bằng rowbinding tường minh: IDENTITY.node_id thànhID; CAPACITY.available_teu thànhcapacityTEU/chuyến; SCHEDULE.selected_departure_utc/barge_arrival_utc thành UTCdeparture/arrival. COST_MODEL.direct_total_vnd/multimodal_total_vnd chỉ chuyển khi có số đầy đủ và accountingapproval; hiện vẫn trống nênBLOCKED. Không lấy threshold/delta/savings làm totalcost; không lấy USD70/100 làmVND hoặc fixedcharter; không lấykm làmcước/time. HANDLING/BARGE thô làevidence choTV1 chọnboundary/FX/VAT, không tự trởthành completecoeff.

Đầu raSOURCE_DATA không được đổi data_status=synthetic để xuất vàoF5. RESEARCH_SCENARIO phải cóTV1provision/source_ref/researchapproval, scenarioID, numericassumptions/reason/zero_reason vàbốnsourceversion/axis từcontract. Đây là metadata của inputTV1 sẽcungcấp, chưa được pipeline tự điền hay coi là đãduyệt.

Mỗi binding gồm dataset,key,field,targetJSONpointer,conversion,joint_scenario_id. Key phải tìm được đúng1row; source_missing/ambiguous/duplicate_target đềuBLOCKED. CAPACITY/TIME cần scenario trongkey; trip phải bindcapacity vàhai timestamp từ nguồn, đồng thời timestampdepartureCAPACITY trùngschedule. Không join chỉ bằng nhãnLOW/BASE/HIGH. COSTtruyềnđổi phải có lýdoaccounting vàTV1approval, rồi ledgercomponents/events củaDATA CONTRACT kiểm tổng vàtrùng phí.

## Mẫu để TV1 điền

- **tv1_input.template.json:** wrapperstaging, đểnull các dữ liệu chưa cấp; gồm tv1_provision,f5_input,source_bindings,sidecar vàexternal_checks. Không phải một payload F5 hợp lệ sẵn.
- **f5_input.blank.json:** skeleton tạo từschemaF5 thật;arrays rỗng vàrequiredscalar chưa có đểnull, không tạođơn hàng/trip hay mặc định0. TV1 điềnpayload theo f5-input.schema.json rồi gắn vào f5_input củawrapper.
- **tv1_parameters_to_fill.csv:**53fieldpath từmappingcontract, kèmowner/unit/source và cácôTV1value/reason/source_ref rỗng. Cácfieldarray mô tả mẫu lặp, khôngphảibản ghiđãduyệt.
- **f5-input.schema.json:** copy đúngschemaexport đãhash từcontract; pipeline gọiF5Input thực, không viết lại MILP schema.

TV1 cần cấp: shipmentID/park/terminal/n20/n40,ready/cutoffUTC; giáROAD/MULTI vàcostcomponents/basis/FX/VAT/bundle;tripIDs và source-row choices;fixedcost,chartered vàlýdogiá0nếu có;riskp_bps/penalty,emissions cảlô,β/K/ε/locks;seed/generationmethod;routepolicy;grosscontainer cảlô vàavailablegross từngchuyến;ROADplannedelapsedtime gồm chạy/chờ/xửlý/buffer đúngmộtlần. Không dùng CAPACITY dummy lots làmđơn hàngthật. Cỡ20/40khácchi phí cần táchlô hoặc explicitđồnggiá, không lấytrungbìnhcước thiếu.

## Kiểm tra ngoài F5

**ROADdeadline:** road_deadlines so sánh ready_at + planned_elapsed_h ≤ cutoff_at cho từnglô. UTCaware, finite duration, không đoántốcđộ, không coi missing là0; bằngdeadline được chấp nhận. planned_elapsed_h đãgồm buffer nên không cộngbuffer lần nữa. Nếu khôngđạt hoặc thiếu, toànresearchpayloadBLOCKED vìF5hiệnvẫn cóthể chọnROAD fallback màkhôngtựkiểmgiờđếnROAD.

**Gross:** weight_precheck dùngkg/cảlô, gồmvỏcontainer+hàng, khôngphảigross đầu kéo/mooc. Trên từngchuyến, lấymọilô màF5R3/R4cóthể chọn (terminal,ready+drayage,arrival+buffer,beta), cộnggross vàso vớiavailable_container_gross_kg. Nếu tổngnày đủ thì bất kỳtậpcon F5chọn cũngđủgross; đây là kiểmtra bảo thủ trướcsolve. Nếu vượt thìBLOCKED vì chưa bảođảm mọiallocation — **không kếtluận không cónghiệm**. Không gộp chỗ/khối lượng giữa haichuyến, khôngdùngnominalDWT thaybookableweight.

Kiểmtra này chỉ aggregate mass, khôngchứngnhận bayplan/stability/lashing/CSC/draft hoặc đườngbộmaxweight; cácgiới hạn đó vẫnUNVERIFIED. Lựa chọn khác sau này làpost-plan weightvalidator hoặc môhìnhkgR2, nhưng tasknày không chạy/sửaMILP. Không chấp nhận mộtflaguserPASS đểthay arithmetic: pipeline tựtạo haiassertions road_time_eligible_shipments/gross_weight_precheck sau phépkiểm thật.

## UNKNOWN và routepolicy

Sidecar phải chọn route_id+profile_id tồn tại trongROADACCESScandidate; phảiCANDIDATE_FOUND, statuskhớpnguồn, khôngrelabelling. MỗiKCN cần cảđíchICD vàPORT, đúngprofile20/40 đangdùng. Unknown/OSM_NO_RESTRICTION_FOUND đều cầnexplicit allowlist+reason chỉcho nghiêncứu; khôngbiến thànhgiấyphép. OSM_RESTRICTED bịcontractchặn. Khôngcopykhoảngcách rawcấm sangcoefficient khảthi. Container20/40 khôngsuy được grossxe/kíchthước; preserveoperationalNEEDS_VERIFICATION/logistics_ready=false.

## Fixtures và MILP

Đã đọc vàđưa **8/8fixtureTV1 hiện có** quaF5Inputvalidator đúngf5-offline.1, ghihashtrongfixture_compatibility.json. Không sửa fixturegốc, không dùng chúng đểđiền đơn hàng/chiphí/policy củadatasetTV2. Tấtcả vẫnsynthetic; approved_tv2_dataset=false.

Không chạyMILP trongbướcnày; khảnăngparsefixture không là chứngminh solver đãchạy. Capability củaenvironment nếukiểm được ghi solver_capability.json. TV1 cóthể dùngfixturegốc đểtestsolver trongtaskriêng; hiệndatasetTV2 chưa thể gọiMILP vì cònBLOCKED, khôngphảivìschema mới khôngtươngthích.

## Chạy và tái lập

Dùng `services/optimizer/.venv/Scripts/python.exe` (cóPydantic; .tools/road-routing khôngcó). WorktreeTV1 đúngcode/schema và cácnguồnrecovery phải còn sẵn,hashkhớp. AGENTS/PROJECT_MEMORYroot hiệnthiếu: dùngbản thamkhảoaudit vàAGENTSexacttrongrecovery, khôngtựkhôiphụcROOT.

1. `data/research_dataset.py`: sinhcatalog/source_lock/fixturecompatibility/preparationBLOCKEDtừmẫurỗng, không xuấtf5_input.json.
2. Thêm `--check` đểtínhlạitrongbộnhớ/so byte,khôngghinguồn; nếuartifactkhác dừng.
3. TV1 sao chépmẫuthànhinputriêng, điềnpayload/assumptions/bindings/prechecks. Chạy `--input <file> --output data/research/research-dataset-v1-2026-11-24/runs/<id>`; khôngghiđèscopeversionkhác. NếuBLOCKED khôngxuấtF5payload; cóstalepayloadthìdừngvàyêucầuthưmụcmới thayvìâmthầmgiữfilecũ.
4. Chỉkhiqua toàn bộschema/source/policy/arithmetic, xuấtf5_input.json cho việc tíchhợp sau. Kết quả đó chỉPASS_RESEARCH_ONLY, khônglogisticsready.
5. Tests: `-m unittest discover -s data/research/research-dataset-v1-2026-11-24/tests -v`.

Manifest mới khóa code/contract/schema/templates/nguồn/output. Không dùngGraphMLcho việcchuẩn hóaCSV; cần graph đúngSHA vàPBF theo ROADACCESS hướngdẫn chỉkhi tínhlạituyến. HaiGraphML khôngcopy/push. SnapshotZIPcũ, cácmanifest và thuậttoánF4/F5 khôngthayđổi.

## Giới hạn và bước tiếp theo

Đây là bộ staging có thểđiềntiếp, **không phải** nghiêncứudatasetđủhệsố đểchạyMILP. DefaultBLOCKEDlàkếtquả đúng theo yêu cầu không bịađơn hàng/giá/risk/CO₂/policy. Hànhđộng tốithiểu:TV1cungcấpfixtuređãduyệt, chọnrowbindings/trips và cácgiảđịnhcònthiếu; chạypipeline vào runmới; reviewprechecks vàcostledger trước khi chuyểnF5.

Cácnegative/unit tests chỉ dùngfixtureTV1 hoặc sốtestlogic gắnnhãn, không phải dữliệu nghiêncứu xuấtbản vàkhônglàphêduyệt thayTV1. Không tựthaySOURCEflags hoặcapproved_for_model. Kết quảkiểmthựcchạy ởverification.md/tests.log. Giữlogistics_ready=false.
