# T48 · E2E tài khoản và khám phá (UC01–UC07)

Người thực hiện: Nguyễn Trường Duy · Review: Nguyễn Thành Đạt

Bộ test chạy **UI thật → API thật → MySQL test**, khác bộ T50 (API giả lập). Spec:
[`frontend/e2e-real/t48-account-discovery.spec.js`](../../../frontend/e2e-real/t48-account-discovery.spec.js),
cấu hình [`frontend/playwright.t48.config.js`](../../../frontend/playwright.t48.config.js).
Cùng spec này chụp ảnh responsive cho T52 (xem [`../T52/README.md`](../T52/README.md)).

## Kết quả lần chạy 17/11/2026

**13/13 passed, 0 failed, 0 flaky** (7 kịch bản T48 + 6 kịch bản T52), chạy liên tiếp nhiều lần đều xanh.

| Thành phần | Phiên bản |
|---|---|
| Node.js | 22.23 |
| MySQL | 8.4.13, database `dulich_t50_test` (init + migration 001–004 + seed 13 khu vực, 37 địa điểm) |
| Playwright / trình duyệt | 1.64.1 / Chromium headless, viewport mặc định Desktop Chrome |
| Mã nguồn | `main` 5905ca7 + nhánh `feature/destination-polish` |

| UC | Kịch bản đã kiểm | Kết quả | Ảnh |
|---|---|---|---|
| UC-01 Đăng ký | Bỏ trống 4 trường; họ tên 1 ký tự, email sai, mật khẩu ngắn, xác nhận không khớp; email đã đăng ký; đăng ký email viết hoa thành công, chuyển sang đăng nhập và đăng nhập được bằng email chữ thường | Đạt | `UC01-loi-validation`, `UC01-email-trung`, `UC01-dang-ky-thanh-cong` |
| UC-02 Đăng nhập | Sai mật khẩu (thông báo chung, không lộ email tồn tại); tài khoản bị khóa; nhấn Enter để đăng nhập, về trang chủ với menu tài khoản | Đạt | `UC02-sai-mat-khau`, `UC02-tai-khoan-khoa`, `UC02-dang-nhap-thanh-cong` |
| UC-03 Đăng xuất | Hủy giữ phiên; xác nhận thì về trang chủ, nút Đăng nhập hiện lại; vào `/account` bị chuyển về đăng nhập | Đạt | – (T47 của Đô kiểm chi tiết) |
| UC-04 Hồ sơ | Email chỉ đọc; nút Cập nhật tắt khi chưa đổi; Hủy khôi phục; lưu thành công và giữ sau reload | Đạt | `UC04-cap-nhat-ho-so` |
| UC-05 Danh sách | 12 thẻ/trang; tổng số khớp API; trang cuối đúng số thẻ còn lại; Guest gọi `status=NGUNG_SU_DUNG` nhận 403 | Đạt | `UC05-danh-sach-trang-1` |
| UC-06 Tra cứu | Từ khóa viết hoa vẫn tìm được và khớp tổng số API; lọc khu vực "Kiên Giang (nay thuộc An Giang)"; sắp xếp chi phí tăng dần đúng thứ tự API; kết quả rỗng có thông báo | Đạt | `UC06-tim-tu-khoa`, `UC06-loc-khu-vuc-sap-xep-chi-phi`, `UC06-ket-qua-rong` |
| UC-07 Chi tiết | Địa điểm thiếu giờ mở cửa hiện "Đang cập nhật"; địa chỉ, khu vực khớp API; Quay lại giữ từ khóa; ID không tồn tại hiện trang không tìm thấy | Đạt | `UC07-chi-tiet-truong-thieu`, `UC07-khong-ton-tai` |

Ảnh nằm trong [`evidence/`](./evidence/) (JPEG, chụp khung nhìn tại bước kiểm).

## Phát hiện trong lúc chạy

- Email có đuôi tên miền dành riêng như `@example.test` bị backend từ chối và giao diện hiện nguyên câu tiếng Anh `"email" must be a valid email` (Joi `email()` kiểm TLD, chưa có message tiếng Việt). Không chặn UC nào vì tài khoản thật dùng tên miền thông thường; đã báo người phụ trách auth.

## Cách chạy lại

Cần MySQL đang chạy và file `backend/.env.test.local` (copy từ `.env.test.local.example`, điền `DB_PASSWORD`).

```powershell
# Lần đầu: tạo database test và dữ liệu mẫu
Set-Location backend
npm run db:init:test
node --env-file=.env.test.local scripts/seed-db.js

# Chạy T48 + T52 (Playwright tự bật backend cổng 3101 và Vite cổng 4175)
Set-Location ../frontend
npx playwright install chromium   # lần đầu
npm run test:e2e:t48

# Muốn lưu lại ảnh minh chứng vào docs
$env:T48_EVIDENCE_DIR = "../docs/testing/T48/evidence"
$env:T52_SCREENSHOT_DIR = "../docs/testing/T52/screenshots"
npm run test:e2e:t48
```

`globalSetup` gọi `backend/scripts/t48/prepare-t48-fixture.js`: script chỉ chạy khi qua guard an toàn của T50 (`NODE_ENV=test`, database đúng tên `dulich_t50_test` trên `127.0.0.1`), tạo lại 3 tài khoản test (`t48-user`, `t48-admin`, `t48-locked` bị khóa) và xóa tài khoản `t48-register-*` của lần chạy trước. Mật khẩu test nằm trong `backend/scripts/t48/t48-fixture-accounts.js`, chỉ dùng cho database test.
