# PROVENANCE RECOVERY v1 — 24/11/2026

Đã phục hồi được **đúng byte/hash cho cả 38 file ban đầu và dependency AGENTS.md**. Khi mở các guard tiếp theo phát hiện thêm 17 file CAPACITY bị đổi EOL, cũng đã phục hồi đúng hash. Tổng cộng **56 bản trong recovered_originals.zip: 55 file dữ liệu/metadata và 1 AGENTS**, tương đương 38+17+1=56. Không sửa bất kỳ bản gốc được bảo vệ, expected hash, validator, thuật toán ROAD ACCESS, F4/F5 hoặc stash; không commit/push.

## Phạm vi và cách phục hồi

Workspace gốc không cònAGENTS.md/PROJECT_MEMORY.md. Đã đọc các bản tham khảo được lưu trong audit trước; không coi chúng là trạngthái mới nhất. RiêngAGENTS đúngdependencyCAPACITY tìm thấy trong Git blob `ff4f1128ba5434e68255e38493c3a639edfd189d`,SHA256 `a474580e6004be2fb82c9efdba1a37b1e9a36e6cabf66d511f7ac4086e01aecc`, đủ9.523bytes. Lưu nguyên bản vàoZIP vàshadowtest, không tự tạo/chép vàoROOTgốc. PROJECT_MEMORY không làdependencyCAPACITY cần phục hồi.

| Phạm vi | Số | Kết quả |
|---|---:|---|
| File LF/CRLF đã xác định trong audit | 32 | Git6a98e5e canonical bytes → khôi phụcCRLF; tấtcảkhớp historicalSHA |
| HTML trước đó chưa giải thích | 5 | Giữ nguyên canonical nội dungGit; tái tạo **EOL hỗn hợp** theo template củaHTTPresponse mới, chỉ nhận khi hashkhớp |
| identity-routing protected_inputs.json | 1 | Giữ nguyên mapping/thứtựJSON; UTF8BOM + LF bêntrong + CRLF kếtthúc cho đúnghashaf5d4ebd…489cae4 |
| AGENTS dependency | 1 | Exact Git object, không sửa byte |
| CAPACITY CSV phát hiện sau khi guard đầu vào mở | 15 | LF→CRLF, đúng output_sha256 trong manifestcũ |
| CAPACITY acquisition/protected_inputs metadata | 2 | LF→CRLF, đúng input_sha256 trong manifestcũ |
| **Tổng** | **56** | **PASS_EXACT_HASH;0bản không phục hồi được** |

Inventory gốc39hàng trong recovery_inventory.json, inventory bổsung17hàng trong additional_recovery_inventory.json. Các catalog lưu path, expectedSHA, trạngthái, nguồn và phươngpháp; không sửa inventory38của audit cũ. 17file mới chưa nằm trong38 ban đầu vì audit đó đọc protected_inputs củaCAPACITY (đầu vào cũ), chưa đi qua guard để kiểm chính output/inputmetadata củaCAPACITY.

### Chứng minh 6file trước đây chưa rõ

NămHTML là hict-price-index.html, ttl-regional.html, ttl-bacninh.html, antvina.html, hlshipping.html. Việc đổi toànbộLF thànhCRLF thấtbại vì raw banđầu có kết hợpLF/CRLF theo template. Tải lại5URL sau robots tạoresponse có timestamp/hashthực. Response mới có token/cache-key/nav động khác, **không được thay thẳng vào evidence lịch sử**. Chỉ lấy cấu trúc EOL, ghép với **nội dungGit cũ**, thử cách căn dòng theo vị trí/SequenceMatcher; chấpnhận duy nhất ứngviên cóSHA256 trùng acquisition/protectedhash cũ. Không sửa hay đoán giá, không thaynonce mới vào nội dung lịch sử. Hash trùng xácnhận đúng byte, không đơnthuần khẳngđịnh nội dung nhìn giống nhau.

JSON còn lại không phải đơnthuần thiếuBOM: nó có BOM, LF trongnội dung nhưng CRLF ởEOF. recover.py serialize mapping đúnginsertionorder/indent2 vớiBOM vàEOFCRLF, rồi đốichiếuSHAaf5d4ebd…489cae4. Mapping bằng bảnGit; không thay giátrị bêntrong. Nguyênnhân-byte đã xác định, nhưng không có bằngchứng đủ để quy trách nhiệm cho một thao tác/người cụthể ngoài cơchếGitEOL phùhợp với hiệntrạng.

AGENTS exactblob xuất hiện qua lịch sửGit/reflog; tìm theo SHA256 thực thay vì lấy bản main tùyý. ZIP đã giữ byte nên không phụthuộcGit giữ dangling object mãi mãi để **kiểm hash**. Tái dựngtừGit bằngrecover.py vẫn cần object/commit đó hoặc archivegốc.

## Evidence mới và facts phụ thuộc

**0file bắtbuộc tạo provenancev2 thay thế lịch sử**, vì đã khôi phục đủoriginals. Vẫn giữ5response HTTP mới làm **fresh corroboration**, vớiURL,UTC truy cập thật, HTTP200,robots vàSHA trongacquisition.json. URL đều là chính nguồn cũ: HICT,mlc-ttl,ANTVINA,HLShipping. UTC23/11/2026T17:38–17:39 là00:38–00:39ngày24/11giờVN, không nhầmngày vàkhông gán thờiđiểmcũ.

evidence_lineage.json ghi rõ fresh evidence không supersede bảncũ. fresh_fact_reassessment.csv đốichiếu **30/30 quote của các tham số ROAD_PRICE bịảnhhưởng**, đều tìm thấy trongparsertextresponsemới; giữ nguyênUNVERIFIED/REFERENCE/ILLUSTRATIVE vàapproved_for_model=false. Không nâng nguồn vùng lên đúngOD, không tăngđộ tin cậy hoặc đổi32giáMISSING. HICTindex chỉ là nguồn discovery; cácfeePDF vàfacts phụthuộc đã được validator gốc kiểm trênmirror vớibảnrawkhôiphục, không dùng index mới làm bảnggiá mới.

ZIP chứa raworiginals để Git không làm mấtEOL lần nữa. `.gitattributes` chỉ trongthưmục recovery mới giữ `evidence/** -text`,zipbinary vàlogs nguyênbyte; không sửa attributesroot đangđược bảo vệ. ZIPtimestamp1980 là metadata đónggói xácđịnh, **không phải** ngày thu thập nguồn.

## Thử nghiệm và trạng thái lỗi

Tạo bản sao kiểm thử `.cache/provenance-recovery-v1-2026-11-24` bằngcopy, không hardlink, rồi overlay **chỉ56file đã cóhash trùng**. Không gọiwriterbaseline hoặc cậpnhậtmanifestcũ. prepare_mirror.py chặnpaththoátthưmục, kiểmSHAarchive trướckhiwrite vàtừchối đè thưmục mirror cósẵn ở chếđộcreate.

| Bước thử | Kết quả |
|---|---|
| Workspacegốc, không thay file |126tests,2failures/8errors như trước; collection7PASS;6validationFAIL tại guards cũ |
| Mirror sau39file đầu |138tests,1failureCAPACITY;5/6validationPASS; lộ15CSV EOL |
| Mirror sau54file |138tests,1failureCAPACITYmanifest; lộ2inputmetadataEOL |
| **Mirror sau56file** | **138/138PASS trong34,084s; collection7/7PASS; cả6 --checkPASS** |
| Recovery-specific tests |4/4PASS:hash56payloads,tampernegative,AGENTSexactGit, nội dungnormalized/JSONmapping khôngđổi vàfreshUTC/hash |
| recover.py --check |56bảnkhớphash vàZIP byte-identical |
| prepare_mirror.py --check |56file trongmirror đúng historicalhash |

Mười mục lỗi hồi quy banđầu (2failure+8error) đều được giải quyết trên recoveredmirror;12test ROAD_PRICE trướcđó bịsetUpClass chặn đã chạy. Không có codefixproduction, không nớiassert/regex hoặcskiptest. Hai lỗiCAPACITY từnglộ thêm là các bước chặn nối tiếp của cùng vấnđềEOL, đã giải quyết bằngbyte gốc, không chỉnhmanifest.

Logoriginal-* vàmirror-* là stdout/stderr chạy thật; mirror-after39/after54 giữ cácmốc trunggian. Validation giữmọi logistics_ready=false/f5_ready=false vàcácgiới hạn thương mại/vận hành cũ. PASS chỉ làschema/provenance/arithmetic/reproducibility.

original_integrity.json xácnhận520file nguồn được bảo vệ vẫnkhớp snapshotđầutácvụ; rootAGENTS không được phục hồi âmthầm. road_access_integrity.json đốichiếu input/outputSHA củaROAD ACCESS không đổi; không tính lại hoặc sửathuậttoántuyến trongtácvụnày. WindowsPython3.13.5; chưaLinux/Python3.11/CI/F5integration.

## DATA GATE và bàn giao

| Gate | Trạng thái | Quyết định |
|---|---|---|
| Tìm lại bằng chứng gốc và dependency | PASS | 38/38 +AGENTS +17bổsung khớphash;0historicalunrecoverable |
| Regression/provenance trên snapshot phục hồi | PASS | 138tests và6validation đạt; sẵn sàng làmnguồn cóversion cho thiết kếDATA CONTRACT |
| Workspace đang dùng filecũ | FAIL | Vẫn2failures/8errors vì user yêu cầu không sửa bản gốc; không báoworkspace đãxanh |
| Chuyển nguồn đọc/bàn giao F5 | BLOCKED | Chưa cóconsumer/contract chọn snapshotphụchồi; không tựapplyZIPvàođườngdẫncũ hoặc nângapprovedflags |
| Khảthi vận hành | BLOCKED | Quyềnxe/conditional/connector, giá32ô, lịch vàcapacitythực vẫnMISSING/UNVERIFIED; không thuộc phạmvi sửaprovenance |

**Bước tốithiểu tiếp theo:** chốt recovered_originals.zip +catalog/manifest này là snapshot provenancechuẩn choDATA CONTRACT, ánhxạ original_relative_path→archive member/snapshotpath vàquyđịnh trạngthái dữliệu. Consumer cóthểđọc snapshot riêng thayvì sửa bản gốcbịbảovệ. Nếu muốn workspacecũ cũngPASS, cần một bướcđượcduyệt riêng đểapplyđúngbyte56file; không cần đổihashhayvalidator. Không thực hiệnbướcđótrongrecovery.

ROAD ACCESS cóprotectedsnapshot520 đượcđóngbăng trêncheckout cũ; không ép nó trỏ vào mộtROOT đãoverlayEOL rồi đổiexpectedSHA choxanh. DATA CONTRACT cần ghi version/root riêng củaROUTING/PRICE/COST/TIME/CAPACITY phục hồi và evidenceROAD ACCESS đãchốt; cácgraph/path/distance khôngthayđổi. Đây là quảnlýversion, không sửathuậttoánROAD ACCESS. Không tíchhợpF5 hoặc coi recovery làxácnhận khảthi.

## Lệnh tái lập

Từrepo, dùng `.tools/road-routing/Scripts/python.exe`:

- `data/research/provenance-recovery-v1-2026-11-24/recover.py --check`: dựnglạiZIP từcommit6a98e5e/exactAGENTSblob vàEOLtemplates đãlưu;không mạng.
- `.../prepare_mirror.py`: chỉtạo mirror mới nếu thưmục chưa tồn tại; `--check` chỉkiểmhashmirror hiệncó. Không xóamirror hoặc sửaoldroot.
- `.../run_checks.py original` hoặc `mirror`: chạyall regression/collection/sáuvalidation vàghi log trongrecoverymới; testthờigian cóthểkhác nhau.
- `python -m unittest discover -s data/research/provenance-recovery-v1-2026-11-24 -p test_recovery.py -v`.

Không chạyfetch_sources.py đểtái lập lịch sử: dữliệuweb cóthểđổi; cácresponse đãthu trongevidence vàhash đãđóngbăng. Khôngoverwrite manifest/hashcũ, khôngcommit/push, khôngthaystash.
