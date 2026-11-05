# T50 – Test case T44: USER gửi yêu cầu hỗ trợ

> Cập nhật sau FINAL PUSH 2026-11-05: UI mock đã có đúng ba biến thể 1 JPG / JPG+PNG / JPG+PNG+PDF, multipart chỉ field file, create trước upload và tối đa một upload hoạt động; thêm timeout thật ở Axios 15s và 500 tại create/attachment. Giữ bằng chứng double-submit, partial retry/network từ lượt trước. Bốn nhóm 07/12/13/14 vẫn Not Run vì thiếu DB verification của chính các luồng Browser có kiểm soát, không dùng mock thay MySQL. Ghi chú A4/B6 là lịch sử; xem [báo cáo execution](./execution-report-20261105.md).

## Phạm vi và dữ liệu chung

- Task/UC: T44 / UC15.
- Route: `/support`.
- API: `POST /api/support`, `POST /api/support/:id/attachments`.
- Tệp hợp lệ: JPG, PNG, PDF; tối đa 5 MiB/tệp; tối đa 3 tệp/yêu cầu.
- USER ID phải lấy từ JWT, không lấy từ body.
- Tất cả case ban đầu có trạng thái `Not Run`.

## T50-44-01 – USER truy cập trang gửi hỗ trợ

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận USER hợp lệ mở được form T44.
- **Điều kiện tiên quyết:** `<USER_TEST>` là `USER/HOAT_DONG`; Backend/Frontend test đang chạy.
- **Dữ liệu kiểm thử:** `<USER_TEST>`; route `/support`.
- **Các bước:**
  1. Đăng nhập bằng `<USER_TEST>`.
  2. Mở `/support` từ menu hoặc URL trực tiếp.
  3. Kiểm tra tiêu đề “Gửi yêu cầu hỗ trợ”.
  4. Kiểm tra field tiêu đề, nội dung, vùng chọn file và nút Gửi/Hủy.
  5. Không nhập dữ liệu và quan sát validation ban đầu.
- **Kết quả mong đợi:** Form hiển thị; không redirect; chưa có lỗi bắt buộc trước tương tác/submit; chưa có API tạo yêu cầu.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh form ban đầu; Network không có POST.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** Người kiểm thử xác nhận đăng nhập USER, mở `/support` và sử dụng form thành công. Không có screenshot/trace được tạo trong lượt tổng hợp.

## T50-44-02 – Guest được chuyển tới đăng nhập và quay lại đúng trang

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận route cần đăng nhập và giữ đích quay lại.
- **Điều kiện tiên quyết:** Browser không có phiên đăng nhập.
- **Dữ liệu kiểm thử:** `/support`, `<USER_TEST>`.
- **Các bước:**
  1. Xóa phiên test hoặc dùng browser context sạch.
  2. Mở trực tiếp `/support`.
  3. Kiểm tra URL chuyển tới `/login`.
  4. Đăng nhập `<USER_TEST>`.
  5. Quan sát URL/trang sau đăng nhập.
- **Kết quả mong đợi:** Guest không thấy form; được đưa tới login; sau login USER quay lại `/support` theo contract route hiện có.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh/URL trước và sau login.
- **Trạng thái:** Pass – xác nhận Manual Browser E2E của người kiểm thử.
- **Ghi chú/Defect:** Guest được chuyển tới `/login`; sau khi đăng nhập bằng USER fixture, trình duyệt quay lại `/support`. Không có screenshot/trace được lưu trong workspace.

## T50-44-03 – ADMIN không được gửi yêu cầu dành cho USER

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận UI và API áp dụng đúng role.
- **Điều kiện tiên quyết:** `<ADMIN_TEST>` hoạt động.
- **Dữ liệu kiểm thử:** `<ADMIN_TEST>`; body hỗ trợ hợp lệ.
- **Các bước:**
  1. Đăng nhập ADMIN và mở `/support`.
  2. Ghi URL sau redirect.
  3. Xác nhận ADMIN không thấy form USER.
  4. Trong Backend integration test, gửi `POST /api/support` bằng ADMIN token với body hợp lệ.
  5. Kiểm tra không có yêu cầu mới theo RUN_ID.
- **Kết quả mong đợi:** Frontend chuyển ADMIN tới `/admin/support`; API trả 403 `AUTH_USER_REQUIRED`; MySQL không có bản ghi mới.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** URL redirect; response 403; SELECT theo RUN_ID bằng 0.
- **Trạng thái:** Pass – Manual Browser E2E + Backend negative test A3.
- **Ghi chú/Defect:** UI chuyển ADMIN từ `/support` tới `/admin/support`; Backend trả 403 `AUTH_USER_REQUIRED`. Snapshot sau A3 xác nhận số yêu cầu/file/history không đổi; không xuất token ADMIN.

## T50-44-04 – Validation tiêu đề 5–200 ký tự

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận trim và biên độ dài tiêu đề ở Frontend/Backend.
- **Điều kiện tiên quyết:** USER ở form; nội dung dùng chuỗi hợp lệ 10–1000 ký tự.
- **Dữ liệu kiểm thử:** Tiêu đề 4, 5, 200, 201 ký tự; chuỗi chỉ khoảng trắng; chuỗi 5 ký tự có khoảng trắng hai đầu.
- **Các bước:**
  1. Nhập tiêu đề 4 ký tự và nội dung hợp lệ; bấm Gửi.
  2. Ghi lỗi tại field tiêu đề, xác nhận không POST.
  3. Lặp lại với 5 ký tự; hủy trước bước POST nếu chỉ test UI.
  4. Lặp lại với 200 ký tự.
  5. Lặp lại với 201 ký tự và chuỗi chỉ khoảng trắng.
  6. Trong Backend integration, gửi các biên cần xác minh và cleanup bản ghi hợp lệ.
- **Kết quả mong đợi:** 5 và 200 hợp lệ; 4, 201, whitespace bị từ chối; độ dài tính sau trim; lỗi rõ ràng.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi/counter; response 400 cho dữ liệu sai.
- **Trạng thái:** Pass – Manual Browser E2E + Frontend unit + Backend A3/A4.
- **Ghi chú/Defect:** Manual UI đã kiểm tra 4/5/200/201 và counter/lỗi field. A3/A4 xác minh 4, 201, whitespace và chuỗi trim còn 4 ký tự đều trả 400 `VALIDATION_ERROR` không đổi DB/file. A4 gửi thành công tiêu đề có khoảng trắng ngoài, lưu đúng 5 ký tự sau trim (`f3007d9b-c6bb-4177-bc43-9a52298861d1`) và tiêu đề 200 ký tự (`a4327cd0-172e-4e2d-986e-1f86cc391a49`), đều HTTP 201, đúng USER và `CHO_XU_LY`; tracker/cleanup quản lý exact-ID.

## T50-44-05 – Validation nội dung 10–1000 ký tự

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận trim, bộ đếm và biên độ dài nội dung.
- **Điều kiện tiên quyết:** Tiêu đề hợp lệ.
- **Dữ liệu kiểm thử:** Nội dung 9, 10, 1000, 1001 ký tự; whitespace; chuỗi có khoảng trắng hai đầu.
- **Các bước:**
  1. Nhập tiêu đề hợp lệ và nội dung 9 ký tự; bấm Gửi.
  2. Xác nhận lỗi tại nội dung và không POST.
  3. Kiểm tra 10 ký tự, sau đó 1000 ký tự và counter không chồng nội dung.
  4. Kiểm tra 1001 ký tự/giới hạn nhập.
  5. Kiểm tra whitespace và trim.
  6. Xác minh Backend trả 400 khi bypass Frontend với nội dung sai.
- **Kết quả mong đợi:** 10–1000 hợp lệ; các giá trị ngoài biên/whitespace bị chặn; counter dễ đọc.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh counter/lỗi; response validation đã redaction.
- **Trạng thái:** Pass – Manual Browser E2E + Frontend unit + Backend A3/A4.
- **Ghi chú/Defect:** Manual UI đã kiểm tra 9/10/1000/1001 và counter/lỗi field. A3/A4 xác minh 9, 1001, whitespace và chuỗi trim còn 9 ký tự đều trả 400 `VALIDATION_ERROR` không đổi DB/file. A4 gửi thành công nội dung có khoảng trắng ngoài, lưu đúng 10 ký tự sau trim (`d286309e-e69e-47e6-b244-97e8c98d336e`) và nội dung 1000 ký tự (`a4327cd0-172e-4e2d-986e-1f86cc391a49`), đều HTTP 201, đúng USER và `CHO_XU_LY`; tracker/cleanup quản lý exact-ID.

## T50-44-06 – Gửi yêu cầu không đính kèm

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận luồng tối thiểu chỉ tạo một yêu cầu hỗ trợ.
- **Điều kiện tiên quyết:** Database test an toàn; USER đăng nhập; RUN_ID chưa tồn tại.
- **Dữ liệu kiểm thử:** Tiêu đề/nội dung mẫu trong test-data-plan; không file.
- **Các bước:**
  1. Nhập tiêu đề có RUN_ID và nội dung hợp lệ.
  2. Xác nhận danh sách file rỗng.
  3. `[WRITE-DB]` Bấm “Gửi yêu cầu” một lần.
  4. Chờ trạng thái xử lý kết thúc, không reload giữa chừng.
  5. Ghi `YCHT_MA` từ response vào manifest.
  6. Kiểm tra Network chỉ có một POST `/api/support`, không có POST attachment.
  7. SELECT bản ghi theo ID.
- **Kết quả mong đợi:** HTTP 201; thông báo thành công; đúng một bản ghi `CHO_XU_LY`; `ND_MA` khớp JWT USER; không attachment.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh thành công; Network; SELECT cột an toàn.
- **Trạng thái:** Pass – Manual Browser E2E + manifest/MySQL.
- **Ghi chú/Defect:** Đã tạo đúng một yêu cầu không có attachment; tracker ghi ID và MySQL xác nhận owner là USER fixture, trạng thái ban đầu `CHO_XU_LY`, không có metadata tệp tại thời điểm xác minh.

## T50-44-07 – Upload 1–3 file JPG/PNG/PDF hợp lệ

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận upload tuần tự và metadata đúng cho số file hợp lệ.
- **Điều kiện tiên quyết:** File mẫu có magic bytes hợp lệ, ≤5 MiB, SHA-256 đã ghi; database test an toàn.
- **Dữ liệu kiểm thử:** Biến thể 1 file JPG; 2 file JPG+PNG; 3 file JPG+PNG+PDF.
- **Các bước:**
  1. Với mỗi biến thể, mở form sạch và nhập tiêu đề/nội dung RUN_ID riêng.
  2. Chọn file; xác nhận UI hiển thị đúng tên/dung lượng.
  3. Xác nhận chưa có request upload trước khi bấm Gửi.
  4. `[WRITE-DB][WRITE-FILE]` Bấm Gửi một lần.
  5. Quan sát POST tạo yêu cầu hoàn tất trước các POST attachment.
  6. Xác nhận mỗi request multipart chỉ có field `file` và chạy tuần tự.
  7. Ghi toàn bộ YCHT_MA/TEP_MA vào manifest.
  8. SELECT metadata và kiểm tra file vật lý qua cơ chế storage được phê duyệt.
- **Kết quả mong đợi:** Tạo một yêu cầu/biến thể; 1–3 attachment đúng MIME/kích thước/tên; không lộ đường dẫn; không file rác.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Network waterfall; ảnh kết quả; metadata SELECT; manifest ID.
- **Trạng thái:** Not Run.
- **Ghi chú/Defect:** Đã chạy ba biến thể 1 JPG, JPG+PNG và JPG+PNG+PDF. A4 đối chiếu toàn bộ metadata với 8 file vật lý, kích thước và SHA-256 tổng hợp; hiện có 3 JPEG, 2 PNG, 3 PDF, không lộ đường dẫn trong response. Frontend unit xác minh upload tuần tự (tối đa một request hoạt động) và mỗi multipart chỉ có field `file`. Vẫn thiếu Network waterfall/trace của chính ba lần Manual Browser E2E nên giữ `Not Run`, không dùng unit để thay thế bằng chứng trình duyệt.

## T50-44-08 – Từ chối file sai loại hoặc sai magic bytes

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận hệ thống không tin extension/MIME client.
- **Điều kiện tiên quyết:** Có file `.txt`/`.exe` và `fake.pdf` an toàn.
- **Dữ liệu kiểm thử:** Extension sai; MIME không khớp extension; PDF giả; ảnh giả.
- **Các bước:**
  1. Chọn file extension không được phép.
  2. Ghi thông báo và kiểm tra file không vào danh sách hợp lệ.
  3. Chọn file có extension hợp lệ nhưng MIME không khớp.
  4. Chọn `fake.pdf` có nội dung text.
  5. Xác nhận Frontend phát hiện magic bytes khi áp dụng.
  6. Trong Backend integration, bypass Frontend và upload file giả vào yêu cầu test.
  7. Kiểm tra DB/filesystem không có metadata/file rác.
- **Kết quả mong đợi:** Frontend/Backend từ chối rõ ràng; không tạo attachment; yêu cầu gốc không bị hỏng.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi; response error code; kiểm tra DB/file sau lỗi.
- **Trạng thái:** Pass – Manual Browser E2E + Frontend unit + Backend A3/A4.
- **Ghi chú/Defect:** UI đã từ chối TXT. Frontend unit từ chối extension sai, MIME không khớp extension, PDF giả và magic bytes không khớp. Backend A3/A4 từ chối PDF giả và JPG giả bằng 400 `ATTACHMENT_TYPE_INVALID`, DB/file không đổi. A4 đồng thời chứng minh Backend không tin MIME client: PDF thật khai báo `image/jpeg` vẫn được nhận diện/lưu là `application/pdf` theo magic bytes; đây là hành vi bảo mật dự kiến, còn mismatch extension/MIME được Frontend chặn trước submit.

## T50-44-09 – Từ chối file vượt 5 MiB

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận biên dung lượng và không để file rác.
- **Điều kiện tiên quyết:** Có file hợp lệ đúng 5 MiB và file lớn hơn 5 MiB một lượng nhỏ.
- **Dữ liệu kiểm thử:** `5 MiB`, `5 MiB + 1 byte` hoặc mức nhỏ nhất công cụ cho phép.
- **Các bước:**
  1. Chọn file đúng 5 MiB, xác nhận được chấp nhận ở Frontend.
  2. Hủy/reset nếu không cần tạo yêu cầu.
  3. Chọn file lớn hơn 5 MiB.
  4. Xác nhận Frontend hiển thị lỗi và không POST.
  5. Trong Backend integration, bypass Frontend với file quá giới hạn.
  6. Kiểm tra response 413/error contract và không còn metadata/file vật lý.
- **Kết quả mong đợi:** File đúng giới hạn được phép; file vượt giới hạn bị từ chối; không file rác.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Dung lượng file; ảnh lỗi; response; DB/filesystem check.
- **Trạng thái:** Pass – Manual Browser E2E + Frontend unit + Backend A3/A4.
- **Ghi chú/Defect:** UI đã từ chối file 6 MiB; Frontend unit chấp nhận đúng 5 MiB và từ chối 5 MiB + 1 byte. A4 upload PDF đúng 5.242.880 byte thành công HTTP 201, attachment `d9089598-4502-4e6c-9868-85155bf79a1e`, metadata/magic MIME/file vật lý/SHA-256 khớp. File 5 MiB + 1 byte trả 413 `ATTACHMENT_TOO_LARGE`, không phát sinh metadata/file. Tracker/cleanup dry-run quản lý exact-ID.

## T50-44-10 – Từ chối vượt quá 3 file

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận Frontend và Backend giới hạn tối đa ba attachment/yêu cầu.
- **Điều kiện tiên quyết:** Có bốn file nhỏ hợp lệ; yêu cầu test riêng nếu chạy Backend integration.
- **Dữ liệu kiểm thử:** 3 file; 4 file; yêu cầu đã có 3 attachment.
- **Các bước:**
  1. Chọn ba file hợp lệ; xác nhận UI chấp nhận.
  2. Thử thêm file thứ tư.
  3. Xác nhận lỗi và danh sách không vượt ba.
  4. Kiểm tra không có POST trước submit.
  5. Trong Backend integration, upload vào yêu cầu đã có ba file.
  6. Kiểm tra request thứ tư bị từ chối và tổng DB vẫn bằng ba.
- **Kết quả mong đợi:** UI/API không cho vượt ba; không ghi metadata/file thứ tư; ba file trước không bị xóa.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh danh sách/lỗi; response; COUNT attachment theo YCHT_MA.
- **Trạng thái:** Pass – Manual Browser E2E + Backend negative test A3.
- **Ghi chú/Defect:** Manual UI chấp nhận tối đa ba file và từ chối file thứ tư; A3 dùng yêu cầu có đúng ba attachment, nhận 409 `ATTACHMENT_LIMIT_EXCEEDED`; DB và upload snapshot giữ nguyên.

## T50-44-11 – Người gửi lấy từ JWT và trạng thái ban đầu

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận không thể giả mạo `ND_MA` và trạng thái luôn bắt đầu `CHO_XU_LY`.
- **Điều kiện tiên quyết:** USER test đăng nhập; database test an toàn.
- **Dữ liệu kiểm thử:** Body hợp lệ; biến thể thêm `ND_MA` hoặc `trangThai` trái contract trong Backend integration.
- **Các bước:**
  1. Gửi yêu cầu hợp lệ qua UI bằng USER test.
  2. Ghi YCHT_MA và SELECT `ND_MA`, `YCHT_TRANG_THAI` theo ID.
  3. Đối chiếu `ND_MA` với USER trong JWT/session.
  4. Trong integration, gửi body thêm `ND_MA` giả.
  5. Gửi body thêm trạng thái tự chọn nếu validator reject unknown fields.
  6. Kiểm tra không có bản ghi từ body giả mạo.
- **Kết quả mong đợi:** Request hợp lệ lấy đúng USER từ JWT và `CHO_XU_LY`; body giả mạo bị 400 `VALIDATION_ERROR`.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** SELECT theo YCHT_MA; response 400; request body đã redaction.
- **Trạng thái:** Pass – manifest/MySQL + Backend negative test A3.
- **Ghi chú/Defect:** MySQL xác nhận cả sáu yêu cầu thuộc đúng USER fixture và các yêu cầu chưa xử lý ở `CHO_XU_LY`; body giả `ND_MA` và `trangThai` đều trả 400 `VALIDATION_ERROR`, không tạo bản ghi. Không đưa JWT vào evidence.

## T50-44-12 – Chống submit trùng

- **Task/UC:** T44 / UC15.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận một thao tác người dùng chỉ tạo một yêu cầu.
- **Điều kiện tiên quyết:** Database test an toàn; form hợp lệ; RUN_ID duy nhất.
- **Dữ liệu kiểm thử:** Một tiêu đề/nội dung có RUN_ID; có thể kèm một file nhỏ.
- **Các bước:**
  1. Điền form hợp lệ.
  2. Double-click nút “Gửi yêu cầu” hoặc click rồi nhấn Enter ngay sau đó.
  3. Quan sát nút bị khóa/loading trong khi xử lý.
  4. Chờ kết quả cuối, không tự retry.
  5. Đếm POST `/api/support` và POST attachment trong Network.
  6. COUNT yêu cầu theo chính RUN_ID.
- **Kết quả mong đợi:** Chỉ một POST tạo yêu cầu và một bản ghi; attachment không bị upload lặp.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Network waterfall; COUNT theo RUN_ID; ảnh loading.
- **Trạng thái:** Not Run.
- **Ghi chú/Defect:** Frontend unit xác minh submission lock chỉ cho lần acquire đầu tiên và từ chối lần thứ hai. Chưa thực hiện double-click/Enter+click trên Browser, chưa có Network waterfall hoặc COUNT theo marker riêng, nên chưa đủ Pass.

## T50-44-13 – Upload thành công một phần và retry an toàn

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận UI giữ kết quả từng file, không tạo lại yêu cầu và chỉ retry lỗi xác định an toàn.
- **Điều kiện tiên quyết:** Có công cụ fault injection browser; ba file hợp lệ; database test an toàn.
- **Dữ liệu kiểm thử:** File 1 success; file 2 trả lỗi xác định 400; file 3 success hoặc chưa gửi tùy luồng.
- **Các bước:**
  1. Điền form và chọn ba file.
  2. Cấu hình interception chỉ làm request attachment thứ hai trả lỗi 400 chuẩn.
  3. `[WRITE-DB][WRITE-FILE]` Bấm Gửi.
  4. Chờ UI hiển thị kết quả success/failed cho từng file.
  5. Ghi YCHT_MA/TEP_MA đã thành công.
  6. Bấm retry file được phép retry.
  7. Kiểm tra không có POST `/api/support` mới và không upload lại file thành công.
  8. Kiểm tra DB không có attachment trùng.
- **Kết quả mong đợi:** Yêu cầu chỉ tạo một lần; kết quả từng file chính xác; retry chỉ file lỗi xác định; dữ liệu cuối không trùng.
- **Loại kiểm thử:** Browser E2E tự động dự kiến; Manual Browser E2E có fault injection.
- **Bằng chứng:** Trace/network; ảnh trạng thái từng file; DB count.
- **Trạng thái:** Not Run.
- **Ghi chú/Defect:** Frontend unit xác minh chuỗi kết quả `success/failed/uncertain`, chỉ retry lỗi xác định an toàn, không gọi lại T09 và không upload lại file đã thành công. Chưa có Browser interception/trace, UI feedback và DB verification của một luồng partial thật; Playwright chưa được cài và Computer Use không khởi tạo được, nên chưa đủ Pass.

## T50-44-14 – Timeout, lỗi mạng và kết quả chưa xác định

- **Task/UC:** T44 / UC15.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận Frontend không tự retry thao tác có thể đã được server ghi nhận.
- **Điều kiện tiên quyết:** Có fault injection an toàn; dữ liệu test riêng.
- **Dữ liệu kiểm thử:** Timeout/mất mạng/500 ở POST tạo yêu cầu; timeout/500 ở POST attachment.
- **Các bước:**
  1. Intercept POST tạo yêu cầu để response timeout sau khi request được gửi hoặc mô phỏng network error.
  2. Bấm Gửi một lần.
  3. Quan sát trạng thái “kết quả chưa xác định” và nút/hướng dẫn retry.
  4. Xác nhận Frontend không tự gửi POST lần hai.
  5. Kiểm tra database theo RUN_ID bằng kênh quản trị an toàn trước khi người dùng chọn gửi lại.
  6. Lặp lại với lỗi 500/timeout ở một attachment.
  7. Xác nhận file được đánh dấu `uncertain`, không tự retry và không upload lại file success.
- **Kết quả mong đợi:** Thông báo không khẳng định sai; không retry tự động lỗi không chắc chắn; người chạy có thể xác minh DB trước thao tác tiếp theo.
- **Loại kiểm thử:** Browser E2E tự động dự kiến; Manual Browser E2E có fault injection.
- **Bằng chứng:** Trace/network; ảnh feedback; DB lookup theo RUN_ID.
- **Trạng thái:** Not Run.
- **Ghi chú/Defect:** Frontend unit xác minh network/timeout/500 được phân loại `uncertain`, không được tự retry và response tạo yêu cầu thiếu ID cũng là kết quả chưa xác định. Chưa có Browser fault injection/trace, feedback UI và DB lookup theo marker sau timeout thật; Playwright chưa được cài và Computer Use không khởi tạo được, nên chưa đủ Pass.
