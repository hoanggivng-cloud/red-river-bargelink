# Excel Import v1 (đề xuất)

**Trạng thái contract:** đề xuất triển khai của TV5; cần Technical Lead review và phê duyệt trước khi xem là contract nghiệp vụ đã chốt.

Excel Import v1 nhận workbook XLSX qua API. PR này không thêm CSV import, Excel export, nhập dữ liệu TV1, hay API tải template. Không dùng dữ liệu trong `data/processed/locations.csv` để tạo node logistics vận hành: tọa độ trong tệp hiện chưa được xác minh. Việc nhập các điểm này vào production không được hỗ trợ cho tới khi có mapping dữ liệu được phê duyệt.

## Template

Template trống, version-controlled tại [`docs/templates/excel-import-v1.xlsx`](../templates/excel-import-v1.xlsx). Lấy file bằng cách clone/cập nhật repository và mở workbook bằng ứng dụng bảng tính. Không dùng file cục bộ trong `outputs/` làm nguồn template. Workbook chỉ chứa sheet và header mẫu, không có bản ghi hoặc dữ liệu operational.

Giữ nguyên tên sheet và header, rồi thêm dữ liệu từ hàng 2. Ngày giờ phải nhập dưới dạng chuỗi ISO 8601 có timezone, ví dụ `2026-12-01T08:00:00Z` hoặc `2026-12-01T15:00:00+07:00`. `amountVnd` phải nhập dưới dạng text chỉ gồm chữ số để bảo toàn numeric(18,0). Tọa độ là số WGS84; longitude nằm ở cột `longitude`, latitude ở `latitude`.

## Endpoint và chế độ chạy

`POST /api/v1/imports/excel` nhận `multipart/form-data`:

| Field    | Yêu cầu                    | Mô tả                                                              |
| -------- | -------------------------- | ------------------------------------------------------------------ |
| `file`   | Bắt buộc                   | Workbook `.xlsx`.                                                  |
| `dryRun` | Tùy chọn, mặc định `false` | `true` chỉ kiểm tra workbook và dữ liệu; không mở transaction ghi. |

Import bình thường chỉ bắt đầu ghi sau khi kiểm tra toàn bộ workbook. Các insert chạy trong một transaction PostgreSQL ở mức `Serializable`; lỗi giữa chừng làm rollback toàn bộ. Xung đột đồng thời được trả về lỗi conflict; API không tự retry transaction. Mã trạng thái HTTP của POST hiện là `201` khi validation-only hoặc import thành công.

Response lỗi validation/conflict có `code`, `status`, `totalRows`, `rowCounts` và danh sách `errors`; mỗi lỗi chỉ ra `sheet`, `row`, `field`, `message`. Lỗi thường gặp gồm sai tên/header sheet, thiếu hoặc sai kiểu dữ liệu, enum không hợp lệ, tọa độ ngoài WGS84, mã trùng, FK không tìm thấy, thời gian không hợp lệ và xung đột unique/constraint. Conflict với dữ liệu đã có không ghi đè bản ghi.

## Workbook và cột

Chỉ nhận các sheet dưới đây. Có thể chỉ nhập một số sheet; không bắt buộc đủ bốn sheet.

| Sheet       | Header theo đúng thứ tự                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Locations` | `code, name, nodeType, province, address, longitude, latitude, isActive, dataLabel, sourceName, sourceUrl, sourceRetrievedAt`                        |
| `Routes`    | `code, originCode, destinationCode, mode, distanceKm, durationHours, dataLabel, sourceName, sourceUrl, sourceRetrievedAt`                            |
| `Tariffs`   | `code, name, mode, feeKind, basis, amountVnd, routeCode, validFrom, validTo, dataLabel, sourceName, sourceUrl, sourceRetrievedAt`                    |
| `Shipments` | `referenceCode, originCode, destinationCode, containers20ft, containers40ft, readyAt, cutoffAt, dataLabel, sourceName, sourceUrl, sourceRetrievedAt` |

Các giá trị enum phải dùng chính xác giá trị trong schema: `nodeType` là `industrial_cluster`, `icd`, `seaport`, `inland_port`, `other`; `mode` là `road` hoặc `waterway`; `feeKind` là `linehaul`, `fixed_trip`, `variable`, `first_mile`, `last_mile`, `handling`, `other`; `basis` là `per_container`, `per_teu`, `per_trip`; `dataLabel` là `real`, `estimated`, `synthetic`.

`sourceName` bắt buộc. `sourceUrl`, `sourceRetrievedAt`, `province`, `address`, `distanceKm`, `durationHours`, `routeCode`, `validTo` và `referenceCode` có thể để trống theo quy tắc của entity. `amountVnd` là chuỗi số nguyên không dấu, tối đa 18 chữ số. Số lượng container là số nguyên không âm và tổng số container phải lớn hơn 0.

## Thứ tự nhập và tham chiếu

Importer xử lý sheet theo thứ tự `Locations` → `Routes` → `Tariffs` → `Shipments`, bất kể thứ tự sheet trong workbook. Route và shipment tham chiếu location bằng `originCode`/`destinationCode`; tariff tham chiếu route bằng `routeCode` (có thể rỗng). Mã tham chiếu phải khớp chính xác một mã ở sheet được nhập cùng workbook hoặc bản ghi đã tồn tại. Importer không suy đoán FK theo tên và không tự tạo bản ghi tham chiếu bị thiếu.

Chế độ ghi là **insert-only**. Không upsert, không ghi đè bản ghi đang có và không xóa dữ liệu hiện tại. Workbook được kiểm tra duplicate trong file và xung đột với database trước khi insert; database constraints vẫn là lớp bảo vệ cuối cùng.

## Giới hạn file

- Tối đa 5 MiB cho upload.
- Tối đa 4 sheet; chỉ tên `Locations`, `Routes`, `Tariffs`, `Shipments`.
- Tối đa 14 cột, 5.000 dòng dữ liệu mỗi sheet và 20.000 dòng toàn workbook.
- Chỉ XLSX hợp lệ; sheet ẩn, công thức, hyperlink, macro/external links và active content không được chấp nhận.
- Workbook được xử lý trong bộ nhớ request; file upload không được lưu lâu dài.

## Provenance và giới hạn tích hợp dữ liệu

Mỗi dòng nhập phải khai báo `dataLabel` và `sourceName`; URL và thời điểm truy xuất nguồn có thể rỗng. Đây là provenance cấp bản ghi theo schema v1, không biểu diễn mức xác minh riêng cho từng trường.

`data/processed/locations.csv` hiện chứa các tọa độ chưa xác minh, trong đó có điểm chỉ là tham chiếu đường tiếp cận; không được coi các dòng này là node logistics operational. `data/processed/nodes.csv` hiện chưa có node đã xác minh. CSV integration của TV1 không thuộc PR này. Không chuyển đổi hoặc nhập các CSV đó cho đến khi mapping provenance/trạng thái được Technical Lead phê duyệt.

## Assumptions cần review

- Endpoint, tên sheet/header, `dryRun`, giới hạn upload và response là contract v1 đề xuất của TV5, chưa được Technical Lead phê duyệt.
- Import insert-only; FK dùng mã chính xác; bản ghi đã tồn tại gây conflict.
- Với biểu phí, importer kiểm tra khoảng hiệu lực dạng `[validFrom, validTo)` cho cùng `code` và cùng route (bao gồm route rỗng). Đây là quy tắc triển khai hiện tại cần Technical Lead xác nhận.
- Không có xử lý background job, staging table hoặc endpoint tải template.
