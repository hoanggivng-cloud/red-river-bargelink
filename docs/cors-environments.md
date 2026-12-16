# Địa chỉ frontend theo môi trường

Backend nhận `FRONTEND_ORIGINS`: danh sách origin HTTP(S) phân cách bằng dấu phẩy. Origin gồm protocol, hostname và port; không chứa path, dấu `/` cuối hoặc wildcard. CORS không thay thế xác thực API.

## Local

Trong `.env` gốc khi dùng Compose, hoặc `apps/backend/.env` khi chạy NestJS trực tiếp:

```dotenv
FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Biến mới ưu tiên hơn `FRONTEND_ORIGIN` cũ. NestJS trực tiếp vẫn nhận biến cũ nếu không có biến mới; nếu cả hai vắng mặt thì mặc định hai địa chỉ local. Compose cung cấp danh sách hai địa chỉ local mặc định. Đổi CORS Compose bằng biến mới trong `.env` gốc.

## LAN / điện thoại

Ví dụ máy server có IP `192.168.1.20` (thay bằng IP thực tế):

```dotenv
FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.20:5173
```

Frontend trên điện thoại phải gọi IP server. Trong `apps/frontend/.env` khi chạy Vite hoặc `.env` gốc khi build Compose:

```dotenv
VITE_API_BASE_URL=http://192.168.1.20:3000/api/v1
```

Vite chạy bằng `npm run dev -- --host 0.0.0.0 --port 5173 --strictPort`. Nếu Compose chỉ publish trên `127.0.0.1` theo cấu hình repo, cần cấu hình publish cổng cho môi trường LAN riêng và firewall phù hợp. Thêm CORS chưa làm service loopback truy cập được từ LAN. Các gate EIR/research buộc Backend loopback vẫn giữ nguyên.

## Staging / production

Staging đặt ví dụ `FRONTEND_ORIGINS=https://staging.example.com`; production đặt `FRONTEND_ORIGINS=https://app.example.com`. Frontend dùng API URL tương ứng trong `VITE_API_BASE_URL`. Đây là domain ví dụ, không phải hạ tầng đã triển khai. HTTPS frontend cần gọi HTTPS API.

## Áp dụng

Sửa CORS: restart NestJS hoặc chạy `docker compose up -d --build backend`. Sửa `VITE_API_BASE_URL`: restart Vite hoặc chạy `docker compose up -d --build frontend` vì biến được nhúng lúc build.

Kiểm tra từ CMD/PowerShell:

```cmd
curl.exe -i -H "Origin: http://localhost:5173" http://127.0.0.1:3000/api/v1/health
curl.exe -i -H "Origin: http://127.0.0.1:5173" http://127.0.0.1:3000/api/v1/health
```

`Access-Control-Allow-Origin` phải bằng origin của từng request. Origin ngoài danh sách không nhận header này; API vẫn có thể trả 200 cho terminal vì browser thực thi CORS.

## EIR local-demo

EIR local-demo uses this same parsed allowlist, including legacy configuration
and defaults, and additionally restricts mutation origins to localhost,
127.0.0.1 or [::1]. LAN/staging CORS permission does not authorize EIR writes.
Mutation requests without Origin or with literal `null` receive 403. Reads
without Origin keep their existing guard policy. Exact approved loopback Origins
remain usable when browser Fetch Metadata is cross-site (localhost → 127.0.0.1).
Production local-demo stays disabled and isolated file storage remains mandatory.
