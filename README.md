# Mekong Travel — Website du lịch kết hợp AI

Mekong Travel là website hỗ trợ khám phá các điểm đến tại Đồng bằng sông Cửu Long và lập kế hoạch cho chuyến đi. Người dùng có thể tìm kiếm địa điểm, tạo đề xuất lịch trình bằng AI và quản lý lịch trình cá nhân. Hệ thống cũng có khu vực quản trị để quản lý nội dung, tài khoản và yêu cầu hỗ trợ.

> Dự án học phần Niên luận ngành Kỹ thuật phần mềm — Nhóm 14.

## Tính năng chính

- **Khám phá điểm đến:** tìm kiếm, lọc theo tỉnh/thành và loại địa điểm, xem thông tin chi tiết và hình ảnh.
- **Đề xuất lịch trình bằng AI:** tạo gợi ý dựa trên tỉnh/thành, số ngày, số người, ngân sách và sở thích; người dùng chủ động chọn lưu.
- **Quản lý lịch trình:** xem, chỉnh sửa và sắp xếp ngày/điểm tham quan trong lịch trình cá nhân.
- **Tài khoản và phân quyền:** đăng ký, đăng nhập, cập nhật hồ sơ; phân biệt quyền người dùng và quản trị viên.
- **Hỗ trợ khách hàng:** gửi yêu cầu, đính kèm tệp và theo dõi phản hồi/trạng thái.
- **Quản trị:** quản lý địa điểm, loại địa điểm, người dùng và yêu cầu hỗ trợ.

## Công nghệ

- **Frontend:** React, Vite, React Router, Axios, Ant Design và dnd-kit.
- **Backend:** Node.js, Express và Joi.
- **Cơ sở dữ liệu:** MySQL.
- **AI:** Google Gemini API (cần API key để sử dụng tính năng đề xuất lịch trình).

## Cấu trúc dự án

```text
.
├── backend/       # REST API, nghiệp vụ, tích hợp AI và cấu hình database
├── frontend/      # Giao diện web React
├── docs/          # Tài liệu dự án và kiểm thử
└── DEMO_GUIDE.md  # Hướng dẫn cài đặt và trình diễn local
```

## Yêu cầu

### Nếu chạy bằng Docker (khuyến nghị)

- Docker Desktop (hoặc Docker Engine + Docker Compose v2). Không cần cài Node.js/MySQL.

### Nếu chạy local (dev)

- Node.js và npm tương thích với phiên bản Vite trong `frontend/package.json`.
- MySQL.
- Gemini API key nếu muốn sử dụng chức năng tạo lịch trình bằng AI.

## Chạy nhanh bằng Docker (khuyến nghị cho giảng viên)

Chỉ cần **Docker Desktop** đã cài đặt và đang chạy (Docker Compose v2.24 trở lên, chế độ Linux containers mặc định). Không cần cài Node.js hay MySQL trên máy.

Tại thư mục gốc dự án, chạy:

```powershell
docker compose up -d --build
```

Lần đầu có thể mất **1-3 phút** để tải image/build và khởi tạo MySQL. Kiểm tra trạng thái bằng:

```powershell
docker compose ps
```

Chờ đến khi cả 3 service `db`, `backend`, `frontend` đều **healthy** rồi mở trình duyệt:

**http://localhost:8080**

> Lưu ý: dùng đúng `http://localhost:8080` (không dùng `https://`, không dùng cổng `3000`/`5173`). Nếu vừa mở mà chưa vào được, chờ thêm rồi tải lại trang (`Ctrl+F5`).

### Tài khoản demo

| Vai trò | Email | Mật khẩu mặc định |
| --- | --- | --- |
| Khách hàng | `demo.user@example.com` | `DemoUser123` |
| Quản trị viên | `demo.admin@example.com` | `DemoAdmin123` |

Hệ thống tự tạo database, bảng, migration, dữ liệu mẫu và hai tài khoản trên ở lần khởi động đầu tiên. Trang đăng nhập tự điền sẵn tài khoản khách hàng; bấm **Điền** ở khung tài khoản demo để chuyển sang tài khoản quản trị. Dữ liệu MySQL và ảnh upload được giữ trong Docker volume, không mất khi `docker compose down`.

### Bật tính năng AI (tùy chọn)

Sao chép file cấu hình mẫu rồi điền Gemini API key:

```powershell
Copy-Item .env.docker.example .env
```

Mở `.env`, đặt `GEMINI_API_KEY=...` rồi khởi động lại:

```powershell
docker compose up -d
```

Nếu không có key, các chức năng khác vẫn chạy bình thường; riêng các nút AI sẽ báo chưa cấu hình.

### Lệnh Docker thường dùng

```powershell
docker compose logs -f          # xem log
docker compose restart          # khởi động lại
docker compose down             # dừng, giữ dữ liệu
docker compose down -v          # dừng và xóa toàn bộ dữ liệu demo
docker compose up -d --build    # build lại sau khi đổi code
```

Nếu cổng `8080` đang bị chiếm, đổi `WEB_PORT` trong `.env` (ví dụ `WEB_PORT=9090`) rồi chạy lại `docker compose up -d`.

### Nếu không mở được web

- Kiểm tra `docker compose ps`: cả 3 service phải là `healthy`. Nếu mới chạy, chờ thêm 1-3 phút.
- Chỉ dùng `http://localhost:8080` (không dùng `https://`, không dùng `localhost:3000`).
- Nếu vẫn không vào được sau khi máy ngủ/treo Docker Desktop: thoát và mở lại Docker Desktop, sau đó chạy `docker compose up -d` và đợi `healthy`.
- Xem log khi cần: `docker compose logs -f backend` (hoặc `frontend`, `db`).

> Cấu hình trong `docker-compose.yml` chỉ dành cho demo local. Khi triển khai thật cần đổi mật khẩu, JWT secret và bật HTTPS.

## Chạy dự án trên máy local

Cần chạy backend và frontend ở hai terminal riêng. Các lệnh dưới đây dùng PowerShell.

### 1. Cấu hình và chạy backend

```powershell
Set-Location backend
Copy-Item .env.example .env
```

Cập nhật `backend/.env` với cấu hình MySQL và `JWT_SECRET`; thêm `GEMINI_API_KEY` nếu cần dùng AI. Không chia sẻ hoặc commit file `.env`.

```powershell
npm install
npm run db:init
npm run db:seed
npm start
```

Server **không** tự chạy migration lúc khởi động để tránh sửa schema ngoài ý muốn. Sau khi `git pull` có thay đổi database, chạy `npm run db:migrate` trong thư mục `backend` (xem `npm run db:migrate:status` và `npm run db:migrate:dry-run`). Với máy mới vẫn cần chạy `npm run db:init` để tạo database, bảng ban đầu và áp dụng toàn bộ migration. Migration `003_optimistic_concurrency` thêm cột phiên bản cho địa điểm, lịch trình, yêu cầu hỗ trợ và người dùng; migration `004_idempotency_keys` thêm bảng `IDEMPOTENCY_KEYS` chống tạo lặp khi gửi `Idempotency-Key`. Sau khi frontend gửi `If-Match` ổn định mới đặt `REQUIRE_IF_MATCH=true` trong `backend/.env` để buộc kiểm tra phiên bản.

Backend mặc định chạy tại `http://localhost:3000`. Có thể kiểm tra trạng thái bằng `http://localhost:3000/api/health`.

Khi demo trên điện thoại hoặc máy khác trong cùng mạng LAN (mở frontend bằng IP của máy, ví dụ `http://192.168.1.10:5173`), đặt `PUBLIC_BASE_URL` trong `backend/.env` bằng địa chỉ mà máy kia truy cập được tới backend (ví dụ `http://192.168.1.10:3000`) rồi khởi động lại backend. Nếu để trống, đường dẫn ảnh địa điểm do Admin upload được tạo theo `localhost` và sẽ không hiện trên thiết bị khác. Ảnh đã upload trước khi đổi vẫn giữ đường dẫn cũ, cần upload lại nếu muốn hiện qua IP LAN.

### 2. Cấu hình và chạy frontend

Mở terminal mới tại thư mục gốc:

```powershell
Set-Location frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Mở địa chỉ Vite được hiển thị trong terminal (thường là `http://localhost:5173`). Frontend mặc định gọi API qua `/api` và proxy tới backend local.

### Tài khoản demo

Nếu cần tài khoản demo, tham khảo [`DEMO_GUIDE.md`](./DEMO_GUIDE.md). Hướng dẫn này yêu cầu tự đặt mật khẩu local và chỉ dành cho môi trường demo; không dùng thông tin đăng nhập thật trên máy trình chiếu công khai.

## Kiểm thử

Chạy tại thư mục tương ứng:

```powershell
# Frontend
Set-Location frontend
npm test
npm run lint
npm run build

# E2E trình duyệt (Playwright + Chromium)
npx playwright install chromium   # lần đầu
npm run test:e2e:t50
npm run test:e2e:t48   # T48/T52: UI + API + MySQL thật, xem docs/testing/T48/README.md

# Backend (terminal mới)
Set-Location backend
npm test
```

Bộ E2E hiện có 21 kịch bản chạy trên Chromium với API mock nội bộ, gồm Admin Users/Support/Destinations/Destination Types, Dashboard thật (loading, số liệu, làm mới, lỗi/retry, empty state) và luồng tạo lịch trình AI từ form đến khi hiển thị đề xuất. Không cần MySQL cho bộ này.

Một số integration test backend cần MySQL. Chi tiết thiết lập và kịch bản trình diễn được mô tả trong [`DEMO_GUIDE.md`](./DEMO_GUIDE.md); hướng dẫn riêng nằm tại [`backend/README_BE.md`](./backend/README_BE.md) và [`frontend/README_FE.md`](./frontend/README_FE.md).

### CI

Workflow [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) chạy khi push/PR vào `main` hoặc `develop` và khi chạy thủ công (`workflow_dispatch`):

- **Frontend**: `npm ci`, lint với `--deny-warnings` (cảnh báo cũng làm fail), unit test và build production.
- **Backend**: `npm ci` và unit test, không cần MySQL.
- **Integration**: dựng MySQL 8.4 service, tạo `backend/.env.test.local` từ `.env.test.local.example`, chạy `db:init:t51` (bao gồm migration có version) rồi toàn bộ test T51 và test đồng thời (`test/concurrency.mysql.test.js` — hai request ghi cùng lúc, CAS phiên bản, Idempotency-Key).
- **E2E**: Playwright + Chromium trên mock API nội bộ (21 kịch bản, không cần MySQL), tự lưu lại ảnh/report khi thất bại.
- **CI gate**: job gộp bắt buộc; thất bại nếu bất kỳ job nào phía trước fail hoặc bị bỏ qua. Branch protection nên đặt **required status check** là `CI gate` thay vì liệt kê từng job (`Settings → Branches → Branch protection rules → Require status checks to pass before merging`).

Trước khi merge bất kỳ nhánh nào vào `main`, tối thiểu cần `CI gate` xanh; CI đang chạy trên cả push lẫn PR nên một PR bị fail không thể merge nếu đặt rule ở trên. Có thể chạy lại workflow thủ công bằng `workflow_dispatch`. Trên máy local không có MySQL, chỉ cần chạy frontend và backend unit test như trên; integration và E2E sẽ tự chạy trong CI.

## Bảo mật

- Không commit `.env`, mật khẩu, JWT secret hoặc Gemini API key.
- Cấu hình secrets riêng trong môi trường chạy của bạn.
- Tài liệu chạy local không phải hướng dẫn triển khai production.
