# Hướng dẫn chuẩn bị và demo trang web Mekong Travel

Tài liệu này dành cho bản demo chạy local. Không dùng tài khoản, mật khẩu hoặc API key thật trên máy trình chiếu công khai; không đưa các giá trị bí mật vào Git.

## 1. Điều kiện cần

- Node.js và npm tương thích với phiên bản Vite trong `frontend/package.json`.
- MySQL chạy local và có quyền tạo database theo cấu hình backend.
- Gemini API key hợp lệ trong `backend/.env` nếu muốn trình diễn tạo lịch trình bằng AI.
- Hai terminal riêng để chạy backend và frontend.

## 2. Cài đặt và khởi động

Trong terminal backend:

```powershell
Set-Location backend
Copy-Item .env.example .env
# Điền cấu hình MySQL, JWT_SECRET và GEMINI_API_KEY trong .env; không chia sẻ file này.
npm install
npm run db:init
npm run db:seed
```

Tạo tài khoản demo với mật khẩu do người trình diễn tự chọn:

```powershell
$env:ALLOW_LOCAL_DEMO_SEED = "true"
$env:DEMO_USER_PASSWORD = "<mật-khẩu-user-8-72-ký-tự-gồm-chữ-và-số>"
$env:DEMO_ADMIN_PASSWORD = "<mật-khẩu-admin-8-72-ký-tự-gồm-chữ-và-số>"
npm run db:seed:demo
Remove-Item Env:ALLOW_LOCAL_DEMO_SEED
Remove-Item Env:DEMO_USER_PASSWORD
Remove-Item Env:DEMO_ADMIN_PASSWORD
npm start
```

Script từ chối chạy trên `NODE_ENV=production`; mật khẩu không có giá trị mặc định và không được in ra. Tài khoản được tạo/cập nhật là `demo.user@example.com` (USER) và `demo.admin@example.com` (ADMIN).

Trong terminal frontend:

```powershell
Set-Location frontend
npm install
npm run dev
```

Mở URL Vite hiển thị trong terminal (thường là `http://localhost:5173`). Kiểm tra backend tại `http://localhost:3000/api/health`.

## 3. Kịch bản trình diễn

1. **Khám phá địa điểm:** mở trang địa điểm, tìm “Bến Ninh Kiều”, thử lọc theo khu vực (13 tỉnh cũ, có ghi chú tỉnh/thành sau sắp xếp 1/7/2025) và mở trang chi tiết.
2. **Tài khoản và lịch trình AI:** đăng nhập bằng tài khoản USER; vào “Tạo lịch trình AI”, chọn một tỉnh/thành, ngày và sở thích; tạo đề xuất, xem các ngày/địa điểm rồi chủ động lưu.
3. **Quản lý lịch trình:** mở danh sách lịch trình đã lưu, xem chi tiết, chỉnh tên/địa điểm/thời gian, đổi thứ tự bằng kéo-thả và lưu; tải lại trang để xác nhận dữ liệu đã được lưu.
4. **Hỗ trợ và quản trị:** tạo yêu cầu bằng USER; vào “Theo dõi yêu cầu của tôi” để xem trạng thái và nội dung. Đăng xuất, đăng nhập ADMIN để phản hồi/cập nhật trạng thái; trở lại tài khoản USER và tải lại danh sách để xem diễn biến mới. Có thể trình diễn quản lý người dùng/địa điểm nếu dữ liệu demo sẵn sàng.
5. **Đăng xuất:** đăng xuất và thử mở lại trang cần đăng nhập để xác nhận giao diện yêu cầu xác thực.

## 4. Kiểm tra trước buổi demo

Từ thư mục `frontend`:

```powershell
npm test
npm run lint
npm run build
npx playwright install chromium   # lần đầu
npm run test:e2e:t50
```

E2E chạy 21 kịch bản trên Chromium với API mock nội bộ, gồm Dashboard Admin (loading, số liệu thật, làm mới, lỗi/retry, empty state) và tạo lịch trình AI từ form; không cần MySQL hay backend thật.

Từ thư mục `backend`:

```powershell
npm test
```

Các integration test backend cần MySQL. Trước khi trình diễn, xác nhận cả hai server đã khởi động và đăng nhập được bằng hai tài khoản demo.

Nghiệm thu local đã chạy đăng ký/đăng nhập/đăng xuất và bảo vệ route trong browser; luồng tạo, xem danh sách, chi tiết và cập nhật lịch trình được chạy với phản hồi AI giả lập nhưng các thao tác lưu/đọc/cập nhật vẫn đi qua Backend và MySQL thật. Một lần gọi Gemini live có kiểm soát trước đây với dữ liệu Cần Thơ trả lịch trình 2 ngày, mỗi ngày 2 địa điểm; lần kiểm tra live gần nhất gặp lỗi provider HTTP 502 nên cần xác nhận lại API key, quyền truy cập model, hạn mức và kết nối trước buổi demo. Responsive đã kiểm tra ở các chiều rộng desktop 1280px, tablet 768px và mobile 390px cho các trang địa điểm, đăng nhập, lịch trình và Admin Support, không thấy tràn ngang. Đây là smoke/acceptance check, không thay thế kiểm thử trên mọi trình duyệt hoặc mọi luồng.

## 5. Lưu ý và xử lý sự cố

- **AI trả timeout/lỗi provider:** backend chờ tối đa 30 giây mỗi yêu cầu theo `AI_TIMEOUT_MS` mặc định (30000 ms), dùng model `gemini-3.8-flash` nếu không đặt `GEMINI_MODEL`. Lỗi được phân loại riêng: thiếu/sai cấu hình trả `503 AI_CONFIGURATION_ERROR` trước khi gọi provider, provider lỗi trả `502 AI_PROVIDER_ERROR`, quá thời gian trả `504 AI_TIMEOUT`, provider báo hết hạn mức trả `429 AI_RATE_LIMIT`, gửi quá nhiều trả `429 AI_RATE_LIMITED` (mặc định 30 yêu cầu AI/15 phút mỗi IP, chỉnh bằng `RATE_LIMIT_AI_MAX`). Kiểm tra `GEMINI_API_KEY`, `GEMINI_MODEL`, quyền truy cập model và kết nối Internet; nếu gặp lỗi provider hoặc quá tải, chờ rồi thử lại với ít ngày/tỉnh thành hơn. Không gửi liên tục vì request có thể tiêu thụ quota. Nên chạy thử Gemini trước buổi trình diễn; không giả định phản hồi AI live luôn sẵn sàng.
- **Không kết nối được MySQL:** kiểm tra `DB_HOST`, `DB_PORT`, thông tin đăng nhập và `DB_NAME` trong `backend/.env`, sau đó chạy lại `npm run db:init` và `npm run db:seed` nếu cần.
- **Đăng nhập demo thất bại:** chạy lại `npm run db:seed:demo` với mật khẩu thỏa điều kiện; không ghi mật khẩu vào tài liệu hoặc commit.
- **Không có dữ liệu địa điểm:** chạy `npm run db:seed` trong thư mục backend.

Tài liệu này mô tả quy trình local; không cấu hình triển khai production hay chứa thông tin xác thực.
