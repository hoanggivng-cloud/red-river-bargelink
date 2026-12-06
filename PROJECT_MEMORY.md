# Bộ nhớ dự án — Red River BargeLink

## TV2 SOURCE & COORDINATE LEDGER — 04/12/2026

- Thêm `notebooks/tv2_research_workflow/14_Source_and_Coordinate_Ledger.ipynb` và `source_ledger/` (script, CSV, 5 PDF MSC/CMA gốc); không sửa `data/`, registry hay baseline; chưa commit/push. Kiểm lại thực chạy: 50 URL; evidence SHA 32/36 khớp (4 HTML road-price lệch như đã ghi ở provenance-recovery); mọi trích dẫn dòng web khớp bằng chứng, riêng 67 dòng PDF/PNG scan được AI đọc ảnh và khớp 17/17 nhóm (cần người đối chiếu chéo).
- Tải lại trực tiếp: 16 trang đủ quote; HICT/Tân Cảng Quế Võ/Petrolimex/Công báo/NQ-52/HHIT byte giống evidence; MSC (70/100 USD §4–5 ICD Quế Võ→Hải Phòng; 65/130 là §3 Vũng Tàu, không dùng) và CMA tải được PDF gốc. Chưa kiểm lại: 8 trang bacninh.gov.vn (chặn bot), antvina.com (lỗi SSL robots). Tier C (ANT, HL, vantaihaiphong) chỉ tham khảo. 12 tọa độ Google Maps do người dùng xác thực, chỉ lưu.
- Nghiên cứu bổ sung 04/12/2026: 6 nguồn ứng viên (Delft JSCMS 2024; GLEC v3; Tờ trình phí hạ tầng Hải Phòng 2026; NDO 09/2026; Bộ Xây dựng 2025; ADB/HHIT 2026) trong `source_ledger/research_additions_2026-12-04.csv` + `research_evidence/`; 5/5 tải được đủ trích dẫn, Bộ Xây dựng bị robots chặn. CHƯA vào registry/`data/`; cước xe đúng OD vẫn không có nguồn chính thức. Phí hạ tầng Hải Phòng: dự thảo NQ mới hiệu lực 01/01/2027, chưa ban hành, chưa có mức phí.

## TV1 F5 RESULT AUDIT — xác nhận lại 01/12/2026

- Bản review chỉ đọc tại `services/optimizer/runs/f5-result-audit-review-v1-2026-12-01/`: xác nhận BASE/GREEDY cùng152.556.800VND, CO₂e3000kg, sàlan7container20+4container40, ROAD5container20+9container40. Đối chứng đã lưu bỏ tác độngR7:151.915.200VND/3360kg; không chạy lại solver trong review này.
- Đính chính bổ sung:3060=3780−12×60 giả định sai rằng cả12container20 đủ điều kiện; chỉ7đủđiềukiện nên3360 đúng. Gross gốc232600kg dùng18,2/26,3t sai với inputđãduyệt18/26t; đúng230000kg, BASEJ1=90000/J2=140000. Road elapsed8hsynthetic, deadlinewindow11–77h; không xác nhận tải trục hoặc khảthi vận hành.
- `audit.py --check` trước PASS; review kiểm lại hashBASE9/9, packageaudit10/10, CSV/validatorR1–R7, GREEDYreconstruction và prechecks. Giữ `F5_BASE_RUN_VALIDATED_SYNTHETIC`, logistics_ready=false; các diễn giải trong báo cáoBASE cũ đã được thay bằng audit/addendum riêng. Không sửa BASE/nguồnTV2/MILP/stash, không commit/push; bảo toàn các thay đổi stress/F7/notebook có sẵn trên nhánh `test/optimizer-f5-base-audit`.

> Cập nhật 23/11/2026. Đọc cùng AGENTS.md; kiểm tra nhánh/status trước khi dùng lại kết quả.
> Người dùng phụ trách TV1 + TV2; thư mục chính đang ở nhánh TV2, công việc TV1 F5 mới nằm trong worktree riêng.
> Cập nhật TV1 mới: F5 offline được triển khai tại worktree riêng; xem mục cuối file để không nhầm với nhánh TV2 đang mở.

## Trạng thái Git và phạm vi

### TV2 CAPACITY v1 — 23/11/2026

- Đầu phiên Git ở `main` HEAD `7a0ab67f3d81a8f46edd7b475409f04aae431ef7`, khác memory. Đã chuyển lại `feat/tv2-logistics-data` HEAD `755a40ec7e21431a60ec57163033c6abbf2b64b0` bằng git switch, bảo toàn modified/untracked và stash `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218`. Không merge/reset/commit/push/stash operations.
- Tạo `data/research/capacity-v1-2026-11-23/`, code `data/capacity.py`,17tests `data/tests/test_capacity.py`. Đọc trực tiếp8CSV của ROUTING/PRICE/COST/SCHEDULE; input_schema_audit ghi schema/rowcount/hash. Bảo vệ364file, gồm toàn bộ bộ nghiên cứu cũ, baseline/F4/F5 và4file tracked đã sửa từ trước. Không sửa các bộ đã hoàn thành hoặc source approved flags.
- Thu5HTML gốc có robots/HTTP200/UTC truy cập thực ngày23/11. Tân Cảng19/04/2022: Tân Cảng011/012 đều96TEU và trọng tải2.500t, chỉ HISTORICAL_REFERENCE, chưa chứng thư hiện hành. Nam Dương website cập nhật năng lực08/2026:54/98 đều72TEU; riêng54 trọng tải toàn phần1.689,6t, không gán cho98; company_web/estimated/medium. ICD công bố25/02/2023 tiếp nhận128TEU là envelope bến lịch sử, không là sức chở tàu hoặc sốchỗ.
- Bằng chứng bàn giao30/05/2022 mô tả128→HICT vàHICT→QuếVõ; khảo sát12/07/2022 có Tân Cảng012 nhưng QuếVõ→128, không phải HICT. Chưa xác nhận tàu/chuyến hiện hành đúng chiều xuất QuếVõ→HICT hoặc inventory còn chỗ. Maersk schedule mở chỉ có iframe, không nhập snippet thành lịch. Actual_capacity giữ MISSING;4vessel references/8facts tách riêng. Không biến MSCtariff hoặc CMAfrequency thành chuyến/capacity.
- LOW/BASE/HIGH là sức chở khả dụng giả định tăng dần, không phải mùa/phân vị. Danh định tham chiếu96;operational72/84/96;booking36/24/12;hold12→available24/48/72TEU. Grossbudget synthetic1.200/1.600/2.000t, booking600/400/200 vàhold200→available400/1.000/1.600t. Gross gồm hàng+vỏ. DWT không tự thành cargobudget; các mức gross chỉ giả định stress thấp hơn mốc trọng tải lịch sử, chưa xác minh tải phụ/luồng/chứng thư.
- Hai chuyến SYN_J1/J2 do hai tàu giảSYN_BOAT_A/B cùng timestamp fixture SCHEDULE24/11/2026 10:00VN; không phải lịch thật, không sinh từ2chuyến/tuần. Gom theo case/scenario/voyage_id, không gộp theo tuần/ETD hoặc vay chỗ chuyến khác.20ft=1TEU,40ft=2TEU; kiểm tổng TEU vàgross từngchuyến, thêm vịtrí/per-boxlimit nếu có; hiện layout/stability/draft/certification MISSING/UNVERIFIED. Missingweightkhôngthành0, knownlowerbound đãvượt vẫnFAIL. Lotreconciliation chốngdoublecount/over-allocation.
- 21assumptions,6capacity_scenarios,18lô synthetic thuộc8KCN,20allocations,9cases×3mức×2trip=54checks;60time_links đọc nguyên SCHEDULE. 43aggregatepass(24empty)/8fail/3incomplete;30checks cóhàng=19pass/8fail/3incomplete. Combined10aggregate+timepass/8capacityfail/10timefail/2incomplete/24empty. Không là xácsuất. LOW25TEUthiếu1TEU;20TEU600t đủslot nhưngvượt200t;BASE60TEUtrênJ1vượt48dùJ2rỗng;split30mỗitripBASEđủ. HIGHLATE đủslot nhưnglỡchuyếntheoSCHEDULE; HIGHearlytrễdeadline cũ, khôngcoi tăngcapacity chữađượctime.
- Registry/catalog riêng652dòng theo21/7cột hiệncó; manifestSHA256/code/config/evidence; calculation_evidence,assumptions/capacity_checks/source_parameters/vessel_references/actual_capacity/time_links/report/validation/schema/gaps/search_log/verification/tests.log. `python data/capacity.py --check` táilập19artifacts byte-identical khôngnetwork,364protectedhashkhớp. Thựcchạy121/121data/testsPASS37,570s(gồm17mới);collection7/7PASS0,012s;Ruff/gitdiffPASS. WindowsPython3.13.5,chưa3.11/Linux/CI/F5. Mọilogistics_ready/f5_ready=false, actualcapacityMISSING. Còn thiếuvesselassignment/currentcertificates/operationalTEU&gross/bayplan/draft/season/bookings/holds/grossperbox/cutoffs; khôngphỏngvấn.

### TV2 SCHEDULE & TIME v1 — 23/11/2026

- Tạo `data/research/schedule-time-v1-2026-11-23/`, code `data/schedule_time.py`, 15 tests mới `data/tests/test_schedule_time.py`. Đọc AGENTS/memory/f5_collection_plan và bộ nghiên cứu cũ; input_schema_audit đối chiếu trực tiếp 6 CSV nodes/road prices/handling fees/barge tariffs/barge candidates/cost results. Bảo vệ 323 file cũ bằng SHA256; nhánh feat/tv2-logistics-data, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 và stashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 giữ nguyên.
- Bằng chứng: CMA campaign2026 quảng bá Quế Võ–Hải Phòng hai chuyến/tuần hai chiều, transit2ngày (bundled/unknown boundary; không cộng thêm vào giờ chạy/xếp/dỡ); chưa định danh HICT hay chuyến có ngày giờ. Nam Dương nêu chạy khoảng10h ngoài xếp dỡ, chỉ tham khảo hành lang/company medium. SNP21/09/2026 mô tả kết nối hậu phương. MSC tariff có HICT chỉ là phạm vi giá, không chứng minh chuyến hiện tại. Chưa xác nhận hoạt động đúng OD theo tuần hoặc ETD/ETA thực tế.
- HICT ePort thông báo mở nhận xuất không quá7ngày trước ETA tàu biển, hiệu lực20/02/2025 đang hiển thị; không phải CY closing/free storage, chưa rõ làm tròn ngày/booking nên không chuyển thành ETA−168h thực. Thông báo all-operation auto-gate01/12/2026 chưa có hiệu lực ngày23/11. Ships trực tiếp timeout; chỉ search extract giao diện, không truy vấn chuyến thật. Hướng dẫn HHIT PDF tải gốc/xem hình trang8 là booking ví dụ2025, khác HICT; loại khỏi lịch thực.
- Có8records nguồn,4tham số tham khảo,36duration assumptions synthetic; actual road_times16OD đều MISSING(run/queue/process), actual_schedule1OD QuếVõ→HICT còn trống ETD/ETA/cutoff/capacity. Không suy giờ từkm/tốc độ, không biến2tuần/chuyến thành lịch/ngày chờ. Source registry21cột riêng và local-calculation provenance, rawHTML/PDF hoặc JSONwebextract phân biệt; timestamps thực khi truy xuất, creationlocal không phải webaccess. Không sửa dữ liệu hoàn thành hoặc source approvalflags.
- Mô hình ROAD/MULTIMODAL tách factoryload,run,waitopen,queue,receipt/load/unload và buffer; nhận xongICD≤cutoff/close, xếp xong≤ETD, HICTprocessstart trongwindow vàCYcomplete+buffer≤deadline. Lỡchuyến đểtrống giờđến, không tự lấy chuyến sau. Mọi timestampUTC/display+7. SI/VGM/customs/capacity vàtruck_access chưa xác nhận; timepass không là khảthi vận hành.
- 288cases=8KCN×20/40×3LOW/BASE/HIGH×3fixture×2mode. Synthetic EARLY_STANDARD ready23/11 07:00, barge24/11 10:00, deadline25/11 12:00 giờVN: ROADphysical4,5/7/13h, planned4,5/8/15h(cả3đạt); MULTIphysical39/46/59h, planned39/47/61h(LOW/BASEđạt,HIGHtrễ). LATEready23/11 23:00 HIGHmultilỡchuyến; TIGHTdeadline23/11 18:00 ROADLOW/BASEđạt,MULTIđềutrễ. LatestreadykịpchuyếnLOW24/11 05:30,BASE24/11 03:30,HIGH23/11 21:00; HIGHvẫnkhôngđạtdeadlinechuẩn. Tham số giống8KCN/2sizes vìchưahiệuchỉnh, khônglàsốđo/xácsuất.
- Thực chạy104/104data testsPASS36,150s(gồm15mới);collection7/7PASS0,011s. --check13artifacts khớpbyte,323protectedhashkhớp;192synthetic timepass/96fail, khôngtỷlệvậnhành. Ruff/gitdiff kiểm cuối phiên; tests.log/verification/report/manifest đầy đủ. WindowsPython3.13.5, chưa3.11/Linux/CI/F5. Giữlogistics_ready=false/f5_ready=false vàactualUNDETERMINED. CònthiếulịchđúngOD/booking/ETA/cutoff/capacity, giờđo16tuyến/chờ/xửlý,theomùa vàquyềnxe. Khôngphỏngvấn,khôngbaseline/F4/F5/stash/commit/push.

### TV2 COST_MODEL v1 — 23/11/2026

- ĐọcAGENTS/memory và trực tiếp4JSONschema/12CSV củaROUTING/ROAD_PRICE/HANDLING_PRICE/BARGE_PRICE. Tạo `data/research/cost-model-v1-2026-11-23/`, code `data/cost_model.py`,12tests `data/tests/test_cost_model.py`. Có35assumptions synthetic;528cost_breakdown;48scenario_results(8KCN×20/40×3);624sensitivity one-at-a-time;16route_audit;14event_mapping; schemaaudit/registry/catalog/calculation_evidence/schema/validation/manifest/report/verification/testslog. KCN005 vẫn chỉII-C.301filecũbảovệkhớphash,32giáxeMISSINGgiữtrống vàMSCapproved_for_model=false khôngđổi.
- Côngthứcgrossmỗicont: C_D=T_D+A_D+C_common; C_M=T_I+A_M+C_common+U; G=T_D-T_I; K=A_M-A_D; Delta=C_M-C_D=K-G+U. XeT_D/T_I gồmVAT/phụphí/BOT/vỏrỗng theo boundarycầnchốt vàloạiphíterminalđãtínhriêng; khôngcógiátrịxe giả. CommonTHC/xếptàu/hạtầng/seal/chứngtừ/cướcbiển chưa cósố, chỉtriệttiêutheogiảđịnhngangnhau; phầnchênhthựctếcóthểđưavàoU. Tổngthực/actualdeltađểtrống, khôngcoichi phíthiếulà0. HòavốnkhiG=K+U; đa phươngthức thấp hơn khiG>K+U.
- LOW/BASE/HIGH làstresshypotheses:FX24k/26k/28kVND/USDsynthetic(khôngtỷgiángânhàng); VATgiảđịnhtrênphíchưaVAT8/8/10%, chọncộtHICT8/8/10. LOWgiảđịnhICDnhậnxe/ICDxếpsàlan/HICTdỡsàlanđềunằmtrongMSC; BASEchỉICDnhậnxetínhriêng; HIGHcả3riêng. Cácbundlechưađượcnguồnxácnhận. Giữgiánguồncáclifttrongbreakdown nhưngincremental0chỉvìgiảđịnhđãtrảtronggói, khôngphảigiádịchvụ0. KhôngcộnglạiTHC/xếptàuhoặcthuênguyênchuyếnF_j.
- GiánguồnconditionalMSC70/100USDnhânFX giảđịnh, khôngcộngVATlầnnữa/khôngbócthuếsuất. HICTgiáVATinclusivegiữđúnggrosschọncột; QV_YARD/QV_BARGE/HF2chưaVATápVATgiảđịnhchỉkhingoàigói. HICTfuelHF2chỉROADbãi-xe, khôngápbarge-yard. VATxe vàthuếtrongMSC giữchưarõ; modelgrosscashchứkhôngsaukhấutrừVAT. Sourcegiới hạnPDF/visual củaBARGE vàchiềutácnghiệpICDvẫn giữUNVERIFIED.
- NgưỡngGcrit(U0):20ftLOW330.000,BASE1.290.800,HIGH2.407.700VND/container;40ftLOW520.800,BASE1.930.400,HIGH3.566.700. Ví dụsyntheticG2triệu/U0:Delta20ft=-1.670.000/-709.200/+407.700;40ft=-1.479.200/-69.600/+1.566.700. Cả2phươngánđềucóthểrẻhơn. Hệsốgiốngnhautrong8KCNvìkhôngcócướcxeriêng, khôngnhânkmđểgiảlậpgiá. TấtcảactualoutcomeUNDETERMINED vàlogistics/f5_ready=false.
- Sensitivity624dòng: G0/0,5/1/1,5/2/3/4triệu;FX24k/26k/28k;U-0,5/0/+0,5triệu, tấtcảsynthetic. DeltađạohàmG=-1;FX=70/100USD;U=1. BASE40tạiG2triệuđổitừ-69.600thành+430.400nếuU+500k. CóbargefeeUSDmax=(G+A_D-H_external-U)/FX, khôngsuychartergiá. Source32MISSINGvàmọisourceflagsgiữnguyên.
- Road_audit giữraw/filteredrestrictions; khôngsuyđãxácnhậnxecontainer. RawKCN004/005→ICDcóaccess=no;PORTcómaxweight20vàmộtsốhgvconditional/maxheight; thiếuxe/giờ/quyềnđi. Lịch/luồng/capacity/booking/phíthu hộ/FXthực/thờigiancònthiếu. Khôngkếtluậnkhảthivậnhànhhoặcmặcđịnhsàlanluônrẻ.
- Registry/catalogmớiphiênbảnriêng:4883giảđịnh/kếtquảđánhsynthetic/derived vớiquoteevidencephéptínhlocalnêu rõ khôngbáogiá; linksource_id/fee_id/registryfile gốc. `creation.json` làkhởitạomodel; `calculation_context.json` ghiUTCbắtđầubuildlocalthực vàfreezeđểtáilập, khônggiảthờigiantruycậpweb. Khôngsửamainregistry/hashlịchsử.
- Thựcchạy89/89data/testsPASS51,462s(gồm12COST);sauchốtnốiconfigfueltier làmrõreport chạy12/12PASS2,123s;collection7/7PASS0,011s. Cost--check12artifacts;pipeline--check17tạo0file;barge--check10/road--check9/handling--check10PASS(phạmvinguồntrướcđó);Ruffcheck/format2file+gitdiff--checkPASS. WindowsPython3.13.5,chưa3.11/Linux/CI/integration. HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 vàstashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218giữnguyên. KhôngđụngF4/F5/baseline/bộnguồn/stash,khôngcommit/push/phỏngvấn.

### TV2 BARGE_PRICE v1 — 23/11/2026

- Đọc AGENTS/memory/f5_collection_plan, kiểm đúng nhánhTV2 và snapshot272file cũ. Tạo `data/research/barge-price-v1-2026-11-23/` với facts/tariffs/scenario_candidates, registry/catalog4tham số cùngschemaTV2, sources/cost_boundaries/9gaps, search_log/report/validation/manifest/protected_inputs/verification vàlogtests. Code `data/barge_price.py`,12tests mới `data/tests/test_barge_price.py`; không sửa các bộ cũ.
- PDFMSC người dùng dẫn export-barge-fee---05, trang4 §4–5:20DV70USD,40DV/HC100USD, inclusiveofTAX, hiệu lực01/05–30/06/2026; tại23/11 chỉHISTORICAL_REFERENCE. Mở được quaURLcùngpath cóqueryhash/rev từkếtquảtìm, không lấyfile05hết hạn làmgiá hiện hành.
- Truy từMSC ViệtNam mụcICDsandbargefees/Exportbargefees ra **filetên08/2026** vớirev a7c696c6ea27420095d3990e00afe6cc/hashF8F404DA3A7712C53BD99FA034ECB167; trang4 §4–5 cùng70/100USD nhưngghi01/05–31/12/2026. Hai dòng WITHIN_PUBLISHED_VALIDITY tại23/11, DOCUMENT_TEXT_CONFIRMED_APPLICABILITY_PENDING; tênfilekhôngđượcgánthànhngàypháthành. Nguồn nêu chiều xuất ICDs→POLHAIPHONG(NDV/HICT/HTIT/HHIT),ICDQueVo,drycontainer,laden-drop-off; đủphạmvi văn bản xuấtQuếVõ→HICT, khôngchứngminh lịchchạy/ETA/capacity/booking hiện tại hoặc tọa độ bếnVERIFIED.
- HaiứngviênUSD/container trong scenario_candidates, approved_for_model=false/auto_include=false, giữVND/tỷgiá/VATpercent/giáthườngF_jtrống. InclusiveTAXkhôngnêuthuếsuất. Không chia40ftthànhUSD/TEU hoặcnhâncapacityđoánđểtạocharter; giápercontainercarrierkhácmôhìnhthuênguyênchuyến.
- Đã mởExportLocalChargesMSC cóTHC riêng, nhưngkhôngtríchsốTHCvàocướcsàlan/khôngtựcộng. Phạmvi nânghạICD/HICT,THC,chặngrỗng,phíhạtầngđãgồmhaychưagiữUNVERIFIED; cầnmappingpayer/sựkiệnđểtránhtínhtrùng. BrochureCMA2026cóICDQuếVõ/HảiPhòng nhưngkhônggiáđúngHICT; khônglấyquảngbáfrequency/transitthànhlịchhiệnchạy. ChưathấybiểuchínhthứckhácmớihơnđủthaybảnMSCđangliênkếttronglượttìm.
- **Giớihạnbằngchứng:** localHTTPMSCrobots/PDFtrả403; CMArobotsallow nhưngPDF403. CôngcụwebđọcđượcnộidungPDFMSC/CMA,trảvănbảntheotrang; lưu7payloadJSONthànhcôngcóURL/UTCđothậtsauresponse vàhashJSON, khônggiảlàrawPDF. RawPDFSHA=null/blank; queryhashURLkhôngphảiSHA256đãkiểm. Cácscreenshotchỉtrảmarker,khôngcóbitmapđểreview, visual/layoutQAchưahoàntất. Giữraw_pdf_hash_verified=false/visual_review_completed=false, validationPASS_WITH_LIMITATIONS,khôngbáođãxácminhbytePDF. Mộtpayloadlocalchargewebthấtbạiđượclưulỗi,khôngaccessed_at; bảnthànhcôngriêng.
- Thựcchạy77/77data/testsPASS28,999s(gồm12testsBARGE),collection7/7PASS0,010s; barge--check10artifacts,road--check9,handling--check10,pipeline--check17tạo0file; Ruffcheck/format3filevàgitdiff--checkPASS.272filecũkhớphash. HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0,stashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218giữnguyên; khôngbaseline/routing/ROAD/HANDLING/F4/F5/stash/commit/push. WindowsPython3.13.5,chưa3.11/Linux/CI.
- Khảnăngkịchbản:70/100USDlàmtham sốnguồnMSCtrongwindowđượccôngbốvớigiảđịnhdịchvụrõràng; chưatựduyệtmodel/F5VND. CầnFXcónguồn/ngày/chínhsách,bookingpublicscope,bundlepayer/THC/lifts/empty,tài liệucharternếudùngF_j,lịch/capacity/đườngthủythực vàrawPDF/visualQA. Hếtnăm2026phảiphânloạilịchsửnếukhôngcótàiliệumới. Khôngphụthuộcphỏngvấn,khôngliênhệDN, khôngtựlấpdữliệu.

### TV2 ROAD_PRICE v1 — 23/11/2026

- Đọc AGENTS/memory/f5_collection_plan; dùng đúng8 KCN và2gate từ identity-routing-v1-2026-11-22,32 ô OD×20/40 khô có hàng chiều xuất. Tạo `data/research/road-price-v1-2026-11-23/` với prices/reference_prices, registry/catalog riêng cùng schema cột TV2, sources/observations/acquisition, rawHTML/robots,32 gaps, search_log/report/questions_for_carrier/schema/manifest/verification và log tests. Code mới `data/road_price.py`,12 tests `data/tests/test_road_price.py`; không sửa code/dataset HANDLING_PRICE.
- Kết quả0giá đủ điều kiện đúngOD,32/32MISSING. Thu24 bản ghi tham khảo (22cước chính+2phụ phí),34 tham số số có quote/token/URL/UTC/rawfile/hash,7trang từ6domain; có4nhà cung cấp có số. Main registry/catalog giữ nguyên byte vì là input baseline đã hash, bộ mới chưa tích hợp production.
- TTL Cargo Max snapshot có metadata13/11/2026: nhãn Quế Võ1/2/3 giá20DC4.674.000 và40DC/HC4.981.500 VND/container; Tiên Sơn/Yên Phong1/2/Đại Đồng/Hạp Lĩnh4.797.000/5.166.000. Bảng chung “cảng Hải Phòng”, VAT/BOT/bao gồm/hiệu lực và chiều xuất TC-HICT chưa xác nhận. Trang thứ2 cùng TTL mô tả2chiều/Lạch Huyện và lặp giá, không tính thêm quote/nhà cung cấp độc lập. KCN005II-C và nhãn Đại Đồng/Hạp Lĩnh giữ scope/aliasUNVERIFIED. Một cache web trangTTLchuyên tuyến hiển thị ngày2024; snapshot rawmetadata2026 được lưu/đối chiếu, không coi metadata là hiệu lực thương mại.
- VTM bài20/07/2026:20khô2,3–3,2triệu,40khô3,2–4,5triệuVND, tham khảo vùng, chưaVAT/nânghạ; bảng không nói rõ mẫu số nên giữ VND/UNVERIFIED_BASIS. ANT bài30/07/2025: BắcNinh20=3,9–4,5triệu,40=4,3–4,8triệuVND/container; phụthu LạchHuyện200–300nghìn/chuyến, chờquá8h1triệu/ca, loại trừVAT/nânghạ/phíđườngcấm/bồi dưỡng; BOTchưa rõ, hiệu lực2026chưa xác nhận. Giữ năm2025, đổi đơn vị triệuVND bằngDecimal, không tạo midpoint hoặc ghép cước khác hãng.
- HL Shipping bài metadata25/09/2026 có mục bài toán mô phỏng50cont40ft: đi thẳng4,5–4,8triệu/chuyến xe đãgồmBOT, kéo ngắn raICDkhoảng1,2triệu/cont. Giữ ILLUSTRATIVE_CASE_NOT_QUOTATION/confidencelow, không dùng cho KCN cụ thể hoặc suy20ft. Vinalogs chỉđầu mối dịch vụ chưaquote; HoaTiêu tự ghi chi phíxe giả định, loại simulator khỏi giá. Không tính giá từkm hoặc cước sàlan/all-in thành cướcxe.
- UTC truy cập thật22/11/2026T18:08:58Z–18:09:23Z (ngày23/11ởVN) trongacquisition; không tạo accessed_at cho32giá thiếu hoặc gán ngày đăng thànhhiệu lực. Tất cảgiáthamkhảo auto_include=false,pricesMISSINGtrống, F5/logistics_ready=false. Đã soạn chínhxác thôngtin cần hỏi từngOD/cỡ vàVAT/phíđườngbộ/vỏrỗng/phíterminal/hiệu lực/tải/lịchxe, **chưa gửi hoặc liên hệ doanhnghiệp**, tuân thủ chínhsách nguồn côngkhai.
- Thựcchạy65/65data/testsPASS26,435s (gồm12ROAD_PRICE),collection7/7PASS0,009s; road_price--check9artifactsPASS; handling_price--check10artifactsPASS; pipeline--check17outputs tạo0filePASS; Ruffcheck/format3file vàgitdiff--checkPASS.239file bảo vệ khớphash, bao gồm142input cũ vàtoànbộroutingv1/HANDLING_PRICE. Không tính lại/sửa tuyến/F4/F5/hashlịch sử/stash; HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0 vàstashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 khôngđổi, khôngcommit/push. Windows/Python3.13.5; chưakiểm3.11/Linux/CI.
- Bước cần để dùng F5: nguồn báo giá/biểugiá xácnhận đúng điểmđầu nghiêncứu→TC-HICT/ICDgate, chiều xuất khôcóhàng20/40, đơnvị/hiệulực2026/thuế suất/điều kiện tải, lịchxe vàphạmvi all-in/chi phí thu hộ/lấytrảrỗng. Routing/quyềnxe và cácblockerF5 khác vẫn chưađược tácvụ giá này giải quyết. ValidationPASS_WITH_MISSING_DATA khôngđồngnghĩa giáđãdùngđược.

### TV2 HANDLING_PRICE v1 — hoàn tất lượt thu nguồn và kiểm tra ngày 23/11/2026

- Mốc đánh giá giá 22/11/2026; nguồn tải ngày 22/11/2026 có accessed_at UTC thật trong acquisition.json. Bộ mới `data/research/handling-price-v1-2026-11-22/`: 9 tài liệu chính, 48 dòng giá, registry/catalog riêng 74 dòng cùng schema TV2, 8 bậc phụ thu, 12 mapping sự kiện và 13 gaps. Có PDF/HTML/ảnh nguồn gốc, facts chép bảng có trang/dòng/cột, report/search_log/verification, SHA256 manifest và validation. Code `data/handling_price.py`, 12 tests mới `data/tests/test_handling_price.py`; thu URL có kiểm robots bằng fetch_sources.py, không bypass hoặc tạo giá/UTC giả.
- Quế Võ: 21/KD-CNMB hiệu lực01/02/2024, sà lan–bãi/xe có hàng20/40 là470.000/690.000 VND/container chưaVAT. Phụ lục1548/QĐ-TCg ký16/04/2025 nhưng hiệu lực ghi15/04/2025: bãi–xe760.000/1.120.000, xe–xe490.000/890.000 chưaVAT. Nhãn nguồn chưa xác nhận rõ chiều xếp xuất lên sà lan/nhận xe vào bãi, giữ UNVERIFIED_DIRECTION. Lưu bãi có hàng15.000/25.000, miễn5ngày hàng khô xuất; header chưa rõ /ngày nên không tự gán kỳ tính.
- TC-HICT:128/QĐ-HICT26/01/2026 hiệu lực01/02/2026. Sà lan/tàu↔bãi20/40 là461.160/677.160 đãVAT8%, hoặc469.700/689.700 đãVAT10%; bãi↔xe1.242.000/1.728.000 đãVAT8%, hoặc1.265.000/1.760.000 đãVAT10%. Giữ cả hai cột, không chọn thuế suất hóa đơn. Thu thêm các ô lưu bãi/cân/chuyển bãi có điều kiện; không cộng mặc định.
- 532/QĐ-HICT09/04/2026 hiệu lực13/04/2026: phụ thu nhiên liệu chỉ bãi–xe, chưaVAT. Bảng Petrolimex từ15:00 ngày19/11/2026 cho DO0,05S-II vùng1 là26.340 VND/lít, chọn bậc tham chiếu100.000/140.000 chưaVAT; chưa xác nhận bảng HICT09:00/ngày dịch vụ và VAT hóa đơn. Không gán phụ thu này cho sà lan–bãi.
- Phí hạ tầng tách riêng:250.000/500.000 là mức lịch sử được Báo Chính phủ2017 dẫn, article/estimated/medium, UNVERIFIED cho số phải nộp hiện tại. Bài Chính phủ2022 nêu giảm50% theo NQ21/2022 nhưng không tự xuất mức đã giảm/khẳng định đủ điều kiện. Đã tải NQ52/NQ-HĐND26/10/2025 về tiếp tục áp dụng văn bản cũ, và Công báo số28 có NQ01/2026 chỉ cho mặt hàng lỏng xăng/dầu/khí; không suy miễn container khô. Bản gốc NQ148/NQ24 và toàn văn NQ21 còn thiếu; VBPL DNS/web lỗi, cdn Hải Phòng robots403 nên dừng nguồn đó.
- Mọi giá auto_include=false, payer/all_in_inclusion=UNVERIFIED, logistics_ready=false, bộ PARTIAL_UNVERIFIED. Không đưa vào F4/F5 hoặc tổng chi phí lô. Còn cần phạm vi chiều xuất và luồng ICD, bên trả và thành phần giá trọn gói công khai, thuế suất/bảng phụ thu thực áp dụng, toàn văn phí hạ tầng/điều kiện giảm, free time/kỳ thu lưu bãi và tác nghiệp thực phát sinh. Không hỏi doanh nghiệp/xin báo giá riêng.
- Thực chạy: toàn bộ data/tests53/53PASS30,243s (gồm12tests mới); sau format và bổ sung metadata quote chạy lại12/12PASS1,256s; collection7/7PASS; handling --check10artifacts; pipeline --check17outputs tạo0file; Ruff check/format3file và git diff --checkPASS. 3ô số đối chiếu HTML,71ô scan/ảnh đọc thủ công; chưa kiểm bản chép độc lập, không báo PASS C11 tự động trên byte scan hoặc Gate tổng thể. Python3.13.5/Windows, chưa kiểm3.11/Linux/CI.
- Nhánh TV2 feat/tv2-logistics-data, HEAD755a40ec7e21431a60ec57163033c6abbf2b64b0. Có phát hiện thao tác ngoài lượt chuyển main/pull; đã git switch trở lại TV2 giữ sửa đổi chưa commit. 142 protected inputs và44output hashes routingv1 khớp; không tính lại/sửa routing, baseline, hash cũ, F4/F5. Main registry/catalog giữ nguyên vì là input đã hash; registry phí staging riêng, chưa nhập production. Stashd8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 không đổi, không commit/push.

### TV2 phiên bản tọa độ và routing nghiên cứu ngày 22/11/2026

- Người dùng giao chốt KCN007 21.101399/105.988489 và KCN008 21.130999/106.098371, tổng hợp 12 điểm, duyệt dùng nghiên cứu và tính lại 16 tuyến bằng graph cũ trong phiên bản mới. Đã thêm hai hồ sơ IDENTITY kcn007/kcn008; ghi quyết định trong AGENTS.md. Không nâng VERIFIED hoặc logistics_ready.
- Bộ mới: `data/research/identity-routing-v1-2026-11-22/`, có selection/approval/schema, nodes.csv (12 RESEARCH_APPROVED + PENDING/false), snaps và endpoint_comparison, routes.csv (16 shortest graph gốc), routes_exclude_explicit_no_private.csv (16 đối chiếu), restrictions, graph tag inventory, 32 evidence JSON, registry/catalog riêng 130 dòng, manifest/hash, report/README/verification và log 41 tests. KCN005 chỉ II-C, hai bến không tham gia endpoint đường bộ. Không nhập dữ liệu vào baseline hoặc F4/F5.
- Code mới `data/road_routing/research_routes.py` đọc GraphML streaming, giữ hướng/parallel key/OSM ID/length/tag; snap nearest theo EPSG:32648 (QC kế thừa 500 m), không cộng đường nối hoặc snap sang điểm khác để né cấm. Dijkstra tự triển khai được kiểm đối chiếu NetworkX bằng graph test nội bộ; độ dài bộ nghiên cứu đều từ graph thật, không có fallback đường thẳng.
- Graph gốc 612279 node / 1424005 cạnh, SHA 63115a4f…2787c16 khớp lịch sử. Tọa độ cũ tính lại 16/16 baseline khớp. Tọa độ mới SUCCESS 16/16, 13 đổi khoảng cách; ba tuyến KCN004/007/008 → PORT không đổi vì PORT_GATE mới vẫn snap cùng node gốc. ICD_GATE đổi snap nên mọi tuyến ICD đổi. KCN006 → PORT tăng 0,271275884 km; các tuyến thay đổi khác giảm.
- Raw KCN004/KCN005 → ICD có 13 cạnh access=no mỗi tuyến, gắn KNOWN_PROHIBITION; loại bất kỳ access/vehicle/motor_vehicle/hgv=no/private (kể cả list) cho đủ 16 tuyến đối chiếu, hai tuyến ICD tương ứng 30,427903141 và 34,717318116 km. Không coi filter là xác nhận quyền đi. Cả 8 PORT có maxweight=20; KCN004/005/006/008 có hgv:conditional=no @ (weight>=15), KCN004/005 có maxheight=4.75. Width/est_width và mọi tag hạn chế được lưu cũng có inventory; thiếu thông số xe/giờ/turn relations và một số tag không được GraphML lưu, nên tất cả vẫn chưa duyệt vận hành.
- Kiểm chứng thật: toàn bộ data/tests 41/41 PASS, không skip (24,363 s), gồm 9 test mới; collection offline 7/7 PASS; pipeline --check 17 outputs, tạo 0 file; Ruff check/format hai file mới PASS; audit F5 readiness --check và git diff --check PASS. Full `research_routes.py --check` đọc lại graph và tính lại toàn bộ, byte-verify 45 artifacts PASS. Xem verification.md và data-tests.txt trong bộ mới; chưa kiểm Python 3.11/Linux/CI.
- protected_inputs.json ghi đúng 142 hash file đọc được đầu tác vụ (lần liệt kê cache pytest có lỗi quyền nên cache không tính); graph/baseline/ứng dụng/optimizer/hồ sơ cũ giữ nguyên byte, kiểm trước/sau mỗi fullrun. HEAD vẫn 755a40ec7e21431a60ec57163033c6abbf2b64b0, stash ref d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 không đổi. Không sửa expected hash cũ/F4/F5/stash hoặc commit/push. Drift processed manifest lịch sử giữ nguyên và ghi false trong manifest mới, không đánh xanh toàn bộ provenance cũ.
- Registry mới: 24 tọa độ còn thiếu UTC truy cập, 22 dòng còn thiếu URL (11 điểm); phê duyệt nghiên cứu không sửa thiếu nguồn. 106 số dẫn xuất có repo URI, quote/evidence và UTC đọc graph cục bộ thật được freeze cho tái lập, không phải web access. Dữ liệu còn thiếu: xác minh điểm/cổng/bến/đường nối, ranh giới II-C, xe/tải trục/kích thước/giờ/quyền giao nhận, hạn chế rẽ và quy định hiện hành; duration/cước/lịch/capacity/thủy vẫn chưa được cung cấp bởi tác vụ này.

### TV2 chốt điểm nghiên cứu KCN006 ngày 22/11/2026

- Thêm `data/validation/identity/kcn006-2026-11-22.md`, registry hai dòng `-source_registry.csv`, ghi quyết định trong AGENTS.md. KCN Tiên Sơn chọn 21.119255, 105.999263 làm REFERENCE_ACCESS_POINT, gần đường lớn để nghiên cứu định tuyến theo người dùng; Google Maps, ngày lựa chọn 22/11/2026. Không tự gán Satellite/Street View, tháng ảnh hoặc tên đường.
- SELECTED_FOR_RESEARCH; giữ PENDING/logistics_ready=false, không xác nhận quyền lưu thông xe container. Dùng param MANUAL.KCN006.latitude/longitude, derived/estimated/low; URL/accessed_at/published_at/effective_at trống vì chưa có căn cứ.
- Validation thực chạy hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ/lựa chọn đạt; C thiếu URL/accessed_at ở 2 dòng, D cảnh báo chưa kiểm độc lập. Baseline ba view giữ 21.124155, 105.997971 và nhãn cũ; 16 tuyến không đổi. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 123 file bảo vệ giữ nguyên byte trước/sau, không GraphML. Không sửa baseline/routing/hash/F4/F5/stash hoặc commit/push; không chạy lại unit tests.

### TV2 chốt KCN005 chỉ phân khu Yên Phong II C ngày 22/11/2026

- Thêm hồ sơ `data/validation/identity/kcn005-2026-11-22.md`, registry hai dòng `-source_registry.csv`, ghi quyết định trong AGENTS.md. Điểm 21.209353, 105.963097 dành riêng KCN Yên Phong II – phân khu C (Viglacera), gần kết nối ĐT295 theo người dùng; nguồn Google Maps Satellite, ngày lựa chọn 22/11/2026. Không xác minh độc lập tọa độ/đường/ranh giới.
- REFERENCE_ACCESS_POINT/SELECTED_FOR_RESEARCH; spatial_scope=YEN_PHONG_II_C_ONLY, represents_all_yen_phong_ii=false lưu cả hồ sơ và note hai dòng. Giữ PENDING/logistics_ready=false. Không đổi tên/ID/phạm vi danh mục gốc hoặc áp dụng tham số tổng Yên Phong II cho II-C. Dùng MANUAL.KCN005.latitude/longitude, derived/estimated/low; URL/accessed_at/published_at/effective_at trống.
- Đối chiếu quote SRC_KCN005_investor_3 với snapshot cũ thấy Viglacera (Phân khu C); chỉ dùng bối cảnh phân khu, không lấy làm nguồn tọa độ mới. Validation hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ và scope II-C đạt; C thiếu URL/accessed_at ở 2 dòng, D còn thiếu kiểm độc lập. Baseline ba view giữ 21.212661, 105.958254, nhãn/tên cũ; 16 tuyến không đổi.
- Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 121 file bảo vệ giữ nguyên byte trước/sau, không GraphML. Không sửa routing/hash/F4/F5/stash hoặc commit/push; không chạy lại unit tests.

### TV2 giữ điểm nghiên cứu KCN004 ngày 22/11/2026

- Thêm hồ sơ `data/validation/identity/kcn004-2026-11-22.md`, ghi quyết định trong AGENTS.md. Giữ 21.202861, 106.000222 làm REFERENCE_ACCESS_POINT/SELECTED_FOR_RESEARCH, lý do chưa xác định cổng chung nên dùng điểm hiện có. PENDING/logistics_ready=false; không khẳng định cổng chính thức hoặc tuyến phù hợp xe container.
- Không tạo registry đề xuất trùng vì tọa độ không đổi và người dùng chỉ giao ghi quyết định; đối chiếu hai dòng MANUAL_KCN004_latitude/longitude hiện có. Vai trò collection ROAD_ACCESS_REFERENCE giữ nguyên, hồ sơ lưu nhãn nghiên cứu mới; không sửa enum baseline. Không có nguồn mới hoặc URL/accessed_at, không tự gán provider hoặc timestamp.
- Validation thực chạy hồ sơ/tọa độ/vai trò/cờ lựa chọn, registry param/unit/quote/số đạt; C hiện trạng vẫn thiếu URL/accessed_at trên 2 dòng, D chưa đủ xác minh cổng/quyền xe. Baseline ba view và 16 tuyến giữ nguyên; pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 120 file bảo vệ giữ nguyên byte, không GraphML. Không sửa baseline/routing/hash/F4/F5/stash, không commit/push hoặc chạy lại unit tests.

### TV2 chốt điểm nghiên cứu KCN003 ngày 22/11/2026

- Thêm `data/validation/identity/kcn003-2026-11-22.md` và registry hai dòng `-source_registry.csv`, ghi quyết định trong AGENTS.md. KCN Quế Võ III chọn 21.138441, 106.178677 làm REFERENCE_ACCESS_POINT; người dùng khai báo Street View 05/2025 thấy biển hiệu/chốt bảo vệ/lối vào đường Võ Nguyên Giáp, ngày lựa chọn 22/11/2026. Không xác minh độc lập tháng ảnh/nội dung/đường/quyền tiếp cận.
- SELECTED_FOR_RESEARCH theo người dùng, giữ PENDING/logistics_ready=false. Dùng param MANUAL.KCN003.latitude/longitude, derived/estimated/low; URL/accessed_at/published_at/effective_at trống; không chuyển tháng ảnh thành timestamp, không cần ảnh hoặc đổi schema baseline.
- Validation thực chạy hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ/lựa chọn/tháng ảnh khai báo đạt; C thiếu URL/accessed_at trên 2 dòng, D cảnh báo chưa kiểm độc lập. Baseline giữ 21.138581, 106.178801 và nhãn cũ theo từng view, 16 tuyến không đổi. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 118 file bảo vệ giữ nguyên byte trước/sau, không GraphML. Không sửa baseline/hash/F4/F5/stash, không commit/push hoặc chạy lại unit tests.

### TV2 chốt điểm nghiên cứu KCN002 ngày 22/11/2026

- Thêm `data/validation/identity/kcn002-2026-11-22.md` và registry đề xuất hai dòng `-source_registry.csv`, ghi quyết định trong AGENTS.md. KCN Quế Võ II chọn 21.124054, 106.222169 làm REFERENCE_ACCESS_POINT ở lối vào đường Võ Văn Kiệt nối QL18; thông tin Google Maps Satellite do người dùng cung cấp, ngày lựa chọn 22/11/2026.
- SELECTED_FOR_RESEARCH, selected_by=TV1/TV2 theo chỉ dẫn người dùng; giữ PENDING/logistics_ready=false, không xác nhận cổng chính thức. Dùng param MANUAL.KCN002.latitude/longitude, derived/estimated/low; không đổi enum baseline. URL/accessed_at và ngày công bố/hiệu lực trống vì chưa có căn cứ, không yêu cầu ảnh.
- Validation hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ/cờ lựa chọn đạt; C thiếu URL/accessed_at trên 2 dòng, D cảnh báo chưa kiểm độc lập. Baseline ba view giữ 21.124021, 106.223056 và nhãn cũ; 16 tuyến không đổi. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 116 file bảo vệ giữ nguyên byte trước/sau, không GraphML. Không sửa baseline/hash/F4/F5/stash, không commit/push hoặc chạy lại unit tests.

### TV1 TV2 chốt điểm nghiên cứu KCN001 ngày 22/11/2026

- Người dùng chốt KCN Quế Võ I tại 21.154216, 106.130375 là REFERENCE_ACCESS_POINT, lý do gần kết nối nội bộ ra QL18; Google Maps Satellite do người dùng chọn ngày 22/11/2026. Đã ghi quyết định trong AGENTS.md và thêm hồ sơ `data/validation/identity/kcn001-2026-11-22.md` cùng registry đề xuất hai dòng `-source_registry.csv`.
- selection_status=SELECTED_FOR_RESEARCH, selected_by=TV1/TV2; giữ PENDING/logistics_ready=false, không phải cổng chính thức đã xác minh. Dùng param_id MANUAL.KCN001.latitude/longitude có sẵn, derived/estimated/low; vai trò/lý do/lựa chọn lưu note, không sửa enum schema baseline. source_url/accessed_at trống vì chưa có URL và bằng chứng truy cập; không gán ngày lựa chọn thành timestamp/effective_at.
- Baseline ba view giữ 21.153635, 106.114523 và 16 tuyến không đổi; chưa tính tuyến cho tọa độ mới. Nhãn baseline khác nhau theo view: manual_coordinates PENDING_COORDINATE_VERIFICATION, locations PARTIALLY_VERIFIED (danh mục, logistics_ready=false), nodes_candidates PENDING. Validation đầu dùng PENDING chung bị assertion; sau đối chiếu schema, kiểm tra lại nhãn từng view đạt, không đổi dữ liệu.
- Validation thực chạy hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ và các cờ lựa chọn đạt; C vẫn thiếu URL/accessed_at trên 2 dòng, không nâng VERIFIED/Gate. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt; AGENTS dưới 200 dòng. 114 file bảo vệ gồm raw và các nhóm baseline/code/hồ sơ cũ giữ nguyên byte trước/sau, không GraphML. Không sửa dữ liệu gốc/routing/hash/F4/F5/stash, không commit/push hoặc chạy lại unit tests.

### TV2 IDENTITY đề xuất PORT001_BERTH ngày 22/11/2026

- Thêm `data/validation/identity/port001-berth-2026-11-22.md` và registry staging cùng tên `-source_registry.csv`: hai dòng tọa độ mới 20.790485, 106.912229 (derived/estimated/low) và một dòng bối cảnh trang sơ đồ với param_id GEO.TER001.barge_evidence hiện có (company_web/estimated/medium). Baseline giữ 20.797835, 106.908274; PENDING/logistics_ready=false.
- Người dùng chỉ dẫn trang https://hict.net.vn/dich-vu/Pages/vi-tri-va-so-do-cang.aspx và mô tả bến 150 m cạnh bến container chính, kiểm tra ngày 22/11/2026. Web đọc được tiêu đề trang, đo UTC trước/sau 11:56:40Z–11:56:43Z; accessed_at dòng bối cảnh là 2026-11-22T11:56:43Z, thời điểm nhận nội dung tool (tool báo crawl từ tuần trước, không giả là live HTTP). Link SVG thực lấy từ trang https://hict.net.vn/PublishingImages/eoffice/hict-map-vn.svg trả Unsupported content-type; mốc đồng hồ sau lần thử 11:57:00Z không gán accessed_at thành công.
- Không xác minh được sơ đồ/150 m/tọa độ từ nội dung mới. Mô tả chiều dài giữ user-reported; không tuyên bố tọa độ chính thức. Hai dòng tọa độ không lấy URL/accessed_at của trang bối cảnh thay nguồn Maps; giữ trống vì chưa có URL Maps riêng. Không yêu cầu ảnh hoặc tự tạo bằng chứng.
- Validation thực chạy: ba dòng cấu trúc/khóa/param/unit/quote/khung tọa độ đạt; dòng bối cảnh có URL/UTC thực, C hai dòng tọa độ vẫn thiếu URL/accessed_at. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt. 110 file bảo vệ giữ nguyên byte trước/sau, không gồm GraphML. Giữ baseline/16 tuyến/hash/F4/F5/stash, không commit/push, không chạy lại unit tests. Còn thiếu nguồn Maps, đối chiếu đúng bến/sơ đồ, căn cứ điều kiện tiếp nhận hiện hành và reviewer duyệt.

### TV2 IDENTITY đề xuất PORT001_GATE ngày 22/11/2026

- Thêm `data/validation/identity/port001-gate-2026-11-22.md` và registry đề xuất cùng tên `-source_registry.csv`, hai dòng latitude/longitude theo header chính và param_id GEO hiện có. Tọa độ mới do người dùng cung cấp: 20.796887, 106.903123; baseline vẫn 20.797024, 106.903801. Không nhập proposal vào registry chính hoặc processed.
- Người dùng khai báo Google Maps Satellite + Street View 10/2024, kiểm tra ngày 22/11/2026; chưa cung cấp URL hoặc bằng chứng truy cập, giữ source_url/accessed_at trống. Không gán mốc Street View cho Satellite, không tạo quan sát chi tiết chưa được cung cấp, không yêu cầu ảnh. Giữ PENDING/logistics_ready=false; còn thiếu URL/truy cập thành công UTC, đối chiếu cổng, căn cứ chính thức quyền xe container và reviewer.
- Validation thực chạy: hai dòng cấu trúc/khóa/param/unit/quote/số/khung tọa độ đạt; C thiếu URL/accessed_at ở 2 dòng, D cảnh báo chưa kiểm độc lập. Baseline/PENDING và 16 tuyến giữ nguyên. Pipeline --check đạt 17 outputs, tạo 0 file; git diff --check đạt. 108 file bảo vệ trước/sau giữ nguyên byte (không GraphML), gồm code optimizer hai checkout và hồ sơ IDENTITY có trước. Không sửa baseline/16 tuyến/hash/F4/F5/stash, không commit/push, không chạy lại unit tests.

### TV2 IDENTITY ghi nhận ICD001_BERTH ngày 22/11/2026

- Chỉ ghi nhận bến theo yêu cầu: tọa độ ứng viên 21.116497, 106.258879 trùng baseline; người dùng khai báo Google Maps Satellite kiểm ngày 22/11/2026, thấy bãi container sát sông/cầu bến/phương tiện thủy neo đậu/thiết bị xếp dỡ. Không xác minh độc lập từ nội dung Google.
- Thêm `data/validation/identity/icd001-berth-2026-11-22.md` và sidecar `icd001-berth-2026-11-22-source_registry.csv` hai dòng đúng schema registry, param_id GEO hiện có, derived/estimated/low; PENDING/logistics_ready=false. Không dùng URL/mốc ảnh của cổng cho bến; không đồng nhất với BERTH001 lịch sử.
- Chưa có URL trong hồ sơ hiện có; truy vấn web chính xác hai tọa độ không có kết quả. source_url/accessed_at để trống; không tự tạo URL/timestamp, không cần ảnh. Còn thiếu URL thật/truy cập thành công UTC, đối chiếu đúng cầu bến và độ mới nguồn, căn cứ chính thức nhận diện/khai thác/tiếp nhận sà lan container và reviewer duyệt.
- Validation thực chạy hai dòng: cấu trúc/khóa/param/unit/quote/số/khung tọa độ đạt; C thiếu URL/accessed_at trên 2 dòng, D cảnh báo chưa có nguồn độc lập. Pipeline --check đạt 17 outputs, tạo 0 file; audit F5 --check và git diff --check đạt. 106 file bảo vệ trước/sau byte giữ nguyên, gồm code optimizer hai checkout và hồ sơ cổng (không GraphML). Không sửa baseline/routing/hash/F4/F5/stash, không commit/push, không chạy lại unit tests.

### TV2 IDENTITY bổ sung URL ICD001_GATE ngày 22/11/2026

- Người dùng bổ sung Maps `https://www.google.com/maps/@21.118366,106.257466,19z` và Street View `https://www.google.com/maps/@?api=1&map_action=pano&pano=givHkv0ipTDsN9pO55wqVg`; chỉ giao xử lý ICD001_GATE. Đã điền Maps vào source_url cả hai dòng registry proposal; giữ Street View trong note và hồ sơ Markdown, không sửa registry chính.
- Đã mở hai URL bằng web tool trong khoảng UTC thực đo trước/sau tool call 2026-11-22T11:16:12Z–11:16:14Z: cả hai Internal Error / not accessible via this tool. Dự phòng kiểm robots.txt bằng urllib từ 11:16:27Z đến 11:16:29Z bị WinError 10061; không tiếp tục thu Maps tự động. Đây là thời điểm THỬ truy cập, không phải truy cập thành công. Không biết HTTP status Maps; không suy panorama không tồn tại.
- accessed_at vẫn trống vì chưa lấy được nội dung. Không yêu cầu lưu ảnh theo chỉ dẫn mới; không tạo ảnh/quote Google hoặc tự xác nhận tháng Street View. Còn thiếu truy cập thành công + UTC, đối chiếu vị trí/vai trò cổng/panorama/tháng ảnh, căn cứ chính thức quyền xe container và reviewer duyệt. PENDING/logistics_ready=false; không sửa baseline/routing/hash/commit.
- Validation thực chạy: hai dòng đúng header/khóa/param/unit/quote/khung tọa độ và cú pháp URL; URL có đủ, timestamp thành công trống; collection/nodes_candidates giữ tọa độ cũ/PENDING. Nhóm C vẫn FAIL cho accessed_at và chưa kiểm chứng nội dung. Pipeline --check đạt 17 đầu ra, tạo 0 file; audit F5 --check và git diff --check đạt. Đối chiếu 79 file được bảo vệ trước/sau: byte giữ nguyên (không gồm GraphML); không sửa digest kỳ vọng.

### TV2 IDENTITY ghi nhận đề xuất ICD001_GATE ngày 22/11/2026

- Theo yêu cầu người dùng, thêm hồ sơ `data/validation/identity/icd001-gate-2026-11-22.md` và sidecar `icd001-gate-2026-11-22-source_registry.csv` đúng header registry chính; hai dòng latitude/longitude trỏ param_id GEO hiện có. Đây là staging, chưa nhập registry chính hoặc baseline; quote/evidence chỉ truy vết lời người dùng, không giả làm ảnh Google Maps đã kiểm chứng.
- Người dùng đề xuất 21.118366, 106.257466 thay điểm cũ 21.116857, 106.260613; khai báo Google Maps Satellite và Street View 06/2025, kiểm tra ngày 22/11/2026, thấy đường QL18/chốt/biển hiệu. Chưa có URL hoặc ảnh tìm thấy trong phạm vi repo dữ liệu đã kiểm; accessed_at UTC để trống vì chỉ biết ngày. Không gán tháng Street View cho Satellite.
- Giữ PENDING và logistics_ready=false; chưa xác nhận chính thức quyền xe container. Cần URL/panorama, ảnh lưu thật, thời điểm truy cập và căn cứ quyền tiếp cận/người duyệt. Không sửa main registry để tránh đưa proposal chưa duyệt vào namespace builder sinh từ baseline.
- Kiểm tra thực chạy: CSV hai dòng đúng cấu trúc/khóa/param/unit/nhãn và quote/con số khớp biên bản; tọa độ trong khung. Check-data nhóm C vẫn FAIL hai dòng thiếu URL/accessed_at, không coi là Gate đạt. Pipeline --check PASS 17 outputs, tạo 0 file. 79 file collection/processed/routing không GraphML/registry/catalog/gaps/fetch manifest giữ nguyên SHA-256 trước/sau. Không sửa hash, không tính tuyến, không chạy lại unit tests, không commit/push/stash.

### Triển khai bảng thiếu dữ liệu F5 ngày 22/11/2026

- Người dùng giao triển khai và báo cáo chi tiết sau đề xuất ưu tiên bảng thiếu dữ liệu bám input F5. Đã làm bước đối chiếu và kế hoạch thu thập; chưa thu nguồn mới hoặc triển khai toàn bộ MC/CO2e/API.
- Thêm `data/audit_f5_readiness.py`, `data/f5_collection_plan.csv`, ba test `data/tests/test_f5_readiness.py` và bộ báo cáo `data/validation/f5-readiness-2026-11-22.{md,csv,json}`; bổ sung liên kết vào data/README.md, bảo toàn nội dung WIP có trước.
- Đọc AST F5Input/CostComponent/RoadCosts/MultimodalCosts/TripCosts và ToyInput/Shipment/Trip/Pair/Lock tại worktree TV1 b192e68. Mapping đủ 57 trường khai báo trực tiếp; trường kế thừa không đếm lại. Có 14 nhóm việc với owner đề xuất, yêu cầu bằng chứng, acceptance và phụ thuộc. Không dùng số trường để tính % hoàn thành.
- Trạng thái trường: 10 MISSING_TV2, 3 BLOCKED_TV1, 5 CANDIDATE_ONLY, 16 USER_INPUT_REQUIRED, 4 POLICY_REQUIRED, 6 DECLARATION_REQUIRED, 3 CODE_ONLY, 9 STRUCTURE_ONLY, 1 OPTIONAL_INPUT. Giá trị trong fixture TV1 không được coi là dữ liệu thực cho TV2.
- Phát hiện tích hợp cần giữ rõ: schema chỉ synthetic; capacity chẵn; thời gian drayage/buffer nguyên giờ; đơn giá chung theo container trong một lô; emissions theo tổng lô; xác suất nhập sẵn. Không đổi guard hoặc nhãn để đưa dữ liệu thực vào schema offline.
- Script chỉ tạo CSV/JSON audit, hỗ trợ --check và --tv1-root, lưu hash các đầu vào; trường schema chưa mapping làm dừng audit. Không sửa registry/catalog/gaps/processed hoặc bất kỳ code TV1, backend/frontend; không merge/commit/push/stash.
- Kiểm tra thực chạy: data/tests 32/32 đạt (25,349 s); sau sửa style chạy lại 3 test mới 3/3 đạt (0,039 s); pipeline --check 17 đầu ra đạt, tạo 0 file; audit --check đạt; Ruff check và format hai file mới đạt; git diff --check đạt. Không chạy lại optimizer, graph audit, web collection hoặc benchmark.
- Check-data phần inventory: thiếu 2 file raw chuẩn; 24 dòng registry thiếu URL/ngày; không lỗi metadata/OD candidates được script kiểm; chưa phủ 5 nhóm giá/lịch/thời gian vận hành. Quote/numeric fidelity dựa vào bộ test dữ liệu sẵn có, không giả nhận script mới audit lại tất cả bằng chứng. Gate vận hành CHƯA ĐẠT.
- Tiếp theo: dùng f5_collection_plan.csv để xác minh tuyến/cổng, thu bộ chi phí cửa-đến-cửa, lịch/sức chở/thời gian; chuẩn bị lô và chính sách có nhãn; triển khai hệ số rủi ro/phát thải và contract với TV5. Mọi bước thu nguồn sau đó phải tuân robots và registry; không xin báo giá/phỏng vấn.

### Đối chiếu lại ngày 22/11/2026 — ưu tiên hơn các mốc lịch sử bên dưới

- Thư mục chính: `feat/tv2-logistics-data`, HEAD `755a40e`, trùng remote-tracking origin cùng nhánh tại thời điểm đọc; vẫn có nhiều file modified/untracked. Chưa fetch mạng, không suy ra trạng thái GitHub trực tiếp.
- Worktree TV1 `.cache/worktrees/f5-offline`: `feature/optimizer-f4`, HEAD `b192e68`, trùng remote-tracking origin cùng nhánh. F5/F7 đã có commit (`26cac6d`, `9ead54b`, `3bc0192`, `f4289c8`, `b192e68`); ghi chú cũ “chưa commit/push” không còn phản ánh đầy đủ hiện trạng. Worktree còn sửa AGENTS.md và memory untracked.
- TV1: F4 Python + HTTP f4.1; F5 offline synthetic-only, solver OR-Tools/SCIP, validator độc lập R1–R7, CLI và 8 fixtures; F7 baselines/benchmark/charts và artifact calibration/validation đã tồn tại. simulation.py/emissions.py vẫn NotImplementedError; chưa có HTTP F5 hoặc ba chế độ CHEAPEST/BALANCED/GREENEST hoàn chỉnh. Xác suất/hệ số phát thải của F5 là đầu vào, chưa do mô hình MC/CO2e tính.
- Không kết luận TV1 còn là stub chỉ từ services/optimizer ở thư mục chính: nhánh TV2 vẫn giữ optimizer foundation. Nhánh `feat/tv1-tv2-integration` HEAD `af1c6f0` cũng còn milp.py stub; tên nhánh không chứng minh đã tích hợp F5/F7.
- TV2 đếm lại trực tiếp: 8 locations, 12 nodes_candidates, 19 nodes_pending, 16 routes; registry 81 dòng (34 real, 47 estimated), catalog 77 dòng, gaps 159 dòng; 24 dòng registry thiếu source_url hoặc accessed_at. Những khoảng trống nguồn/vận hành và audit hash 17/11 bên dưới chưa được chứng minh đã xử lý.
- Kiểm tra thực chạy hôm nay: `data/pipeline.py --check` PASS 17 đầu ra, tạo 0 file; `unittest discover -s data/tests` PASS 29 tests (31,858 s). Không chạy lại tìm đường, không đọc lại toàn graph, không chạy lại toàn bộ kiểm toán hash 17/11.
- Optimizer chạy đúng worktree với PYTHONPATH=src: 302 passed, 1 xfailed, 19 setup errors do WinError 5 tại thư mục pytest temp. Thử lại với basetemp UUID mới trong workspace vẫn lỗi quyền và lỗi cleanup cuối phiên. Không xác nhận lại mốc lịch sử 321 passed/1 xfailed; không đổi code/test hoặc quyền hệ thống để né lỗi. Mốc 321/1 là kết quả lịch sử trong memory TV1 sau F7.
- Không sửa dữ liệu hoặc code nghiệp vụ, không switch/merge/commit/push và không đụng stash. Chỉ cập nhật memory chính bằng kết quả kiểm tra trên.
- Việc tiếp theo: giải quyết môi trường pytest temp để xác nhận toàn bộ optimizer; hoàn thiện TV2 provenance/hash/routing và dữ liệu giá–thời gian–lịch–capacity–CO2e; sau đó triển khai MC/CO2e, chế độ mục tiêu và API F5 theo contract được chốt với TV5.

- Nhánh hiện tại: `feat/tv2-logistics-data`, HEAD `d7aa326`.
- Đầu lượt sửa pipeline: working tree sạch; AGENTS.md, PROJECT_MEMORY.md và .claude/rules/data.md không có trên đĩa nhánh này.
- Đã đọc AGENTS.md và rule data bằng `git show feature/optimizer-f4:...`; dùng nội dung memory đã đọc trong lịch sử phiên. Đã khôi phục hai file hướng dẫn và tạo lại memory này theo hiện trạng TV2.
- Stash `stash@{0}: On feature/optimizer-f4: WIP before switching to main` giữ nguyên. Không apply/pop/drop, không commit/push, không đổi HEAD.
- Không sửa F4/F5, apps/backend, apps/frontend, services hay routing experiments.

## Kiểm toán 12 node / 16 tuyến ngày 17/11/2026 — mới nhất

- Yêu cầu lần này: kiểm tra và giải thích cho người dùng tự xử lý; không sửa dataset hoặc routing baseline. Các thay đổi chưa commit từ ngày 16/11 được bảo toàn.
- Báo cáo: `data/validation/nodes-routes-integrity-2026-11-17.md`; biên bản hash/đường đi máy đọc cùng tên `.json`.
- Đủ 12 node đúng ID/khung tọa độ và 16 OD = 8 KCN × 2 cổng. Hai node bến không phải endpoint đường bộ; không cần thêm tuyến xe tới bến để làm đủ số.
- Đã đọc trực tiếp graph bằng streaming: 612.279 node / 1.424.005 cạnh có hướng. Tất cả 1.854 cạnh duy nhất trong 16 proof có thật trong graph, đúng u→v/key, length và OSM way ID; chuỗi đường đi và tổng km khớp CSV. Không chạy lại tìm đường ngắn nhất.
- Graph và PBF ngoài repo đều khớp SHA-256 lịch sử. PBF `E:\BargeLink_OSM\corridor.osm.pbf` hiện tồn tại, không còn là tệp chưa kiểm tra. 16 proof JSON giữ nguyên byte so với Git 0564f3c.
- Snap 10/10 endpoint khớp nearest node và khoảng cách theo EPSG:32648 của thuật toán gốc. Chênh nhỏ ở báo cáo haversine cũ là khác phương pháp; không sửa snap.
- **Phát hiện mới: hash input processed CHƯA ĐẠT.** Trong 56 lượt đối chiếu manifest, 42 khớp, 14 không khớp trên 12 file khác nhau (11 CSV + 1 JSON). Cả 12 đều khớp digest cũ nếu chỉ đổi LF→CRLF trong bộ nhớ; xác nhận serialization drift, chưa sửa byte/hash nào. Nodes_candidates hiện có SHA 99da2e71…2442cb, manifest cũ dùng f3c519ab…150986.
- Pipeline/tests PASS ngày 16/11 chủ yếu đối chiếu schema/value và hash nguồn; chưa kiểm đủ hash processed so mọi manifest. Không được dùng PASS đó để kết luận toàn bộ SHA-256 PASS. Cần review chính sách byte baseline hoặc phiên bản chuẩn hóa mới, bổ sung guard manifest drift; không cập nhật expected hash đơn thuần để xanh.
- Vẫn thiếu URL/accessed_at cho 12 node / 24 dòng registry tọa độ. Tất cả giữ PENDING. KCN004 là tham chiếu vòng xuyến YP8, chưa xác minh cổng.
- Hai tuyến KCN004/KCN005→ICD dùng cùng 13 cạnh access=no, tổng khoảng 670,927 m. Cả 8 tuyến tới HICT có maxweight=20; 4 tuyến KCN004/005/006/008 có hgv:conditional=no @ (weight>=15); KCN004/005 có maxheight=4.75. Đây là tag snapshot, không phải xác minh quy định hiện hành.
- Graph không giữ vehicle, access:conditional, motor_vehicle:conditional; hạn chế rẽ/đường nối cổng và đặc tính tổ hợp xe chưa được xác minh. Chưa đủ duyệt tuyến container.
- Chạy lại thật: pipeline.py --check PASS; calculate_routes.py --check PASS; data/tests 29/29 PASS. Kết luận tổng: cấu trúc và đường đi nghiên cứu đạt; toàn vẹn byte theo mọi manifest và dữ liệu vận hành chưa đạt.
- Không sửa dataset, code nghiệp vụ, hash kỳ vọng, baseline, HEAD hoặc stash. Chỉ tạo báo cáo/biên bản audit và cập nhật memory.

## Sửa pipeline ngày 16/11/2026 — kết quả lịch sử

**Pipeline offline đã tái lập được; Gate nguồn dữ liệu toàn dự án chưa đạt.**

- Lệnh mới: `.tools/road-routing/Scripts/python.exe data/pipeline.py --check`.
- Khôi phục file sinh bị thiếu: cùng lệnh với `--rebuild-missing`.
- Pipeline chạy normalize → build nodes → waterway research audit trong workspace tạm, đối chiếu toàn bộ đầu ra trước khi xuất. Chỉ tạo file còn thiếu, từ chối ghi đè file khác kết quả. Không chạy lại tính tuyến đường bộ.
- Đã chứng minh tái tạo đúng `nodes_pending.csv`, `nodes_candidates.csv`, `waterway_research.csv` trong kiểm thử với đầu vào thật lưu trong repo; chạy hai lần cho đầu ra cùng byte.
- Trên nhánh TV2 ba CSV đã tồn tại từ HEAD d7aa326; đã bảo toàn byte. Thực tế chỉ cần sinh thêm `data/geospatial_data_quality_report.md` và `data/waterway_evidence_gaps.md`.
- Khôi phục chọn lọc 48 file phụ thuộc đang thiếu từ commit `0564f3c`: hướng dẫn/rule, raw KCN, metadata nguồn, evidence, code routing/checks và 3 file test gốc. Không lấy code optimizer hoặc merge cả nhánh.

## Nguyên nhân ba lỗi lịch sử

| Lỗi | Thiếu file | Nguyên nhân |
|---|---|---|
| GeospatialTests.setUpClass | processed/nodes_pending.csv | View sinh từ build_nodes chưa có trên nhánh optimizer |
| test_production_csv_nulls_ids_provenance_and_no_real_duration | processed/nodes_candidates.csv | View MVP chưa có để kiểm quan hệ tuyến–node |
| test_waterway_never_fabricated | processed/waterway_research.csv | View nghiên cứu thủy chưa sinh; trước đây chỉ được tạo cùng tác vụ routing |

Nhánh optimizer ignore phần lớn processed; nhánh TV2 có CSV/graph nhưng thiếu nhiều scripts/tests/raw/registry/evidence cần để tái lập. Vì vậy kết quả kiểm tra phụ thuộc nhánh và những file sinh còn trên máy. Bộ tests đầy đủ có 26 tests; số 17 trước đây do lớp geospatial không khởi tạo được, không phải xóa hoặc bỏ tests.

## Hash evidence — đã xử lý đúng byte

- `.gitattributes` trước đây áp dụng `* text=auto eol=lf`, làm mất CRLF của snapshot HTTP và CSV đã có digest byte gốc.
- Đã phục hồi byte của 7 geospatial snapshots và 2 CSV đầu vào, đối chiếu SHA-256 với manifest lịch sử không đổi. Một số HTML chứa đồng thời CRLF và LF; không thể chuyển tất cả sang CRLF một cách đơn giản.
- `data/geospatial/fetch_manifest.json` giữ nguyên byte so với commit 0564f3c; 15 request / 11 file evidence đều khớp digest.
- `data/processed/locations_normalization_manifest.json` giữ nguyên; mọi input trong inventory khớp. manual_coordinates.csv chỉ thay EOL để trả về đúng hash lịch sử, mọi giá trị CSV giữ nguyên.
- Thêm thuộc tính `-text` cho các snapshot và hai CSV có hash lịch sử để Git không đổi byte nữa; CR cuối dòng được khai báo hợp lệ cho kiểm tra whitespace.

## Kiểm tra thực chạy ngày 16/11/2026

| Kiểm tra | Kết quả |
|---|---|
| Lịch sử trên nhánh optimizer | 17 tests, 3 errors; không dùng làm kết quả hiện tại |
| Nhánh TV2 trước khôi phục | Không có file test gốc; discovery chạy 0 tests, không coi PASS |
| Sau khôi phục bộ tests nguyên bản, trước sửa EOL | 26 tests, 1 FAIL hash evidence |
| Sau phục hồi byte snapshot | 26/26 tests gốc PASS |
| Sau thêm 3 regression tests pipeline | 29/29 PASS |
| Tests collection offline | 7/7 PASS; không chạy crawler mạng |
| pipeline.py --check / --rebuild-missing lặp lại | PASS: 17 đầu ra tái lập, lần lặp tạo 0 file |
| normalize_locations.py --check | PASS |
| geospatial/build_nodes.py --check | PASS |
| road_routing/calculate_routes.py --check | PASS |
| Ruff 2 file Python mới | PASS kiểm lỗi cơ bản và format |
| git diff --check | PASS |
| Hash 117 file baseline thuộc processed/routing/apps/services | Không đổi so với đầu lượt |
| Test gốc 3 file / acquisition manifest | Giữ nguyên byte so với Git 0564f3c |

Môi trường data đã dùng: `.tools/road-routing`, Python 3.13.5. Không suy ra đã kiểm chứng trên Python 3.11, Linux hoặc hosted CI. Backend/Frontend/Optimizer/OCR tests không chạy lại trong tác vụ TV2 này.

## CSV và giới hạn nguồn hiện tại

- 8 locations; 12 nodes_candidates; 19 nodes_pending; 0 node trong allowlist VERIFIED; 16 routes; 1 waterway research row.
- Registry 81 dòng (34 real, 47 estimated), catalog 77 tham số, data_gaps 159 dòng. Khóa duy nhất, liên kết param/unit, quote/evidence và số trong quote đã kiểm tra offline.
- Còn 24 dòng nguồn tọa độ thiếu source_url/accessed_at cho 12 điểm. Giữ PENDING và logistics_ready=false, không tự thêm nguồn hoặc ngày truy cập.
- Còn thiếu raw/nodes.csv và raw/routes.csv theo checklist nền. Không tạo file giả để làm Gate xanh.
- Có 4 dòng nguồn lịch sử năm 2018/2020; phải ghi năm và không suy ra hiện trạng khai thác.
- duration_h của 16 tuyến vẫn rỗng; truck_access_status=UNVERIFIED. Đường thủy chưa có distance/duration/schedule hoặc bằng chứng tuyến xuất hiện hành.
- Chưa có đủ bộ giá/phí/thời gian/lịch/capacity/hệ số CO2e có nguồn để chạy mô hình vận hành.

## Mốc TV1 giữ để tiếp tục đúng nhánh

Trên `feature/optimizer-f4`, lần rà soát trước ghi nhận F4 Python + HTTP f4.1 đã triển khai, MILP toy R1–R7; 182 tests passed, 1 xfailed provenance. F5 production, Monte Carlo và emissions còn stub; provenance toy 76 dòng nguồn + catalog tương ứng trong stash. Đây là kết quả lịch sử ở nhánh TV1, **không phải kiểm chứng lại hoặc triển khai trên nhánh TV2 hiện tại**. Không lấy F4/F5 từ nhánh khác khi chỉ được giao việc data.

## Tiếp theo

0. Ưu tiên theo kiểm toán 17/11: review serialization/hash của 12 artifact processed; bổ sung hồ sơ nguồn cho 12 node; rà hai tuyến access=no và các tag giới hạn tới HICT. Xem checklist chi tiết trong báo cáo kiểm toán trước khi thay dữ liệu hoặc policy.
1. Review các file khôi phục và pipeline/tests mới theo [báo cáo sửa pipeline](data/pipeline-repair-report.md); người dùng tự quyết định bước Git tiếp theo. Chưa commit/push.
2. Bổ sung hồ sơ nguồn thật cho 12 tọa độ/cổng/bến qua quy trình thủ công có URL, thời gian truy cập, quote, evidence và reviewer. Không nâng VERIFIED tự động.
3. Chốt chính sách routing/tiếp cận xe container và nguồn dữ liệu vận hành; các experiments hiện chỉ là nghiên cứu, không thay baseline.
4. Chốt schema raw/nodes và raw/routes với nhóm trước khi triển khai, không sao chép view PENDING thành dữ liệu official.
5. Cuối mỗi lượt có thay đổi, cập nhật memory bằng kết quả chạy thật. Kiểm tra Git trước khi sửa; bảo toàn stash và file ngoài phạm vi.

## TV1 F5 offline — worktree riêng — 17/11/2026

- Không chuyển nhánh thư mục TV2 khi còn thay đổi chưa commit. F5 nằm ở `E:\DATTSM\.cache\worktrees\f5-offline`, nhánh `feature/optimizer-f4`, nền 0564f3c.
- Đã triển khai F5 synthetic-only CLI, phân bổ/chi phí, independent validator R1–R7, tám fixture seeded và provenance SYN_F5 trong metadata của riêng worktree TV1. Dữ liệu/routing TV2 và stash không thay đổi.
- Kết quả thật: 82 tests F5 PASS; toàn bộ Optimizer **264 passed, 1 xfailed** (xfail P0.4 có sẵn), lint/format/mypy và generator --check đạt. Một mẫu 120 lô synthetic đạt OPTIMAL/validator và solver <60 s; không suy ra production-ready.
- F4/HTTP app/MC/emissions không sửa. Giữ các giới hạn sandbox và quyết định còn mở; không tự chốt schema API F5 hoặc policy nghiệp vụ mới.
- Chi tiết và lệnh chạy ở PROJECT_MEMORY.md, docs/model/f5-offline-spec.md và docs/reviews/f5-offline-verification-2026-11-17.md trong worktree F5. Các thay đổi chưa commit/push; giữ worktree này để review/tiếp tục.

## TV1 F5 RESULT AUDIT — 24/11/2026 (ghi 29/11/2026)

- Nhánh `main` HEAD `d3171ad`; thay đổi chỉ ở `services/optimizer/runs/f5-result-audit-v1-2026-11-24/` (đã `git add`, chưa commit). BASE `f5-base-control-approved-v1-2026-11-24` và dữ liệu TV2 giữ nguyên byte (`protected_inputs.json`, `audit.py --check` PASS).
- Kết luận: `F5_BASE_RUN_VALIDATED_SYNTHETIC` chỉ cho nghiệm số học (OPTIMAL 152.556.800 VND, R1–R7 hợp lệ, 25 cont = 12×20ft + 13×40ft; sà lan 7×20 + 4×40 = 15 TEU, đường bộ 5×20 + 9×40 = 23 TEU, CO₂e 3.000). Dữ liệu synthetic, `logistics_ready=false`.
- `report.md` BASE có lỗi: bỏ R7 thực tế là 7 cont 20ft sà lan, 3.360 kgCO₂e, 151.915.200 VND (không phải "8 cont, 3.060"); R7 làm tăng 641.600 VND; ALL_MULTIMODAL 1.890 (không phải 1.620); cửa sổ deadline 11–77 h, xe 8 h (không phải 17–77/2,5–3,5 h). Dùng báo cáo audit thay thế, không sửa BASE.
- GREEDY hợp lệ và bằng MILP về chi phí (đồng điểm vì F_j = 0, R2 dư); BASE chưa chứng minh giá trị MILP. Cần stress test F_j>0, R2 chặt, quét ε/β, R5/R6, nhiều seed/120 lô.
- Tái lập: rerun cùng OPTIMAL/plan; file nghiệm chỉ khác `elapsed_s`. Venv audit ở scratchpad dùng OR-Tools 9.15.6755 (BASE ghi SCIP 10.0.0). Chưa chạy bộ test optimizer đầy đủ; `ruff check audit.py` còn 6 lỗi style (E402/E501) chưa sửa.
- Bước tiếp theo: commit riêng audit, rồi thiết kế fixture stress test (không sửa BASE); chưa commit/push.

## TV1 F5 AUDIT hoàn thiện + STRESS DESIGN v1 — 29/11/2026

- Git: nhánh `test/optimizer-f5-base-audit`, các commit f60e26b (BASE+scratch+scenario_candidates), 4d160fe (audit), 75a5ab9 (memory) đã có; chưa push. Chưa commit: sửa Ruff `audit.py` + `manifest.json` audit, thư mục mới `services/optimizer/runs/f5-stress-design-v1-2026-11-29/`, mục memory này. Worktree `.cache/worktrees/f5-offline` có `AGENTS.md` sửa và `PROJECT_MEMORY.md` untracked không thuộc việc này, không chạm.
- Regression thực chạy (worktree F5 b192e68, venv scratchpad, OR-Tools 9.15.6755/SCIP 10.0.0): pytest **321 passed, 1 xfailed**, ruff và mypy sạch; `audit.py` sau sửa style chạy lại cùng kết quả, `--check` PASS.
- Stress design: 45 fixture lõi (S01–S09) + bộ sinh ngẫu nhiên 4 regime; `run_stress.py check` PASS, `core` 45/45 fixture, 475 kiểm tra và 12 bất biến đạt, brute force xác nhận MILP. Multi-seed final (30 seed, n=10–120) CHƯA chạy; chỉ smoke. Kỳ vọng viết trước, không chỉnh fixture để MILP thắng.
- Bước tiếp: chạy final multi-seed một lần, tổng hợp theo regime, rồi mới quyết F7. Không sửa BASE/TV2/stash.

## TV1 F5 STRESS FINAL MULTI-SEED — 29/11/2026

- Chạy một lượt 480 case (30 seed 20261201–30 × regime A/B/C/D × n=10/30/60/120, limit 60 s) bằng `services/optimizer/runs/f5-stress-design-v1-2026-11-29/run_final.py`; cấu hình/mã/môi trường đóng băng (`final/config.frozen.json`, hash `36448d46…`), freeze lại một lần trước khi chạy case nào. Python 3.11.17, OR-Tools 9.15.6755, SCIP 10.0.0. CLI `run_stress.py random --n --seeds final` chỉ chạy một quy mô và mặc định 3 seed — không dùng cho final.
- Kết quả: 480/480 OPTIMAL (0 INFEASIBLE/timeout), 0 lỗi kiểm tra chéo độc lập trên 1.418 kế hoạch; MILP vs GREEDY thắng/hòa/thua 339/140/0; chênh trung bình 1,53% nhưng tập trung ở B_capacity (2,4–3,8%) và C_fixed_cost (3,6–4,8%), A/D ≈0,1–0,2%. Runtime 120 lô: trung vị 0,75 s, P95 3,46 s, max 10,02 s. Báo cáo tại `final/report.md`.
- F7 cũ (validation seed) cho chênh 4–13%, khác bộ sinh nên không so 1:1. Synthetic: không kết luận tiết kiệm thực. Chưa commit/push; chưa sửa MILP/BASE/TV2/stash.

## TV1 F7 FINAL EVALUATION — 29/11/2026

- Mốc `F5_STRESS_FINAL_COMPLETED_SYNTHETIC` do người dùng chốt. F7 final evaluation tại `services/optimizer/runs/f7-final-evaluation-v1-2026-11-29/` (`report.md`, `eval.json`, 6 biểu đồ, `f7_final_eval.py verify|diag|analyze|manifest`); đọc `final/` chỉ đọc, không chạy lại MILP/final seed. Toàn vẹn: manifest 490/490, 480 input khớp hash, tái dựng GREEDY khớp chi phí; test worktree F5 321 passed/1 xfailed.
- Kết quả: MILP không thua GREEDY lần nào (339 thắng/140 hòa), lợi thế tập trung ở B_capacity (~2,4–3,8%) và C_fixed_cost (~3,6–4,8%, MILP mở nhiều chuyến hơn); A/D ≈0,1–0,2% (R7 ở D không ràng buộc nghiệm tối ưu vì chi phí và CO₂e cùng chiều trong bộ sinh). Không có bằng chứng phụ thuộc giữa các ô theo seed (median Spearman −0,007). Runtime 120 lô: trung vị 0,75 s, max 10,02 s. F7 cũ (validation seed) cho 4–13% do cấu hình khác; không gộp. Không kết luận tiết kiệm thực.
- Lưu ý: mã F5/F7 chỉ ở worktree `.cache/worktrees/f5-offline` (b192e68, nhánh feature/optimizer-f4), chưa có trên nhánh hiện tại. `notebooks/tv2_research_workflow/` (untracked, không phải việc TV1) không được chạm. Chưa commit/push.


## TV2 NOTEBOOK WORKFLOW — 29/11/2026

- Nhánh thực tế `test/optimizer-f5-base-audit`, HEAD `75a5ab9`; bảo toàn các sửa đổi TV1 audit/stress/F7 có sẵn và worktree F5. Chỉ thêm `notebooks/tv2_research_workflow/` và append mục memory này; không chuyển nhánh, commit/push hoặc thao tác stash.
- Tạo **13 notebook tác vụ**, README có Mermaid và bảng INPUT→PROCESSING→OUTPUT, QA_REPORT, helper đọc snapshot, script tạo/kiểm notebook, môi trường pin và inventory **473 file research**. Notebook tổng hợp cũ giữ nguyên. Tái gọi normalize/build selection, price eligibility, handling rows, time evaluate, derive capacity, cost evaluate/sensitivity, schema/guard, prepare và reconcile_costs gốc; routing kiểm proof, không tái chạy graph.
- Thực chạy Python **3.11.17** trong `.cache/tv2-notebooks-env`: **13/13 notebook, 96 code cells, 86 assertions PASS**; 3 biểu đồ inline đã xem ảnh; tổng notebook **1.653.037 bytes**. Chạy **40/40 test có sẵn PASS** (14 schedule, 16 capacity, 10 staging/precheck); bốn bài tái lập toàn gói không chạy, selection ghi rõ trong `qa/existing-tests.json`. Không coi đây là hồi quy toàn repo. Ruff kiểm lỗi cơ bản và git diff --check PASS.
- QA execution xác nhận **1.915 file có sẵn giữ nguyên byte**, gồm các thay đổi TV1 và file worktree có trong inventory. Memory được append sau đó, prefix cũ kiểm riêng bởi `final_review.py`; kết quả ở `qa/final_review.json`. Không sửa nguồn, manifest, expected hash, F4/F5/F7/backend, graph hoặc dữ liệu BASE.
- Phát hiện checkout mới: recovery `acquisition.json` lệch EOL; LF→CRLF trong bộ nhớ khớp historical SHA. Barge `scenario_candidates.csv` có khoảng trắng đầu header do commit `f60e26b`; Git blob tại commit dataset `6a98e5e` khớp source digest `d0ea89af…dc733f`. Giữ file hiện tại nguyên byte; helper đọc ZIP/Git lịch sử đúng hash và hiện DIFFERENT cho workspace. **Full original-root sources/exporter vẫn BLOCKED**; không override ROOT/REC/guards. Notebook 13 tái tính `prepare(request, tables)` và ledger bằng hàm gốc trên nguồn đúng hash, khớp payload/preparation/ledger đã duyệt.
- BASE giữ **16 lô / 25 container / 38 TEU**, `research_approved=true` trong wrapper, `data_status=synthetic` trong payload và `logistics_ready=false` trong preparation/decision. Giá xe actual vẫn 32 MISSING; điểm/cổng và quyền xe PENDING/UNVERIFIED; lịch/capacity/giá/risk/emissions fixture không thành dữ liệu vận hành. Không thu web mới, xây graph hoặc chạy MILP.
- Tiếp theo: review bộ notebook và chỉ chuyển thư mục mới + phần memory này sang nhánh TV2 khi được giao. Tác vụ phục hồi source drift của checkout cần phạm vi riêng; không sửa hash lịch sử để làm xanh CLI.

## TV2-NB-02 REPAIR & VALIDATION — 05/12/2026

- Nguồn 14 notebook được xác nhận trên `test/optimizer-f5-base-audit`, tip `47dbb40`; NB02 mới nhất trong lịch sử tại `62909c6`. Sửa riêng `02_Logistics_Locations.ipynb` tại worktree `.cache/worktrees/tv2-nb02-repair`, nhánh `fix/data-tv2-nb02-validation`; không chuyển nhánh checkout chính.
- Nguyên nhân pyproj: kernel Python 3.13 toàn cục thiếu thư viện; requirements đã có dependency. Dùng môi trường TV2 Python 3.11.17/pyproj 3.7.2 hiện có, thêm preflight và giải thích INPUT → PROCESSING → OUTPUT; không sửa producer, công thức hoặc notebook khác.
- Hai fresh kernel chạy đủ 8/8 cell, 13/13 kiểm tra, không traceback; khớp 8 location nền, 12 điểm nghiên cứu và 24 dòng nguồn tọa độ. Bằng chứng riêng trong `notebooks/tv2_research_workflow/qa/nb02-repair-2026-12-04/`; báo cáo `docs/audit/TV2_NB02_REPAIR_VALIDATION_v1.md`.
- Phạm vi nghiệm thu **NB02_PASS_AUTHENTICATED_INPUT_VIEW**: checkout mới có 9 HTML lệch SHA lịch sử; bản gốc ở checkout chính khớp SHA của collection report. Chỉ dùng bản sao input riêng được xác thực; không ghi đè nguồn hoặc sửa expected hash. Run All trực tiếp trên checkout còn BLOCKED bởi guard provenance, cần tác vụ phục hồi nguồn riêng.
- Hash trước/sau xác nhận 3.240 file bảo vệ giữ nguyên; NB02 khoảng 158 KiB. Giữ PENDING/logistics_ready=false; thiếu URL/accessed_at vẫn thiếu. Chưa commit/push, không sửa stash hoặc F4/F5; không nghiệm thu NB03/04 hay toàn repo.
