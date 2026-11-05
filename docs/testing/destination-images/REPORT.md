# Tích hợp ảnh điểm đến của Đô và Duy

- Ngày kiểm tra: 2026-11-05.
- Worktree: `D:/DuAnNhom14/Destination-images-Do-Duy`.
- Branch: `feature/destination-images-do-duy-20261105`.
- Base: `origin/main`, commit `86ed855` (đã fetch trước khi tạo worktree).

## Nguồn và đối chiếu

Đô: commit `ad6aef1`, 46 ảnh/19 điểm đến. Duy: commit `92e9b5a`,
70 ảnh/18 điểm đến; commit `86ed855` đã chuyển chúng vào thư mục public.
Tất cả 116 ảnh đã có trong base tại `frontend/public/images/destinations/`.
Ảnh trong worktree `Nhom14-Mekong-Images` của Đô trùng byte với base.
Không sao chép, đổi tên, xóa hay sửa ảnh gốc.

Ghép đủ **37/37 điểm đến**, **116/116 ảnh**, **0 trường hợp chưa ghép/mơ hồ**.
Danh sách tên điểm đến, tỉnh, tác giả và đường dẫn chính xác nằm trong
`frontend/src/pages/destinations/destination-images.js`.

| Tỉnh/thành | Điểm đến | Ảnh |
| --- | ---: | ---: |
| Cần Thơ | 4 | 13 |
| Long An | 2 | 8 |
| Tiền Giang | 3 | 7 |
| Bến Tre | 2 | 5 |
| Vĩnh Long | 3 | 10 |
| Trà Vinh | 3 | 8 |
| Đồng Tháp | 4 | 14 |
| An Giang | 4 | 14 |
| Kiên Giang | 3 | 9 |
| Hậu Giang | 2 | 4 |
| Sóc Trăng | 2 | 6 |
| Bạc Liêu | 3 | 10 |
| Cà Mau | 2 | 8 |

## Luồng dữ liệu và thay đổi

API lấy `DD_TEN`, `TT_TEN`, `DD_HINH_ANH_URL` từ repository; trang chi tiết
có `DD_HINH_ANH_LIST` từ `DIA_DIEM_HINH_ANH`. UUID được seed sinh ngẫu nhiên,
nên catalog dùng tên seed đầy đủ + tỉnh sau chuẩn hóa dấu tiếng Việt, chữ hoa
và dấu phân cách; không dùng so khớp gần đúng hoặc chỉ tên rút gọn.

Card dùng ảnh API trước, rồi ảnh gallery API, rồi ảnh catalog làm dự phòng.
Gallery giữ ảnh API trước và bổ sung ảnh đóng góp, loại URL trùng (kể cả dạng
có/không mã hóa khoảng trắng). Thumbnails dùng gallery hiện có. Điểm đến mới
không khớp giữ ảnh API hoặc placeholder. Dữ liệu API, form Admin, thông tin
điểm đến và seed được giữ nguyên; catalog chỉ tác động lớp hiển thị public.

File thay đổi: `DestinationCard.jsx`, `DestinationGallery.jsx`,
`destination-images.js`, `frontend/test/destination-images.test.js`, báo cáo này.
Ba file component/helper nằm trong `frontend/src/pages/destinations/`.

## Kiểm chứng

Chạy từ `frontend/`:

```powershell
node --test test/destinations.test.js test/destination-images.test.js
npm.cmd run lint
npm.cmd run build
```

- 14/14 frontend test đạt: đủ catalog/seed, tên file đúng cả hoa/thường,
  URL mã hóa hợp lệ, magic bytes JPEG/PNG/WebP, chuẩn hóa tiếng Việt,
  từ chối ghép sai tỉnh/tên thiếu, ưu tiên và bảo toàn ảnh API, loại trùng.
- `node --test backend/test/seed-data.test.js` từ gốc worktree: 1/1 đạt,
  không dùng DB. Tổng targeted tests: **15 passed, 0 failed**.
- Oxlint và Vite production build đạt. Dùng `npm.cmd` do execution policy
  chặn `npm.ps1`; build cần quyền ghi cache trong worktree mới.
- Kiểm tra Vite preview qua loopback: **116/116 URL HTTP 200**, MIME ảnh,
  bytes phản hồi trùng file gốc; bao gồm đường dẫn có dấu/khoảng trắng.
- Vite SSR + React render: **37/37 card, gallery và nhóm thumbnail** dùng
  đúng ảnh catalog. Hai máy chủ kiểm tra đã đóng sau khi chạy.
- Không có thay đổi ảnh tracked; diff/whitespace được kiểm tra cả file mới.

Không chạy migration, seed hay ghi MySQL. Không cần bước cập nhật DB để
hiển thị catalog. Chưa kiểm tra trình duyệt tương tác hoặc dữ liệu DB đang
chạy; URL ảnh tùy chỉnh/ngoài hệ thống không được xác nhận tồn tại. Kết quả
đối chiếu áp dụng cho 37 điểm đến seed và 116 ảnh đóng góp trong Git.

Sẵn sàng commit/review; chưa commit, push, merge hoặc tạo PR.
