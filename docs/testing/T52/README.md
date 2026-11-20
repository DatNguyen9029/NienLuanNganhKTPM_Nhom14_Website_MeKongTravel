# T52 · Kiểm tra responsive desktop / tablet / mobile

Người thực hiện: Nguyễn Trường Duy · Review: Lâm Thành Đô

Ảnh được chụp tự động bằng cùng spec với T48
([`frontend/e2e-real/t48-account-discovery.spec.js`](../../../frontend/e2e-real/t48-account-discovery.spec.js), nhóm "T52"),
trên dữ liệu thật (13 khu vực, 37 địa điểm). Mỗi màn được cuộn hết trang để ảnh lazy-load hiện đủ rồi chụp toàn trang.

## Kết quả lần chạy 17/11/2026

**6/6 passed.** Ở cả ba cỡ, không màn nào bị tràn ngang (`scrollWidth − innerWidth ≤ 1px`).

| Màn | 1280 × 800 | 768 × 1024 | 390 × 844 | Ghi chú |
|---|---|---|---|---|
| Trang chủ | Đạt | Đạt | Đạt | Menu chuyển thành nút ☰ ở tablet/mobile |
| Danh sách địa điểm (UC05–06) | Đạt | Đạt | Đạt | Lưới 4 → 2 → 1 cột; bộ lọc xếp dọc ở mobile |
| Chi tiết địa điểm (UC07) | Đạt | Đạt | Đạt | Bảng thông tin và gallery co theo khung |
| Đăng nhập, Đăng ký | Đạt | Đạt | Đạt | |
| Hồ sơ cá nhân | Đạt | Đạt | Đạt | |
| Admin quản lý địa điểm (T42) | Đạt | Đạt | Đạt | Ở 390px bảng cuộn ngang bên trong khung bảng (cột trạng thái, thao tác); trang không tràn |

Ảnh: [`screenshots/`](./screenshots/), tên dạng `<cỡ>-<màn>.jpg`, ví dụ `mobile-390-danh-sach-dia-diem.jpg`.

## Phạm vi chưa phủ

Các màn lịch trình/AI (UC08–UC11, phần của Dũng), hỗ trợ và Admin người dùng/hỗ trợ (phần của Đô) chưa có ảnh trong lần này. Có thể thêm vào nhóm test T52 theo cùng mẫu khi các bạn cần.

Cách chạy lại: xem [`../T48/README.md`](../T48/README.md#cách-chạy-lại).
