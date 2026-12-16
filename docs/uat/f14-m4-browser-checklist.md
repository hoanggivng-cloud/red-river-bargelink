# F14 M4 — Browser integration checklist

M4 đã được triển khai trên baseline TV6/main; kết quả local và giới hạn nằm trong [validation M4](../api/f14-m4-validation.md). M2 cung cấp Backend foundation; [API/runbook](../api/f14-backend-session-mvp-v1.md). Checklist không phải production approval; chỉ đánh PASS theo bằng chứng M4 thực chạy, không suy từ probe M2.

- Tách demo_preview khỏi anonymous/loading/authenticated/expired/error state; demo login không cấp quyền server.
- API client credentials=include; CSRF chỉ memory từng tab; không secret trong localStorage/sessionStorage/VITE_*.
- Cookie HttpOnly không đọc bằng JavaScript; production Secure/__Host/Strict/Path=/ no Domain, local HTTP dùng tên khác.
- Cùng hostname giữa FE/API; CORS exact origin + credentials; HTTPS same-origin qua topology được review. Thử Chrome/Edge/Firefox phù hợp môi trường nhóm; không hạ SameSite/Origin vì lỗi cấu hình.
- Login đúng/sai/unknown/disabled, malformed, 429 Retry-After, 503; không false success hoặc auto replay mutation.
- GET /session (hoặc /me + /csrf) lấy user/permissions và token; hai tab/reload giữ cùng CSRF, logout/revoke/expiry làm tab khác 401.
- New login rotate cookie/CSRF; token cũ/CSRF từ session khác không dùng được; missing/null/foreign Origin bị chặn server.
- UI = capability ∩ session permission ∩ resource policy, nhưng Backend vẫn kiểm mọi action. ADMIN không tự có business write; upload/review tách nhau.
- Không bật catalog/shipment/import/EIR/research write flags để hoàn thành checklist; M3/M5 phải có scope/test riêng trước integration business.
- F2 public/read-only và F5 scenario reads tiếp tục hoạt động khi auth disabled/enabled; không gom 671 lô thành một tuần, không fallback Mock/evidence giả.
- EIR actor verified chỉ sau M5; trước đó giữ local_demo/unverified, không đổi nhãn hoặc hiện operator giả.
- Kiểm network/console/keyboard/session expiry, desktop/mobile; mọi DB test dùng disposable, không accepted/demo DB.

M3 đã có endpoint policy và research synthetic scope; M5 cần session actor trong EIR transaction, uploader identity và cấm tự review theo contract. M4 không thể tự mở những quyền này từ giao diện.
