# T50 – Bộ tài liệu kiểm thử E2E quản trị và hỗ trợ

## Trạng thái tài liệu

- Giai đoạn: đã chạy luồng Manual E2E P0 cho T41, T44 và T45; đang chờ cleanup.
- Trạng thái T50: **đã xác minh một phần P0, chưa hoàn thành toàn bộ 54 nhóm test case**.
- Baseline khi soạn: nhánh `feature/admin-user-support`, commit `17e248d`.
- T41, T44, T45: đã có Frontend trong baseline.
- Kết quả sau đợt Sidecar Extension ngày 2026-11-05: **50 Pass, 0 Fail, 0 Blocked, 4 Not Run** trên tổng 54 nhóm. T41 đạt 12/12 Pass; T42–T43 đạt 13/13 Pass; T45 đạt 15/15 Pass; T44 có 10 Pass/4 Not Run.
- T42–T43: **Pass – Đã hoàn thành 13/13 sau khi di trú schema bảng `DIA_DIEM_HINH_ANH` và kích hoạt Sidecar Extension `completion-20261105`**. Xác minh toàn diện API Backend thật kết hợp MySQL `dulich_t50_test` và Playwright UI.
- Báo cáo execution mới nhất: [Báo cáo thực thi và xác minh Sidecar 2026-11-05](./execution-report-20261105.md).
- Không test case nào được mặc định là Pass. Trạng thái ban đầu là `Not Run` hoặc `Blocked`.

## Danh mục

| Tài liệu | Nội dung |
|---|---|
| [T41-test-cases.md](./T41-test-cases.md) | 12 nhóm test UC12 – Admin quản lý người dùng |
| [T44-test-cases.md](./T44-test-cases.md) | 14 nhóm test UC15 – USER gửi yêu cầu hỗ trợ |
| [T45-test-cases.md](./T45-test-cases.md) | 15 nhóm test UC16 – Admin xử lý hỗ trợ |
| [T42-T43-test-cases.md](./T42-T43-test-cases.md) | 13 nhóm test chuẩn bị trước, đang Blocked |
| [manual-e2e-checklist.md](./manual-e2e-checklist.md) | Checklist manual E2E và luồng P0 |
| [test-data-plan.md](./test-data-plan.md) | Quy tắc tạo, theo dõi và cleanup dữ liệu |
| [report-and-evidence-template.md](./report-and-evidence-template.md) | Mẫu báo cáo, defect và quy ước evidence |
| [manual-e2e-runbook.md](./manual-e2e-runbook.md) | Trình tự chạy Manual E2E có guard và tracker |
| [manual-e2e-report-t50-20261103.md](./manual-e2e-report-t50-20261103.md) | Kết quả thực tế RUN_ID `t50-20261103t065352z-e392ef26` trước cleanup |

Tổng cộng: **54 nhóm test case**.

## Căn cứ contract đã xác minh

- T41:
  - `GET /api/admin/users?search=&status=&page=&pageSize=`.
  - `PATCH /api/admin/users/:id/status` với `trangThai` là `HOAT_DONG` hoặc `DA_KHOA`.
- T44:
  - `POST /api/support` với `tieuDe` 5–200 ký tự và `noiDung` 10–1000 ký tự sau khi trim.
  - `POST /api/support/:id/attachments`, field multipart là `file`, JPG/PNG/PDF, tối đa 5 MiB và tối đa 3 tệp/yêu cầu.
- T45:
  - `GET /api/admin/support`, `GET /api/admin/support/:id`, `PATCH /api/admin/support/:id`.
  - Trạng thái: `CHO_XU_LY`, `DANG_XU_LY`, `DA_XU_LY`, `TU_CHOI`.
  - `TU_CHOI` bắt buộc có `noiDung` 1–1000 ký tự.
  - `GET /api/support/attachments/:attachmentId/download` trả dữ liệu nhị phân và yêu cầu JWT.
- T42–T43:
  - Frontend địa điểm và loại địa điểm đã có tại `/admin/destinations`, `/admin/destination-types`; cần fixture tỉnh/loại/địa điểm được quản lý và kết nối MySQL strict trước E2E thật.

## Phân loại kiểm thử

| Loại | Ý nghĩa trong bộ tài liệu |
|---|---|
| Unit test | Kiểm tra hàm độc lập; không phải E2E |
| Mock API test | Kiểm tra request/response giả lập; không phải E2E |
| Backend integration | Express thật và MySQL test thật; có thể ghi dữ liệu |
| Manual Browser E2E | Người kiểm thử thao tác UI thật với Backend/MySQL thật |
| Browser E2E tự động dự kiến | Kịch bản dành cho framework trình duyệt trong giai đoạn sau; hiện chưa cài |

## Quy tắc an toàn bắt buộc

1. Không chạy case có nhãn `[WRITE]` trước khi xác minh database test riêng.
2. Không dùng tài khoản, yêu cầu hoặc file đã tồn tại nếu chưa xác nhận quyền sở hữu.
3. Không ghi mật khẩu, JWT, cookie, auth storage state hoặc dữ liệu cá nhân vào tài liệu/evidence.
4. Mọi dữ liệu tạo mới phải chứa `RUN_ID` và ID thực tế phải được ghi vào run manifest.
5. Cleanup chỉ nhắm đúng ID thuộc `RUN_ID`; không dùng pattern rộng hoặc lệnh xóa toàn bảng.
6. Không chạy `backend npm test` trên database dùng chung vì suite hiện có integration test tạo và xóa dữ liệu.
7. Nếu môi trường hoặc quyền sở hữu dữ liệu chưa rõ, dừng case và đánh dấu `Blocked`.

## Cổng bắt đầu thực thi

Chỉ bắt đầu manual/backend E2E khi tất cả mục sau được xác nhận:

- [ ] Nhánh/commit cần kiểm thử đã được chốt.
- [ ] `VITE_API_BASE_URL` trỏ tới Backend test.
- [ ] Backend trỏ tới database test riêng, không phải dữ liệu nhóm dùng chung.
- [ ] Có ADMIN và USER test có thể đăng nhập.
- [ ] Có `RUN_ID` và run manifest.
- [ ] Có file mẫu an toàn.
- [ ] Người chạy hiểu bước cleanup và có quyền cleanup đúng dữ liệu test.
