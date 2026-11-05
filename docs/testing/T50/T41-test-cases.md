# T50 – Test case T41: Admin quản lý người dùng

> Cập nhật sau Sidecar Extension 2026-11-05: 12 Pass / 0 Fail / 0 Blocked / 0 Not Run (12/12). T50-41-05 và T50-41-06 đã hoàn tất 100% bằng chứng kết hợp Playwright UI mock và Backend/MySQL thật với tài khoản DA_KHOA (page-1) và phân trang 11 tài khoản (pageSize 10, 2 trang). Xem [báo cáo execution](./execution-report-20261105.md).

## Phạm vi và dữ liệu chung

- Task/UC: T41 / UC12.
- Route: `/admin/users`.
- API: `GET /api/admin/users`, `PATCH /api/admin/users/:id/status`.
- Trạng thái hợp lệ: `HOAT_DONG`, `DA_KHOA`.
- Tài khoản: `<ADMIN_TEST>`, `<USER_TEST>` thuộc `<RUN_ID>`.
- Tất cả case ban đầu có trạng thái `Not Run`.

## T50-41-01 – ADMIN truy cập trang quản lý người dùng

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận ADMIN hợp lệ vào được trang và dữ liệu được tải từ Backend.
- **Điều kiện tiên quyết:** Database test đã xác nhận; `<ADMIN_TEST>` hoạt động; Backend/Frontend đang chạy.
- **Dữ liệu kiểm thử:** `<ADMIN_TEST>`; route `/admin/users`.
- **Các bước:**
  1. Mở trang đăng nhập trên Frontend test.
  2. Đăng nhập bằng `<ADMIN_TEST>` mà không lưu mật khẩu trong browser.
  3. Mở `/admin/users` từ sidebar hoặc nhập URL trực tiếp.
  4. Chờ trạng thái loading kết thúc.
  5. Kiểm tra tiêu đề, bộ tìm kiếm, bộ lọc, bảng và phân trang.
  6. Kiểm tra Network có `GET /api/admin/users` dùng Bearer token và không chụp token.
- **Kết quả mong đợi:** Không bị redirect; trang “Quản lý người dùng” hiển thị; API 200; không có lỗi console chặn nghiệp vụ.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh toàn trang; request URL/status đã redaction.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** Người kiểm thử xác nhận ADMIN mở được `/admin/users`, tìm thấy USER fixture và tiếp tục thực hiện thao tác quản lý. Không có screenshot/trace được tạo trong lượt tổng hợp.

## T50-41-02 – USER và Guest bị chặn khỏi khu vực Admin

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận route guard và Backend không cho Guest/USER dùng chức năng Admin.
- **Điều kiện tiên quyết:** Có `<USER_TEST>` hoạt động; không dùng ADMIN trong bước Guest/USER.
- **Dữ liệu kiểm thử:** Hai biến thể `Guest`, `<USER_TEST>`.
- **Các bước:**
  1. Đăng xuất và xóa phiên test khỏi browser để trở thành Guest.
  2. Mở trực tiếp `/admin/users`; ghi URL sau redirect.
  3. Xác nhận Guest không thấy bảng người dùng.
  4. Đăng nhập `<USER_TEST>`.
  5. Mở trực tiếp `/admin/users`; ghi URL sau redirect.
  6. Gọi read-only `GET /api/admin/users` bằng phiên USER qua UI/DevTools phù hợp, không xuất token.
- **Kết quả mong đợi:** Guest về `/login`; USER về vùng không phải Admin; API bằng USER trả 403 `AUTH_ADMIN_REQUIRED`; không lộ dữ liệu người dùng.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh URL sau redirect; response 403 đã redaction.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** C1 Backend thật xác minh Guest 401 `AUTH_TOKEN_MISSING`, JWT sai 401 `AUTH_TOKEN_INVALID`, USER 403 `AUTH_ADMIN_REQUIRED`; snapshot DB/file không đổi. Ngày 2026-11-05 Playwright trên source integration xác minh Guest về `/login`, USER mock về `/`, heading Admin không render. Screenshot và nhật ký đã lọc thông tin xác thực tại `frontend/test-results/t50/`; xem [báo cáo mới](./execution-report-20261105.md). Không có MySQL execution mới.

## T50-41-03 – Danh sách và an toàn dữ liệu

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận danh sách hiển thị dữ liệu cần thiết và không lộ thông tin nhạy cảm.
- **Điều kiện tiên quyết:** ADMIN đã đăng nhập; có ít nhất `<USER_TEST>` trong database test.
- **Dữ liệu kiểm thử:** ID/email `<USER_TEST>`.
- **Các bước:**
  1. Mở `/admin/users` và chờ bảng tải xong.
  2. Tìm dòng `<USER_TEST>`.
  3. Đối chiếu họ tên, email, vai trò, trạng thái, ngày tạo với dữ liệu test đã biết.
  4. Kiểm tra response `GET /api/admin/users` đã redaction.
  5. Tìm các key `ND_MAT_KHAU_HASH`, password, token hoặc field nội bộ không thuộc contract.
  6. Kiểm tra DOM không chứa các giá trị nhạy cảm.
- **Kết quả mong đợi:** Field hiển thị đúng; không có password hash/token/secret; không có dữ liệu ngoài contract an toàn.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh dòng dữ liệu; response JSON đã redaction; kết quả tìm key nhạy cảm.
- **Trạng thái:** Pass – Manual Browser E2E trước đó + Backend/API C1 + Frontend unit.
- **Ghi chú/Defect:** Người kiểm thử trước đó xác nhận ADMIN mở trang và tìm thấy USER fixture. C1 gọi danh sách bằng ADMIN nhận 200, đúng tổng ba fixture account và chỉ có bảy field an toàn `ND_MA`, `ND_HO_TEN`, `ND_EMAIL`, `ND_VAI_TRO`, `ND_TRANG_THAI`, `ND_NGAY_TAO`, `ND_NGAY_CAP_NHAT`; không có password hash/token/secret hoặc tài khoản ngoài manifest. Frontend unit tiếp tục loại field ngoài allowlist. Không ghi email/credential vào evidence.

## T50-41-04 – Tìm kiếm theo họ tên và email

- **Task/UC:** T41 / UC12.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận tìm kiếm server-side theo hai loại thông tin.
- **Điều kiện tiên quyết:** Có `<USER_TEST>` với họ tên/email chứa `RUN_ID`; có thêm một tài khoản không khớp.
- **Dữ liệu kiểm thử:** Một đoạn tên; toàn bộ hoặc một đoạn email; chuỗi có khoảng trắng hai đầu; chuỗi không tồn tại.
- **Các bước:**
  1. Mở `/admin/users`, chuyển tới trang khác trang 1 nếu dữ liệu cho phép.
  2. Nhập đoạn họ tên `<USER_TEST>` vào ô “Tìm kiếm”.
  3. Chờ ít nhất thời gian debounce và quan sát request.
  4. Xác nhận query đã trim và `page=1`.
  5. Lặp lại với email.
  6. Lặp lại với chuỗi có khoảng trắng hai đầu.
  7. Nhập chuỗi chắc chắn không tồn tại.
- **Kết quả mong đợi:** Chỉ dữ liệu khớp tên/email xuất hiện; query tối đa 254 ký tự; trang về 1; không có kết quả hiển thị empty state, không phải lỗi server.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh từng biến thể; request query/status.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** C1 Backend thật xác minh tên/email/trim/empty đều 200. Playwright 2026-11-05 bổ sung UI các biến thể, tìm từ trang 2 về page=1, giới hạn 254 ký tự và không gửi request trong 180ms đầu trước khi debounce hoàn tất; unit xác minh cấu hình 400ms. Có screenshot và safe-network.json. Xem [báo cáo execution](./execution-report-20261105.md).

## T50-41-05 – Lọc trạng thái tài khoản

- **Task/UC:** T41 / UC12.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận bộ lọc server-side cho `HOAT_DONG`, `DA_KHOA` và tất cả.
- **Điều kiện tiên quyết:** Có một USER test hoạt động và một USER test bị khóa, đều thuộc dữ liệu test.
- **Dữ liệu kiểm thử:** `HOAT_DONG`, `DA_KHOA`, rỗng/tất cả.
- **Các bước:**
  1. Mở trang và chọn “Hoạt động”.
  2. Kiểm tra request có `status=HOAT_DONG`, `page=1`.
  3. Kiểm tra mọi dòng trả về có nhãn hoạt động.
  4. Chọn “Đã khóa” và lặp lại kiểm tra.
  5. Chọn “Tất cả trạng thái”.
  6. Xác nhận query không gửi status không hợp lệ.
- **Kết quả mong đợi:** Mỗi bộ lọc chỉ trả đúng trạng thái; thay bộ lọc đưa về trang 1; “Tất cả” không ép status.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh bộ lọc/danh sách; ba request query đã redaction.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** Đã hoàn tất cả hai phần: Playwright đã xác minh UI 3 bộ lọc HOAT_DONG/DA_KHOA/Tất cả; Backend/MySQL thật ngày 2026-11-05 với Sidecar Extension xác minh GET /api/admin/users?status=DA_KHOA trả đúng tài khoản page-1 bị khóa (HTTP 200, 1 dòng), GET ?status=HOAT_DONG trả 10 tài khoản hoạt động và không lẫn page-1; đăng nhập bằng tài khoản DA_KHOA bị từ chối 401 AUTH_ACCOUNT_LOCKED; status lạ trả 400 VALIDATION_ERROR.

## T50-41-06 – Phân trang server-side

- **Task/UC:** T41 / UC12.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận bảng dùng `pagination.total`, page/pageSize của Backend thay vì cắt dữ liệu client.
- **Điều kiện tiên quyết:** Database test có đủ tài khoản test để tạo ít nhất hai trang hoặc fixture được chuẩn bị riêng.
- **Dữ liệu kiểm thử:** `pageSize` 10, 20, 50 hoặc 100; trang 1 và trang 2.
- **Các bước:**
  1. Mở danh sách với page size hiện tại.
  2. Ghi tổng số và ID các dòng trang 1.
  3. Chuyển sang trang 2; kiểm tra query `page=2`.
  4. Xác nhận dữ liệu được lấy từ response mới, không lặp sai ID trang 1.
  5. Đổi page size; kiểm tra trang tự về 1.
  6. Kết hợp search/filter rồi chuyển trang.
- **Kết quả mong đợi:** Tổng, số trang, dữ liệu và query nhất quán; pageSize không vượt 100; thay pageSize về trang 1.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh hai trang; query; danh sách ID test đã redaction.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** Đã hoàn tất cả hai phần: Playwright đã xác minh UI phân trang pageSize 10/20/50/100, reset về trang 1 khi đổi kích thước trang; Backend/MySQL thật ngày 2026-11-05 với 11 tài khoản (3 fixture gốc + 8 sidecar) xác minh GET /api/admin/users?page=1&pageSize=10 trả 10 dòng, total=11, totalPages=2; GET page=2&pageSize=10 trả 1 dòng và không trùng bất kỳ ID nào với trang 1; pageSize=101 trả 400 VALIDATION_ERROR.

## T50-41-07 – Xem chi tiết tài khoản

- **Task/UC:** T41 / UC12.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận modal/Drawer chi tiết dùng đúng dữ liệu an toàn của dòng đã chọn.
- **Điều kiện tiên quyết:** ADMIN ở danh sách; `<USER_TEST>` xuất hiện.
- **Dữ liệu kiểm thử:** `<USER_TEST>`.
- **Các bước:**
  1. Tại dòng `<USER_TEST>`, bấm “Chi tiết”.
  2. Kiểm tra tiêu đề “Chi tiết người dùng”.
  3. Đối chiếu mã, họ tên, email, vai trò, trạng thái, ngày tạo/cập nhật.
  4. Kiểm tra text dài không làm tràn giao diện.
  5. Tìm password hash/secret trong nội dung hiển thị.
  6. Đóng chi tiết và mở một user test khác; xác nhận không lẫn dữ liệu cũ.
- **Kết quả mong đợi:** Chi tiết đúng dòng; không dữ liệu nhạy cảm; đóng/mở hoạt động; không lẫn state.
- **Loại kiểm thử:** Manual Browser E2E.
- **Bằng chứng:** Ảnh chi tiết hai user test đã che email nếu cần.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** Playwright 2026-11-05 mở/đóng hai dòng mock, kiểm tra ID/email/role/status/ngày, không lẫn user cũ hoặc lộ hash/secret; user thứ hai có tên dài. Tại 375px modal nằm trong chiều ngang viewport; screenshot đã kiểm tra trực quan sau khi tắt animation, text xuống dòng đọc được. Chi tiết dùng dữ liệu dòng, không có endpoint riêng. Xem [báo cáo execution](./execution-report-20261105.md).

## T50-41-08 – Khóa USER kiểm thử

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận ADMIN khóa đúng USER test và hệ thống cập nhật nhất quán.
- **Điều kiện tiên quyết:** Môi trường test an toàn; `<USER_TEST>` đang `HOAT_DONG`; ID đã có trong manifest.
- **Dữ liệu kiểm thử:** `<USER_TEST_ID>`, body mong đợi `{ "trangThai": "DA_KHOA" }`.
- **Các bước:**
  1. Tìm chính xác USER theo email có `RUN_ID`.
  2. Đối chiếu ID trước thao tác.
  3. Bấm “Khóa”.
  4. Đọc modal “Xác nhận khóa tài khoản”; xác nhận tên/email đúng USER test.
  5. `[WRITE-DB]` Bấm “Xác nhận khóa” một lần.
  6. Kiểm tra PATCH URL/body và status response, không lưu Authorization.
  7. Kiểm tra nhãn UI thành `Đã khóa` và SELECT trạng thái theo ID.
- **Kết quả mong đợi:** Chỉ USER test chuyển `DA_KHOA`; response không có password hash; thông báo thành công; dữ liệu khác không đổi.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Modal trước thao tác; response đã redaction; ảnh trạng thái sau; SELECT theo ID.
- **Trạng thái:** Pass – xác nhận thủ công của người kiểm thử.
- **Ghi chú/Defect:** Người kiểm thử xác nhận đúng USER fixture chuyển `DA_KHOA` và đăng nhập bị từ chối. Tracker chỉ chạy sau khi mở khóa nên không có observation `DA_KHOA`; không suy diễn observation này từ trạng thái cuối.

## T50-41-09 – Mở khóa USER và xác nhận đăng nhập

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận USER test được mở khóa và có thể đăng nhập lại.
- **Điều kiện tiên quyết:** `<USER_TEST>` đang `DA_KHOA` do case 41-08 hoặc setup test.
- **Dữ liệu kiểm thử:** `<USER_TEST_ID>`, body `{ "trangThai": "HOAT_DONG" }`.
- **Các bước:**
  1. Khi USER còn khóa, thử đăng nhập và ghi lỗi `AUTH_ACCOUNT_LOCKED` đã redaction.
  2. Đăng nhập ADMIN, tìm USER test và bấm “Mở khóa”.
  3. Kiểm tra modal đúng tài khoản.
  4. `[WRITE-DB]` Xác nhận mở khóa một lần.
  5. Kiểm tra UI/MySQL chuyển `HOAT_DONG`.
  6. Đăng xuất ADMIN và đăng nhập USER test.
  7. Mở một route cần USER authentication.
- **Kết quả mong đợi:** Trước mở khóa login bị từ chối; sau mở khóa login thành công; không tạo hoặc đổi role.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Lỗi login trước; modal/response mở khóa; UI/DB; trang USER sau login.
- **Trạng thái:** Pass – RUN_ID `t50-20261103t065352z-e392ef26`.
- **Ghi chú/Defect:** Người kiểm thử xác nhận mở khóa và đăng nhập USER thành công; SELECT trước cleanup xác minh USER hiện là `USER/HOAT_DONG` và không đổi role.

## T50-41-10 – ADMIN không thể tự khóa

- **Task/UC:** T41 / UC12.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận cả UI và Backend bảo vệ ADMIN đang đăng nhập.
- **Điều kiện tiên quyết:** Đăng nhập bằng ADMIN test chuyên dụng; không dùng tài khoản thành viên.
- **Dữ liệu kiểm thử:** ID ADMIN đang đăng nhập.
- **Các bước:**
  1. Tìm dòng của chính ADMIN đang đăng nhập.
  2. Kiểm tra nút “Khóa” bị vô hiệu hóa và tooltip giải thích.
  3. Không cố bật nút bằng sửa DOM để thao tác thật.
  4. Trong Backend integration dành cho DB test, gửi PATCH tự khóa với đúng admin ID.
  5. Kiểm tra response và trạng thái DB chỉ đọc sau request.
- **Kết quả mong đợi:** UI không cho thao tác; Backend trả 400 `ADMIN_SELF_LOCK_FORBIDDEN`; ADMIN vẫn `HOAT_DONG`.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh nút/tooltip; response 400; SELECT trạng thái.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** C1 trên `dulich_t50_test` đã nhận 400 `ADMIN_SELF_LOCK_FORBIDDEN`; SELECT xác minh ADMIN vẫn `ADMIN/HOAT_DONG`, snapshot không đổi. Ngày 2026-11-05 Playwright xác minh nút Khóa của Admin mock disabled, note và tooltip đúng, không gửi PATCH tự khóa. Có screenshot UI; xem [báo cáo mới](./execution-report-20261105.md). Không có write DB mới.

## T50-41-11 – Ma trận lỗi 400/401/403/404/500

- **Task/UC:** T41 / UC12.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận UI và API xử lý lỗi chuẩn, không làm thay đổi dữ liệu ngoài ý muốn.
- **Điều kiện tiên quyết:** Có môi trường test; có cách interception an toàn cho lỗi 500; không phá MySQL để tạo lỗi.
- **Dữ liệu kiểm thử:** Status sai; token hết hạn; USER token; UUID không tồn tại; response 500 giả lập ở lớp browser.
- **Các bước:**
  1. Gửi status không hợp lệ trong Backend integration và kiểm tra 400.
  2. Hết hạn/xóa phiên rồi tải danh sách, kiểm tra 401 và redirect phù hợp.
  3. Dùng USER token, kiểm tra 403.
  4. PATCH UUID test chắc chắn không tồn tại, kiểm tra 404 và UI reload danh sách.
  5. Intercept một GET/PATCH trả error contract 500 trong browser test dự kiến.
  6. Bấm retry khi UI cung cấp và trả response thành công ở lần sau.
- **Kết quả mong đợi:** Thông báo phù hợp; 401 xóa phiên theo contract; 403 không lộ dữ liệu; 404 làm mới; 500 có retry/feedback; không crash.
- **Loại kiểm thử:** Backend integration; Manual Browser E2E có fault injection; Browser E2E tự động dự kiến.
- **Bằng chứng:** Response từng mã; ảnh thông báo; trace retry.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** C1 Backend thật đã đạt 400/401/403/404 và snapshot không đổi. FINAL PUSH bổ sung Browser 400 feedback, 404 reload, 500 retry về 200, 403 không render dòng dữ liệu, 401 xóa session và về login. Có safe-network.json/screenshot trong `frontend/test-results/t50-final/`. Kết hợp bằng chứng Backend cũ; không gọi API fixture thật khi chưa giải mã được credential.

## T50-41-12 – Click lặp, response cũ và dữ liệu không đồng bộ

- **Task/UC:** T41 / UC12.
- **Priority:** P2.
- **Mục tiêu:** Xác nhận UI chống PATCH trùng, response tìm kiếm cũ và trang không còn hợp lệ.
- **Điều kiện tiên quyết:** Dữ liệu chỉ thuộc RUN_ID; có thể làm chậm response bằng browser interception.
- **Dữ liệu kiểm thử:** Hai từ khóa A/B; USER test; page cuối có thể biến mất sau cập nhật lọc.
- **Các bước:**
  1. Làm chậm response tìm kiếm A.
  2. Nhập nhanh từ khóa B để request B hoàn tất trước A.
  3. Xác nhận bảng giữ kết quả B khi A trả về muộn.
  4. Mở modal khóa/mở khóa USER test.
  5. Double-click nút xác nhận hoặc kích hoạt Enter/click gần đồng thời.
  6. Kiểm tra Network chỉ có một PATCH cho thao tác.
  7. Ở trang cuối, thay filter/trạng thái để tổng bản ghi giảm.
  8. Xác nhận UI tự trở về trang hợp lệ và không hiển thị dữ liệu cũ.
- **Kết quả mong đợi:** Request cũ bị bỏ qua; mutation lock chặn PATCH trùng; trang được điều chỉnh; UI khớp response mới nhất.
- **Loại kiểm thử:** Browser E2E tự động dự kiến; Manual Browser E2E có kiểm soát.
- **Bằng chứng:** Network waterfall/trace; ảnh kết quả cuối; số PATCH.
- **Trạng thái:** Pass.
- **Ghi chú/Defect:** Browser đợt trước đã xác minh A chậm/B nhanh giữ B. FINAL PUSH double-click xác nhận tại trang 3/pageSize10: đúng một PATCH mock, fault fixture giảm tổng 25 xuống 10, UI tự GET trang 1 và không còn dòng cũ. Chọn biến thể double-click theo tiêu chí gốc; không cần thực hiện lại Enter/click để thay kỳ vọng. Có screenshot và network đã lọc thông tin xác thực, không ghi DB thật.
