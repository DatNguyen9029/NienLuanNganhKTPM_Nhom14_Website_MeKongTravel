# T50 – Kế hoạch dữ liệu kiểm thử và cleanup

## 1. Mục tiêu

Tạo dữ liệu riêng cho từng lần chạy, truy vết được nguồn gốc và dọn đúng quan hệ khóa ngoại mà không ảnh hưởng dữ liệu của thành viên khác. Tài liệu này không cấp quyền chạy SQL ghi dữ liệu trên môi trường chưa được xác nhận.

## 2. Xác minh database test riêng

Trước mọi bước `[WRITE]`:

1. Xác nhận với Đạt/nhóm trưởng tên môi trường và mục đích sử dụng.
2. Kiểm tra cấu hình Backend đang dùng mà không in `DB_PASSWORD`, `JWT_SECRET` hay API key.
3. Chạy kiểm tra chỉ đọc để ghi nhận:
   - hostname database;
   - tên database hiện tại;
   - thời gian server;
   - số lượng bản ghi tổng hợp trước test.
4. So sánh với thông tin môi trường test đã được phê duyệt.
5. Nếu tên database/host không khớp hoặc có khả năng là database dùng chung, dừng và đánh dấu toàn bộ case ghi dữ liệu là `Blocked – Unsafe environment`.

Không dùng endpoint `/api/test-db` làm evidence vì endpoint có thể trả dữ liệu nghiệp vụ không cần thiết.

## 3. Run ID và run manifest

### Quy ước RUN_ID

```text
T50-YYYYMMDD-HHMM-<4 ký tự ngẫu nhiên>
```

Ví dụ định dạng, không phải dữ liệu đã tạo:

```text
T50-20261103-1430-A7K2
```

### Run manifest

Mỗi lần chạy tạo một manifest cục bộ/evidence với các field sau, không chứa secret:

```text
RUN_ID=
BRANCH=
COMMIT=
TEST_DB_ALIAS=
STARTED_AT=
ADMIN_TEST_ID=
USER_TEST_ID=
SUPPORT_REQUEST_IDS=
ATTACHMENT_IDS=
HISTORY_IDS=
DESTINATION_IDS=
DESTINATION_TYPE_IDS=
EVIDENCE_DIRECTORY=
CLEANUP_STATUS=Not Started
```

Không commit manifest nếu nó chứa email, token, cookie hoặc thông tin định danh thật.

## 4. Tài khoản kiểm thử

### USER test

- Họ tên: `T50 User <RUN_ID>`.
- Email theo miền dành cho test, ví dụ `t50-user-<RUN_ID>@example.test` nếu hệ thống chấp nhận.
- Mật khẩu: sinh tại runtime hoặc lấy từ secret store/biến môi trường; không ghi vào source, report, ảnh hay terminal log.
- Vai trò mong đợi: `USER`.
- Trạng thái ban đầu: `HOAT_DONG`.

### ADMIN test

Ưu tiên theo thứ tự:

1. Tài khoản ADMIN chuyên dụng do Đạt cung cấp cho database test.
2. Fixture ADMIN do setup test tạo trong database test bằng quy trình đã được nhóm phê duyệt.

Không tự nâng quyền một tài khoản thành viên. Không dùng ADMIN thật để thử self-lock hoặc các thao tác phá hủy.

### Kiểm tra trước khi dùng

- Đăng nhập được trên Backend test.
- Role và trạng thái đúng.
- Email/họ tên chứa `RUN_ID` hoặc được xác nhận là tài khoản test chuyên dụng.
- Ghi ID vào manifest; không ghi mật khẩu/token.

## 5. Dữ liệu yêu cầu hỗ trợ

### Yêu cầu mẫu

```text
Tiêu đề: [T50 <RUN_ID>] Không thể đăng nhập tài khoản kiểm thử
Nội dung: Đây là yêu cầu hỗ trợ tự động/thủ công của lần chạy <RUN_ID>. Không chứa dữ liệu cá nhân.
Trạng thái mong đợi sau khi tạo: CHO_XU_LY
```

### Phản hồi Admin mẫu

```text
[T50 <RUN_ID>] Đang kiểm tra yêu cầu trên môi trường test.
[T50 <RUN_ID>] Đã xử lý yêu cầu kiểm thử.
[T50 <RUN_ID>] Từ chối vì dữ liệu được gửi chỉ phục vụ kiểm thử.
```

Không nhập địa chỉ, số điện thoại, thông tin tài khoản thật hoặc nội dung của thành viên khác.

## 6. File mẫu

Chuẩn bị trong thư mục tạm ngoài source hoặc thư mục evidence bị ignore:

| File | Nội dung | Mục đích |
|---|---|---|
| `t50-<RUN_ID>-valid.jpg` | Ảnh màu đơn giản, magic bytes JPEG hợp lệ | File hợp lệ |
| `t50-<RUN_ID>-valid.png` | Ảnh màu đơn giản, magic bytes PNG hợp lệ | File hợp lệ |
| `t50-<RUN_ID>-valid.pdf` | PDF một trang chỉ chứa RUN_ID | File hợp lệ/download checksum |
| `t50-<RUN_ID>-fake.pdf` | Nội dung text nhưng đổi đuôi PDF | Kiểm tra magic bytes |
| `t50-<RUN_ID>-over-5mib.png` | PNG lớn hơn 5 MiB một lượng nhỏ | Kiểm tra dung lượng |

Yêu cầu:

- Không dùng ảnh người, giấy tờ, log thật hoặc tài liệu nội bộ.
- Ghi SHA-256 của ba file hợp lệ trước upload để đối chiếu download.
- File quá dung lượng chỉ dùng trong database test; xóa sau test.

## 7. Kiểm tra dữ liệu trước và sau thao tác

### Trước test

- Chụp số lượng bản ghi theo đúng `RUN_ID`; mong đợi bằng 0.
- Xác nhận không có email/tiêu đề test trùng RUN_ID.
- Ghi snapshot tổng hợp, không xuất hash mật khẩu hoặc đường dẫn vật lý.

### Sau từng thao tác

- Ghi ID từ response vào manifest ngay khi tạo thành công.
- Chỉ SELECT các cột cần xác minh.
- Không đưa `ND_MAT_KHAU_HASH`, `TEP_DUONG_DAN`, JWT hoặc cookie vào evidence.
- Với file download, đối chiếu tên, MIME, kích thước và SHA-256; không ghi đường dẫn lưu trữ server.

## 8. Thứ tự cleanup

Cleanup là thao tác ghi/xóa dữ liệu và chỉ được thực hiện sau xác nhận môi trường test an toàn.

### Hỗ trợ và người dùng

1. Xóa `LICH_SU_HT` thuộc các `YCHT_MA` trong manifest.
2. Xóa metadata `TEP_DINH_KEM` theo `TEP_MA` trong manifest.
3. Xóa file vật lý tương ứng bằng helper/storage của Backend, không ghép đường dẫn từ tên client.
4. Xóa `YEU_CAU_HT` theo `YCHT_MA` trong manifest.
5. Khôi phục trạng thái USER nếu fixture cần được tái sử dụng, hoặc xóa USER/ADMIN chỉ khi chúng được chính run tạo ra.

### Địa điểm

1. Xóa quan hệ/phụ thuộc do run tạo nếu có.
2. Xóa `DIA_DIEM` theo ID trong manifest.
3. Xóa `LOAI_DIA_DIEM` do run tạo sau khi không còn địa điểm tham chiếu.
4. Chỉ xóa tỉnh/thành nếu chính setup T50 tạo và đã được nhóm cho phép.

Không dùng `TRUNCATE`, `DROP`, xóa theo wildcard rộng hoặc xóa toàn bộ dữ liệu có tiền tố `T50` của run khác.

## 9. Xác nhận cleanup hoàn tất

- SELECT theo từng ID trong manifest trả 0 bản ghi.
- Tìm theo chính `RUN_ID` trả 0 dữ liệu nghiệp vụ còn lại.
- File vật lý do run tạo không còn.
- Tài khoản test dùng chung được trả về trạng thái ban đầu.
- `CLEANUP_STATUS=Complete` kèm thời gian và người thực hiện.
- Lưu evidence chỉ đọc của bước xác nhận.

## 10. Khi cleanup thất bại

1. Dừng chạy thêm test ghi dữ liệu.
2. Không thử lệnh xóa rộng hơn.
3. Đặt `CLEANUP_STATUS=Failed` và ghi ID còn tồn tại.
4. Tạo defect/blocker với severity tối thiểu `High` nếu dữ liệu/file rác có thể ảnh hưởng run sau.
5. Báo Đạt/nhóm trưởng để cleanup bằng quyền phù hợp.
6. Chỉ tiếp tục khi đã xác nhận môi trường sạch hoặc chuyển sang database test mới.
