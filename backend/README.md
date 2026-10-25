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

Các mã lỗi chính gồm `VALIDATION_ERROR`, `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_INVALID_CREDENTIALS`, `AUTH_ACCOUNT_LOCKED`, `AUTH_ADMIN_REQUIRED`, `AUTH_USER_REQUIRED`, `ADMIN_SELF_LOCK_FORBIDDEN`, `ATTACHMENT_REQUIRED`, `ATTACHMENT_TYPE_INVALID`, `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_LIMIT_EXCEEDED`, `ATTACHMENT_FORBIDDEN`, `SUPPORT_REQUEST_FORBIDDEN`, `ACCOUNT_EXISTS`, `RESOURCE_NOT_FOUND` và `INTERNAL_SERVER_ERROR`.

Joi từ chối field không nằm trong contract, chuẩn hóa email về chữ thường và trả nhiều lỗi validation trong một response. Password hash, stack trace và thông tin kết nối không bao giờ được trả về client.

## Database

`database/schema.sql` là bản chạy được của `SQL/dulich.sql` trong tài liệu nhóm, gồm đúng 11 bảng: `NGUOI_DUNG`, `TINH_THANH`, `LOAI_DIA_DIEM`, `DIA_DIEM`, `LICH_TRINH`, `LICH_TRINH_TINH_THANH`, `NGAY_LICH_TRINH`, `DIEM_THAM_QUAN`, `YEU_CAU_HT`, `TEP_DINH_KEM` và `LICH_SU_HT`. Khóa chính dùng `VARCHAR(36)` để tương thích UUID; các trạng thái dùng giá trị quy ước trong tài liệu như `HOAT_DONG`, `NGUNG_SU_DUNG`, `CHO_XU_LY`.

Lệnh `npm run db:init` tự tạo database nếu chưa có, chọn database theo `DB_NAME`, rồi chạy schema và các khóa ngoại/index.

## Kiểm thử

```powershell
npm test
npm run test:integration
```

`npm test` không cần MySQL và bao gồm unit test cho validation, auth service, middleware và app smoke test. `test:integration` chạy luồng register → login → profile → update → logout khi MySQL khả dụng ở `localhost:3307`; nếu MySQL chưa chạy, test được đánh dấu skipped và không giả lập kết quả thành công.

Không commit `.env`, mật khẩu, JWT secret hoặc API key.
