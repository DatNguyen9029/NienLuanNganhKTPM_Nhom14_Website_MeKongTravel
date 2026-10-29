# Mekong Travel Backend

Backend Node.js + Express cho website hỗ trợ lập lịch trình du lịch Đồng bằng sông Cửu Long.

## Chạy local

1. Tạo file môi trường từ mẫu:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Điền thông tin MySQL và `JWT_SECRET` trong `.env`. Cấu hình nhóm hiện dùng MySQL port `3307`.
3. Cài dependency và khởi tạo schema:

   ```powershell
   npm install
   npm run db:init
   npm run db:seed
   npm start
   ```

Mặc định API chạy tại `http://localhost:3000`.

## Endpoint nền tảng

- `GET /api/health`: kiểm tra server còn hoạt động.
- `GET /api/test-db`: kiểm tra truy vấn bảng `TINH_THANH`.

## Auth & User API

| Method | Endpoint | Auth | Mục đích |
| --- | --- | --- | --- |
| `GET` | `/api/admin/users` | Admin | Tìm kiếm, lọc trạng thái và phân trang danh sách người dùng |
| `PATCH` | `/api/admin/users/:id/status` | Admin | Khóa hoặc mở khóa tài khoản người dùng |
| `POST` | `/api/support` | User | Gửi yêu cầu hỗ trợ với trạng thái ban đầu `CHO_XU_LY` |
| `POST` | `/api/support/:id/attachments` | User | Upload tối đa 3 tệp JPG, PNG hoặc PDF, mỗi tệp tối đa 5 MB |
| `GET` | `/api/support/attachments/:attachmentId/download` | Admin/Owner | Tải tệp sau khi kiểm tra quyền sở hữu |
| `GET` | `/api/admin/support` | Admin | Tìm kiếm, lọc trạng thái và phân trang yêu cầu hỗ trợ |
| `GET` | `/api/admin/support/:id` | Admin | Xem nội dung, người gửi, metadata tệp và lịch sử xử lý |
| `PATCH` | `/api/admin/support/:id` | Admin | Phản hồi hoặc cập nhật trạng thái trong transaction |
| `POST` | `/api/auth/register` | Không | Đăng ký tài khoản bằng họ tên, email và mật khẩu |
| `POST` | `/api/auth/login` | Không | Đăng nhập và nhận Bearer JWT |
| `POST` | `/api/auth/logout` | Có | Xác nhận logout phía client |
| `GET` | `/api/users/me` | Có | Xem hồ sơ của tài khoản hiện tại |
| `PATCH` | `/api/users/me` | Có | Cập nhật họ tên của tài khoản hiện tại |

Ví dụ đăng ký/đăng nhập:

```json
{
  "hoTen": "Nguyễn Thành Đạt",
  "email": "user@example.com",
  "matKhau": "Password123",
  "xacNhanMatKhau": "Password123"
}
```

Login trả về `accessToken`, `tokenType: "Bearer"` và user an toàn. Gửi token ở các API yêu cầu đăng nhập:

```text
Authorization: Bearer <access-token>
```

Logout dùng JWT stateless: backend xác nhận request, frontend phải xóa access token. T04–T06 chưa dùng blacklist/session table.

## Địa điểm & loại địa điểm API (T12–T16)

| Method | Endpoint | Auth | Mục đích |
| --- | --- | --- | --- |
| `GET` | `/api/destinations` | Không bắt buộc | Danh sách địa điểm, tìm theo tên, lọc tỉnh/thành, loại, trạng thái, phân trang |
| `GET` | `/api/destinations/:id` | Không bắt buộc | Chi tiết địa điểm và tối đa 4 địa điểm liên quan cùng tỉnh/thành |
| `POST` | `/api/admin/destinations` | Admin | Thêm địa điểm |
| `PATCH` | `/api/admin/destinations/:id` | Admin | Cập nhật một phần; gửi `trangThai: "HOAT_DONG"` để hiện lại |
| `DELETE` | `/api/admin/destinations/:id` | Admin | Chuyển `DD_TRANG_THAI` sang `NGUNG_SU_DUNG`, không xóa vật lý |
| `GET` | `/api/destination-types` | Không | Danh sách loại địa điểm kèm `SO_DIA_DIEM` |
| `GET` | `/api/destination-types/:id` | Không | Chi tiết loại địa điểm |
| `POST` | `/api/admin/destination-types` | Admin | Thêm loại địa điểm |
| `PATCH` | `/api/admin/destination-types/:id` | Admin | Cập nhật loại địa điểm |
| `DELETE` | `/api/admin/destination-types/:id` | Admin | Xóa loại chưa được địa điểm nào sử dụng |
| `GET` | `/api/provinces` | Không | Tỉnh/thành đang hoạt động kèm `SO_DIA_DIEM`, dùng cho bộ lọc |

Query của `GET /api/destinations`: `keyword` (tìm theo tên, không phân biệt hoa thường/dấu thanh, gõ `d` khớp `đ`), `provinceId` (`TT_MA`), `typeId` (`LDD_MA`), `status` (`HOAT_DONG` | `NGUNG_SU_DUNG`), `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100).

Guest/User chỉ thấy địa điểm `HOAT_DONG` thuộc tỉnh/thành đang hoạt động; gửi `status=NGUNG_SU_DUNG` mà không phải Admin trả `403 AUTH_ADMIN_REQUIRED`. Gửi kèm `Authorization: Bearer <token Admin>` thì xem được mọi trạng thái (không truyền `status` là lấy tất cả) và xem được chi tiết địa điểm đã ẩn. Token sai vẫn trả `401`. ID không tồn tại hoặc địa điểm đã ẩn (với Guest/User) trả `404 RESOURCE_NOT_FOUND`.

```json
{
  "success": true,
  "data": {
    "destinations": [{ "DD_MA": "...", "DD_TEN": "Chợ nổi Cái Răng", "LDD_TEN": "Chợ nổi", "TT_TEN": "Cần Thơ" }],
    "pagination": { "page": 1, "pageSize": 20, "totalItems": 37, "totalPages": 2 }
  }
}
```

Body thêm/cập nhật địa điểm (`ten`, `diaChi`, `moTa`, `loaiMa`, `tinhThanhMa` bắt buộc khi thêm):

```json
{
  "ten": "Chợ nổi Cái Răng",
  "diaChi": "Quận Cái Răng, TP. Cần Thơ",
  "moTa": "Chợ nổi lớn nhất miền Tây",
  "hinhAnhUrl": "https://example.com/cai-rang.jpg",
  "gioMo": "05:00",
  "gioDong": "09:00",
  "chiPhiThamKhao": 150000,
  "thoiGianThamQuan": 2.5,
  "loaiMa": "<LDD_MA>",
  "tinhThanhMa": "<TT_MA>"
}
```

`gioMo`/`gioDong` theo định dạng `HH:mm`, `chiPhiThamKhao` (VNĐ) phải `>= 0`, `thoiGianThamQuan` (giờ) phải `> 0`. Loại hoặc tỉnh/thành không tồn tại trả `400 VALIDATION_ERROR` với `details`. Mã lỗi riêng:

- `DESTINATION_EXISTS` (409): tỉnh/thành đã có địa điểm cùng tên (kể cả địa điểm đã ẩn). Kiểm tra và ghi chạy trong một transaction có khóa để hai request đồng thời không tạo trùng.
- `DESTINATION_TYPE_EXISTS` (409): trùng tên loại địa điểm.
- `DESTINATION_TYPE_IN_USE` (409): loại đang được địa điểm sử dụng (kể cả đã ẩn). Kiểm tra và xóa chạy trong một transaction.

Địa điểm không bao giờ bị xóa vật lý để lịch trình đã lưu (`DIEM_THAM_QUAN`) không lỗi tham chiếu.

### Dữ liệu mẫu

`npm run db:seed` thêm 13 tỉnh/thành ĐBSCL, 7 loại địa điểm và 37 địa điểm mẫu (dữ liệu trong `database/seed-data.js`). Script chạy lại được nhiều lần: bản ghi đã có được cập nhật theo tên, không tạo trùng và không xóa dữ liệu do admin thêm. Giờ mở cửa và chi phí chỉ mang tính tham khảo cho demo.

Để thử API admin, đăng ký một tài khoản rồi nâng quyền trong MySQL và đăng nhập lại:

```sql
UPDATE NGUOI_DUNG SET ND_VAI_TRO = 'ADMIN' WHERE ND_EMAIL = 'admin@example.com';
```

## Lịch trình API (T20–T21)

Tất cả endpoint dưới đây yêu cầu đăng nhập (`Authorization: Bearer <access-token>`). Lịch trình gắn với `ND_MA` trong claim `sub` của JWT; user chỉ xem/sửa được lịch trình của mình.

| Method | Endpoint | Auth | Mục đích |
| --- | --- | --- | --- |
| `POST` | `/api/itineraries` | User | Lưu lịch trình mới (transaction 4 bảng: `LICH_TRINH`, `LICH_TRINH_TINH_THANH`, `NGAY_LICH_TRINH`, `DIEM_THAM_QUAN`) |
| `GET` | `/api/itineraries` | User | Xem danh sách lịch trình của mình |
| `GET` | `/api/itineraries/:id` | User | Xem chi tiết một lịch trình (kèm ngày và điểm tham quan) |
| `PATCH` | `/api/itineraries/:id` | User | Chỉnh sửa một phần lịch trình của mình trong transaction |

Ví dụ body `POST /api/itineraries`:

```json
{
  "ten": "Cần Thơ 2 ngày",
  "soNgay": 2,
  "nganSach": 2000000,
  "deXuatMa": "<uuid đề xuất AI, tùy chọn>",
  "tinhThanhIds": ["<TT_MA>"],
  "ngayLichTrinh": [
    {
      "soThuTu": 1,
      "diemThamQuan": [
        { "diaDiemMa": "<DD_MA>", "gioBatDau": "08:00", "gioKetThuc": "10:00", "lyDo": "..." }
      ]
    }
  ]
}
```

Quy tắc lưu/sửa:
- Chỉ user đã đăng nhập; `ND_MA` lấy từ JWT (`sub`).
- Không lưu dữ liệu dở dang: mọi thao tác chạy trong một transaction; lỗi thì rollback toàn bộ, giữ nguyên dữ liệu cũ.
- Không lưu trùng cùng một đề xuất AI (`LT_DE_XUAT_MA` là `UNIQUE`; trùng trả về `409 DE_XUAT_DA_LUU`).
- Địa điểm `NGUNG_SU_DUNG` không được thêm vào lịch trình mới. Lịch trình cũ vẫn giữ được địa điểm đã ngừng sử dụng (chỉ re-validate các điểm mới gửi lên khi sửa).
- User khác không được xem/sửa lịch trình của người khác (trả về `403 ITINERARY_FORBIDDEN` hoặc `404 RESOURCE_NOT_FOUND` nếu không tồn tại).
- Khi `PATCH` gửi kèm `ngayLichTrinh`, toàn bộ ngày và điểm tham quan cũ của lịch trình sẽ bị **xóa và tạo lại từ đầu** theo dữ liệu gửi lên. Các ngày/điểm không có trong request sẽ bị xóa vĩnh viễn. Người dùng phải gửi đầy đủ tất cả ngày và điểm muốn giữ lại.

## JWT và phân quyền

Middleware nằm trong `middleware/auth.middleware.js`:

```js
const { requireAuth, requireAdmin } = require("./middleware/auth.middleware");

router.get("/profile", requireAuth, controller.getProfile);
router.get("/admin/users", requireAuth, requireAdmin, controller.listUsers);
```

Header cần gửi:

```text
Authorization: Bearer <access-token>
```

Payload token phải có `role: "ADMIN"` (hoặc `role_name`, `vai_tro`, `ND_VAI_TRO`) cho endpoint quản trị. Mã người dùng nên đặt ở claim `sub` và dùng giá trị `ND_MA` trong schema. Token được ký bằng HS256 và thời hạn lấy từ `JWT_EXPIRES_IN`.

## Response và lỗi

Response thành công:

```json
{
  "success": true,
  "data": {}
}
```

Response lỗi:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu không hợp lệ",
    "details": []
  }
}
```

Các mã lỗi chính gồm `VALIDATION_ERROR`, `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_INVALID_CREDENTIALS`, `AUTH_ACCOUNT_LOCKED`, `AUTH_ADMIN_REQUIRED`, `AUTH_USER_REQUIRED`, `ADMIN_SELF_LOCK_FORBIDDEN`, `ATTACHMENT_REQUIRED`, `ATTACHMENT_TYPE_INVALID`, `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_LIMIT_EXCEEDED`, `ATTACHMENT_FORBIDDEN`, `SUPPORT_REQUEST_FORBIDDEN`, `ACCOUNT_EXISTS`, `RESOURCE_NOT_FOUND`, `ITINERARY_FORBIDDEN`, `DE_XUAT_DA_LUU` và `INTERNAL_SERVER_ERROR`.

Joi từ chối field không nằm trong contract, chuẩn hóa email về chữ thường và trả nhiều lỗi validation trong một response. Password hash, stack trace và thông tin kết nối không bao giờ được trả về client.

## Database

`database/schema.sql` là bản chạy được của `SQL/dulich.sql` trong tài liệu nhóm, gồm đúng 11 bảng: `NGUOI_DUNG`, `TINH_THANH`, `LOAI_DIA_DIEM`, `DIA_DIEM`, `LICH_TRINH`, `LICH_TRINH_TINH_THANH`, `NGAY_LICH_TRINH`, `DIEM_THAM_QUAN`, `YEU_CAU_HT`, `TEP_DINH_KEM` và `LICH_SU_HT`. Khóa chính dùng `VARCHAR(36)` để tương thích UUID; các trạng thái dùng giá trị quy ước trong tài liệu như `HOAT_DONG`, `NGUNG_SU_DUNG`, `CHO_XU_LY`.

Lệnh `npm run db:init` tự tạo database nếu chưa có, chọn database theo `DB_NAME`, rồi chạy schema và các khóa ngoại/index.

## Kiểm thử

```powershell
npm test
npm run test:integration
npm run test:integration:destinations
```

`npm test` không cần MySQL và bao gồm unit test cho validation, auth service, middleware và app smoke test. `test:integration` chạy luồng register → login → profile → update → logout khi MySQL khả dụng ở `localhost:3307`; nếu MySQL chưa chạy, test được đánh dấu skipped và không giả lập kết quả thành công. `test:integration:destinations` chạy luồng tìm kiếm/lọc/chi tiết, trùng tên và CRUD admin trên MySQL (cần `npm run db:seed` trước), tự dọn dữ liệu test sau khi chạy.

Không commit `.env`, mật khẩu, JWT secret hoặc API key.
