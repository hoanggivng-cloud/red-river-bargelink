# Nguồn cho Chương 1 – Giới thiệu

Soạn ngày 12/12/2026. Mọi metadata và số liệu dưới đây được đọc trực tiếp từ trang gốc (hoặc Crossref với bài báo khoa học) cùng ngày.
Đây **không phải xác minh của thành viên**: mọi mục vẫn giữ nhãn `chua-xac-minh` cho tới khi có người điền `nguoi_xac_minh`, `ngay_xac_minh` trong `registry.csv`.

## 1. Nguồn dùng theo mục

| Mục | Key | Loại | Nội dung dùng | Ghi chú đối chiếu |
|---|---|---|---|---|
| 1.1 | `tcct_chiphi_logistics` | thu-cap | Chi phí logistics ≈ 16–17% GDP; LPI 2023: 3,3 điểm, hạng 43/139; cơ cấu khối lượng: đường bộ 74,7%, ĐTNĐ 20,1% | Bài 22/09/2026, dẫn lại Báo cáo Logistics Việt Nam 2025 (bản gốc chưa tìm được → `moit_logistics2025`) |
| 1.1 | `qd2229_2025` | so-cap | QĐ 2229/QĐ-TTg ngày 9/10/2025: đến 2035 chi phí logistics ≈ 12–15% GDP, LPI nhóm 40 đứng đầu; tầm nhìn 2050: 10–12% GDP, nhóm 30 | Bài tin trên Cổng TTĐT Bộ Công Thương 09/10/2025, không phải toàn văn quyết định |
| 1.1 | `qd876_2022` | so-cap | QĐ 876/QĐ-TTg ngày 22/07/2022: mục tiêu phát thải ròng bằng 0 ngành GTVT vào 2050 | Chỉ đọc được bản tóm tắt trang dịch tiếng Anh của Thư viện Pháp luật; > 3 năm, registry ghi có dự thảo thay thế |
| 1.1 | `cangvuhp2026` | so-cap | Hải Phòng 2025: > 115,6 triệu tấn (+8,7%), container 8,35 triệu TEU (+13%); mục tiêu 2026: 122 triệu tấn, 9,1 triệu TEU | Trang Bộ Xây dựng 14/01/2026, **đăng lại từ Báo Hải Phòng**, dẫn lời Giám đốc Cảng vụ Hàng hải Hải Phòng |
| 1.1 | `baochinhphu_cppi2026` | so-cap | Cảng Hải Phòng hạng 13 trong CPPI 2025 | Bài 12/06/2026. **Bài không có "122 điểm"** (ghi chú cũ trong registry sai). Bài ghi container 5 tháng "36,9 million TEUs" – rõ ràng sai, **không dùng** |
| 1.1 | `nhandan2026` | so-cap | Dự báo 13 đến hơn 15,6 triệu TEU vào 2030 | Bài 24/09/2026; dự báo do lãnh đạo Hiệp hội Logistics Hải Phòng nêu |
| 1.1 | `bacninh_xk2025` | thu-cap | Bắc Ninh 2025: xuất khẩu 93,27 tỷ USD, 19,6% cả nước, dẫn đầu cả nước (số liệu Cục Hải quan) | Bài 08/01/2026 (tác giả Bá Đoàn) |
| 1.1 | `vietnamplus_bacninh2026` | so-cap | Bắc Ninh 9 tháng 2026: xuất khẩu ≈ 87,5 tỷ USD, +39,54%; mục tiêu 2026: 110 tỷ USD | Bài 07/10/2026, dẫn số liệu Sở Công Thương Bắc Ninh |
| 1.2 | `nhandan2026` | so-cap | 98% container của cảng Hải Phòng đi đường bộ; hành lang thủy số 1 Hải Phòng – Bắc Ninh ≈ 20 chuyến/tuần, tàu < 120 TEU do tĩnh không cầu và luồng | Đã đối chiếu trang gốc |
| 1.2 | `daibieunhandan_dpt2026` | so-cap | Đường bộ đảm nhận ≈ 75% vận tải hàng hóa (cả nước) | Bài 26/05/2026, tác giả Hà Lan |
| 1.6 | `zhang2025synchromodal` | so-cap | Tổng quan phương pháp lập kế hoạch synchromodal cấp tác nghiệp | Crossref: TRE 194 (2025), 103915 |
| 1.6 | `larsen2025barge` | so-cap | Đồng lập kế hoạch xe tải – container để cải thiện giờ chạy sà lan | Crossref: Annals of OR 350(1), 169–199, in 2025 (online 12/2023) |

## 2. Số liệu mâu thuẫn và giá trị đề xuất

| Nội dung | Các giá trị | Giá trị đề xuất dùng | Lý do |
|---|---|---|---|
| Container qua cảng Hải Phòng 2025 | 8,35 triệu TEU (`cangvuhp2026`); 8,1 triệu TEU (`nhandan2026`) | **8,35 triệu TEU – `cangvuhp2026`** | Dẫn lời cơ quan quản lý (Cảng vụ Hàng hải Hải Phòng); 8,1 là số do hiệp hội nêu |
| Số chuyến sà lan/tuần, hành lang Hải Phòng – Bắc Ninh | ≈ 20 (`nhandan2026`, 09/2026); 35 (`saigonport_vantaithuy`, bài 08/2024, đăng lại) | **≈ 20 chuyến/tuần – `nhandan2026`** | Mới hơn, nguồn sơ cấp; số 35 là số liệu 2024 từ nguồn thứ cấp. Không dùng 35 trong văn bản |
| Tỷ trọng đường bộ | 98% (container cảng HP, `nhandan2026`); 74,7% (khối lượng hàng hóa cả nước, `tcct_chiphi_logistics`); ≈ 75% (hàng hóa cả nước, `daibieunhandan_dpt2026`) | Không mâu thuẫn – **khác phạm vi**. Cả nước: **≈ 75% – `daibieunhandan_dpt2026`**; container HP: **98% – `nhandan2026`** | Mỗi lần nêu phải ghi phạm vi. 74,7% chỉ dùng cùng cơ cấu đầy đủ (kèm 20,1% ĐTNĐ) và bọc `\chuaxacminh` |
| Chi phí logistics/GDP | 16–17% (`tcct_chiphi_logistics`, `vcci_logistics2026` – cùng dẫn Báo cáo Logistics VN 2025) | **16–17% – `tcct_chiphi_logistics`**, bọc `\chuaxacminh` | Nguồn gốc là báo cáo chưa mở được |
| Hạng CPPI Hải Phòng | hạng 13; "122 điểm" (ghi chú cũ) | **Hạng 13 – `baochinhphu_cppi2026`**; bỏ "122 điểm" | Không có trong bài |

## 3. Câu mẫu

- Theo \textcite{nhandan2026}, có tới 98\% lượng container thông qua cảng Hải Phòng vẫn được vận chuyển bằng đường bộ.
- Năm 2025, cảng Hải Phòng thông qua khoảng 8,35 triệu TEU, tăng 13\% so với năm 2024 \parencite{cangvuhp2026}.

## 4. Nguồn trong registry không dùng ở Chương 1

| Key | Lý do |
|---|---|
| `saigonport_vantaithuy` | Số liệu 2024, thứ cấp; mâu thuẫn với nguồn mới hơn (mục 2) |
| `vcci_logistics2026` | Trùng nội dung với `tcct_chiphi_logistics` (bài đăng lại từ Bnews) |
| `moit_logistics2025`, `qd1829_2021` | Chưa có bản gốc/URL |
| `worldbank_cppi2025` | Chương 1 chỉ cần thứ hạng, đã có `baochinhphu_cppi2026` |
| Các bài báo khoa học Việt Nam (`hung2025lachhuyen`, …), `delbart2021uncertainty`, `gumuskaya2020barge` | Để cho Chương 2 |

## 5. Điểm phải suy luận (cần nhóm kiểm)

1. **Địa giới Bắc Ninh.** Số liệu xuất khẩu 2025–2026 là của tỉnh Bắc Ninh sau sắp xếp đơn vị hành chính (bài `bacninh_xk2025` có nhắc việc sắp xếp, điều chỉnh đơn vị hành chính), trong khi phạm vi đề tài là 8 KCN thuộc Bắc Ninh cũ. Văn bản ghi rõ phạm vi này; cần kiểm lại bằng nguồn chính thức.
2. **Phạm vi 98%.** Bài Nhân Dân ghi 98% "lượng hàng container" của cảng Hải Phòng; không ghi theo TEU hay theo tấn.
3. **QĐ 876** mới đọc qua bản tóm tắt trang dịch; cần mở văn bản tiếng Việt trước khi xác minh.
