# UML Class Diagram — Red River BargeLink

Ngày đối chiếu: 21/12/2026. Nhánh `chore/local-research-demo-20261218`, commit `f184aad`.

## Phạm vi và nguồn

- Giữ đủ **30 tên** của sơ đồ trước: **28 class triển khai của dự án**, một kiểu đối tượng `PrismaClient` được sinh bởi Prisma và một interface NestJS `CanActivate`. Đây là một implementation view có phạm vi xác định, **không phải toàn bộ class của hệ thống** và không phải mô hình bảng DB.
- Đọc AST và TypeScript TypeChecker từ source Backend hiện tại; đối chiếu constructor parameter properties, thuộc tính, public/private/protected, method parameters, generic parameters, return types và heritage. Kiểu khai báo tường minh giữ nguyên; kiểu không khai báo được suy luận bằng compiler, không thay bằng `inferred` hoặc một DTO tự đặt tên.
- Đọc các khai báo `@Module`, providers/exports/imports và injection token. Inventory, cấu hình module, chữ ký đầy đủ và hash nguồn được lưu trong `class-source.json`; bản đọc được ở `bargelink-class-reference.html`.
- Hai file PDF cùng một file Draw.io bao gồm hai mức: CD-00 là một canvas thống nhất; CD-01–CD-06 giữ các class thuộc danh sách đã chọn trong từng module và đầy đủ thành viên khai báo tại các class đó. Reference bên ngoài module chỉ giữ tên; không phải class mới. Constructor boilerplate và thành viên kế thừa không được lặp vào class con.
- `PrismaClient` là external generated type: chỉ hiển thị `$connect`, `$disconnect`, `$queryRaw` và hai overload `$transaction` đã lấy từ resolved base type. Không tuyên bố sao chép toàn bộ generated SDK/model delegates. Các interface/type alias DTO xuất hiện trong chữ ký được giữ nguyên tên, không tự chuyển thành domain class.

## Danh sách đã xác minh

| Trang | Nhóm | Class/interface chính |
|---|---|---|
| CD-01 | Research Planning | ResearchPlanningController; ResearchPlanningService; ResearchTotalCostService; PlanningExecutionRepository; PlansService; SavedAllRoadService |
| CD-02 | Optimization | ResearchOptimizerController; ResearchOptimizerService; BreakEvenOptimizerClient; F5V2OptimizerClient |
| CD-03 | OCR/EIR | EirWorkflowService; EirLifecycleService; EirUploadService; EirReviewValidationService; EirPersistenceService; EirPersistenceRepository; OcrExtractionClient; OcrValidationClient |
| CD-04 | Authentication & Authorization | AuthController; AuthService; SessionAuthGuard; CsrfGuard; PermissionGuard; CanActivate |
| CD-05 | Logistics Master Data | RoutesService; ShipmentsService; LocationsService; TariffsService |
| CD-06 | Database Infrastructure | PrismaService; PrismaClient |

Những class khác vẫn tồn tại trong source, ví dụ `PlanningPreparationService`, `PlanningWorker`, `PlansController`, `ResearchTotalCostController`, `SavedAllRoadController`, các EIR controller/guard, `BusinessAuthorizationGuard`, `BusinessWriteAuditService`, `PasswordHasher`, các HTTP transport và controller danh mục. Inventory tham chiếu liệt kê chúng; không được đọc danh sách 30 như một thống kê toàn bộ Backend. Các nhóm ở đây là nhóm trình bày; chúng không thay thế ranh giới Nest module thực tế.

## Quan hệ UML

Số lượng sau tính trên CD-00, không cộng lặp class/edge tham chiếu giữa các trang:

| Loại | Số lượng | Căn cứ và cách vẽ |
|---|---:|---|
| Association có hướng | 32 | Class lưu tham chiếu đến instance khác bằng thuộc tính; nét liền, đầu mũi tên mở |
| Dependency | 0 | Không có constructor dependency tạm thời giữa 30 tên đã chọn |
| Generalization | 1 | `PrismaService extends PrismaClient`; nét liền, tam giác rỗng hướng về PrismaClient |
| Realization | 3 | SessionAuthGuard, CsrfGuard, PermissionGuard implements CanActivate; nét đứt, tam giác rỗng hướng về interface |
| Aggregation | 0 | Không có căn cứ sở hữu để gán hình thoi rỗng |
| Composition | 0 | Không suy diễn DI thành quyền sở hữu vòng đời |
| Tổng | **36** | Không gộp cạnh hoặc xóa quan hệ để giảm giao cắt |

CD-06 có thêm hai reference framework: `ConfigService` và `OnModuleDestroy`. Trang này biểu diễn đúng một dependency tạm thời từ constructor PrismaService đến ConfigService, một generalization đến PrismaClient và một realization đến OnModuleDestroy. Các cạnh còn lại của sáu trang module là các association/realization đã có trên tổng quan; số liệu từng trang có trong manifest.

Không dùng Crow’s Foot. Multiplicity của association được lược khỏi implementation view này: class diagram không suy ra số lượng instance/lifecycle từ Nest singleton scope. Optional attributes vẫn giữ `?`. Không đặt multiplicity cho dependency. Association và dependency không được vẽ trùng cho một liên kết.

## Các điểm sửa và giới hạn diễn giải

- 30 tên đều tìm thấy trong source/kiểu thư viện tương ứng; không đổi tên class, không tạo phương thức thay thế. Phạm vi đã chọn có **59 thuộc tính và 192 chữ ký operation**, gồm các API thư viện đã nêu trên. Toàn bộ các thành viên này có trong trang module tương ứng và tài liệu tham chiếu.
- Sơ đồ trước dùng dependency cho các liên kết constructor. Bản mới phân loại 32 liên kết được lưu thành thuộc tính là association. Giữ đúng ba realization và một generalization trong tổng quan.
- `ResearchPlanningService` giữ `prisma`, `config`, `plans`, `allRoad?`. Không thêm cạnh trực tiếp đến PlanningExecutionRepository, F5V2OptimizerClient hoặc ResearchOptimizerService nếu không có liên kết class trực tiếp trong source. Luồng gọi nghiệp vụ và các helper function không bị biến thành cạnh DI.
- `EirPersistenceRepository` giữ `prisma`, `config?`, `auth?`; vì vậy association đến AuthService là thật. `EirReviewValidationService` liên kết đến EirPersistenceService và OcrValidationClient đúng theo constructor.
- Những lifecycle interface ngoài phạm vi tổng quan được giữ trong metadata heritage/reference. CD-06 hiển thị riêng OnModuleDestroy để phân biệt realization với generalization của PrismaService.
- Các optimizer/OCR client lưu transport interface và ConfigService. Đối chiếu token/provider alias trong IntegrationsModule; không tạo association giả đến concrete transport chỉ từ việc module dùng `useExisting`.
- Không có class abstract/static member trong nhóm triển khai đã chọn cần đánh dấu nghiêng/gạch chân. Không áp dụng stereotype interface cho service hoặc class thường.

## Tổng quan đã rút gọn gì?

- Giữ mọi cạnh class trực tiếp giữa 30 tên; mỗi tên xuất hiện đúng một lần.
- Chọn thuộc tính constructor chính, tối đa bốn thuộc tính/class. Không lặp thuộc tính cache/logger hoặc chi tiết nội bộ trên tổng quan.
- Chọn đúng tên phương thức nghiệp vụ hiện có, thường một đến ba/class; ẩn parameter bằng `…` khi có tham số. Return type dài được ẩn cả phần type ở tổng quan; không thay bằng kiểu giả. Tên, visibility và chữ ký đầy đủ ở module/reference.
- Không đưa CRUD lặp lại, private helpers, expanded anonymous return shapes hoặc generated SDK đầy đủ lên tổng quan. Các phương thức khai báo của 28 class và CanActivate không bị mất ở bản chi tiết.
- Nhãn nhóm ngắn trong header giúp nhận biết module; không dùng nhiều khung package lồng nhau, icon, title banner hoặc ghi chú nội bộ trên hình.

## Bố cục, render và in

- Tổng quan: lưới 6 cột × 5 hàng, canvas **2660 × 1752**, PNG **5320 × 3504**. Khung 320 px, tên class 18 px, thuộc tính/phương thức 16 px Arial, ba ngăn; trắng đen, không bo góc. Chiều cao tự theo nội dung, riêng hub PrismaService chừa đủ các điểm neo khác nhau.
- Chi tiết: ba hoặc hai cột, chiều cao theo nội dung; sắp xếp thủ công theo nhóm và cân lại các cột. Không dùng một hàng cao bằng class lớn nhất cho mọi cột. Đường nối dùng các waypoint tường minh và điểm neo riêng trên các cạnh.
- Đã render **cả 7 trang** bằng Chromium, đo glyph bằng `getBBox()`; **0 chữ tràn canvas/class/ngăn, 0 chữ đè nhau, 0 đường xuyên chữ/class, 0 giao cắt hoặc tiếp xúc giữa các cạnh, 0 đoạn song song cách nhau dưới 16 px**. Kiểm tra đầu mũi tên nằm ngoài khung và đúng hướng UML. Chữ ký chi tiết sau khi wrap bảo toàn toàn bộ ký tự không phải khoảng trắng.
- Đã kiểm tra native Draw.io: 7 trang, class là object chứa các text/compartment; connector là native edge có source/target, marker và waypoint, không nhúng ảnh phẳng. Chưa thử kéo class trong GUI Draw.io; không tuyên bố đã kiểm thử thao tác GUI.
- Đã xuất PDF vector, text chọn/copy được, nhúng Arial, không có ảnh raster trong PDF; có 6 bookmark cho PDF module. Đã render lại PDF bằng Poppler và xem từng trang cùng bản native-pixel của HTML.
- Không ép toàn bộ 30 lớp xuống A3 vì chữ thành viên chỉ còn khoảng 7 pt. Bản tổng quan chọn A1 ngang, chữ thành viên 14.17 pt; chi tiết chọn khổ bao A1/A2/A3 theo lượng thông tin rồi cắt lề trắng dư theo tỷ lệ canvas, chữ thành viên tối thiểu 10.35 pt. Vì vậy trang PDF chi tiết là khổ kỹ thuật đã cắt lề, không phải toàn bộ trang đều giữ kích thước ISO nguyên bản. Nhãn module nhỏ hơn thành viên. Giữ nguyên vector khi phóng to; nên dùng bản tổng quan trong nội dung chính và các trang module ở phụ lục.
- Helper `verify_geometry.py` của skill trả 0 findings trên cả 7 trang. `self_check.py` dùng ước lượng chiều rộng cố định 0.60em, còn báo các cảnh báo rộng chữ (21 ở tổng quan); **không đánh PASS cho helper này**. Đo Arial thực bằng Chromium và kiểm tra bounding box trên PDF xác nhận các dòng đó nằm trong khung. Chi tiết số cảnh báo và stdout được lưu trong `class-source.json`.

## File và bảo toàn

- `RedRiver_ClassDiagram.drawio`: CD-00 + CD-01–CD-06, chỉnh sửa được.
- `RedRiver_ClassDiagram_TongQuan.pdf`: tổng quan một trang vector.
- `RedRiver_ClassDiagram_ChiTiet.pdf`: sáu trang module vector.
- `RedRiver_ClassDiagram_TongQuan.png`: ảnh tổng quan độ phân giải cao.
- `bargelink-class-diagram.html/.svg/.png`: đường dẫn xem tương thích hiện tại.
- `bargelink-class-reference.html`, `class-source.json`: chữ ký, inventory, nguồn và kết quả kiểm tra.
- Bản cũ được giữ nguyên trong `archive/class-before-redesign-2026-12-21/`; các diagram khác được bảo toàn. ZIP và trang điều hướng được cập nhật.

Không sửa source chức năng, Prisma schema, migration, dữ liệu hoặc DB. Không chạy application test vì không đổi ứng dụng; không commit/push/stash.
