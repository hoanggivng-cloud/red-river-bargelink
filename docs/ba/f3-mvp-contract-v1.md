# F3 — OCR/EIR MVP Contract Baseline v1

**Ngày quyết định:** 2026-12-10
**Trạng thái:** `MVP_BASELINE_DECIDED_BY_TV5`

> Trạng thái này ghi nhận baseline phạm vi MVP do TV5 quyết định để đồng bộ tài liệu và chuẩn bị implementation. Đây **không** phải phê duyệt của TV4, quyết định ký duyệt của cả nhóm, kết quả UAT hay xác nhận sẵn sàng production. Contract Python vẫn mang version `0.3-proposed`; tài liệu này không tuyên bố TV3 đã phê duyệt.

## Phạm vi và trạng thái hiện tại

F3 hỗ trợ nhận EIR, trích xuất OCR, rà soát/sửa candidate, validation, rồi xác nhận hoặc từ chối ở cấp document. OCR chỉ tạo đề xuất. Chỉ dữ liệu đã xác nhận mới đủ điều kiện cho F10 hoặc xử lý hạ nguồn.

F3.1–F3.6A đã được merge vào `main`. Backend hiện có controlled `POST /api/v1/eirs/extract` cho development/test, `EirPersistenceService` lưu pending extraction history, và `EirReviewValidationService` đọc history/validate candidate nội bộ. Upload hiện tại không tự persist; chưa có public history, confirm hoặc reject API. Các quyết định dưới đây là baseline đích, không tuyên bố các phần chưa triển khai đã chạy.

## D01 — Document identity

- Một tệp upload tương ứng đúng một document `PhieuEir`.
- `PhieuEir.id` là document identity ổn định.
- Một document có thể chứa nhiều OCR page records.
- OCR extraction attempts khác với human review revisions; không dùng `attemptNumber` làm số revision rà soát.
- Original OCR evidence bất biến sau khi ghi.

## D02 — Confirmation granularity

- MVP xác nhận ở cấp document.
- Tất cả page records bắt buộc phải được rà và validation thành công trước khi confirm.
- Không xác nhận riêng lẻ một phần pages.
- Nếu một page mơ hồ có nhiều container hoặc không thể ánh xạ rõ từng container vào record, không tự xác nhận.
- Không âm thầm tách một page hoặc file thành nhiều business EIR documents.
- OCR/Backend phải có cách biểu diễn hoặc phát hiện tình huống nhiều container. Contract `0.3-proposed` hiện chưa cung cấp cờ ambiguity chuyên biệt; cho đến khi TV3 chốt tín hiệu tương ứng, trường hợp không thể xác định rõ phải fail closed.

## D03 — EIR lifecycle

Chỉ dùng enum Prisma `EirStatus` hiện có:

| Trạng thái hiện tại | Sự kiện | Trạng thái kế tiếp |
|---|---|---|
| `pending` | confirm hợp lệ | `confirmed` |
| `pending` | reject tường minh | `rejected` |

`confirmed` và `rejected` là trạng thái kết thúc trong MVP. Không reopen, không chuyển ngược về `pending`, và không chuyển trực tiếp giữa `confirmed` với `rejected`. Transition không được hỗ trợ phải bị từ chối rõ ràng, không ghi một phần.

## D04 — Confirm rules

Backend phải revalidate candidate ngay trước khi ghi nhận confirm. Điều kiện bắt buộc:

1. Document còn `pending`.
2. `expectedAttemptNumber` trùng OCR attempt mới nhất.
3. Expected review revision/snapshot còn hiện hành; thay đổi đồng thời phải trả conflict và không ghi.
4. Tất cả page records bắt buộc có mặt, có provenance hợp lệ và đã được validation.
5. Không có blocking validation errors.
6. Mọi record bắt buộc trả `can_confirm=true` từ lần validation hiện hành.
7. `event_time_confirmed` chỉ được truyền là `true` khi con người đã rà và xác nhận thời gian tương ứng; Backend không suy ra giá trị này từ OCR. Yêu cầu theo từng record phải khớp contract TV3 trước implementation.
8. Không còn ambiguity nhiều container.

Validation thành công chỉ cho phép thao tác confirm; không tự chuyển trạng thái. Cập nhật document, confirmed business fields và review event phải nguyên tử trong PostgreSQL, có concurrency protection. Nếu thiếu bất kỳ điều kiện nào, document giữ nguyên pending.

## D05 — Reject rules

- Reject là thao tác tường minh, chỉ áp dụng khi document đang `pending`.
- `reason` là bắt buộc, phải trim, không rỗng và có giới hạn độ dài hữu hạn. Giá trị giới hạn cụ thể phải được chốt trong DTO/API contract trước implementation; tài liệu này không tự đặt con số.
- Giữ nguyên OCR evidence và ghi review/audit event tương ứng.
- Lặp lại cùng một transition hoặc transition cạnh tranh phải trả kết quả lỗi/conflict theo contract đã thống nhất; không sửa trạng thái terminal.
- Lý do reject không được chứa dữ liệu nhạy cảm từ chứng từ nếu không cần thiết.

## D06 — Data separation

Phải giữ riêng biệt về logic và persistence:

1. `originalOcrFields`: trường OCR gốc, bất biến.
2. `candidateFields`: giá trị do người dùng sửa, theo page và review revision.
3. `validationResult`: lỗi, suggestions, review metadata và `can_confirm` của lần validate candidate đó.
4. `confirmedFields`: business fields được xác nhận ở cấp document, giữ mapping tới page provenance và source OCR attempt.
5. `reviewAudit`: các sự kiện review append-only, tách khỏi OCR attempts.

Không ghi candidate đè vào OCR JSONB. Không coi một OCR extraction attempt là một human review revision. Prisma hiện chưa có review draft/revision/audit model; implementation phải bổ sung schema riêng nếu không thể biểu diễn an toàn bằng model chuyên biệt hiện có. Không tái sử dụng `confirmedFields` để lưu draft.

## D07 — OCR suggestions

- Suggestions chỉ mang tính gợi ý.
- Không tự động áp dụng suggestion vào candidate hoặc confirmed data.
- Người dùng phải chọn tường minh để áp dụng.
- Suggestion mơ hồ cần rà thủ công, không chọn thay người dùng.
- Dù suggestion được chọn, original extracted value vẫn được giữ nguyên.

## D08 — Duplicate policy

- SHA-256 không unique toàn cục.
- Hai lần upload tường minh có thể tạo hai `PhieuEir.id` khác nhau dù nội dung giống nhau.
- Request retry và hai thao tác upload tường minh là hai khái niệm khác nhau; baseline không định nghĩa exactly-once semantics.
- Không deduplicate âm thầm bằng SHA-256.
- Giữ nguyên F3.5: không thêm unique constraint vào SHA-256; mỗi lần tạo document riêng không được sửa document trước.
- Baseline này thay thế hành vi dedupe theo hash trong **bản nháp** FR-F3-09. Lịch sử yêu cầu cũ được giữ và ghi rõ là yêu cầu draft, không xóa.

## D09 — Shipment association

- `shipmentId` là tùy chọn.
- Không tự match shipment/container từ OCR text.
- Khi association được hỗ trợ, người dùng phải chọn shipment tường minh.
- Backend kiểm tra foreign key trước khi lưu association.
- OCR validation không cập nhật trạng thái shipment, allocation hoặc Planning.

## D10 — Raw document storage

- MVP không lưu lâu dài raw uploaded files.
- `PhieuEir.storageKey` là `NULL` trừ khi một storage object thật đã được lưu bền vững.
- Không tạo storage path/URI giả; không có public raw-document download endpoint.
- Frontend có thể preview file đang được chọn trong upload session hiện tại.
- Khi session kết thúc, không bảo đảm có thể hiển thị lại source document; F3.5 chỉ lưu metadata/hash và OCR evidence, không lưu bytes.
- Object storage, production retention và deletion policy nằm ngoài phạm vi MVP này.

## D11 — OCR contract baseline

- NestJS MVP sử dụng behavior hiện được tích hợp từ OCR contract `0.3-proposed`.
- `0.3-proposed` là **implemented MVP baseline do TV5 lựa chọn**, không phải version mới và không phải phê duyệt chính thức của TV3/TV4.
- Giữ nguyên `file_id`, page records, `extracted_fields`, `validation_errors`, `suggestions`, `review_required`, `review_reasons`, `can_confirm` và OCR provenance metadata.
- `/v1/extract` trả records pending-only; `/v1/validate` có thể trả `can_confirm=true` sau validation hợp lệ. Giá trị đó không tự confirm EIR.
- Không thay đổi contract version của Python OCR trong quyết định tài liệu này.

## D12 — Security and access

- MVP chỉ chạy trong local demo cô lập và controlled testing environments.
- Dev token hiện tại là local isolation guard; không phải user authentication, role hay reviewer identity.
- OQ-17 được giải quyết **chỉ cho local MVP scope**: không có public unauthenticated EIR mutation APIs; không giả định reviewer identity, production user roles hoặc ownership.
- Không public hóa upload/confirm/reject. Không đặt sau reverse proxy, tunnel hay shared public host. Upload hiện vẫn disabled by default, chỉ bật trong development/test theo guard hiện hữu.
- Production authentication/authorization và quyền truy cập dữ liệu vẫn `PENDING_APPROVAL`.
- Nếu môi trường triển khai không thể cưỡng chế local isolation, endpoints phải fail closed.

## D13 — Audit and history

- Original OCR evidence bất biến.
- Review/audit events append-only và tách khỏi OCR attempts.
- Mỗi event lưu tối thiểu `eventType`, `occurredAt`, `documentId`, `revision`, `result` và `safeContext`.
- Với MVP không có trustworthy authenticated actor, lưu actor attribution tường minh là `unattributed`; không đưa dev token vào actor identity.
- Không ghi uploaded bytes, OCR PII hoặc secrets vào log/audit context.
- Audit identity, access audit và retention dài hạn cần được quyết định lại trước production.

## D14 — Downstream usage

- Chỉ confirmed EIR business data được dùng cho F10 statistics hoặc xử lý downstream.
- Pending OCR data và rejected documents bị loại khỏi F10/downstream.
- Không tự động cập nhật Planning, Shipments hoặc các operational records khác.

## Contract surface và implementation dependencies

Tài liệu này chốt semantics nghiệp vụ MVP ở mức TV5 baseline; không tự đặt route/HTTP shape chưa được phối hợp. Trước khi F3.6B triển khai, TV5/TV6 cần chốt endpoint, DTO, status/error mapping, expected revision và UI retry/conflict behavior. TV3 cần xác nhận representation/validation cho multi-container ambiguity và semantics của `event_time_confirmed`. TV4/team approval vẫn cần cho baseline nghiệp vụ; production auth, storage và retention tiếp tục bị hoãn.

## Mapping tài liệu

- Bản nháp và yêu cầu gốc: [BA-TV4.md](BA-TV4.md), gồm SRS v0.1, UC-03, UAT và RTM.
- TV5 integration evidence: `docs/api/tv5-ocr-extraction-integration-v1.md`, `tv5-ocr-validation-integration-v1.md`, `tv5-eir-controlled-upload-v1.md`, `tv5-eir-persistence-history-v1.md`, `tv5-eir-review-validation-v1.md`.
- Các UAT case cho baseline này được nối tiếp từ TC023 trong phần UAT của BA-TV4; tất cả vẫn `NOT_RUN` cho tới khi được thực thi.
