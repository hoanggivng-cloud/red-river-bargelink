# AUDIT TV6 — KIỂM KÊ TOÀN BỘ TIẾN ĐỘ FRONTEND (RED RIVER BARGELINK)

- **Ngày kiểm kê:** 2026-12-06 *(cập nhật lần cuối: 2026-12-08 tại TV6-11C)*
- **Người thực hiện phần việc:** Nguyễn Thị Quỳnh Giang (TV6 — Frontend / UI-UX / Visualization)
- **Phạm vi kiểm kê:** `apps/frontend/` đối chiếu với `AGENTS.md`, `PROJECT_MEMORY.md`, `README.md`, `docs/`, `apps/backend/`, `services/optimizer/`, `services/ocr/` và `data/` trong snapshot workspace hiện tại.
- **Trạng thái Git (Mục 16):** Kiểm tra `Test-Path .git` trả **`False`**. Workspace hiện tại là bản xuất không có thư mục `.git`, do đó **không thể xác minh branch đang mở, commit hash, lịch sử commit hoặc `git diff` so với upstream**.

---

## Quy ước trạng thái kiểm chứng

| Nhãn | Ý nghĩa áp dụng trong báo cáo |
|---|---|
| `IMPLEMENTED` | Mã nguồn giao diện, types, state, xử lý lỗi và kiểm tra tĩnh (`lint`, `typecheck`, `build`) đã hoàn tất trong `apps/frontend/`. |
| `UI TEST PASS` | Đã kiểm thử bấm tương tác trực tiếp trên DOM trình duyệt thực (Chrome). **Hiện chưa đạt ở bất kỳ màn hình nào.** |
| `MOCK TEST PASS` | Đã chạy kiểm thử tự động (programmatic qua Vite SSR runner `node --input-type=module`) đối với service/helper/fixture của `MockDataService`. |
| `API INTEGRATION PASS` | Đã chạy kiểm thử tích hợp end-to-end với NestJS Backend + PostgreSQL + Python services thật. **Hiện chưa đạt ở bất kỳ màn hình nào.** |
| `BLOCKED` | Bị chặn do thiếu dependency từ thành viên khác (TV1, TV2, TV3, TV5) hoặc thiếu điều kiện môi trường (Chrome DevTools / Backend chưa chạy). |
| `NOT IMPLEMENTED` | Chưa triển khai giao diện nghiệp vụ (hiện mới có khung placeholder hoặc chưa có màn hình). |
| `NOT RUN` | Chưa thực hiện bước kiểm thử tương ứng. |

---

## 1. Cấu trúc thư mục Frontend hiện tại

Gốc Frontend: `apps/frontend/` (tổng cộng 65 file mã nguồn, cấu hình và tài sản tĩnh ngoài `node_modules/` và `dist/`).

```text
apps/frontend/
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── README.md
├── eslint.config.js
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── public/
│   ├── eir-fixtures/                     # Bản sao fixture synthetic từ services/ocr/tests/fixtures/
│   │   ├── icd_bad_check_digit.pdf
│   │   ├── icd_missing_time.pdf
│   │   ├── icd_scan_pdf.pdf
│   │   ├── icd_valid_barge.pdf
│   │   ├── port_image_jpg.jpg
│   │   └── port_valid_truck.pdf
│   └── templates/
│       └── excel-import-v1.xlsx          # Bản sao docs/templates/excel-import-v1.xlsx
└── src/
    ├── App.css
    ├── App.tsx
    ├── HealthStatus.tsx
    ├── index.css
    ├── main.tsx
    ├── api/
    │   ├── catalog.ts
    │   ├── client.ts
    │   ├── plans.ts
    │   └── shipments.ts
    ├── components/
    │   ├── catalog/
    │   │   ├── LocationFormModal.tsx
    │   │   ├── LocationsTab.tsx
    │   │   ├── ProvenanceBlock.tsx
    │   │   ├── RouteFormModal.tsx
    │   │   ├── RoutesTab.tsx
    │   │   ├── TariffFormModal.tsx
    │   │   └── TariffsTab.tsx
    │   ├── eir/
    │   │   └── EirWorkspace.tsx
    │   ├── icons/
    │   │   └── AppIcons.tsx
    │   ├── layout/
    │   │   └── AppShell.tsx
    │   ├── planning/
    │   │   ├── BreakevenPanel.tsx
    │   │   └── WeeklyPlanningPanel.tsx
    │   ├── shipments/
    │   │   ├── ExcelImportModal.tsx
    │   │   └── ShipmentFormModal.tsx
    │   └── ui/
    │       ├── ConfirmDeleteDialog.tsx
    │       ├── FeedbackBanner.tsx
    │       ├── ModalDialog.tsx
    │       ├── PageHeader.tsx
    │       ├── PaginationBar.tsx
    │       ├── SectionCard.tsx
    │       ├── StateNotice.tsx
    │       └── StatusBadge.tsx
    ├── config/
    │   └── navigation.ts
    ├── context/
    │   ├── DataModeContext.tsx
    │   ├── dataModeStore.ts
    │   └── useDataMode.ts
    ├── data/
    │   ├── mockBreakevenFixtures.ts
    │   ├── mockCatalogAndShipments.ts
    │   ├── mockEirFixtures.ts
    │   └── mockPlanningFixtures.ts
    ├── hooks/
    │   └── useHealthStatus.ts
    ├── pages/
    │   ├── CatalogPage.tsx
    │   ├── ComparisonPage.tsx
    │   ├── EirPage.tsx
    │   ├── OverviewPage.tsx
    │   ├── PlanningPage.tsx
    │   ├── ResultsPage.tsx
    │   ├── ShipmentsPage.tsx
    │   └── WhatIfPage.tsx
    ├── services/
    │   ├── apiDataService.ts
    │   ├── dataService.ts
    │   └── mockDataService.ts
    ├── types/
    │   ├── breakeven.ts
    │   ├── catalog.ts
    │   ├── eir.ts
    │   ├── planning.ts
    │   └── shipments.ts
    └── utils/
        ├── breakevenHelpers.ts
        ├── eirValidation.ts
        ├── formatters.ts
        └── planningHelpers.ts
```

**Dependencies trong `apps/frontend/package.json`:** chỉ có `react` (`^19.2.8`) và `react-dom` (`^19.2.8`). Chưa cài đặt `leaflet`, `@types/leaflet`, thư viện biểu đồ hay thư viện parse Excel phía client.

---

## 2. Danh sách file tạo mới / chỉnh sửa theo từng nhiệm vụ (TV6-01 đến TV6-06A)

> Ghi chú xác minh: Do workspace không có `.git`, phân bổ theo nhiệm vụ dưới đây được đối chiếu giữa hiện trạng file trên đĩa và nhật ký thực hiện của phiên làm việc. Nhiệm vụ **`TV6-06A` chưa từng được yêu cầu hoặc thực hiện** trong workspace này.

| Nhiệm vụ | Nội dung chính | File tạo mới | File chỉnh sửa |
|---|---|---|---|
| **TV6-01** | Nền tảng giao diện navy/trắng, layout sidebar/topbar, 8 màn hình khung, Health API | `src/config/navigation.ts`, `src/hooks/useHealthStatus.ts`, `src/components/icons/AppIcons.tsx`, `src/components/layout/AppShell.tsx`, `src/components/ui/{PageHeader,SectionCard,StateNotice,StatusBadge}.tsx`, `src/pages/{OverviewPage,ShipmentsPage,EirPage,PlanningPage,ResultsPage,ComparisonPage,WhatIfPage,CatalogPage}.tsx` | `index.html`, `src/api/client.ts`, `src/App.tsx`, `src/HealthStatus.tsx`, `src/index.css`, `src/App.css` |
| **TV6-02** | F1 Danh mục (Địa điểm, Tuyến vận tải, Biểu phí) CRUD, lọc, phân trang | `src/types/catalog.ts`, `src/api/catalog.ts`, `src/utils/formatters.ts`, `src/components/ui/{ModalDialog,PaginationBar,ConfirmDeleteDialog,FeedbackBanner}.tsx`, `src/components/catalog/{ProvenanceBlock,LocationsTab,LocationFormModal,RoutesTab,RouteFormModal,TariffsTab,TariffFormModal}.tsx` | `src/api/client.ts`, `src/components/icons/AppIcons.tsx`, `src/pages/CatalogPage.tsx`, `src/pages/OverviewPage.tsx`, `src/config/navigation.ts`, `src/App.css` |
| **TV6-03** | F2 Quản lý Lô hàng & Import Excel (`.xlsx`, `dryRun=true/false`) | `src/types/shipments.ts`, `src/api/shipments.ts`, `src/components/shipments/{ShipmentFormModal,ExcelImportModal}.tsx`, `public/templates/excel-import-v1.xlsx` | `src/api/client.ts`, `src/api/catalog.ts`, `src/components/catalog/RoutesTab.tsx`, `src/pages/ShipmentsPage.tsx`, `src/pages/OverviewPage.tsx`, `src/config/navigation.ts`, `src/App.css` |
| **TV6-03A** | Tách kiến trúc `ApiDataService` / `MockDataService`, nút `API Mode \| Mock Mode` | `src/services/{dataService,apiDataService,mockDataService}.ts`, `src/data/mockCatalogAndShipments.ts`, `src/context/{dataModeStore,DataModeContext,useDataMode}.ts` | `src/App.tsx`, `src/HealthStatus.tsx`, `src/components/layout/AppShell.tsx`, `src/pages/{CatalogPage,ShipmentsPage}.tsx`, `src/components/catalog/{LocationsTab,RoutesTab,TariffsTab,LocationFormModal,RouteFormModal,TariffFormModal}.tsx`, `src/components/shipments/{ShipmentFormModal,ExcelImportModal}.tsx`, `src/App.css` |
| **TV6-04** | F4 Hòa vốn nhanh trong `PlanningPage` + đồng bộ nhãn Mock ở F1/F2 | `src/types/breakeven.ts`, `src/data/mockBreakevenFixtures.ts`, `src/components/planning/BreakevenPanel.tsx` | `src/pages/PlanningPage.tsx`, `src/config/navigation.ts`, `src/App.css`, `src/components/catalog/{LocationsTab,LocationFormModal,RoutesTab,TariffsTab}.tsx`, `src/pages/ShipmentsPage.tsx` |
| **TV6-04A** | Sửa nhất quán dữ liệu cont F4 (20ft/40ft/hỗn hợp), tách kiểm tra đầu vào vs fixture, rà phân loại phí D11, xóa kết quả cũ | `src/utils/breakevenHelpers.ts` | `src/types/breakeven.ts`, `src/data/mockBreakevenFixtures.ts`, `src/components/planning/BreakevenPanel.tsx`, `src/App.css` |
| **TV6-05** | F3 Số hóa chứng từ EIR & xác nhận OCR | `src/types/eir.ts`, `src/utils/eirValidation.ts`, `src/data/mockEirFixtures.ts`, `src/components/eir/EirWorkspace.tsx`, `public/eir-fixtures/*` (6 file PDF/JPG của TV3) | `src/pages/EirPage.tsx`, `src/services/{dataService,mockDataService,apiDataService}.ts`, `src/config/navigation.ts`, `src/App.css` |
| **TV6-05A** | Sửa lỗi Vite file watcher `EBUSY` & reload `dist/index.html` + guard `ObjectURL` | (không) | `vite.config.ts`, `src/components/eir/EirWorkspace.tsx` |
| **TV6-06** | F5 Lập kế hoạch tuần trong `PlanningPage` & chuẩn bị đầu ra cho F6 | `src/types/planning.ts`, `src/api/plans.ts`, `src/utils/planningHelpers.ts`, `src/data/mockPlanningFixtures.ts`, `src/components/planning/WeeklyPlanningPanel.tsx` | `src/pages/PlanningPage.tsx`, `src/services/{dataService,mockDataService,apiDataService}.ts`, `src/config/navigation.ts`, `src/App.css` |
| **TV6-06A** | — | Chưa tồn tại yêu cầu hoặc mã nguồn trong workspace | — |

---

## 3. Chức năng đã triển khai theo module (F1–F5 & trạng thái F6–F13)

| Chức năng | Mức | Trạng thái | Chi tiết thực tế trong mã nguồn |
|---|---|---|---|
| **Foundation** (`OverviewPage`, `HealthStatus`, `AppShell`) | — | `IMPLEMENTED` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | 8 màn hình điều hướng hash (`#/overview` .. `#/catalog`), `GET /api/v1/health`, bảng mức sẵn sàng API, chuyển đổi `API Mode \| Mock Mode` trên header. |
| **F1 — Danh mục** (`CatalogPage`, `LocationsTab`, `RoutesTab`, `TariffsTab`) | P0 | `IMPLEMENTED` · `MOCK TEST PASS` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | 3 tab (Địa điểm, Tuyến vận tải, Biểu phí): tìm kiếm debounce, lọc theo DTO, phân trang, xem chi tiết + `ProvenanceBlock`, thêm/sửa/xóa có xác nhận, tách bạch `isActive` với `logistics_ready = false` / `PENDING`. |
| **F2 — Lô hàng & Excel** (`ShipmentsPage`, `ShipmentFormModal`, `ExcelImportModal`) | P0 | `IMPLEMENTED` · `MOCK TEST PASS` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | Tìm kiếm, lọc điểm đi/điểm đến/`dataLabel`, phân trang, preview TEU (`20ft + 2*40ft`), CRUD đầy đủ, tải mẫu `excel-import-v1.xlsx`, kiểm tra `dryRun=true` trước khi `dryRun=false` qua `POST /api/v1/imports/excel`. |
| **F3 — OCR EIR** (`EirPage`, `EirWorkspace`) | P0 | `IMPLEMENTED` · `MOCK TEST PASS` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | Upload cục bộ kiểm tra ≤10 MB, ảnh ≤25 MP, magic bytes; giải phóng `ObjectURL`; 2 cột (trái: xem PDF/JPG TV3; phải: sửa 8 trường `ExtractedFields`, confidence, `needs_review_fields`, lỗi `blocking` vs `VEHICLE_UNKNOWN`, nút áp dụng gợi ý thủ công, bắt buộc bấm Kiểm tra lại trước Confirm, hỗ trợ `pending`/`confirmed`/`rejected`, đa trang). Chặn giả OCR trên file cục bộ; không dùng `localStorage`/log nội dung. |
| **F4 — Hòa vốn nhanh** (`PlanningPage` tab F4, `BreakevenPanel`) | P0 | `IMPLEMENTED` · `MOCK TEST PASS` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | Chọn lô F2 hoặc nhập tay; nhập tùy chọn `β`, `π` (D14); danh sách biểu phí hợp nhất theo `mode`/`feeKind`/đơn vị (không xếp nhầm `KCN → ICD` vào đường bộ thẳng); tách kiểm tra đầu vào (`INSUFFICIENT_DATA`) vs xem fixture cố định (chặn gắn fixture 20ft cho lô 40ft/hỗn hợp); giữ nguyên chuỗi `"50/3"` (D9), tách `breakeven_point` với `p*`; gỡ kết quả cũ khi đổi đầu vào. |
| **F5 — Lập kế hoạch tuần** (`PlanningPage` tab F5, `WeeklyPlanningPanel`) | P0 | `IMPLEMENTED` · `MOCK TEST PASS` · `UI TEST NOT RUN` · `API INTEGRATION NOT RUN` | Chọn đa lô F2, lọc và đánh dấu lô hỗn hợp `20ft+40ft` chưa đủ ĐK `f5-offline.1`; tổng hợp `20ft/40ft/TEU` và cửa sổ `min(readyAt)..max(cutoffAt)`; chọn `objectiveMode` (`cheapest` vs `balanced`/`green` chờ TV1), nhập thủ công `β`, `ε`, `K`, `randomSeed` (không mặc định giả); tách Preflight vs mẫu DTO contract vs Read API thật `GET /api/v1/plans`; tạo `F6PlanResultBundle`. |
| **F6 — Kết quả (Bản đồ, Gantt, Bảng)** | P0 | `NOT IMPLEMENTED` (`Khung TV6-01`) | `ResultsPage.tsx` mới có khung 4 tab placeholder và `StateNotice`. |
| **F7 — So sánh & CO₂e** | P0 | `NOT IMPLEMENTED` (`Khung TV6-01`) | `ComparisonPage.tsx` mới có khung 3 kịch bản đối chứng và vùng đường đánh đổi F11. |
| **F8–F13 (P1)** | P1 | `NOT IMPLEMENTED` | F8 (`Khóa lô`), F9 (`Chia chi phí TEU`), F10 (`Thống kê EIR`), F11 (`CO₂e`), F12 (`WhatIfPage` khung), F13 (`Xuất báo cáo`) chưa triển khai nghiệp vụ. |

---

## 4. Kiến trúc `MockDataService` và `ApiDataService`

- **Giao diện hợp đồng chung (`src/services/dataService.ts`):** Interface `CatalogAndShipmentDataService` quy định chung chữ ký phương thức cho F1 (`Locations`, `Routes`, `Tariffs`), F2 (`Shipments`, `importExcelWorkbook`), F3 (`listEirDocuments`, `loadEirFixtureScenario`, `validateEirRecord`, `decideEirRecord`) và F5 (`listPlans`, `getPlanDetail`, `listPlanAllocations`, `createWeeklyPlan`, `loadMockPlanScenario`).
- **Quản lý chế độ (`src/context/DataModeContext.tsx`):**
  - Mặc định **`dataMode = 'api'`** — không tự động fallback sang Mock khi Backend lỗi hoặc offline.
  - Khi bật `Mock Mode`, `AppShell` hiển thị thanh điều khiển `MOCK DATA` cho phép chọn `mockSimulation` (`normal | slow | empty | error`), `Reset dữ liệu Mock`, và quay về `API Mode`.
  - Riêng `HealthStatus.tsx` luôn phản ánh `GET /api/v1/health` thật và cảnh báo rõ không giả lập Backend online trong Mock Mode.
- **`ApiDataService` (`src/services/apiDataService.ts`):**
  - Gọi trực tiếp `src/api/catalog.ts`, `src/api/shipments.ts`, `src/api/plans.ts` tới NestJS `/api/v1`.
  - Chủ động chặn các thao tác chưa có endpoint (`createEir*` -> `EIR_API_NOT_IMPLEMENTED`, `createWeeklyPlan` -> `PLAN_WRITE_API_NOT_IMPLEMENTED`) bằng `ApiClientError` HTTP `501` — không gọi endpoint không tồn tại và không gọi trực tiếp Python service.
- **`MockDataService` (`src/services/mockDataService.ts`):**
  - Lưu trữ in-memory (`MockStore`), hoàn toàn tách biệt với Backend và **không dùng `localStorage`** cho dữ liệu nghiệp vụ/EIR.
  - Mô phỏng độ trễ (`1200ms` ở `slow`), danh sách rỗng (`empty`), lỗi HTTP (`500` ở `error`, `409` khi xóa bản ghi đang được tham chiếu như `KCN001`, `PORT001_GATE`, `MOCK-SYN-KCN001-20`, `422` khi confirm EIR có lỗi blocking, `503` cho `OCR_ENGINE_UNAVAILABLE`).
  - Không chạy thuật toán F4 hòa vốn hay F5 MILP bằng TypeScript (`createWeeklyPlan` ném `MOCK_MILP_NOT_SIMULATED`).

---

## 5. Danh sách API đã tích hợp, đang chờ và chưa có implementation

| Nhóm | Endpoint / Service | Trạng thái Backend | Trạng thái Frontend |
|---|---|---|---|
| **Health** | `GET /api/v1/health` | `IMPLEMENTED` (`HealthController`) | Tích hợp thật (`useHealthStatus`, `HealthStatus`) |
| **F1 Địa điểm** | `GET/POST/PATCH/DELETE /api/v1/locations`, `GET /locations/:id` | `IMPLEMENTED` (`LocationsController`) | Tích hợp trong `src/api/catalog.ts` (`API INTEGRATION NOT RUN`) |
| **F1 Tuyến** | `GET/POST/PATCH/DELETE /api/v1/routes`, `GET /routes/:id` | `IMPLEMENTED` (`RoutesController`) | Tích hợp trong `src/api/catalog.ts` (`API INTEGRATION NOT RUN`) |
| **F1 Biểu phí** | `GET/POST/PATCH/DELETE /api/v1/tariffs`, `GET /tariffs/:id` | `IMPLEMENTED` (`TariffsController`) | Tích hợp trong `src/api/catalog.ts` (`API INTEGRATION NOT RUN`) |
| **F2 Lô hàng** | `GET/POST/PATCH/DELETE /api/v1/shipments`, `GET /shipments/:id` | `IMPLEMENTED` (`ShipmentsController`) | Tích hợp trong `src/api/shipments.ts` (`API INTEGRATION NOT RUN`) |
| **F2 Excel** | `POST /api/v1/imports/excel` (`dryRun`) | `IMPLEMENTED` (`ImportsController`; `excel-import-v1.md` đang chờ Tech Lead duyệt) | Tích hợp trong `src/api/shipments.ts` (`API INTEGRATION NOT RUN`) |
| **F6 Đọc kế hoạch** | `GET /api/v1/plans`, `GET /plans/:id`, `GET /plans/:id/allocations` | `IMPLEMENTED` (`PlansController`) | Tích hợp trong `src/api/plans.ts` (`API INTEGRATION NOT RUN`) |
| **F1 Chuyến sà lan / Tham số** | `/api/v1/barge-trips`, nhà xe, mùa/CO₂e | `NOT IMPLEMENTED` (Prisma có `ChuyenSaLan` nhưng không có module NestJS) | Báo thiếu ở F1 & F5 (`BLOCKED`) |
| **F3 EIR & OCR** | Public `/api/v1/eir/*` (NestJS) · Internal `/v1/extract`, `/v1/validate` (Python OCR) | NestJS: `NOT IMPLEMENTED` · Python OCR: `IMPLEMENTED` theo `v0.2-proposed` (chờ TV5 duyệt) | `EirWorkspace` chặn gọi trực tiếp Python OCR, trả `501 EIR_API_NOT_IMPLEMENTED` ở API Mode |
| **F4 Hòa vốn** | `POST /api/v1/hoa-von` (NestJS) · `POST /v1/breakeven` (Optimizer) | `NOT IMPLEMENTED` (cả NestJS và `breakeven.py` đều chưa có; D1–D14 chưa chốt) | `BreakevenPanel` chặn gửi request ở API Mode (`BLOCKED`) |
| **F5 Tạo kế hoạch** | `POST /api/v1/plans` (NestJS) · `POST /internal/v1/f5/solve` (Optimizer) | `NOT IMPLEMENTED` (`planning-write-api-v1.md` ở mức PROPOSED; `milp.py` là stub) | `apiDataService.createWeeklyPlan` trả `501 PLAN_WRITE_API_NOT_IMPLEMENTED` (`BLOCKED`) |
| **F7 / F12 / F13** | So sánh đối chứng, What-if, Xuất báo cáo | `NOT IMPLEMENTED` | Khung placeholder TV6-01 |

---

## 6. Danh sách DTO, Types và Enum đang sử dụng

- **Shared HTTP/Error (`src/api/client.ts`):** `PaginatedResponse<T>`, `PaginationMeta`, `BackendErrorPayload`, `ImportIssue`, `ImportRowCounts`, `ApiClientError`, `Health`, `HealthState`, `ServiceStatus`.
- **F1 Danh mục (`src/types/catalog.ts`):**
  - Enums/Const: `NODE_TYPES` (`industrial_cluster | icd | seaport | inland_port | other`), `TRANSPORT_MODES` (`road | waterway`), `FEE_KINDS` (`linehaul | fixed_trip | variable | first_mile | last_mile | handling | other`), `FEE_BASES` (`per_container | per_teu | per_trip`), `DATA_LABELS` (`real | estimated | synthetic`).
  - DTOs: `LocationRecord`, `CreateLocationInput`, `UpdateLocationInput`, `ListLocationsQuery`, `RouteLocationSummary`, `RouteRecord`, `CreateRouteInput`, `UpdateRouteInput`, `ListRoutesQuery`, `TariffRouteSummary`, `TariffRecord`, `CreateTariffInput`, `UpdateTariffInput`, `ListTariffsQuery`.
- **F2 Lô hàng (`src/types/shipments.ts`):** `ShipmentRecord`, `CreateShipmentInput`, `UpdateShipmentInput`, `ListShipmentsQuery`, `ExcelImportSuccessResponse`, `POSTGRES_INTEGER_MAX`.
- **F3 EIR (`src/types/eir.ts`):** `OCR_CONTRACT_VERSION = '0.2-proposed'`, `EIR_SOURCE_KINDS` (`pdf_text | pdf_scan | image`), `EIR_RECORD_STATUSES` (`pending | confirmed | rejected`), `EIR_TRANSACTION_TYPES` (`GATE_OUT | GATE_IN`), `EIR_VEHICLE_MODES` (`truck | barge | unknown`), `EirExtractedFields` (đúng 8 trường nullable của `schemas.py`), `EirFieldError`, `EirSuggestion`, `EirRecord`, `EirExtractResponse`, `EirValidateResponse`, `EirDocumentItem`, `MockEirScenarioKey`.
- **F4 Hòa vốn (`src/types/breakeven.ts`):** `BREAKEVEN_STATUSES` (`OK | NO_BREAKEVEN | INSUFFICIENT_DATA | BARGE_RISK_INFEASIBLE | BARGE_CAPACITY_INFEASIBLE`), `BreakevenAppliesTo` (`ROAD | MULTIMODAL | COMMON | PENDING`), `ContainerProfile`, `FixtureContainerScope`, `BreakevenExecutionMode`, `BreakevenFeeItem`, `BreakevenResponse`, `MockBreakevenScenarioKey`.
- **F5 & F6 (`src/types/planning.ts`):** `PLAN_STATUSES` (`queued | running | succeeded | feasible | infeasible | timed_out | failed`), `OBJECTIVE_MODES` (`cheapest | balanced | green`), `ASSIGNMENT_MODES` (`truck | barge`), `PlanSummaryRecord`, `PlanAssignmentRecord`, `PlanDetailRecord`, `CreatePlanDraftPayload`, `F6AllocationViewRecord`, `F6PlanResultBundle`, `F5ExecutionMode`, `MockPlanScenarioKey`.

---

## 7. Nguồn dữ liệu và fixture của từng màn hình

| Màn hình | API Mode | Mock Mode (Nguồn fixture thực tế) |
|---|---|---|
| **Tổng quan** | `GET /api/v1/health` | Vẫn gọi `GET /api/v1/health` thật + hiển thị bảng readiness |
| **Danh mục (F1)** | `/api/v1/locations`, `/routes`, `/tariffs` | `src/data/mockCatalogAndShipments.ts`: 10 địa điểm (8 KCN Bắc Ninh, ICD Quế Võ, TC-HICT từ thông tin nghiên cứu gắn `synthetic`), 5 tuyến (khoảng cách tham chiếu từ `data/processed/routes.csv`), 6 biểu phí giả lập (20ft, `per_teu`, `per_trip`) |
| **Lô hàng (F2)** | `/api/v1/shipments`, `/imports/excel`, `public/templates/excel-import-v1.xlsx` | `MOCK_SHIPMENTS` (6 lô synthetic: 20ft, 40ft, hỗn hợp 20ft+40ft, `referenceCode: null`), mô phỏng phản hồi import Excel |
| **EIR (F3)** | Kiểm tra file cục bộ ở trình duyệt; API bị chặn `501` chờ TV5 | `src/data/mockEirFixtures.ts` + 6 file PDF/JPG thật trong `public/eir-fixtures/` sao chép từ `services/ocr/tests/fixtures/*.{pdf,jpg,json}` và ví dụ JSON từ `services/ocr/contract/examples/` |
| **Hòa vốn (F4)** | Dùng F1/F2 từ API; chặn gọi `POST /api/v1/hoa-von` | `src/data/mockBreakevenFixtures.ts`: fixture UI tĩnh cho 5 trạng thái D3 + `502`/`504`, giữ chuỗi `"50/3"` (D9) và tách `p*` |
| **Kế hoạch tuần (F5)** | Dùng F1/F2 + Read API `GET /api/v1/plans`; chặn `POST /api/v1/plans` | `src/data/mockPlanningFixtures.ts`: mẫu **hình dạng DTO** (`queued/running`, `succeeded`, `feasible`, `infeasible`, `timed_out`, `failed`) dựng theo `f5-http-integration-contract-v1.md` & `planning-write-api-v1.md` (**chưa có fixture MILP TV1 trong workspace**) |
| **Kết quả / So sánh / What-if** | Chưa kết nối (khung TV6-01) | Chưa có mock data (khung TV6-01) |

---

## 8. Kết quả kiểm tra thực tế (chạy lại ngày 2026-12-06)

| Hạng mục kiểm thử | Lệnh / Phạm vi | Kết quả | Phân loại trạng thái |
|---|---|---|---|
| **ESLint** | `apps/frontend`: `npm.cmd run lint` (`eslint .`) | **Exit code 0** (0 lỗi, 0 cảnh báo) | `IMPLEMENTED` |
| **TypeScript** | `apps/frontend`: `npm.cmd run typecheck` (`tsc -b --noEmit`) | **Exit code 0** | `IMPLEMENTED` |
| **Vite Build** | `apps/frontend`: `npm.cmd run build` (`tsc -b && vite build`) | **Exit code 0** (71 modules, 268ms; cảnh báo chunk JS > 500 kB: `511.65 kB`) | `IMPLEMENTED` |
| **Vite Dev Watcher** *(TV6-05A)* | `vite.config.ts` với `createServer` + `build` song song | Không còn `EBUSY` và `page reload dist/index.html`, phục vụ `/eir-fixtures/*.pdf` HTTP 200 (chạy ở TV6-05A) | `IMPLEMENTED` |
| **Mock & Logic Checks (F1–F5)** | Vite SSR runner `node --input-type=module` (chạy ngày 2026-12-06) | **Exit code 0**: `locations=10`, `routes=5`, `tariffs=6`, `shipments=6`, `eirs=5`, `plans=3`, `isValidIso6346('IBDU1756438')=true`, F4 tương thích 20ft/40ft, F5 chặn lô hỗn hợp | `MOCK TEST PASS` *(programmatic; không thay thế DOM click test)* |
| **Kiểm thử DOM trình duyệt** | Click/nhập liệu/upload kéo-thả/responsive trên Chrome (`localhost:5173`) | Trước đây Chrome DevTools MCP báo thiếu `DevToolsActivePort`; chưa chạy E2E DOM sau TV6-04..TV6-06 | `NOT RUN` / `UI TEST` chưa đạt |
| **Tích hợp Backend thật** | Kết nối NestJS `:3000` + PostgreSQL + Optimizer + OCR | Chưa chạy trong phiên này | `NOT RUN` (`API INTEGRATION PASS` = Chưa) |

---

## 9. Các lỗi, hạn chế và blocker còn tồn tại

1. **Chưa chạy `UI TEST` trực tiếp trên trình duyệt Chrome:** Responsive tablet/mobile, kéo-thả file PDF/ảnh thật vào `EirWorkspace`, đóng mở modal/drawer trên DOM thực tế chưa được kiểm thử tương tác.
2. **Chưa chạy `API INTEGRATION TEST` với NestJS + PostgreSQL thật:** Tất cả màn hình F1, F2 và F5 Read API (`GET /api/v1/plans`) mới kiểm chứng kiểu DTO và `MockDataService`, chưa test HTTP thật qua PostgreSQL/PostGIS.
3. **Kích thước bundle Vite:** Đã tách `CorridorLeafletMap` bằng `React.lazy()` thành async chunk riêng (`156.80 kB` JS + `15.09 kB` CSS); phần chunk chính `index` hiện `619.43 kB` do các trang khác và dữ liệu fixture vẫn import tĩnh.
4. **Blocker từ Backend & Services khác:**
   - NestJS chưa có controller/service cho `POST /api/v1/hoa-von` (F4), `POST /api/v1/plans` (F5), `/api/v1/eir/*` (F3), `/api/v1/barge-trips` (`ChuyenSaLan`).
   - Python Optimizer trong workspace hiện tại chỉ là stub (`breakeven.py`, `milp.py`, `validator.py` ném `NotImplementedError`).
   - Toàn bộ dữ liệu vị trí/cước/lịch/sức chứa của TV2 giữ `logistics_ready = false` (`ROADPRICE` `32/32 MISSING`, `actual_schedule = MISSING`).

---

## 10. Đối chiếu mức độ đáp ứng SRS (`README.md` & `docs/`)

| Yêu cầu SRS (`README.md` §Chức năng dự kiến) | Khoảng trống / điểm lệch hiện tại |
|---|---|
| **F1:** Quản lý danh mục *KCN, ICD, cảng, tuyến, nhà xe, chuyến sà lan, biểu phí, tham số* | Mới có **Địa điểm, Tuyến, Biểu phí** (khớp Backend hiện có). **Nhà xe, Chuyến sà lan (`ChuyenSaLan`), Tham số mùa/CO₂e** chưa có endpoint Backend nên chưa có tab CRUD. |
| **F2:** Nhập lô hàng tuần bằng form hoặc Excel mẫu | Khớp DTO Backend hiện có. Thiếu trường `penalty_vnd_per_container` (D14 đang chờ TV4/TV2/TV5) và chưa xác nhận Tech Lead cho `excel-import-v1.md`. |
| **F3:** Upload ảnh/PDF → OCR → hiển thị song song → sửa/xác nhận → lưu | Giao diện hoàn thiện theo `ocr-contract.md` `0.2-proposed`, nhưng chưa nối lưu DB vì NestJS chưa có module EIR; `issuer_code` đang giới hạn tạm `ICD001`/`PORT001`. |
| **F4:** Tính hòa vốn nhanh một lô (xe thẳng vs sà lan) | Giao diện hoàn thiện theo đề xuất D1–D14; chưa có fixture `OK` 40ft hoặc hỗn hợp từ TV1; chưa tính thật vì thiếu `POST /api/v1/hoa-von` và Optimizer. |
| **F5:** Lập kế hoạch tuần (*rẻ nhất / cân bằng / xanh nhất* + `β`) | Giao diện cấu hình đã sẵn sàng, nhưng mục tiêu **`balanced` và `green`** bị khóa ở mức thông báo chờ TV1 chốt trọng số/epsilon; chưa chọn được **`bargeTripIds`**; chưa hỗ trợ lô trộn `20ft+40ft` (chờ D5); thiếu fixture MILP TV1 trong workspace. |
| **F6 (Kết quả, Bản đồ & Gantt)** | Đã triển khai trong **TV6-07** (`IMPLEMENTED + MOCK TEST PASS`): KPI động, bản đồ Leaflet marker WGS84 thật (giữ `PENDING`), lớp sơ đồ minh họa nét đứt + mũi tên mặc định TẮT, bảng phân bổ lọc/đồng bộ hai chiều và Gantt chuyến sà lan theo `Asia/Ho_Chi_Minh`. **Còn thiếu GeoJSON/polyline đường bộ & thủy lộ từ TV2/TV5** và `ChuyenSaLan` trên API. |
| **F7 & P1 (F8–F13)** | Mới là khung placeholder giao diện TV6-01, chưa triển khai nghiệp vụ. |

---

## 11. Cấu trúc đầu ra F5 chuẩn bị cho F6

Trong [planning.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/types/planning.ts), [navigation.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/config/navigation.ts) và `buildF6PlanBundle()` ở [planningHelpers.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/utils/planningHelpers.ts):

- **`F6PlanResultBundle`:** `planId`, `scenarioId`, `planStatus` (`KeHoach.status`), `solverStatus` (`outputSnapshot.solve_status`: `OPTIMAL | FEASIBLE | INFEASIBLE | TIMEOUT | null`), `terminationReason`, `diagnosticSummary`, `objectiveMode`, `riskBeta`, `emissionLimitKg`, `windowStart`, `windowEnd`, `solverVersion`, `totalCostVnd`, `totalCo2eKg`, `dataOrigin` (`'real_read_api' | 'mock_ui_shape_only' | 'research_base_control'`), `domainDataStatus` (`'real' | 'estimated' | 'synthetic' | 'mixed' | 'unknown'`), `researchSummary`, `allocations: F6AllocationViewRecord[]`.
- **`F6AllocationViewRecord`:** `allocationId`, `planId`, `shipmentId`, `shipmentReferenceCode`, `mode` (`'truck' | 'barge'`), `containers20ft`, `containers40ft`, `containerCount`, `teuTotal`, `originNode`, `intermediateNode` (`null` khi chưa có trong DTO), `destinationNode`, `routeId` (`null` khi chưa có trong DTO), `routeSummary` (`null` khi chưa có), `readyAt`, `cutoffAt`, `costVnd`, `co2eKg`, `missProbability`, `bargeTripId`, `bargeTripSummary` (`departureAt/arrivalAt/capacityTeu` từ `f5_input.json` trips với BASE CONTROL hoặc `null` khi DTO chưa cung cấp), `shipmentMatchSource` (`'plan_input_snapshot' | 'f2_shipments_lookup' | 'research_f5_input' | 'unmatched_null'`).
- **Chuyển tiếp F5 → F6 (`TV6-06A`):** `WeeklyPlanningPanel` điều hướng tới `#/results?source=<mock|research|api>&planId=<id>` ([navigation.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/config/navigation.ts)); [ResultsPage.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/pages/ResultsPage.tsx) tải đa trang qua `fetchAllPaginated()`, chặn gửi ID của Mock/Research sang Backend API khi ở API Mode, ưu tiên snapshot đầu vào của kế hoạch, đọc bộ 16 lô BASE CONTROL qua [baseControlResearchAdapter.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/data/baseControlResearchAdapter.ts), và giữ nguyên hoãn Leaflet/Gantt sang **TV6-07**.
- **Giới hạn đã tuân thủ:** Không tự bịa tọa độ đường đi hoặc Gantt; không dùng `ready_at`/`cutoff_at` thay cho `departure_at`/`arrival_at` chuyến sà lan; không gắn 16 lô BASE CONTROL lên 6 lô F2 Mock.

---

## 12. Khả năng triển khai bản đồ Leaflet từ dữ liệu hiện có

**Kết luận: `PARTIALLY FEASIBLE` ở mức điểm nút (markers), `BLOCKED` cho tuyến đường bộ/đường thủy thật và chưa sẵn sàng nghiệm thu.**

1. **Thư viện:** Đã cài `leaflet@^1.9.4` và `@types/leaflet@^1.9.23` trong `apps/frontend/package.json` ở TV6-07, tải bất đồng bộ qua `React.lazy()`.
2. **Điểm nút (Markers):** Đã hiển thị đủ 12 điểm WGS84 nghiên cứu (`KCN001..008`, `ICD001_GATE`, `ICD001_BERTH`, `PORT001_GATE`, `PORT001_BERTH`) với phân biệt 5 nhóm icon/màu sắc, popup chi tiết, nút fitBounds, xử lý offline OpenStreetMap tiles và giữ nguyên trạng thái `PENDING` / `logistics_ready = false`.
3. **Đường tuyến (Polylines / Thủy lộ):**
   - `RouteResponseDto` (`GET /api/v1/routes`) **chỉ trả** `originNode`, `destinationNode`, `mode`, `distanceKm`, `durationHours` — **không trả geometry hay GeoJSON** (`road.graphml` không có trong repo; `waterway_research.csv` chưa có hình học sông).
   - Vì vậy trên Leaflet hiện mặc định CHỈ hiển thị marker; lớp nối nét đứt + mũi tên phân biệt `ROAD` (1 chặng) vs `MULTIMODAL` (2 chặng) được đặt ở công tắc tùy chọn mặc định **TẮT** kèm nhãn cảnh báo **"SƠ ĐỒ MINH HỌA – KHÔNG PHẢI TUYẾN THỰC TẾ"**.
   - `PhanBo` (`PlanAssignmentDto`) chưa trả `routeId`; vẫn chờ TV2/TV5 bổ sung GeoJSON/polyline thật nếu cần vẽ đường bộ OSM và thủy lộ chính xác.

---

## 13. Kiểm tra dữ liệu Geometry, GeoJSON, Polyline, Node Chain, Tọa độ và Route ID

Kết quả kiểm tra trực tiếp trên `data/`, `apps/backend/` và `apps/frontend/`:

| Thành phần dữ liệu | Hiện trạng thực tế trong workspace | Đường dẫn chứng cứ |
|---|---|---|
| **Tọa độ điểm (Point WGS84)** | **Có** (chưa xác minh thực địa: `PENDING`, `logistics_ready=false`). DB dùng PostGIS `geometry(Point, 4326)`, Backend serialize ra `longitude`, `latitude`. | `data/processed/locations.csv`, `data/processed/nodes_candidates.csv`, `apps/backend/src/locations/locations.service.ts` |
| **Route ID** | **Có 16 Route ID đường bộ** (`ROAD_KCN001_ICD001_GATE` .. `ROAD_KCN008_PORT001_GATE`) + **1 research ID đường thủy** (`WATERWAY_ICD001_BERTH_PORT001_BERTH`). DB `Tuyen` lưu `code` nhưng không unique theo `(originNodeId, destinationNodeId, mode)`. | `data/processed/routes.csv`, `data/processed/waterway_research.csv` |
| **GeoJSON / Polyline** | **KHÔNG CÓ** file `.geojson` hay cột/API trả tọa độ polyline nào trong toàn bộ repo. | Quét toàn bộ `data/` (`*.geojson`), `apps/backend/src/routes/dto/*.ts` |
| **Node Chain (chuỗi nút OSM)** | **Có chuỗi OSM Node ID & Edge list** trong 17 file JSON của đường bộ (`path[]` gồm các số OSM node IDs, `edges[]` gồm `u, v, osmid, length_m`, `origin_snap`, `dest_snap`), tham chiếu tới `data/road_routing/evidence/road.graphml` (**file `.graphml` không có trong repo** nên không tự giải mã ra `[lat, lng]` trên Frontend được). | `data/road_routing/evidence/ROAD_KCN001_ICD001_GATE.json` .. `ROAD_KCN008_PORT001_GATE.json` |
| **Geometry đường thủy** | **KHÔNG CÓ.** Ghi rõ: *"no river geometry, straight-line fallback, cost or schedule generated"*. | `data/processed/waterway_research.csv` |

---

## 14. Nội dung cần các thành viên bàn giao để mở khóa phần còn lại

| Thành viên | Nội dung cần bàn giao | Ảnh hưởng trực tiếp |
|---|---|---|
| **TV1 (Tech Lead / Optimizer)** | 1) Merge/triển khai `POST /v1/breakeven` (F4) & `POST /internal/v1/f5/solve` (F5) vào `services/optimizer/`.<br>2) Chốt `optimizer-contract-decisions.md` (D1–D14: đặc biệt `D5` lô trộn, `D9` phân biệt `breakeven_point` với `p*`, `D12` sức chứa lẻ).<br>3) Chốt công thức/trọng số cho `balanced` & `green` và cung cấp **JSON fixture kết quả MILP thật** của F5/F7. | Mở khóa F4, F5, F6, F7 |
| **TV2 (Dữ liệu)** | 1) Xác minh tọa độ cổng/bãi (`logistics_ready=true`), `ROADPRICE` (thay 32/32 `MISSING`), `BARGE` schedule & sức chứa thực, hệ số phát thải CO₂e.<br>2) Chốt phân loại `COMMON / ROAD / MULTIMODAL` (D11) & biểu phí 40 ft.<br>3) Cung cấp GeoJSON / polyline đường bộ & tuyến thủy (hoặc export `[lat, lng]` từ `road.graphml`) nếu F6 cần vẽ đúng hình học tuyến trên Leaflet. | Mở khóa dữ liệu F1, F4, F5, bản đồ F6, F7 |
| **TV3 (OCR)** | 1) Phối hợp TV5 chốt `docs/api/ocr-contract.md` từ `0.2-proposed` lên bản chính thức.<br>2) Đồng bộ danh mục `issuer_code` từ TV2; chốt phạm vi tiếng Việt có dấu / `redaction_boxes` nếu cần. | Mở khóa tích hợp thật F3 & F10 |
| **TV4 (BA / QA-UAT)** | 1) Chốt backlog acceptance criteria chi tiết trong `docs/requirements/` & `docs/uat/` (hiện còn là README ngắn).<br>2) Chốt UAT `D6` (`null` cho `K`, `ε`), `D14` (cột `π`), và chính sách hiển thị chế độ mô phỏng cho buổi demo (`D8`). | Mở khóa nghiệm thu F1–F7 |
| **TV5 (Backend)** | 1) Triển khai `POST /api/v1/hoa-von` (F4), `POST /api/v1/plans` + worker (F5), module/controller EIR `/api/v1/eir/*` (F3), và endpoint cho `ChuyenSaLan` (`bargeTripIds`).<br>2) Xem xét bổ sung cột `penalty_vnd_per_container` cho `LoHang` (D14) và mở rộng `PlanDetailDto` / `RouteResponseDto` kèm metadata node, tuyến, chuyến sà lan, hoặc GeoJSON tuyến cho F6.<br>3) Khởi động DB + NestJS với dữ liệu seed chuẩn để chạy `API INTEGRATION TEST`. | Mở khóa `API INTEGRATION TEST` F1–F6 |

---

## 15. Cập nhật tiến độ TV6-06A & thứ tự hoàn thành tiếp theo

- **Đã hoàn thành trong `TV6-06A` (ngày 2026-12-06, gồm lượt review độc lập + đối chiếu `red-river-bargelink-main (2).zip`):**
  - Đối chiếu đọc bản `e:\Download\red-river-bargelink-main (2).zip` (không giải nén đè workspace): xác nhận source nhóm mới đã có MILP Core, `/internal/v1/f5/solve`, Planning Worker và bộ evidence **BASE CONTROL**, nhưng `PlansController` vẫn chỉ có Read API `GET` nên Frontend giữ chặn `POST /api/v1/plans` (`501`).
  - Sao chép nguyên trạng 6 file JSON BASE CONTROL vào [base-control/](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/data/research/base-control/PROVENANCE.md) (khớp SHA-256 gốc) và tạo adapter [baseControlResearchAdapter.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/data/baseControlResearchAdapter.ts) tính động 16 lô / 25 container / 38 TEU / 9 ROAD / 7 MULTIMODAL / `152556800` VND / `3000` kgCO₂e / `SYN_J1` `11/48` TEU / `SYN_J2` `4/48` TEU / `OPTIMAL` / `0` vi phạm từ file nguồn.
  - Sửa toàn bộ lỗi từ review độc lập: tiêu đề động theo nguồn dữ liệu (`Mock` / `BASE CONTROL` / `Read API`), `formatShortEntityId()` tránh trùng `00000000` cho Plan/Shipment/Trip trong toàn bộ `BreakevenPanel`, `EirWorkspace`, `ShipmentsPage`, `WeeklyPlanningPanel`, `ResultsPage`; cập nhật banner `AppShell.tsx` cho phạm vi F1–F6; bổ sung `fetchAllPaginated()` tránh giới hạn ngầm 100 lô/20 kế hoạch; bổ sung `AbortController` + monotonic sequence chống race condition; tách nhãn nguồn tải (`dataOrigin`) với nhãn nghiệp vụ (`domainDataStatus`); nút **"Xem kết quả phân bổ"** truyền `#/results?source=...&planId=...` kèm chặn gửi ID Mock/Research sang API Backend.
  - Kiểm chứng: `lint` / `typecheck` / `build` PASS (`EXIT_ALL=0`); programmatic Vite SSR (`verify_tv6_06a_v2.mjs`) kiểm chứng BASE CONTROL + SHA-256 + đa trang + hash query + F1–F4 regression PASS; `UI TEST (Chrome DevTools)` chưa chạy được do thiếu `DevToolsActivePort`; `API INTEGRATION TEST` chưa chạy do Backend/Postgres chưa khởi động.

- **Đã hoàn thành trong `TV6-07` (ngày 2026-12-06):**
  - Cài `leaflet@^1.9.4` và `@types/leaflet@^1.9.23` trong [package.json](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/package.json).
  - Thêm [researchNodes.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/data/researchNodes.ts) (12 điểm WGS84 từ `nodes.csv` giữ nguyên `PENDING` / `logistics_ready=false`) và [resultsViewHelpers.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/utils/resultsViewHelpers.ts) (KPI động, phân giải node/chặng sơ đồ, model Gantt, lọc bảng phân bổ).
  - Tạo [CorridorLeafletMap.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/results/CorridorLeafletMap.tsx) (tải bằng `React.lazy()`, dọn dẹp Leaflet khi unmount, 5 nhóm marker theo vai trò, popup an toàn XSS, fitBounds, xử lý lỗi tile offline, công tắc lớp sơ đồ nét đứt + mũi tên hướng mặc định TẮT) và [BargeGanttPanel.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/results/BargeGanttPanel.tsx) (hiển thị ETD/ETA `Asia/Ho_Chi_Minh`, tỷ lệ TEU, đồng bộ chọn chuyến, tách riêng `ready_at → cutoff_at`, xử lý thiếu ETD/ETA).
  - Nâng cấp [ResultsPage.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/pages/ResultsPage.tsx) theo bố cục ưu tiên bản đồ Leaflet + bảng chi tiết hành trình + Gantt + bảng phân bổ có bộ lọc & đồng bộ 2 chiều, gộp phần thông tin kỹ thuật vào `<details>`, và chỉnh nhẹ [WeeklyPlanningPanel.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/planning/WeeklyPlanningPanel.tsx) để ẩn form 6 lô F2 Mock khi xem BASE CONTROL.
  - Kiểm chứng: `lint` / `typecheck` / `build` PASS (`EXIT_TV6_07 lint=0 typecheck=0 build=0`); programmatic Vite SSR (`verify_tv6_07.mjs`, `mock=0`) PASS; `UI TEST (Chrome DevTools)` & `API INTEGRATION TEST` chưa chạy do thiếu Chrome remote debugging & Backend/PostgreSQL offline.

- **Đã hoàn thành trong `TV6-07A` (ngày 2026-12-07 — Sửa Focus Mode & Tinh chỉnh UI/UX Logistics Map):**
  - Sửa logic Focus Mode trong [resultsViewHelpers.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/utils/resultsViewHelpers.ts) và [CorridorLeafletMap.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/results/CorridorLeafletMap.tsx) để ở mọi thời điểm chỉ render tối đa 1 lô đang chọn (`0` polyline/phương tiện khi chưa chọn lô hoặc khi tắt lớp minh họa), map đúng `PORT001_BERTH` cho chặng sà lan & `PORT001_GATE` cho đường bộ, Việt hóa nhãn `Đa phương thức` / `Xe tải trực tiếp`, rút gọn UUID chuyến sà lan kèm tooltip đầy đủ.
  - Tạo [IsometricVehicles.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/results/IsometricVehicles.ts) với phép chiếu isometric `2:1` thống nhất cho 2 SVG nền trong suốt (không viền tròn/badge): xe đầu kéo container cam hổ phách + cabin trắng/xanh navy và sà lan sông đáy nông màu teal xếp container + cabin lái phía lái; tính đường cong Bezier nhẹ ~5.5% độ dài dây cung (`buildGentleSchematicCurve`), đặt mỗi chặng 1 phương tiện ở vị trí ~48% (chỉ lật ngang `scaleX(-1)` khi hướng Tây, không xoay ngược) và co giãn theo độ dài chặng/mức zoom.
  - Tinh chỉnh đường nét đứt tối giản (`weight: 2.2`, `dashArray: '3 5'`, `lineCap: 'round'`, `#D97706` / `#0D9488`, bỏ viền trắng dày & glow nặng), thêm `f6VehiclesPane` (`zIndex: 560`) tách khỏi `f6RoutesPane` (`440`), `f6ArrowsPane` (`460`) với chevron `14×14 px` mảnh và `f6MarkersPane` (`650`) kèm làm dịu nền bản đồ khi Focus Mode và thu gọn pin địa điểm trong [App.css](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/App.css).
  - Kiểm chứng sau chỉnh sửa cuối: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `verify_tv6_07a.mjs`, `verify_tv6_07.mjs` đều PASS (`EXIT_ISO_REFINE lint=0 typecheck=0 build=0 test07a=0 test07=0`); `UI TEST (Chrome DevTools)` không chạy được do thiếu `DevToolsActivePort` (`ENOENT`).

- **Đã hoàn thành trong `TV6-07A` (ngày 2026-12-07 — Sửa lỗi Map Zoom Reset):**
  - Chẩn đoán & sửa nguyên nhân tự động reset zoom/viewport trong [CorridorLeafletMap.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/results/CorridorLeafletMap.tsx): (1) loại bỏ `setZoomTick` trong listener `zoomend`, thay bằng `syncZoomDependentLayers` cập nhật trực tiếp `vehiclesLayerRef` và `arrowsLayerRef` qua ref mà không làm React re-render hoặc đóng popup marker; (2) tách `routesLayerRef`, `vehiclesLayerRef`, `arrowsLayerRef`, `markersLayerRef` và dùng `fittedCorridorKeyRef` + `fittedFocusKeyRef` đối chiếu khóa chuỗi ổn định (`corridorNodesKey`, `activeFocusKey`) để `fitBounds` chỉ chạy duy nhất 1 lần khi khởi tạo hoặc chọn lô hàng khác (hoặc khi nhấn `"Vừa khung (12 điểm)"` / `"Căn lô đang chọn"`), không kích hoạt lại khi zoom/pan hay component cha re-render; (3) reset `fittedCorridorKeyRef` và `fittedFocusKeyRef` trong cleanup khi unmount (an toàn cho React StrictMode).
  - Kiểm chứng sau chỉnh sửa cuối: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `verify_tv6_07a.mjs`, `verify_tv6_07.mjs` và runtime test React 19 + Leaflet 1.9.4 (`verify_map_zoom_runtime.mjs` kiểm thử 10 kịch bản zoom in/out 5 lần, pan, re-render cha, ROAD/MULTIMODAL, nút căn khung, bật/tắt Focus Mode và không nhân đôi/mất phương tiện 3D) đều PASS.

- **Đã hoàn thành trong `TV6-08` (ngày 2026-12-07 — Triển khai F7 & CO₂e cơ bản F11):**
  - Thêm [comparison.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/types/comparison.ts), [comparisonHelpers.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/utils/comparisonHelpers.ts) (tính delta BigInt cho VND, delta kgCO₂e, bảo vệ baseline `= 0` và `null`, tách biệt mẫu số TEU/số lô/container, kiểm tra tương thích phạm vi kế hoạch) và fixture tách biệt [mockComparisonFixtures.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/data/mockComparisonFixtures.ts).
  - Mở rộng [dataService.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/services/dataService.ts), [mockDataService.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/services/mockDataService.ts), [apiDataService.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/services/apiDataService.ts) (`501 COMPARISON_API_NOT_IMPLEMENTED`, không tự fallback sang Mock) và bổ sung điều hướng F6 ↔ F7 qua [navigation.ts](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/config/navigation.ts) + nút **"So sánh F7"** trên [ResultsPage.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/pages/ResultsPage.tsx).
  - Tạo [ComparisonCharts.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/components/comparison/ComparisonCharts.tsx) (biểu đồ cột chi phí VND, CO₂e `kgCO₂e`/`tCO₂e`, stacked bar cơ cấu phương thức theo 3 mẫu số tách biệt, trạng thái chờ chỉ tiêu thời gian/rủi ro tổng hợp) và triển khai đầy đủ [ComparisonPage.tsx](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/pages/ComparisonPage.tsx) + [App.css](file:///e:/Download/red-river-bargelink-main%20(1)/red-river-bargelink-main/apps/frontend/src/App.css) gồm bộ chọn kế hoạch, 3 thẻ phương án, bảng đối chiếu 8 nhóm chỉ tiêu và phần F11 CO₂e cơ bản (kèm trạng thái chờ bộ nghiệm đa mục tiêu TV1 cho đường Pareto).
  - Kiểm chứng: `lint`, `typecheck`, `build` PASS; `verify_tv6_08.mjs`, `verify_tv6_06a_v2.mjs`, `verify_tv6_07.mjs`, `verify_tv6_07a.mjs`, `verify_map_zoom_runtime.mjs` đều PASS; `UI TEST (Chrome DevTools)` & `API INTEGRATION TEST` chưa chạy do thiếu Chrome remote debugging & Backend/PostgreSQL offline.

1. **Bước 1 — Hoàn tất `UI TEST` Chrome & `API INTEGRATION TEST` F1/F2/F5/F6-Read thật:**
   - Khởi động Vite dev server + Chrome bật remote debugging kiểm thử trực tiếp toàn bộ UI F1–F6 trên desktop/tablet/mobile (`UI TEST PASS`).
   - Khi TV5 bật NestJS + PostgreSQL cục bộ, chạy kiểm thử CRUD F1, F2, Import Excel và `GET /api/v1/plans`, `/plans/:id`, `/plans/:id/allocations` (`API INTEGRATION PASS`).
2. **Bước 2 — TV6-08 (Triển khai F7: So sánh với "toàn bộ xe tải" & "luật kinh nghiệm" + cơ bản F11 CO₂e):**
   - Hoàn thiện đủ toàn bộ **P0** (F1–F7) để sẵn sàng kiểm tra đầu cuối W4/W5.
3. **Bước 3 — TV6-09 (Nối API thật F3, F4, F5 sau khi TV1/TV3/TV5 bàn giao endpoints):**
   - Thay các chặn `501` trong `ApiDataService` bằng lời gọi REST thật và nghiệm thu UAT với TV4.
4. **Bước 4 — P1 (Chỉ làm sau khi P0 ổn định):** F8 (khóa lô trên giao diện F5), F9 (chia chi phí TEU trong F6), F10 (thống kê thời gian EIR), F11 đầy đủ, F12 (What-if) và F13 (Xuất Excel/PDF).

---

## 16. Cập nhật tổng hợp từ TV6-09 đến TV6-11C (2026-12-07 – 2026-12-08)

### 16.1 Tổng hợp các nhiệm vụ đã triển khai (Codex TV6-09 → TV6-10F & Antigravity TV6-11A → TV6-11C)

| Giai đoạn | Phạm vi chính | Trạng thái |
|---|---|---|
| **TV6-09A / TV6-09B** *(Codex)* | Rà soát & chuẩn hóa tầng Read API (`api/client.ts`, `api/catalog.ts`, `api/shipments.ts`, `api/plans.ts`, `useRecordDetail.ts`), bỏ giới hạn 10 trang `listRoutes`, kiểm tra chặt UUID snapshot (`uuidBindings`) F6, kiểm tra phạm vi đối chứng `F7ComparisonScope` + `BigInt` milli-kg, thêm `tests/read-api.test.mjs`, `f6.test.mjs`, `f7.test.mjs`, `p0.test.mjs`. | `IMPLEMENTED` · `MOCK/UNIT TEST PASS` |
| **TV6-10A (F8)** *(Codex)* | Thêm khóa phân bổ nháp ở Mock (`PlanningAllocations.tsx`, `updateMockAllocationLocks`), nút `"Tối ưu lại"` disabled chờ API, chặn `501 F8_API_NOT_IMPLEMENTED`, giữ `BASE CONTROL` read-only (`tests/f8.test.mjs`). | `PARTIAL` *(Mock UI sẵn sàng; API & re-optimize `BLOCKED` chờ TV1/TV5)* |
| **TV6-10B (F9)** *(Codex)* | Thêm `bargeCostAllocation.ts` & `BargeCostAllocationPanel.tsx` trên `ResultsPage.tsx`: chọn chuyến `SYN_J1` (`11/48 TEU`, `22.9%`) / `SYN_J2` (`4/48 TEU`, `8.3%`), hiển thị `openedFixedCostVnd` (`0 VND` ở BASE CONTROL), giữ empty state cho phân bổ doanh nghiệp & truck baseline (`tests/f9.test.mjs`). | `PARTIAL` *(chờ TV1/TV5 cung cấp baseline & quy tắc phân bổ doanh nghiệp)* |
| **TV6-10C (F10)** *(Codex)* | Thêm `eirTravelTimeExample.ts`, `MockEirTravelTimePanel.tsx` và route tab `#/eir?tab=statistics` trên `EirPage.tsx` đọc nguyên bản ví dụ synthetic TV3 (`PORT001`, `18` giờ, lọc ngày VN), giữ trạng thái thiếu mẫu cho histogram và chặn `F10 API · BLOCKED` (`tests/f10.test.mjs`). | `PARTIAL` *(Mock/Synthetic sẵn sàng; NestJS EIR/F10 API `BLOCKED`)* |
| **TV6-10D (F11)** *(Codex)* | Thêm `greenDashboard.ts` & `GreenLogisticsDashboard.tsx` tại `#/comparison?tab=green`: KPI CO₂e, `78,95 kgCO₂e/TEU`, tỷ trọng TEU `23 ROAD / 15 MULTIMODAL (39,47%)` ở BASE CONTROL, bảng cửa sổ tuần `Asia/Ho_Chi_Minh`, 1 điểm Cost–CO₂e chờ Pareto TV1 (`tests/f11.test.mjs`). | `PARTIAL` *(chờ TV1 bộ nghiệm đa mục tiêu Pareto)* |
| **TV6-10E (F12)** *(Codex)* | Triển khai `whatIf.ts` & `WhatIfPage.tsx` với 6 nhóm kịch bản (`fuel`, `port-infrastructure`, `road-tolls`, `handling`, `barge-frequency`, `berth-priority`), đọc kế hoạch tham chiếu read-only, nút `"Chạy kịch bản What-if"` disabled chờ F12 API (`tests/f12.test.mjs`). | `PARTIAL` *(UI cấu hình sẵn sàng; F12 API `BLOCKED`)* |
| **TV6-10F (F13)** *(Codex)* | Thêm `planReport.ts`, `planReportXlsx.ts` (tự đóng gói OOXML `.xlsx` ZIP/CRC32 + `inlineStr` chống formula injection), `PlanReportDialog.tsx`, `PlanReportPrint.tsx`, `openPlanReportPrint.ts` (React root in A4); chỉ mở cho `synthetic` Mock/Research khả thi, chặn `real_read_api` (`tests/f13.test.mjs`). | `PARTIAL` *(chờ xác nhận xuất trên `real_read_api` và duyệt mẫu TV4/TV5)* |
| **TV6-11A / 11B / 11B.1** *(Antigravity)* | Kiểm toán độc lập, vá 5 lỗi thực tế trong `apps/frontend/`, bổ sung 3 regression tests (`f6` zoom/focus + `f6` Mock `5002` MULTIMODAL + `f7` plan `5004`). Browser UAT tự động bị `BLOCKED` do thiếu `DevToolsActivePort`. | `IMPLEMENTED` · `82/82 AUTOMATED PASS` · `BROWSER UAT BLOCKED` |
| **TV6-11C** *(Antigravity)* | Kiểm kê toàn bộ 125 file trong `apps/frontend/` (ngoài `node_modules/` & `dist/`), kiểm tra vệ sinh repo & phương án đưa lên nhánh Git riêng `feat/tv6-frontend-f1-f13`. | `READY FOR SOURCE REVIEW HANDOVER` *(chưa nghiệm thu live hệ thống)* |

### 16.2 Các lỗi đã phát hiện và sửa trong TV6-11B / TV6-11B.1

1. **Hồi quy zoom bản đồ F6 (`CorridorLeafletMap.tsx#L277-L280`):** `selectionKey` không kiểm tra `focusElements.isFocusActive` nên tự `fitJourneyBounds` cả khi tắt Focus Mode → Đã sửa chỉ fit tự động khi Focus Mode đang bật.
2. **Plan Mock `5004` (`infeasible_shape`) bị chặn `unverified_scope` ở F7 (`mockPlanningFixtures.ts`, `mockComparisonFixtures.ts`, `comparisonHelpers.ts`):** Bổ sung `MOCK_F7_SCOPES.infeasible_shape`, gắn `scope` cho `allTruck` và xử lý `allocations.length === 0` ở plan `infeasible`/`pending_result`.
3. **Gọi `setState` đồng bộ trong render (`ComparisonPage.tsx`, `ResultsPage.tsx`):** Thay bằng so sánh `requestKey` thuần trong `ComparisonPage.tsx` và bỏ `setOpenReportScope(null)` trong render ở `ResultsPage.tsx`.
4. **Hồi quy F6 `MULTIMODAL` trên Mock `5002` (`MOCK-SYN-KCN001-20`, chuyến `7001`):** `MOCK_LOCATIONS` thiếu 2 bến `ICD001_BERTH`, `PORT001_BERTH` (chỉ có 10/12 điểm) và `5002.inputSnapshot` thiếu mảng `trips` → Đã bổ sung 2 bến gắn nhãn `synthetic` trong `mockCatalogAndShipments.ts` và snapshot `trips` (`departureAt/arrivalAt/capacityTeu: null`) trong `mockPlanningFixtures.ts`.
5. **Nhãn điều hướng/chú thích lỗi thời:** Cập nhật `navigation.ts` (`'F7 · F11'`, `'F12 · What-if'`) và bỏ chuỗi `"tại bước TV6-06A"` ở `WeeklyPlanningPanel.tsx`.

### 16.3 Kết quả kiểm thử gần nhất (sau lần sửa cuối cùng tại TV6-11B.1)

- `npm.cmd run lint`: **PASS** (`0` lỗi, `0` cảnh báo)
- `npm.cmd run typecheck`: **PASS** (`0` lỗi)
- `npm.cmd run build`: **PASS** (`✓ built in 333ms`, `107` modules)
- Automated tests (`node --test`): **82/82 PASS** (`test:f6` 11, `test:f7` 12, `test:read-api` 9, `test:p0` 9, `test:f11` 8, `test:f9` 7, `test:f10` 7, `test:f12` 7, `test:f8` 6, `test:f13` 6).
- **BASE CONTROL (6/6 SHA-256):** Nguyên vẹn 100% (`16` lô, `25` cont, `38` TEU, `9 ROAD / 7 MULTIMODAL`, `152.556.800 VND`, `3.000 kgCO₂e`, `SYN_J1 11/48`, `SYN_J2 4/48`, `OPTIMAL`, `0` vi phạm, `synthetic`, `logistics_ready=false`).
- **Kiểm thử chưa hoàn tất:** Browser UAT tự động trên Chrome (`BLOCKED` do thiếu `DevToolsActivePort` — mới có người dùng kiểm tra thủ công một phần màn hình F6), kiểm thử tải/mở file `.xlsx` và Print-to-PDF thực tế trên trình duyệt, kiểm thử responsive 4 kích thước trên trình duyệt, và **API Integration Test** với NestJS + PostgreSQL + Python services thật.

### 16.4 Giới hạn & Điều kiện bàn giao source

- Workspace là bản giải nén ZIP (`HAS_DOT_GIT=False`), có tệp rác `tatus -sb` ở root và `node_modules/` / `dist/` tại `apps/frontend/` (không đưa vào GitHub).
- **Mức sẵn sàng:** Đủ điều kiện **bàn giao source Frontend (`apps/frontend/`) lên nhánh riêng `feat/tv6-frontend-f1-f13` để nhóm review**; **CHƯA** tính là nghiệm thu toàn hệ thống do còn phụ thuộc API/dữ liệu từ TV1–TV5 và cần hoàn tất Browser UAT + API Integration Test sau khi tích hợp.
