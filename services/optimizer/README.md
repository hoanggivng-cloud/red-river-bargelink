# Optimizer — TV1

Python 3.11, OR-Tools/SCIP. Dịch vụ giải bài toán phân bổ container xuất khẩu theo tuần; chỉ NestJS gọi HTTP nội bộ, không truy cập DB.

## F4 và F5

| API | Chức năng | Giới hạn |
|---|---|---|
| `GET /health` | Kiểm tra service | Không xác nhận solver/dữ liệu vận hành đã đạt |
| `POST /v1/breakeven` — `f4.1` | F4: so chi phí xe trực tiếp và kết hợp sà lan cho một lô | Phân số chính xác; synthetic mặc định bị từ chối |
| `POST /internal/v1/f5/solve` | F5 v1: cheapest, input `f5-offline.1` | HTTP chỉ nhận BASE đã ghim hash |
| `POST /internal/v2/f5/solve` | F5 v2: cheapest, balanced với ε, green với Δ | Cùng core MILP; BASE và precomputed risk; ε/Δ chưa là chính sách vận hành |
| `POST /internal/v1/research-planning/solve` | Giải subset lô Hybrid đã ghim, ba mode, kiểm input hash và validator | Gate nghiên cứu riêng; không mở rộng BASE v1/v2, không nhận hệ số tùy ý; [workflow có lưu DB](../../docs/research-planning-flow.md) |

F4 tính hòa vốn từ chi phí, rủi ro và sức chở; không có ngưỡng container cứng. n* cho một loại container là số container, không mặc nhiên là TEU; n_min xét số chuyến, không chỉ làm tròn n*. Lô trộn được so tổng chi phí nhưng không có một ngưỡng số lượng duy nhất. F5 không dùng n* làm input/ràng buộc: phí mở chuyến đã nằm trong mục tiêu cùng R1–R7. Không thêm tải tối thiểu hoặc slack bỏ lô. v2 dùng epsilon-constraint nhiều giai đoạn, không cộng λE và không gọi là AUGMECON. [Công thức và điều kiện](../../docs/ba/BA-TV4.md#economic-model).

Monte Carlo đã có mã offline; HTTP vẫn đóng khi time-model registry chưa được duyệt. ROAD trực tiếp dùng thời gian kế hoạch cố định; feeder trong mô phỏng có phân phối riêng. CO₂e là tổng hệ số cả lô do bên cấp input chuẩn bị, không tự sinh hệ số.

F4 có thể tính chi phí nhiều chuyến cho một lô; F5 vẫn phân bổ nguyên lô vào một lựa chọn. Kết quả hòa vốn không bảo đảm khả thi trong kế hoạch tuần và không cho phép tự chia lô.

## Chạy local bằng PowerShell

Từ `services/optimizer`, dùng Python 3.11:

```powershell
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
$env:F5_RESEARCH_ROOT = (Resolve-Path ../..).Path
$env:OPTIMIZER_ALLOW_SYNTHETIC = 'true'
.venv\Scripts\python.exe -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
```

Cờ synthetic chỉ dùng cho nghiên cứu local. Trên shell khác, dùng Python trong venv tương ứng và đặt cùng biến môi trường. Chạy cả Frontend → NestJS → Python theo [hướng dẫn demo](../../docs/optimizer-research-demo.md); khởi động Python riêng chưa đủ.

Kiểm tra từ thư mục service, sau khi kích hoạt đúng venv:

```text
ruff check .
ruff format --check .
pytest
pytest -o addopts='' -m interop -q
```

Suite mặc định bỏ nhóm interop/perf; interop cần Node và dependencies Backend. [Tiền điều kiện interop](tests/interop/README.md). Các lệnh trên là hướng dẫn, không phải kết quả đã chạy trong lần sửa README.

## Dữ liệu và tài liệu

BASE synthetic là bộ kiểm thử được duyệt riêng cho nghiên cứu; Hybrid là gói bán giả lập có thể kiểm tra/giải offline theo admission. Hybrid chưa được API đang ghim BASE chấp nhận. ALL_ROAD/GREEDY là baseline thuật toán, không phải dataset; mã F7 baseline chưa có trong snapshot main này.

- [Core F5](F5_CORE_V1.md), [HTTP v1](F5_HTTP_SERVICE_V1.md), [HTTP v2](F5_HTTP_SERVICE_V2.md).
- [Multiobjective](MULTIOBJECTIVE_V1.md), [Monte Carlo](MONTE_CARLO_V1.md), [bằng chứng tích hợp](TV1_LIVE_INTEGRATION.md).
- [Dữ liệu nghiên cứu](../../docs/data/README.md), [BA](../../docs/ba/BA-TV4.md).

Kết quả nghiên cứu không xác nhận giá, thời gian, tuyến hoặc phát thải vận hành đã kiểm chứng. Tài liệu theo mốc cũ có thể ghi trạng thái trước khi tích hợp; kiểm contract version và snapshot trước khi sử dụng.
