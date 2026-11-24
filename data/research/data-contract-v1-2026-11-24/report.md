# TV2 DATA CONTRACT v1 — 24/11/2026

Contract đích: **f5-offline.1**, lấy trực tiếp F5Input.model_json_schema() của TV1 tại `.cache/worktrees/f5-offline/services/optimizer/src/bargelink_optimizer/f5_models.py`. Đã đọc ToyInput/Shipment/Trip/Pair, reconcile_costs, solver eligibility predicates và independent validator R1–R7; không chạy solver. Validator tại services/optimizer của nhánhTV2 vẫn là foundation stub, không dùng nhầm làm contract F5 hiện hành.

AGENTS/PROJECT_MEMORY ởroot hiện thiếu. Đã đối chiếu bản tham khảo trong audit và bảnAGENTS đúnghash trong recoveryZIP; không tự phục hồi root. Nhánh giữ feat/tv2-logistics-data, không đổi worktree/branch/commit/push/stash.

## Contract F5 hiện có yêu cầu gì?

Envelope bắt buộc contract_version,scenario_id,data_status=synthetic,generation_method,seed; model có reason,8KCN hoặc tậpcon IDs được khai báo, mộtICD/mộtterminal, beta_bps,Kmax,emissioncap,shipments,trips,pairs vàlocks tùy chọn. Không phải HTTP/NestJS public contract. Không thêm trường TV2 vào F5 vì extra=forbid; provenance/policy nằm trongsidecar riêng.

Shipment:ID,park,terminal,n20,n40,ready_at,cutoff_at,cướcROAD/container,penalty/container vàemissions **cảlô**. Trip:ID,ICD,terminal,UTCdeparture/arrival,capacityTEU,fixedVND/trip,chartered. Pair phải phủ đầy đủ Cartesian shipment×trip, cómultimodalVND/container,p_bps,drayage_h,terminal_buffer_h,kgCO2e cảlô. Không xóa pair không đủ điều kiện để lách matrix; R3/R4 quyết định eligibility bằng dữ liệu đủ hoặcfixture rõràng.

Road/multimodal/trip_costs cócomponents không rỗng; mã duy nhất trong mỗi alternative; tổngcomponent phải đúng hệsốMILP. VND,h,TEU,bps vàkgCO2e hiện làinteger strict. UTCaware; ready<cutoff; departure<arrival; capacityTEU phải **chẵn** theo D12sandbox hiện tại. Pydantic còn kiểm ID/reference và giới hạn hệsốdouble exact2^53−1. Dùngexport schema để đọc giới hạn chính xác thay vì viết schema tương tự.

## Dữ liệu TV2 và trạng thái

source_inventory.json ghi schema/rowcount/hash trực tiếp9nhóm:12identity,16routing,32road-access profile rows,48handling fees,32road-price slots,2barge candidates,48cost scenarios,288time cases,6capacity scenarios. source_lock.json ghihash và nguồnZIP/unchanged/ROAD riêng từngfile; không phụ thuộcmirror mutable để đọcnguồn.

IDENTITY/ROUTING đủIDs/tọađộ/độdài nghiêncứu nhưngPENDING. ROADACCESS16OD chưađượccoi làfeasible; all operationalNEEDS_VERIFICATION. HANDLING/BARGE cógiá thamkhảo/điềukiện vàVAT/inclusions chưachốt. ROADPRICE **32/32MISSING** giữrỗng; COST không cungcấpT_D/T_I thật hoặc tổng đủ, chỉ biểu thức/ngưỡng. MSC70/100USD làtham sốcóđiềukiện, không approved_for_model. Không nângcờ nguồn hoặc đổi thiếu thành0.

TIME/CAPACITY cungcấp giảthuyết vàtime/capacitychecks, không là lịchthật/chỗbooking. Risk probability,penalty,emissions vàpolicy β/K/ε chưa có nguồnđủ từTV2. Shipment/deadline/locks/generationseed thuộcTV1(+TV5 khi nhập liệu), TV2 không tự tạođơn hàng thật. DùngCAPACITY dummy lots trực tiếp làm đơnthật làsai phạmvi.

mapping.csv bao phủ cácleaf field schemaF5 thực, ghi kiểu/đơnvị/required/source/status/owner/conversion. Input schema không bị sửa. Bảngnguồn nêu trường không cóđích trực tiếp: coordinates/distances/roadaccessstatus/provenance/VAT/FX/weight không phải trườngMILP, phải giữ trongsidecar hoặc xửlý trước.

## SOURCE_DATA và RESEARCH_SCENARIO

- SOURCE_DATA chỉ làcatalog/evidence giữMISSING/UNVERIFIED. Export thẳng vào F5 hiện tại bịBLOCKED vìschema chỉnhậnsyn­thetic.
- RESEARCH_SCENARIO dùngschemaF5 cũ, cógeneration_method/seed/reason vàassumption cho từnggiátrị số. Zero cầnzero_reason, không thaymissing. Không tự suyT_D/T_I từkm hoặc lấy cướcODkhác; TV1 phải cấpfixture cước hoặc dùng bài ngưỡng ngoàiMILP.
- Trip phải cóID riêng, synthetic lịchkhôngtrởthànhlịchthật, capacity_kind=SYNTHETIC_AVAILABLE_NOT_BOOKING. Tần suất không tạoETD. LOW/BASE/HIGH củaCOST/TIME/CAPACITY không mặcđịnh cùngnghĩa: capacityHIGH lànhiềuchỗ, timeHIGH lànhiềugiờ. Jointscenario phải khai báo bốnversion/axis rõràng; không join chỉ bằng nhãnHIGH.
- Route UNKNOWN/NEEDS_VERIFICATION chỉ cho nghiêncứu với allowlistrouteID + lýdo; knownOSM_RESTRICTED không thể vượt qua bằng mộtflag. Candidatepath phải ghi phiênbản/filter cụthể, không mượn khoảngcách rawcấm.
- Policy sidecar không thay đổi trạngthái nguồn. validate_research kiểmschema thật, cácbindingID, từngnumericassumption, capacity/ETD/ETA, precheck chứngnhận, accountingbijection vàinvoiceevents. Đây làguard, **không phải** producer đã chứngminh mọi giátrị từCSV; producer RESEARCH DATASET cần nối rowID/hash/scenario thực để tạo sidecar, chưa làm trong bước này.

## Boundary cost/time/capacity và khoảng trống F5

Chi phíROAD/MULTI làVND/container, fixed làVND/trip;20/40khácgiá cần táchlô, không lấytrungbình rồi áp mộtcoeffchomixedlot. FX/VAT/làmtròn phải explicit; giáMSC inclusiveTAX không cộngVAT lần nữa. Lifts đã nằm trongbundle không cộngriêng; MSCper-container không cộngtoàn charterF_j nếu không có chứngminh chi phífixed khác. Componentcodeunique chưa đủ chốngtrùng invoiceevent, vì vậy sidecar cóeventledger một-một component/amount vàboundaryincluded. F5 tựreconcile tổngchi phí nhưng khônghiểu VAT/MSCscope.

drayage_h phải bao gồm toàn bộ điều kiện trướcETD cần thiết (factory/feeder/chờ/receipt/loading), đồng thời kiểmICDcutoff riêng. arrival_at là sàlanđếntrướcHICTwaiting/unloading; terminal_buffer_h bao gồm HICTwait/unload/reserve đúngmộtlần. Không đưaCYcomplete vàoarrival rồi cộnglạiunload. Durationfractional như1,5h không được gửi vàointeger; mặcđịnhBLOCKED, chỉđượcceil nếu chínhsách làmtròn bảo thủ và sai số đượcgiảithích riêng. Không dùngdistance/timeestimated làmactual.

F5 chưa kiểmdeadline choROAD trực tiếp và không cóR2grossweight/stowage/routepermit. Vì vậy phải córoadtimeprecheck từnglô vàgrossweightprecheck từproducer; guard mặcđịnhBLOCKED nếu thiếu. Một statusPASS trongsidecar làkếtquả phải cóevidence/precheck, không phải nút bấm bỏqua. Không tựđưa trườngweight vàoF5 schema hoặc sửaMILP đểhỗtrợ trongbướcnày.

Emissions F5 làkgCO2e cảlô, không nhầm/kg/TEU/container; p_bps=probability×10000 vớiroundingpolicy, không dùngtỷlệPASSfixtureTIME làmxácsuất hoặcmissingp=0. Khóa lô/policy/risk/CO2 doTV1chịutráchnhiệm. Điều kiệnF5 accept schema không đồngnghĩa dữliệu đủ/khảthi; không gọiSOLVERhoặcHTTP trongcontractaudit.

## Snapshot phục hồi và tái lập

Snapshot loader xácnhận toànmanifest của recoverypackage và56zipmembers vớihistoricalSHA; đườngdẫnđượcZIPoverride chỉđọc từZIP. Cácfilekhôngphục hồi đọcroot nhưng bắtbuộckhớp protectedsnapshot đãđóngbăng. ROADACCESS córoot/version riêng: đọcfilekhớp outputmanifest,manifest đượcpinqua audit trước; không ép nó dùngROOTđãoverlay rồi sửa520expectedhash. Source_lock chốtdigest cụthể cho mỗiinput.

TV1 cầnarchive recovered_originals.zip, haiinventory vàmanifestrecovery cùng cácfile unchanged đượcsource_lock trỏtới. ZIP chứa exactAGENTSdependency, không cần tạofilegiả. prepare_mirror.py củarecovery tạo bản sao riêng nếu cần chạyvalidators cũ; không dùngROOT gốc rồi --rebuild để sửaexpected. Không ghi vào snapshotđãPASS.

GraphML không lưuGitHub. DATA CONTRACT chỉđọcrouteevidence/CSV đãhash nên không cầngraph cho schema/mapping. Để tínhlạiroute, lấy đúnggraph SHA63115a4f…2787c16 từbảnlưuhoặcrecoveryđúngPBF, theo ROADACCESS graph_reproduction.md; không tảigraphmới vàcoilàtươngđương. F5 không tiêu thụGraphML trực tiếp.

Môi trường: project optimizer khai báoPython>=3.11,<3.12; lầnkiểmnày dùngPython3.13.5 hiệncó vớiPydantic2.14.1, không xácnhận3.11/CI. Chỉ dùnginterpreter `services/optimizer/.venv/Scripts/python.exe` đểimportschema; `.tools/road-routing` khôngcóPydantic. TV1 phải checkoutworktree đúngcommitcóf5_models.py/toy_milp.py vàdependency đãpin trước. Adapterchènđúngsrcworktree vàoimportpath đểtránhstub nhánhTV2; không cài/sửaenv trongtácvụnày.

Lệnh: `services/optimizer/.venv/Scripts/python.exe data/data_contract.py`; sauđó chạy `data/research/data-contract-v1-2026-11-24/build_mapping.py` bằnginterpreterđó. Tests: `-m unittest discover -s data/research/data-contract-v1-2026-11-24/tests -p test_data_contract.py -v`. Không chạyMILP. ManifestghiSHAcode/schema/mapping/source/F5readfiles đểTV1 review. Cần thực hiệnkiểmfullrecovery theo READMErecovery khi bàn giao sạch, khôngcoi unit tests mới là hồi quytoàn bộworkspacecũ.

## Kết quả và bước tạo RESEARCH DATASET

Tươngthích ởmứcschema thực `f5-offline.1`, xácnhận bằng8fixtureTV1 cósẵn; khôngtạoshipmentthật hoặc xuấtmộtF5datasetTV2 chưahoànchỉnh. Tests chínhsách/negativecases vàkhả năngđọcnguồn ghi verification.md. research_dataset vẫnBLOCKED.

Tối thiểu TV1 cần cấpfixture shipments/deadlines vàpolicy/risk/emissions; lựa chọn bốnaxis/costboundary/FX/VAT/time-rounding; cấpgiáxe synthetic riêng từngOD/size cólýdo; lựa chọntrip/availableTEU vàgross/cutoff/ROADtimeprecheck; khai báoresearch-only routeallowlist. Producer sauđó join bằngrowID/hash/version, tạoF5payload vàsidecar, validate schema+guards trước khi giaoMILP. Đây làbước tiếp theo, không nằm trongtaskcontracthiệntại.

Không đổiF4/F5/MILP/baseline/nguồnlịch sử/recoveryZIP/stash. Khôngchuyểnnhánh,commithoặcpush. logistics_ready=false.
