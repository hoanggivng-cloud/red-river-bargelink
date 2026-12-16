# Bản lưu merge lịch sử — PR #94

Giữ nguyên cây làm việc hiện tại từ `main` tại `c07b6be`; không ghi đè notebook, dữ liệu hoặc mã nguồn hiện tại bằng bản merge lịch sử.

Toàn bộ **664 file** được thêm hoặc sửa trong nhánh lịch sử tại commit `353e87f` được lưu nguyên byte trong [historical-files.zip](historical-files.zip), giữ đường dẫn tương đối từ gốc repo. [manifest.json](manifest.json) liệt kê commit nguồn, Git blob, kích thước và SHA-256 của từng file; có cả mã kiểm tra của gói ZIP. Trong đó 39 file trùng main, 625 file là phiên bản khác hoặc chưa có trên main.

Đây là tài liệu và kết quả lịch sử, không phải dữ liệu vận hành hoặc kết quả kiểm thử mới. Các nội dung dở dang, dấu conflict hoặc đường dẫn cũ trong bản gốc được giữ nguyên để truy vết; không chạy script trong gói để tái tạo dữ liệu hiện tại.

Kiểm tra tính toàn vẹn, không giải nén hoặc chạy notebook:

```powershell
python docs/archive/pr94-interrupted-merge-20261216/verify_archive.py
```

Khi cần đọc bản gốc, giải nén vào một thư mục riêng bằng công cụ ZIP; không giải nén đè lên thư mục repo. Notebook và báo cáo đang có trên main vẫn giữ tại đường dẫn hiện hành. Commit nguồn vẫn được bảo toàn trong lịch sử Git qua merge commit giải conflict PR #94.
