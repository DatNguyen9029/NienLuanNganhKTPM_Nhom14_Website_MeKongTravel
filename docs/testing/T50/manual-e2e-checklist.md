# T50 – Checklist kiểm thử thủ công

## Ký hiệu tác động

- `[READ]`: chỉ đọc trạng thái/cấu hình/dữ liệu.
- `[LOCAL]`: chỉ thay đổi tiến trình hoặc file tạm local, không ghi dữ liệu nghiệp vụ.
- `[WRITE-DB]`: tạo hoặc cập nhật MySQL.
- `[WRITE-FILE]`: tạo/xóa file upload trên Backend.
- `[DESTRUCTIVE-TEST]`: cleanup dữ liệu test; chỉ chạy đúng ID trong manifest.

Mọi mục `[WRITE-DB]`, `[WRITE-FILE]` và `[DESTRUCTIVE-TEST]` chỉ được thực hiện sau khi người chạy xác nhận database test riêng và dữ liệu thuộc `RUN_ID` hiện tại.

## A. Preflight – bắt buộc trước test

- [ ] `[READ]` Ghi nhánh, full commit SHA và thời gian bắt đầu vào report.
- [ ] `[READ]` Xác nhận working tree/phiên bản đúng baseline cần kiểm thử.
- [ ] `[READ]` Xác nhận PR/build cần kiểm thử; không mặc định PR đã merge.
- [ ] `[READ]` Xác nhận Backend đang trỏ tới database test riêng với Đạt/nhóm trưởng.
- [ ] `[READ]` Ghi database alias và hostname đã phê duyệt; không ghi credential.
- [ ] `[READ]` Xác nhận `VITE_API_BASE_URL` trỏ đúng Backend test.
- [ ] `[READ]` Xác nhận các bản ghi tồn tại không được xem là fixture nếu chưa rõ quyền sở hữu.
- [ ] `[READ]` Chạy health check Backend và kiểm tra kết nối MySQL chỉ đọc.
- [ ] `[LOCAL]` Tạo `RUN_ID` theo [test-data-plan.md](./test-data-plan.md).
- [ ] `[LOCAL]` Tạo run manifest cục bộ và thư mục evidence.
- [ ] `[LOCAL]` Chuẩn bị JPG, PNG, PDF hợp lệ và file âm tính không chứa dữ liệu nhạy cảm.
- [ ] `[LOCAL]` Tính SHA-256 cho file hợp lệ.
- [ ] `[READ]` Xác nhận cách cleanup và người có quyền cleanup.

Nếu bất kỳ mục nào không đạt, dừng trước phần B và ghi `Blocked – Unsafe/Incomplete environment`.

## B. Khởi động ứng dụng

1. `[LOCAL]` Mở terminal Backend:

   ```powershell
   cd backend
   npm.cmd start
   ```

2. `[READ]` Xác nhận terminal chỉ báo Backend chạy thành công; không chụp nội dung `.env`.
3. `[READ]` Mở `GET /api/health`, mong đợi HTTP 200 và `status: ok`.
4. `[LOCAL]` Mở terminal Frontend:

   ```powershell
   cd frontend
   npm.cmd run dev
   ```

5. `[READ]` Mở URL Vite in ra và xác nhận trang chủ tải được.
6. `[READ]` Mở DevTools Network; bật Preserve log nếu cần, nhưng không export Authorization/cookie vào evidence.

## C. Chuẩn bị tài khoản test

- [ ] `[WRITE-DB]` Tạo hoặc nhận USER test đã được duyệt, có `RUN_ID`.
- [ ] `[WRITE-DB]` Tạo hoặc nhận ADMIN test chuyên dụng cho database test.
- [ ] `[READ]` Xác nhận USER là `USER/HOAT_DONG`.
- [ ] `[READ]` Xác nhận ADMIN là `ADMIN/HOAT_DONG`.
- [ ] `[LOCAL]` Ghi ID vào manifest, không ghi mật khẩu/token.
- [ ] `[READ]` Đăng nhập thử hai tài khoản và đăng xuất; không lưu mật khẩu trong browser.

## D. Luồng P0 ưu tiên – T44 sang T45

### D1. USER gửi yêu cầu

- [ ] `[READ]` Đăng nhập USER test và mở `/support`.
- [ ] `[READ]` Xác nhận tiêu đề trang là “Gửi yêu cầu hỗ trợ”.
- [ ] `[LOCAL]` Nhập tiêu đề `[T50 <RUN_ID>] Không thể đăng nhập tài khoản kiểm thử`.
- [ ] `[LOCAL]` Nhập nội dung mẫu có `RUN_ID`, không có PII.
- [ ] `[LOCAL]` Chọn một PDF hợp lệ nhỏ hơn hoặc bằng 5 MiB.
- [ ] `[READ]` Xác nhận UI liệt kê đúng tên và dung lượng file, chưa upload trước khi bấm Gửi.
- [ ] `[WRITE-DB][WRITE-FILE]` Bấm “Gửi yêu cầu” đúng một lần.
- [ ] `[READ]` Ghi `YCHT_MA`, `TEP_MA` từ response đã redaction vào manifest.
- [ ] `[READ]` Xác nhận trạng thái ban đầu `CHO_XU_LY`, người gửi lấy từ JWT.
- [ ] `[READ]` Chụp ảnh thông báo thành công và lưu response đã redaction.

### D2. ADMIN tiếp nhận và xử lý

- [ ] `[READ]` Đăng xuất USER, đăng nhập ADMIN test.
- [ ] `[READ]` Mở `/admin/support`.
- [ ] `[READ]` Tìm theo chính `RUN_ID` hoặc email USER test.
- [ ] `[READ]` Xác nhận yêu cầu D1 xuất hiện và trạng thái `CHO_XU_LY`.
- [ ] `[READ]` Bấm “Chi tiết”, xác nhận Drawer đúng nội dung/người gửi.
- [ ] `[READ]` Xác nhận không thấy hash mật khẩu hoặc đường dẫn vật lý.
- [ ] `[READ]` Xác nhận metadata PDF đúng tên, MIME, dung lượng và thời gian.
- [ ] `[READ]` Bấm “Tải xuống”, tính SHA-256 và đối chiếu file gốc.
- [ ] `[WRITE-DB]` Nhập phản hồi có `RUN_ID`, chọn `DANG_XU_LY`, bấm “Xác nhận thao tác”, kiểm tra modal rồi “Xác nhận lưu”.
- [ ] `[READ]` Xác nhận thông báo thành công, danh sách và Drawer được làm mới.
- [ ] `[READ]` Xác nhận Timeline có Admin, thời gian, trạng thái cũ/mới và phản hồi.
- [ ] `[READ]` Kiểm tra MySQL theo ID: `YEU_CAU_HT` và `LICH_SU_HT` khớp UI; evidence không chứa field nhạy cảm.
- [ ] `[WRITE-DB]` Chuyển sang `DA_XU_LY` với ghi chú test nếu phạm vi run yêu cầu.

## E. Luồng P0 – T41 khóa/mở khóa USER test

- [ ] `[READ]` Với ADMIN test, mở `/admin/users`.
- [ ] `[READ]` Tìm theo email USER test; xác nhận trạng thái `HOAT_DONG`.
- [ ] `[READ]` Mở “Chi tiết”; xác nhận không có `ND_MAT_KHAU_HASH`.
- [ ] `[WRITE-DB]` Bấm “Khóa”, kiểm tra modal và xác nhận khóa đúng USER test.
- [ ] `[READ]` Xác nhận UI/MySQL là `DA_KHOA`.
- [ ] `[READ]` Thử đăng nhập USER test; mong đợi bị từ chối do tài khoản khóa.
- [ ] `[READ]` Nếu còn token cũ, thử API cần đăng nhập; mong đợi 401 tài khoản khóa.
- [ ] `[WRITE-DB]` Quay lại ADMIN và mở khóa USER test.
- [ ] `[READ]` Xác nhận USER đăng nhập lại được.
- [ ] `[READ]` Xác nhận nút tự khóa ADMIN hiện tại bị vô hiệu hóa hoặc Backend trả `ADMIN_SELF_LOCK_FORBIDDEN`; không xác nhận thao tác trên ADMIN thật.

## F. Phân quyền và validation

- [ ] `[READ]` Guest mở `/admin/users`, `/admin/support`: chuyển tới login.
- [ ] `[READ]` USER mở route Admin: chuyển về trang dành cho USER.
- [ ] `[READ]` ADMIN mở `/support`: chuyển tới `/admin/support`.
- [ ] `[READ]` Kiểm tra tiêu đề hỗ trợ tại biên 4/5/200/201 ký tự.
- [ ] `[READ]` Kiểm tra nội dung tại biên 9/10/1000/1001 ký tự.
- [ ] `[READ]` Chọn hơn 3 file: Frontend phải chặn trước API.
- [ ] `[READ]` Chọn file sai loại/magic bytes/quá 5 MiB: phải có thông báo rõ ràng.
- [ ] `[READ]` Tại T45 chọn `TU_CHOI` không lý do: Frontend chặn.
- [ ] `[WRITE-DB]` Nếu test `TU_CHOI` thành công, chỉ dùng yêu cầu riêng của `RUN_ID` và nhập lý do mẫu.

## G. Evidence

- [ ] Tên evidence đúng `<TEST_ID>__<RUN_ID>__step-<NN>__<mô-tả>`.
- [ ] Mỗi case có ít nhất ảnh trạng thái cuối và bằng chứng request/DB khi cần.
- [ ] Evidence Fail có bước ngay trước lỗi, lỗi thực tế và response đã redaction.
- [ ] Không có token, cookie, mật khẩu, email thật, hash mật khẩu hoặc đường dẫn vật lý.
- [ ] Ghi browser, viewport và timestamp trong report.

## H. Cleanup

- [ ] `[DESTRUCTIVE-TEST]` Đối chiếu toàn bộ ID trong manifest trước khi xóa.
- [ ] `[DESTRUCTIVE-TEST]` Xóa lịch sử hỗ trợ test.
- [ ] `[DESTRUCTIVE-TEST]` Xóa metadata/file đính kèm test bằng cơ chế an toàn của Backend.
- [ ] `[DESTRUCTIVE-TEST]` Xóa yêu cầu hỗ trợ test.
- [ ] `[DESTRUCTIVE-TEST]` Xóa tài khoản chỉ khi chính run tạo; nếu là fixture dùng chung, khôi phục trạng thái ban đầu.
- [ ] `[READ]` SELECT theo từng ID và `RUN_ID` xác nhận không còn dữ liệu test.
- [ ] `[READ]` Xác nhận file vật lý test không còn.
- [ ] `[LOCAL]` Cập nhật `CLEANUP_STATUS=Complete`.
- [ ] `[LOCAL]` Dừng tiến trình Backend/Frontend do lần chạy mở.

Nếu cleanup thất bại: dừng test, giữ manifest, tạo defect và phối hợp Đạt; không mở rộng phạm vi xóa.
