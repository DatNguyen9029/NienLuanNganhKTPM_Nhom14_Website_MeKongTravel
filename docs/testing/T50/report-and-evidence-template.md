# T50 – Mẫu báo cáo và quy ước evidence

## 1. Quy ước thư mục và tên evidence

Thư mục đề xuất:

```text
test-results/T50/<RUN_ID>/<TEST_ID>/
```

Tên file:

```text
<TEST_ID>__<RUN_ID>__step-<NN>__<mo-ta-ngan>.<ext>
```

Ví dụ định dạng:

```text
T50-45-10__T50-20261103-1430-A7K2__step-06__status-dang-xu-ly.png
T50-45-10__T50-20261103-1430-A7K2__step-07__api-response-redacted.json
T50-45-10__T50-20261103-1430-A7K2__step-08__db-history-redacted.txt
```

Evidence hợp lệ:

- Ảnh chụp UI có URL và trạng thái cần xác minh.
- Trace/video từ framework E2E khi giai đoạn sau có công cụ.
- Request/response đã xóa Authorization header, cookie và dữ liệu nhạy cảm.
- Kết quả SELECT chỉ gồm cột cần thiết và ID test.
- SHA-256, kích thước và tên file download.
- Log Backend đã redaction và gắn RUN_ID.

Không lưu:

- JWT, cookie, refresh/access token, auth storage state.
- Mật khẩu hoặc nội dung `.env`.
- `ND_MAT_KHAU_HASH`, `TEP_DUONG_DAN`.
- Email/dữ liệu cá nhân thật.
- Ảnh hoặc trace giả chưa sinh từ lần chạy thực tế.

## 2. Mẫu báo cáo lần chạy

# Báo cáo T50 – `<RUN_ID>`

## Thông tin chung

| Trường | Giá trị |
|---|---|
| RUN_ID | `<RUN_ID>` |
| Nhánh | `<branch>` |
| Commit | `<full SHA>` |
| PR/build | `<PR hoặc build identifier>` |
| Người thực hiện | `<tên>` |
| Bắt đầu | `<ISO 8601 + timezone>` |
| Kết thúc | `<ISO 8601 + timezone>` |
| Frontend URL | `<URL test>` |
| Backend URL | `<URL test>` |
| Database alias | `<tên môi trường, không ghi credential>` |
| Trình duyệt/thiết bị | `<browser, version, viewport>` |

## Phạm vi

- In scope: `<T41/T44/T45/T42/T43>`.
- Out of scope: `<nội dung chưa tích hợp hoặc chưa được phép>`.
- Loại test đã chạy: `<Manual Browser E2E/Backend integration/Browser E2E tự động>`.
- Các suite unit/mock chỉ dùng làm regression baseline và không được tính là E2E.

## Kết quả tổng hợp

| Task | Tổng | Pass | Fail | Blocked | Not Run |
|---|---:|---:|---:|---:|---:|
| T41 | 12 | 0 | 0 | 0 | 12 |
| T44 | 14 | 0 | 0 | 0 | 14 |
| T45 | 15 | 0 | 0 | 0 | 15 |
| T42–T43 | 13 | 0 | 0 | 13 | 0 |
| **Tổng** | **54** | **0** | **0** | **13** | **41** |

Cập nhật số liệu theo kết quả thực tế; không chuyển `Not Run` thành `Pass` nếu chỉ có unit/mock test.

## Kết quả chi tiết

| Test ID | Priority | Kết quả | Defect ID | Evidence | Ghi chú |
|---|---|---|---|---|---|
| `<T50-xx-yy>` | `<P0/P1/P2>` | `<Pass/Fail/Blocked/Not Run>` | `<DEF-T50-... hoặc N/A>` | `<đường dẫn tương đối>` | `<ghi chú>` |

## Defect

| Defect ID | Test ID | Tiêu đề | Severity | Môi trường | Bước tái hiện | Mong đợi | Thực tế | Evidence | Trạng thái |
|---|---|---|---|---|---|---|---|---|---|
| `DEF-T50-<NN>` | `<Test ID>` | `<tiêu đề>` | `<Critical/High/Medium/Low>` | `<env>` | `<bước>` | `<expected>` | `<actual>` | `<link>` | `Open` |

### Hướng dẫn severity

- `Critical`: mất dữ liệu, lộ secret/dữ liệu nhạy cảm, vượt phân quyền nghiêm trọng hoặc hệ thống không thể sử dụng.
- `High`: luồng P0 không hoàn thành, cleanup thất bại, khóa nhầm tài khoản hoặc cập nhật sai dữ liệu.
- `Medium`: validation/error handling sai nhưng có workaround.
- `Low`: lỗi trình bày, copy hoặc responsive không chặn nghiệp vụ.

## Kiểm tra dữ liệu và cleanup

| Hạng mục | Trước test | Sau test | Sau cleanup | Evidence |
|---|---:|---:|---:|---|
| User test | 0 | `<n>` | 0 hoặc trạng thái ban đầu | `<link>` |
| Support request | 0 | `<n>` | 0 | `<link>` |
| Attachment metadata/file | 0 | `<n>` | 0 | `<link>` |
| History | 0 | `<n>` | 0 | `<link>` |
| Destination/type | 0 | `<n>` | 0 | `<link>` |

Cleanup status: `<Complete/Failed/Not Applicable>`.

## Phần còn chờ T42–T43

- Commit/PR Frontend của Duy: `<chưa xác minh hoặc link>`.
- UC/acceptance criteria: `<chưa xác minh>`.
- Case đang Blocked: `T50-42-01` đến `T50-43-04`.
- Điều kiện gỡ Blocked: Frontend tích hợp, contract được đối chiếu, có tỉnh/loại/địa điểm fixture.

## Đánh giá nghiệm thu

- [ ] Tất cả case P0 in scope Pass.
- [ ] Không còn defect Critical/High mở.
- [ ] Phân quyền Guest/USER/ADMIN đúng.
- [ ] Không lộ dữ liệu nhạy cảm.
- [ ] Cleanup hoàn tất.
- [ ] Evidence đầy đủ và đã redaction.
- [ ] T42–T43 đã được tích hợp hoặc được ghi rõ ngoài phạm vi nghiệm thu hiện tại.

Kết luận: `<Đạt/Không đạt/Đạt có điều kiện/Chưa đủ dữ liệu>`.

## 3. Checklist redaction trước khi chia sẻ báo cáo

- [ ] Xóa Authorization header.
- [ ] Xóa cookie và auth storage state.
- [ ] Che email nếu không phải địa chỉ `example.test`.
- [ ] Không có mật khẩu/JWT/JWT secret/DB password/API key.
- [ ] Không có hash mật khẩu hoặc đường dẫn upload vật lý.
- [ ] Không có dữ liệu của thành viên khác.
- [ ] Đường dẫn file evidence dùng đường dẫn tương đối, không lộ thư mục cá nhân.
