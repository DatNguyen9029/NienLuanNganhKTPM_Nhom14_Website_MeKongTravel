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

## Kiểm tra dữ liệu đang chạy và bản xem trước development

Kiểm tra chỉ đọc ngày 2026-11-05 xác nhận cấu hình backend đang chọn
`dulich_t50_test`: 21 bản ghi có tiền tố `[T50 completion ...]`, API public trả
20 bản ghi. Không bản ghi nào khớp 37 tên nguồn. DB `dulich` không có điểm đến.
Đây là khác biệt nguồn dữ liệu, không phải lỗi ghép ảnh. Không thay đổi cấu hình
DB, credentials, fixtures hay dữ liệu của bất kỳ database nào.

Thêm trang riêng `/__dev/destination-images/` trên Vite development server;
phiên kiểm tra chạy tại `http://127.0.0.1:5187/__dev/destination-images/`.
Plugin `frontend/dev/destination-image-preview.js` chỉ dùng `apply: 'serve'` và
`configureServer`, cung cấp virtual module từ dữ liệu seed hiện có. Không chạy
seed script. Entry `frontend/src/dev/DestinationImagePreview.jsx` tái sử dụng
card/gallery/thumbnail hiện có; mô tả, địa chỉ, loại, giá và giờ lấy nguyên từ
nguồn. ID `preview-...` được đánh dấu rõ là ID hiển thị, không phải bản ghi DB.
Không chặn `/api`, không thay thế `/destinations` và không thêm API production.

Kiểm chứng bổ sung:

```powershell
# Từ frontend/
node --test test/api.test.js test/destinations.test.js test/destination-images.test.js test/destination-preview.test.js
npm.cmd run lint
npm.cmd run build
```

- **24 tests passed**, lint sạch và production build đạt.
- HTTP xác nhận entry preview hoạt động và 116 ảnh trả 200, MIME ảnh,
  nội dung trùng file gốc.
- Render SSR xác nhận 37 card có ảnh và link tới chi tiết preview, 37 gallery,
  116 nút thumbnail. Đây là kiểm tra render/HTTP, không phải kiểm tra click bằng
  trình duyệt.
- Production assets không chứa virtual module, route hoặc banner preview;
  Vite production preview không phục vụ entry development này.
- API sau kiểm tra vẫn trả nguyên 20 fixture public T50.

Muốn `/destinations` production có 37 bản ghi thật cần nguồn DB phù hợp hoặc
một lần nhập dữ liệu được phê duyệt riêng. Không thực hiện bước đó trong task
này. Bản development đã cho xem đủ 37 điểm đến/116 ảnh mà không ghi MySQL.

## Rà soát cuối trước PR

- **116/116 ảnh đã tracked trong `HEAD`**, gồm cả ảnh Đô và Duy; không cần thêm
  hoặc sao chép ảnh vào commit tiếp theo. Đối chiếu catalog với `git ls-tree`
  xác nhận đúng từng đường dẫn, cả hoa/thường. `git cat-file --batch` đọc trực
  tiếp 116 blob trong Git: đều là ảnh thật, trùng byte với worktree, không phải
  con trỏ LFS. Vì vậy checkout mới có đủ ảnh, không phụ thuộc file local.
- Ảnh thiếu/ignored/untracked/modified: **0/0/0/0**. Bản build chứa đủ 116 ảnh
  trùng file nguồn. Catalog/card/gallery đã có trong commit `9eccac5`.
- Rà soát 10 file text đang thay đổi: không phát hiện credential literal,
  private key, environment file chứa secret, backup, log hoặc runtime artifact.
  `.env.example` chỉ chứa URL public/proxy. Giữ hành vi ưu tiên ảnh API và các
  metadata hiện có; không đổi backend, seed, schema hay ảnh gốc.
- Kiểm tra cuối: **24/24 test đạt**, lint sạch; production build đã đạt ở lần
  trước. Kiểm tra nhẹ cuối xác nhận plugin preview bị loại khỏi build config,
  không có module/route/banner preview trong JavaScript production. Whitespace
  check áp dụng cả file tracked và ba file preview mới.

**Phạm vi sẵn sàng review:** catalog ảnh, cấu hình kết nối frontend và bản xem
trước development. **Chưa hoàn tất dữ liệu production:** `/destinations` vẫn
phụ thuộc DB có 37 bản ghi thật khớp tên + tỉnh; DB hiện tại trả fixture T50.
PR này không nhập dữ liệu và không được mô tả là đã thay fixture trên trang
production. Không commit/push/merge/tạo PR trong phiên rà soát này.
