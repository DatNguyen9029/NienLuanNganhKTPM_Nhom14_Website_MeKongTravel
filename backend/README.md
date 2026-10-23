# Mekong Travel Backend

Backend Node.js + Express cho website hỗ trợ lập lịch trình du lịch Đồng bằng sông Cửu Long.

## Chạy local

1. Tạo file môi trường từ mẫu:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Điền thông tin MySQL và `JWT_SECRET` trong `.env`.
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

## Database

`database/schema.sql` là bản chạy được của `SQL/dulich.sql` trong tài liệu nhóm, gồm đúng 11 bảng: `NGUOI_DUNG`, `TINH_THANH`, `LOAI_DIA_DIEM`, `DIA_DIEM`, `LICH_TRINH`, `LICH_TRINH_TINH_THANH`, `NGAY_LICH_TRINH`, `DIEM_THAM_QUAN`, `YEU_CAU_HT`, `TEP_DINH_KEM` và `LICH_SU_HT`. Khóa chính dùng `VARCHAR(36)` để tương thích UUID; các trạng thái dùng giá trị quy ước trong tài liệu như `HOAT_DONG`, `NGUNG_SU_DUNG`, `CHO_XU_LY`.

Lệnh `npm run db:init` tự tạo database nếu chưa có, chọn database theo `DB_NAME`, rồi chạy schema và các khóa ngoại/index.

Không commit `.env`, mật khẩu, JWT secret hoặc API key.
