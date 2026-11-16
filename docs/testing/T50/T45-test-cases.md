# T50 – Test case T45: Admin quản lý và xử lý hỗ trợ

> Cập nhật sau FINAL PUSH 2026-11-05: 15 Pass/0 Not Run. 05 và 15 bổ sung đủ Browser assertion bằng fault fixture, kết hợp B6 và bằng chứng API thật đã có. Ghi chú B6 về runtime chưa cài là lịch sử; xem [báo cáo execution](./execution-report-20261105.md).

## Phạm vi và dữ liệu chung

- Task/UC: T45 / UC16.
- Route: `/admin/support`.
- API: danh sách, chi tiết và PATCH dưới `/api/admin/support`; download dưới `/api/support/attachments/:attachmentId/download`.
- Trạng thái: `CHO_XU_LY`, `DANG_XU_LY`, `DA_XU_LY`, `TU_CHOI`.
- Dữ liệu chính phải là yêu cầu do T44 trong cùng RUN_ID tạo.
- Tất cả case ban đầu có trạng thái `Not Run`.

## T50-45-01 – Phân quyền trang Admin hỗ trợ

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Chỉ ADMIN được truy cập UI/API T45.
- **Điều kiện tiên quyết:** Có `<ADMIN_TEST>`, `<USER_TEST>` và browser context Guest.
- **Dữ liệu kiểm thử:** Ba role/context.
- **Các bước:**
  1. Với Guest, mở `/admin/support` và ghi URL redirect.
  2. Đăng nhập USER, mở lại URL và ghi kết quả.
  3. Trong Backend integration, dùng USER token gọi `GET /api/admin/support`.
  4. Đăng nhập ADMIN và mở route.
  5. Kiểm tra request danh sách bằng ADMIN trả 200.
- **Kết quả mong đợi:** Guest về login; USER không vào khu vực Admin và API trả 403; ADMIN xem được trang.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** URL/ảnh từng role; response 403/200 đã redaction.
- **Trạng thái:** Pass – Manual Browser E2E + Backend GET-only B2.
- **Ghi chú/Defect:** UI đã xác nhận Guest/USER bị chặn và ADMIN truy cập được. B2 xác minh Guest 401 `AUTH_TOKEN_MISSING`, JWT sai 401 `AUTH_TOKEN_INVALID`, USER 403 `AUTH_ADMIN_REQUIRED`, ADMIN list/detail 200 với `success=true`; error contract hợp lệ, không lộ password hash/đường dẫn upload và snapshot 2/6/7/4 không đổi.

## T50-45-02 – ADMIN thấy yêu cầu vừa gửi từ T44

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận cross-flow USER → ADMIN dùng dữ liệu thật.
- **Điều kiện tiên quyết:** T50-44-06 hoặc T50-44-07 đã tạo yêu cầu RUN_ID và ghi YCHT_MA.
- **Dữ liệu kiểm thử:** YCHT_MA, tiêu đề, USER email, `CHO_XU_LY`.
- **Các bước:**
  1. Đăng nhập ADMIN và mở `/admin/support`.
  2. Tìm theo RUN_ID của yêu cầu T44.
  3. Chờ loading kết thúc.
  4. Đối chiếu YCHT_MA qua response, tiêu đề, người gửi, ngày và trạng thái.
  5. Đối chiếu với manifest/DB test.
- **Kết quả mong đợi:** Đúng yêu cầu xuất hiện một lần; thông tin khớp; trạng thái `CHO_XU_LY`.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh dòng; response danh sách; manifest reference.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** Người kiểm thử xác nhận ADMIN tìm thấy đúng yêu cầu vừa gửi; manifest/SELECT xác minh đúng owner và history chứng minh trạng thái trước cập nhật là `CHO_XU_LY`.

## T50-45-03 – Tìm kiếm theo tiêu đề, họ tên và email

- **Task/UC:** T45 / UC16.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận ba tiêu chí search dùng Backend và xử lý empty state.
- **Điều kiện tiên quyết:** Yêu cầu test có tiêu đề, sender name/email nhận diện được.
- **Dữ liệu kiểm thử:** Đoạn tiêu đề; đoạn họ tên; email; whitespace; chuỗi không tồn tại.
- **Các bước:**
  1. Chuyển tới trang khác 1 nếu có đủ dữ liệu.
  2. Nhập đoạn tiêu đề, chờ debounce và kiểm tra query/page.
  3. Lặp lại bằng họ tên USER test.
  4. Lặp lại bằng email USER test.
  5. Nhập chuỗi có khoảng trắng hai đầu; xác nhận đã trim.
  6. Nhập chuỗi không tồn tại.
- **Kết quả mong đợi:** Mỗi tiêu chí tìm đúng yêu cầu; `page=1`; search tối đa 254 ký tự; không kết quả hiển thị danh sách rỗng.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh/query cho từng biến thể.
- **Trạng thái:** Pass – xác nhận Manual Browser E2E của người kiểm thử.
- **Ghi chú/Defect:** Đã hoàn thành checklist tìm theo tiêu đề, họ tên, email và chuỗi không tồn tại; người kiểm thử xác nhận kết quả/empty state đúng. Không tìm thấy screenshot, HAR hoặc Network trace trong workspace.

## T50-45-04 – Lọc bốn trạng thái hỗ trợ

- **Task/UC:** T45 / UC16.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận filter server-side và nhãn trạng thái rõ ràng.
- **Điều kiện tiên quyết:** Có yêu cầu test ở từng trạng thái hoặc quy trình thay đổi trạng thái có kế hoạch cleanup.
- **Dữ liệu kiểm thử:** Tất cả; `CHO_XU_LY`; `DANG_XU_LY`; `DA_XU_LY`; `TU_CHOI`.
- **Các bước:**
  1. Chọn từng trạng thái trong bộ lọc.
  2. Kiểm tra query status và `page=1`.
  3. Kiểm tra mọi dòng trả về có cùng trạng thái.
  4. Kiểm tra nhãn có text, không chỉ màu.
  5. Chọn “Tất cả trạng thái”; xác nhận không gửi status sai.
- **Kết quả mong đợi:** Kết quả chính xác từng trạng thái; nhãn dễ phân biệt; thay filter đưa trang về 1.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh từng filter; request query.
- **Trạng thái:** Pass – Manual Browser E2E + SELECT.
- **Ghi chú/Defect:** Đã kiểm tra “Tất cả” và bốn trạng thái khi mỗi trạng thái đều có dữ liệu. SELECT xác minh phân bố `CHO_XU_LY=3`, `DANG_XU_LY=1`, `DA_XU_LY=1`, `TU_CHOI=1`; chỉ dùng yêu cầu của RUN_ID.

## T50-45-05 – Phân trang server-side

- **Task/UC:** T45 / UC16.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận pagination dùng tổng từ Backend và tự hiệu chỉnh trang.
- **Điều kiện tiên quyết:** Database test có đủ yêu cầu test cho hai trang hoặc fixture riêng.
- **Dữ liệu kiểm thử:** page size 10/20/50/100; trang 1/2; filter/search.
- **Các bước:**
  1. Ghi tổng và ID trang đầu.
  2. Chuyển trang; kiểm tra query và dữ liệu response mới.
  3. Đổi page size, xác nhận về trang 1.
  4. Kết hợp search/filter và chuyển trang.
  5. Làm tổng kết quả giảm bằng thao tác trên dữ liệu RUN_ID hoặc fault fixture.
  6. Kiểm tra trang hiện tại tự điều chỉnh về trang hợp lệ cuối.
- **Kết quả mong đợi:** Tổng/số trang đúng; không client-side slicing; pageSize ≤100; không hiển thị trang rỗng sai sau khi tổng giảm.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh hai trang; query; ID test.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** B6 thật đã xác minh hai trang, pageSize10/20/50/100, bounds, search/filter và tập ID. FINAL PUSH Browser xác minh UI 10/20/50/100 reset trang, search+status, hai trang không trùng ID; fault fixture sau PATCH mock giảm tổng 30 xuống 5, UI tự về trang 1. Có screenshot/network trong `frontend/test-results/t50-final/`; không tạo yêu cầu DB mới, không dùng mock để chứng minh SQL.

## T50-45-06 – Drawer chi tiết và thông tin người gửi

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận chi tiết đúng yêu cầu, không lẫn state và không lộ dữ liệu nhạy cảm.
- **Điều kiện tiên quyết:** Có hai yêu cầu test khác nhau thuộc RUN_ID.
- **Dữ liệu kiểm thử:** Hai YCHT_MA; một tiêu đề dài nếu có.
- **Các bước:**
  1. Bấm “Chi tiết” trên yêu cầu A.
  2. Chờ loading riêng trong Drawer kết thúc.
  3. Đối chiếu mã, tiêu đề, nội dung, trạng thái, ngày và sender.
  4. Kiểm tra response/DOM không có password hash hoặc field nội bộ.
  5. Đóng Drawer và mở yêu cầu B ngay sau đó.
  6. Xác nhận trong lúc tải không hiển thị dữ liệu A dưới ID B.
  7. Kiểm tra Drawer ở viewport mobile và desktop.
- **Kết quả mong đợi:** Dữ liệu đúng; loading/error riêng; không lẫn yêu cầu; nội dung dài không phá layout; Drawer responsive.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh A/B và mobile; response an toàn.
- **Trạng thái:** Pass – xác nhận Manual Browser E2E của người kiểm thử.
- **Ghi chú/Defect:** Đã mở liên tiếp hai yêu cầu khác nhau, đối chiếu dữ liệu/sender, xác nhận không lẫn state và kiểm tra Drawer khi thu nhỏ cửa sổ. Không tìm thấy screenshot/trace được lưu trong workspace.

## T50-45-07 – Metadata tệp đính kèm an toàn

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận Admin thấy metadata cần thiết nhưng không thấy đường dẫn vật lý.
- **Điều kiện tiên quyết:** Yêu cầu từ T44 có JPG/PNG/PDF test.
- **Dữ liệu kiểm thử:** TEP_MA, tên gốc, MIME, dung lượng, thời gian upload.
- **Các bước:**
  1. Mở Drawer yêu cầu có file.
  2. Kiểm tra số lượng file.
  3. Đối chiếu tên, MIME, dung lượng và ngày tải lên với manifest/DB.
  4. Kiểm tra tiêu đề file dài có tooltip/ellipsis phù hợp.
  5. Tìm key `TEP_DUONG_DAN` hoặc đường dẫn filesystem trong response/DOM.
- **Kết quả mong đợi:** Metadata chính xác; không có đường dẫn vật lý; không lộ thông tin nội bộ.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh danh sách file; response JSON đã redaction.
- **Trạng thái:** Pass – Manual Browser E2E + manifest/MySQL.
- **Ghi chú/Defect:** Người kiểm thử xác nhận metadata JPG/PNG/PDF đúng và response không có đường dẫn vật lý/password hash. SELECT xác minh 7 attachment gồm 3 JPEG, 2 PNG, 2 PDF; manifest khớp toàn bộ ID. Không có response artifact được lưu trong workspace.

## T50-45-08 – Download file và phân quyền file

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận download qua Axios/JWT, tên file và nội dung đúng; role ngoài quyền bị chặn.
- **Điều kiện tiên quyết:** File gốc có SHA-256; ADMIN, owner USER và USER khác đều là tài khoản test.
- **Dữ liệu kiểm thử:** Một attachment PDF/JPG của RUN_ID.
- **Các bước:**
  1. Trong ADMIN Drawer, bấm “Tải xuống” một lần.
  2. Quan sát loading riêng của file và request có `responseType=blob` ở implementation/trace.
  3. Kiểm tra file download dùng tên metadata, không phải đường dẫn server.
  4. Tính SHA-256 file tải và so với file gốc.
  5. Đăng nhập owner USER, gọi endpoint download qua luồng được phép.
  6. Dùng USER test khác gọi endpoint trong Backend integration.
  7. Kiểm tra ID không tồn tại và lỗi mạng/500 bằng cách an toàn.
- **Kết quả mong đợi:** ADMIN và owner tải đúng file; outsider 403 `ATTACHMENT_FORBIDDEN`; missing 404; UI đọc được lỗi JSON dạng Blob; không expose thư mục upload.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration; Browser E2E tự động dự kiến.
- **Bằng chứng:** Tên/kích thước/SHA-256; response lỗi; ảnh loading/feedback.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** B4 thật đã xác minh PDF `30a224a7-740f-4e09-abc8-a6986bac23b3`: owner/Admin 200 `application/pdf`, filename an toàn, 42.167 byte, SHA-256 `c6481531c9ab6cf243b37b7677acbc7a609e271cb3629f1d98565fb7260d591b` khớp file vật lý; missing 404 `RESOURCE_NOT_FOUND`. B5.2B thật xác minh outsider 403 `ATTACHMENT_FORBIDDEN`. Ngày 2026-11-05 Playwright bổ sung phần Browser: 500 JSON qua Blob hiển thị message đúng, network abort hiển thị lỗi kết nối, cả hai không phát download event. Có screenshot riêng hai lỗi và nhật ký request lọc header/token. Kết hợp bằng chứng các đợt, không tái xác minh DB/file hôm nay; xem [báo cáo mới](./execution-report-20261105.md).

## T50-45-09 – Chỉ phản hồi, không đổi trạng thái

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận PATCH chỉ gửi `noiDung`, không gửi trạng thái hiện tại/Admin ID.
- **Điều kiện tiên quyết:** Yêu cầu test đang ở trạng thái đã biết; ADMIN mở Drawer.
- **Dữ liệu kiểm thử:** `[T50 <RUN_ID>] Cần bổ sung thông tin kiểm thử.`
- **Các bước:**
  1. Giữ “Trạng thái mới” rỗng/không đổi.
  2. Nhập nội dung phản hồi mẫu.
  3. Bấm “Xác nhận thao tác”.
  4. Kiểm tra modal mô tả giữ nguyên trạng thái và nội dung đúng.
  5. `[WRITE-DB]` Bấm “Xác nhận lưu” một lần.
  6. Kiểm tra request body chỉ có `noiDung`.
  7. Kiểm tra Drawer/list refetch và Timeline có entry phản hồi.
- **Kết quả mong đợi:** PATCH 200; không có `trangThai`, adminId hoặc field ngoài contract; trạng thái giữ nguyên; lịch sử ghi phản hồi.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Modal; request body; Timeline; SELECT history.
- **Trạng thái:** Pass – Manual Browser E2E + manifest/MySQL.
- **Ghi chú/Defect:** History tăng từ 1 lên 2; SELECT xác minh entry `PHAN_HOI` có nội dung, `LSHT_TRANG_THAI_CU/MOI` đều null và đúng ADMIN fixture. Yêu cầu chỉ đổi trạng thái ở thao tác T50-45-11 sau đó.

## T50-45-10 – Cập nhật sang DANG_XU_LY

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận đổi trạng thái và lịch sử trong cùng transaction.
- **Điều kiện tiên quyết:** Yêu cầu test `CHO_XU_LY`; ADMIN mở Drawer.
- **Dữ liệu kiểm thử:** `DANG_XU_LY`, nội dung tùy chọn có RUN_ID.
- **Các bước:**
  1. Chọn `Đang xử lý`.
  2. Nhập ghi chú hoặc để trống để kiểm tra biến thể chỉ trạng thái.
  3. Mở modal xác nhận, đối chiếu `Chờ xử lý → Đang xử lý`.
  4. `[WRITE-DB]` Xác nhận lưu.
  5. Kiểm tra body không gửi trạng thái cũ/Admin ID.
  6. Kiểm tra list và Drawer refetch.
  7. SELECT `YEU_CAU_HT` và `LICH_SU_HT` theo ID.
- **Kết quả mong đợi:** Trạng thái mới `DANG_XU_LY`; history có trạng thái cũ/mới và đúng Admin JWT; không dữ liệu một phần.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Modal; request/response; UI; SELECT transaction result.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** SELECT xác minh yêu cầu hiện là `DANG_XU_LY`; entry tương ứng ghi `CHO_XU_LY` → `DANG_XU_LY` bởi đúng ADMIN fixture. Manifest hiện có tổng bốn history sau đợt B.

## T50-45-11 – Cập nhật sang DA_XU_LY

> **Cập nhật hành vi (16/11/2026):** Backend nay thực thi máy trạng thái nghiêm ngặt trong transaction khóa `FOR UPDATE`: `DANG_XU_LY` → `DA_XU_LY` hoặc `TU_CHOI` là bước hợp lệ duy nhất sang `DA_XU_LY`. Lệnh PATCH trực tiếp `CHO_XU_LY` → `DA_XU_LY` (như điều kiện run B6 lịch sử bên dưới) bị từ chối với `409 SUPPORT_STATUS_TRANSITION_INVALID` và không ghi history. Khi nghiệm thu lại, đi đúng hai bước: `T50-45-10` (`DANG_XU_LY`) rồi mới `T50-45-11`. Bằng chứng lịch sử B6 giữ nguyên để đối chiếu.

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận hoàn tất yêu cầu và lưu nội dung xử lý.
- **Điều kiện tiên quyết:** Yêu cầu RUN_ID đang `DANG_XU_LY`.
- **Dữ liệu kiểm thử:** `DA_XU_LY`; `[T50 <RUN_ID>] Đã xử lý yêu cầu kiểm thử.`
- **Các bước:**
  1. Làm mới Drawer để lấy trạng thái hiện tại.
  2. Chọn `Đã xử lý` và nhập nội dung mẫu.
  3. Kiểm tra modal trạng thái cũ/mới.
  4. `[WRITE-DB]` Xác nhận lưu một lần.
  5. Kiểm tra thông báo, list và Timeline.
  6. Lọc `DA_XU_LY` và tìm lại yêu cầu.
  7. Đối chiếu MySQL theo YCHT_MA/LSHT_MA.
- **Kết quả mong đợi:** UI/DB cùng `DA_XU_LY`; history đúng nội dung/Admin; filter tìm thấy yêu cầu.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** UI trước/sau; filter; SELECT history.
- **Trạng thái:** Pass – Manual Browser E2E trước đó + Backend/API/MySQL B6.
- **Ghi chú/Defect:** Manual/SELECT trước đó đã xác nhận luồng UI chuyển `DA_XU_LY`, filter và Timeline nhưng history cũ không có nội dung. B6 dùng yêu cầu riêng `63785b86-11a8-4c4c-9a20-c53fce3862aa`, PATCH 200 từ `CHO_XU_LY` sang `DA_XU_LY` kèm nội dung có RUN_ID; DB và detail API xác minh history `1cccd7fd-0b75-41af-b3d1-fc6adf381281`, action `CAP_NHAT_TRANG_THAI`, đúng ADMIN JWT, nội dung đầy đủ, Timeline chứa entry và filter `DA_XU_LY` tìm thấy yêu cầu. Tracker/cleanup dry-run quản lý đúng exact-ID; không tạo hoặc xóa history cũ. Không có screenshot/trace mới của B6.

## T50-45-12 – Từ chối có lý do

- **Task/UC:** T45 / UC16.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận `TU_CHOI` thành công khi có lý do hợp lệ.
- **Điều kiện tiên quyết:** Yêu cầu test riêng chưa dùng cho luồng hoàn tất; database test an toàn.
- **Dữ liệu kiểm thử:** `TU_CHOI`; lý do 1–1000 ký tự sau trim có RUN_ID.
- **Các bước:**
  1. Mở/làm mới Drawer của yêu cầu test.
  2. Chọn `Từ chối`.
  3. Nhập lý do mẫu hợp lệ.
  4. Kiểm tra modal có cảnh báo phù hợp và hiển thị nội dung.
  5. `[WRITE-DB]` Xác nhận lưu.
  6. Kiểm tra UI/DB/Timeline và filter `TU_CHOI`.
- **Kết quả mong đợi:** PATCH 200; `TU_CHOI`; lý do được lưu trong history; không gửi Admin ID từ client.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Modal; request body; UI/filter; SELECT history.
- **Trạng thái:** Pass – Manual Browser E2E + manifest/MySQL.
- **Ghi chú/Defect:** Dùng yêu cầu upload một JPG riêng; SELECT xác minh `CHO_XU_LY` → `TU_CHOI`, history có lý do 106 ký tự, đúng ADMIN fixture và tổng history tăng từ 3 lên 4.

## T50-45-13 – Từ chối không có lý do

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận Frontend và Backend cùng bắt buộc lý do.
- **Điều kiện tiên quyết:** Có yêu cầu test; ADMIN mở Drawer.
- **Dữ liệu kiểm thử:** `TU_CHOI` với nội dung rỗng/whitespace.
- **Các bước:**
  1. Chọn `Từ chối`, để nội dung rỗng và submit.
  2. Kiểm tra lỗi field, không mở/không xác nhận mutation.
  3. Lặp lại với whitespace.
  4. Trong Backend integration, bypass Frontend và PATCH `{trangThai:"TU_CHOI"}`.
  5. Kiểm tra trạng thái/history trước và sau.
- **Kết quả mong đợi:** Frontend chặn; Backend trả 400 `VALIDATION_ERROR`; không cập nhật yêu cầu và không thêm history.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi; response 400; SELECT chứng minh không đổi.
- **Trạng thái:** Pass – Manual Browser E2E + Backend negative test B3.
- **Ghi chú/Defect:** Frontend đã chặn không lý do. B3 dùng target `CHO_XU_LY` thuộc manifest và xác minh bốn payload thiếu/rỗng/chỉ dấu cách/mixed whitespace đều trả 400 `VALIDATION_ERROR`; target giữ `CHO_XU_LY`, history target 0→0, tổng history 4→4, DB/file không đổi.

## T50-45-14 – Timeline và lịch sử MySQL

- **Task/UC:** T45 / UC16.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận Timeline phản ánh chính xác `LICH_SU_HT` theo thời gian.
- **Điều kiện tiên quyết:** Yêu cầu RUN_ID đã có ít nhất phản hồi và thay đổi trạng thái.
- **Dữ liệu kiểm thử:** Danh sách LSHT_MA trong manifest.
- **Các bước:**
  1. Mở Drawer và phần “Lịch sử xử lý”.
  2. Ghi thứ tự entry, thời gian, Admin, loại thao tác, trạng thái cũ/mới và nội dung.
  3. SELECT các cột tương ứng từ `LICH_SU_HT` theo YCHT_MA.
  4. So sánh số lượng và thứ tự.
  5. Làm mới Drawer và xác nhận không nhân đôi entry.
  6. Kiểm tra history dài cuộn/đọc được trên mobile.
- **Kết quả mong đợi:** UI khớp DB; đúng Admin từ JWT; đúng thứ tự thời gian; không password hash; không entry trùng sau refetch.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh Timeline; SELECT đã redaction; mapping LSHT_MA.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** Người kiểm thử đã xác nhận Timeline; entry ban đầu từng được đối chiếu MySQL. Sau đợt B, manifest/DB khớp bốn history và tất cả do ADMIN fixture ghi; không tìm thấy screenshot/trace trong workspace.

## T50-45-15 – Lỗi, request cũ và mutation trùng

- **Task/UC:** T45 / UC16.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận loading/error/retry, 400/401/403/404/500, stale response và PATCH trùng.
- **Điều kiện tiên quyết:** Có fault injection an toàn; không phá DB để tạo 500.
- **Dữ liệu kiểm thử:** ID không tồn tại; token hết hạn/USER; response 500 giả lập; hai yêu cầu A/B.
- **Các bước:**
  1. Mô phỏng GET list 500, kiểm tra error/retry; retry bằng response 200.
  2. Mở ID không tồn tại, kiểm tra 404 và danh sách được làm mới.
  3. Kiểm tra 401/403 theo role/session.
  4. Làm chậm detail A, sau đó mở B; để A trả muộn.
  5. Xác nhận Drawer giữ dữ liệu B.
  6. Submit một PATCH hợp lệ bằng double-click/Enter+click.
  7. Kiểm tra chỉ một PATCH và form bị khóa khi updating.
  8. Sau thành công, kiểm tra refetch detail/list; nếu refetch lỗi, UI báo cập nhật thành công nhưng chưa làm mới.
- **Kết quả mong đợi:** Error state rõ ràng; retry hoạt động; 404/401/403 đúng contract; response cũ không ghi đè; PATCH không trùng; không thông báo email/notification không có thật.
- **Loại kiểm thử:** Browser E2E tự động dự kiến; Manual Browser E2E có fault injection; Backend integration cho mã lỗi thật an toàn.
- **Bằng chứng:** Trace/network; ảnh error/retry; số PATCH; response đã redaction.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** Browser đợt trước đã có list500/retry và mutation lock. FINAL PUSH bổ sung detail404 làm mới list, detail A chậm/B nhanh giữ B, 401 xóa session/redirect, 403 không dữ liệu, double-click chỉ một PATCH và form disabled; PATCH200 rồi refetch500 hiển thị cảnh báo đã lưu nhưng chưa làm mới. Kết hợp bằng chứng API thật B2/B3 và case04 đã có; lỗi mô phỏng chỉ chứng minh UI. Có safe-network.json/screenshot; không tạo history DB mới.
