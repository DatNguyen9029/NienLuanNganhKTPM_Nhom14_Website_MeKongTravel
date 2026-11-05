# Báo cáo T50 – `t50-20261103t065352z-e392ef26`

> Bảng dưới đây lưu kết quả lịch sử đến C1. Kết quả hiện tại sau FINAL PUSH ngày 2026-11-05 nằm trong [báo cáo Browser execution](./execution-report-20261105.md): 35 Pass, 0 Fail, 13 Blocked, 6 Not Run. MySQL strict/SELECT/tracker/cleanup dry-run xác minh đúng 3/14/8/5 và 8 file. Credential chưa giải mã được; không chạy integration có write.

## 1. Thông tin chung

| Thuộc tính | Giá trị |
|---|---|
| Ngày kiểm thử/xác minh | 2026-11-03 (Asia/Saigon) |
| Xác minh Backend GET-only B2 | 2026-11-04 (Asia/Saigon) |
| Xác minh Backend negative B3 | 2026-11-04 (Asia/Saigon) |
| Xác minh Backend download GET-only B4 | 2026-11-04 (Asia/Saigon) |
| Xác minh Backend outsider B5.2B | 2026-11-04 (Asia/Saigon) |
| Xác minh Backend/API và unit B6 | 2026-11-04 (Asia/Saigon) |
| Xác minh T44 A4 | 2026-11-04 (Asia/Saigon) |
| Xác minh T41 C1 | 2026-11-04 (Asia/Saigon) |
| Lần tracker ghi nhận gần nhất | 2026-11-04 12:32:32 (Asia/Saigon) |
| Nhánh | `feature/admin-user-support` |
| Commit | `17e248d3645c23830e8ea0c5902fa915e5a255b9` |
| Database test | `dulich_t50_test` |
| RUN_ID | `t50-20261103t065352z-e392ef26` |
| USER fixture | `b2ff88d0-d11a-4e9c-8492-15369f66cfa4` |
| ADMIN fixture | `f2270eea-4b8e-4dc9-9c74-803fce9cf66c` |
| USER outsider fixture | `66658fea-4e52-41c0-803b-b5d496b944c1` |
| Cleanup | Chưa thực hiện; dry-run đạt |

Báo cáo không chứa mật khẩu, token, cookie, secret, email fixture hoặc đường dẫn vật lý của tệp.

## 2. Kết quả tổng hợp 54 nhóm test case

| Task | Tổng | Pass | Fail | Blocked | Not Run |
|---|---:|---:|---:|---:|---:|
| T41 | 12 | 4 | 0 | 0 | 8 |
| T42–T43 | 13 | 0 | 0 | 13 | 0 |
| T44 | 14 | 10 | 0 | 0 | 4 |
| T45 | 15 | 12 | 0 | 0 | 3 |
| **Tổng** | **54** | **26** | **0** | **13** | **15** |

Chỉ các nhóm có đủ căn cứ cho phạm vi mô tả mới được đánh dấu Pass. Một thao tác thành công không làm toàn bộ nhóm nhiều biến thể thành Pass.

## 3. Nhóm test case Pass

| Test ID | Nguồn bằng chứng | Kết quả |
|---|---|---|
| T50-41-01 | Xác nhận thủ công | ADMIN mở được `/admin/users`, tìm thấy USER fixture và thao tác quản lý. |
| T50-41-03 | Manual Browser E2E trước đó + Backend/API C1 + Frontend unit | Danh sách ADMIN trả đúng ba fixture account và chỉ bảy field an toàn; không có password hash/token/secret hoặc account ngoài manifest. |
| T50-41-08 | Xác nhận thủ công | USER fixture được khóa, UI hiện `DA_KHOA`, đăng nhập khi khóa thất bại. Tracker không quan sát trạng thái trung gian này. |
| T50-41-09 | Xác nhận thủ công + SELECT | USER được mở khóa, đăng nhập lại thành công; trạng thái cuối là `USER/HOAT_DONG`. |
| T50-44-01 | Xác nhận thủ công | USER đăng nhập và mở/sử dụng form `/support` thành công. |
| T50-44-02 | Manual Browser E2E | Guest tới login; USER đăng nhập và quay lại `/support`. |
| T50-44-03 | Manual Browser E2E + A3 | ADMIN bị chuyển tới `/admin/support`; Backend trả 403 `AUTH_USER_REQUIRED`, không đổi dữ liệu. |
| T50-44-04 | Manual Browser E2E + Frontend unit + Backend A3/A4 | Biên 4/5/200/201, whitespace và trim đúng; hai support biên hợp lệ HTTP 201 được tracker quản lý. |
| T50-44-05 | Manual Browser E2E + Frontend unit + Backend A3/A4 | Biên 9/10/1000/1001, whitespace và trim đúng; hai support biên hợp lệ HTTP 201 được tracker quản lý. |
| T50-44-06 | Manual Browser E2E + manifest/MySQL | Tạo đúng một yêu cầu không attachment; owner và trạng thái ban đầu đúng. |
| T50-44-08 | Manual Browser E2E + Frontend unit + Backend A3/A4 | Extension/MIME được Frontend kiểm tra; Backend từ chối PDF/JPG giả và dùng magic bytes thay vì tin MIME client; không có file rác. |
| T50-44-09 | Manual Browser E2E + Frontend unit + Backend A3/A4 | Đúng 5 MiB được chấp nhận và đối chiếu SHA-256; 5 MiB + 1 byte trả 413, không tạo dữ liệu ngoài dự kiến. |
| T50-44-10 | Manual Browser E2E + A3 | UI và Backend cùng chặn file thứ tư; Backend trả 409 `ATTACHMENT_LIMIT_EXCEEDED`. |
| T50-44-11 | Manifest/MySQL + A3 | Sáu yêu cầu thuộc USER fixture; field giả `ND_MA`/`trangThai` bị từ chối bằng 400. |
| T50-45-01 | Manual Browser E2E + Backend GET-only B2 | Guest 401, JWT sai 401, USER 403, ADMIN list/detail 200; error contract và response safety đạt. |
| T50-45-02 | Xác nhận thủ công + manifest + SELECT | ADMIN tìm thấy đúng yêu cầu do USER fixture vừa tạo. |
| T50-45-03 | Xác nhận thủ công | Tìm kiếm theo tiêu đề, tên, email và chuỗi không tồn tại đúng. |
| T50-45-04 | Xác nhận thủ công + SELECT | Bộ lọc tất cả/bốn trạng thái đúng; DB có phân bố 3/1/1/1. |
| T50-45-06 | Xác nhận thủ công | Hai Drawer không lẫn dữ liệu và hoạt động khi thu nhỏ cửa sổ. |
| T50-45-07 | Xác nhận thủ công + manifest/MySQL | Metadata 3 JPEG, 2 PNG, 2 PDF đúng; response được người kiểm thử xác nhận không lộ dữ liệu nhạy cảm. |
| T50-45-09 | Xác nhận thủ công + SELECT | History `PHAN_HOI` có nội dung, không đổi trạng thái và đúng ADMIN. |
| T50-45-10 | Xác nhận thủ công + SELECT | Trạng thái chuyển từ `CHO_XU_LY` sang `DANG_XU_LY`, đúng ADMIN fixture ghi history. |
| T50-45-11 | Manual Browser E2E trước đó + Backend/API/MySQL B6 | Yêu cầu riêng chuyển `CHO_XU_LY` → `DA_XU_LY` kèm nội dung có RUN_ID; history đúng ADMIN, detail Timeline/filter API và exact-ID tracker đều khớp. |
| T50-45-12 | Xác nhận thủ công + SELECT | Yêu cầu riêng chuyển `CHO_XU_LY` → `TU_CHOI`, có lý do và đúng ADMIN. |
| T50-45-13 | Manual Browser E2E + Backend B3 | Bốn payload thiếu/rỗng/whitespace đều trả 400; trạng thái và history không đổi. |
| T50-45-14 | Xác nhận thủ công + SELECT | Timeline ban đầu khớp DB; manifest/DB hiện khớp đủ bốn history sau đợt B. |

Không có screenshot, trace hoặc HAR mới được tạo trong lượt tổng hợp. Các bước giao diện nêu trên là xác nhận thủ công của người kiểm thử; các quan hệ và trạng thái hiện tại được xác minh lại bằng SELECT.

## 4. Kết quả còn thiếu sau T44 A4

- T50-44-07: đã upload thành công 1 JPG, JPG+PNG và JPG+PNG+PDF; A4 xác minh metadata, kích thước và SHA-256 mapping của toàn bộ file; unit xác minh tuần tự và multipart field `file`. Còn thiếu Network waterfall/trace của chính Browser E2E nên vẫn `Not Run`.
- T50-44-12: unit xác minh submission lock, nhưng chưa có double-click/Enter+click, Network và COUNT theo marker riêng nên vẫn `Not Run`.
- T50-44-13: unit xác minh partial result/retry an toàn, nhưng chưa có Browser interception, UI feedback và DB verification của luồng partial thật nên vẫn `Not Run`.
- T50-44-14: unit xác minh timeout/network/500 là kết quả chưa xác định và không tự retry, nhưng chưa có Browser fault injection/trace và DB lookup theo marker nên vẫn `Not Run`.
- T50-45-05: B6 đã tạo năm support tối thiểu, manifest quản lý exact-ID. API xác minh 11 bản ghi, pageSize 10 trả 10/1 ở hai trang, không trùng/thiếu, các pageSize 20/50/100, search/filter và validation 101 đều đúng; unit test xác minh reset/tự điều chỉnh trang. Còn thiếu thao tác và bằng chứng Browser UI nên vẫn `Not Run`.
- T50-45-08: B4 xác minh owner USER và ADMIN đều tải đúng PDF 42.167 byte, header tải xuống an toàn và SHA-256 cùng khớp file vật lý; UUID không tồn tại trả 404 `RESOURCE_NOT_FOUND`. B5.2B xác minh USER outsider nhận 403 `ATTACHMENT_FORBIDDEN`. B6 unit/mock xác minh JSON Blob và lỗi mạng không tạo URL/click/tải nhầm file. Còn thiếu Browser interception và thông báo lỗi thực tế nên vẫn `Not Run`.
- B5.2B bổ sung assertion bảo mật T10: outsider POST một PDF hợp lệ vào support không sở hữu nhận 403 `SUPPORT_REQUEST_FORBIDDEN`; không phát sinh metadata, history hoặc file. Đây là bằng chứng bổ sung, không tương ứng một nhóm riêng trong 54 test case nên không làm thay đổi tổng trạng thái.
- T50-45-15: B6 unit/mock đã đạt stale response, GET 500/retry, giữ error contract và mutation lock; còn thiếu Browser interception/trace, 404 + refetch, session 401/403, double-submit và refetch lỗi sau PATCH nên vẫn `Not Run`.
- T50-41-02: API Guest/JWT sai/USER đạt 401/401/403; thiếu Browser redirect và xác minh bảng không render.
- T50-41-04: API tìm tên/email/trim/empty và unit reset trang đạt; thiếu Browser debounce/request/UI evidence.
- T50-41-05: API `HOAT_DONG`, `DA_KHOA` rỗng và status sai đạt; thiếu fixture khóa và Browser filter.
- T50-41-06: API pageSize 2 có hai trang và unit pagination đạt; chỉ ba account nên chưa có trang 2 với pageSize UI tối thiểu 10, thiếu Browser evidence.
- T50-41-07: response/normalization an toàn đạt; thiếu Browser Drawer hai account và kiểm tra state/layout.
- T50-41-10: Backend self-lock trả 400 và ADMIN không đổi; unit/source có self-check/disabled tooltip, nhưng thiếu Browser evidence.
- T50-41-11: Backend thật đạt 400/401/403/404 và unit ánh xạ 500/network; thiếu Browser 500 interception/retry/session behavior.
- T50-41-12: unit đạt stale-response/mutation-lock/last-page; thiếu Browser race/double-click/Network trace.
- Các case còn thiếu tập trung ở Browser trace/interception, double-submit/race, partial upload/retry, timeout và các nhóm T41/T45 chưa thực hiện; không dùng unit/mock để tự động thay thế E2E.

## 5. Dữ liệu đã xác minh trước cleanup

Hard guard đạt và connection thực tế trả `SELECT DATABASE() = dulich_t50_test`. Database có đủ 11 bảng.

| Đối tượng | ID | Kết quả xác minh |
|---|---|---|
| USER | `b2ff88d0-d11a-4e9c-8492-15369f66cfa4` | Role `USER`, trạng thái `HOAT_DONG` |
| ADMIN | `f2270eea-4b8e-4dc9-9c74-803fce9cf66c` | Role `ADMIN`, trạng thái `HOAT_DONG` |
| USER outsider | `66658fea-4e52-41c0-803b-b5d496b944c1` | Role `USER`, trạng thái `HOAT_DONG`; không sở hữu support, itinerary hoặc history |
| Yêu cầu hỗ trợ | `62a8377d-6743-4060-85f4-1f4bcad1f4c4` | Thuộc USER fixture, trạng thái `DANG_XU_LY` |
| Tệp đính kèm | `30a224a7-740f-4e09-abc8-a6986bac23b3` | Thuộc đúng yêu cầu, `application/pdf`, 42.167 byte |
| Lịch sử | `1d5262a7-1993-4d75-8cee-62d853d8cc1d` | Thuộc đúng yêu cầu, do ADMIN fixture ghi, `CHO_XU_LY` → `DANG_XU_LY` |
| Support A4 title-min | `f3007d9b-c6bb-4177-bc43-9a52298861d1` | HTTP 201; tiêu đề lưu 5 ký tự sau trim; đúng USER/`CHO_XU_LY` |
| Support A4 content-min | `d286309e-e69e-47e6-b244-97e8c98d336e` | HTTP 201; nội dung lưu 10 ký tự sau trim; đúng USER/`CHO_XU_LY` |
| Support A4 max | `a4327cd0-172e-4e2d-986e-1f86cc391a49` | HTTP 201; tiêu đề 200 và nội dung 1000 ký tự |
| Attachment A4 5 MiB | `d9089598-4502-4e6c-9868-85155bf79a1e` | HTTP 201; 5.242.880 byte; magic bytes xác định `application/pdf`; SHA-256 khớp file vật lý |

Tệp vật lý tồn tại trong vùng upload T50, tên lưu an toàn, không thoát thư mục, và kích thước khớp metadata DB. Báo cáo không ghi đường dẫn vật lý.

Số bản ghi nghiệp vụ trong `dulich_t50_test` sau A4: `NGUOI_DUNG=3`, `YEU_CAU_HT=14`, `TEP_DINH_KEM=8`, `LICH_SU_HT=5`; các bảng còn lại bằng 0. Manifest quản lý đúng ba tài khoản, ghi nhận đúng 14/8/5, không còn `pendingOutsider`, khớp toàn bộ ID và vẫn `ACTIVE`. A4 tạo đúng ba support biên và một PDF đúng 5 MiB; mọi request negative không làm thay đổi DB/file.

Phân bố trạng thái sau A4: `CHO_XU_LY=10`, `DANG_XU_LY=1`, `DA_XU_LY=2`, `TU_CHOI=1`. Năm history đều do ADMIN fixture ghi: một entry `PHAN_HOI`, bốn entry cập nhật trạng thái. Vùng upload có đúng 8 file, tổng 5.409.709 byte, tên lưu theo UUID; metadata/kích thước và SHA-256 mapping đều khớp.

Baseline database `dulich` không đổi so với trước Manual E2E: `NGUOI_DUNG=2`, `YEU_CAU_HT=1`, `TEP_DINH_KEM=1`, `LICH_SU_HT=2`; `TINH_THANH`, `LOAI_DIA_DIEM`, `DIA_DIEM` đều bằng 0.

## 6. Trạng thái cleanup

Cleanup thật chưa được thực hiện. Dry-run sau A4 đã đối chiếu đúng 3 tài khoản, 14 yêu cầu, 8 attachment và 5 history; không dùng `--execute`, không xóa dữ liệu/file. Manifest vẫn `ACTIVE`.

## 7. Rủi ro và điều kiện cleanup

- Không có bằng chứng tracker cho trạng thái `DA_KHOA`; chỉ có xác nhận thủ công. Không được bổ sung observation giả.
- Không tìm thấy screenshot, HAR hoặc Network trace của T45 đợt B trong workspace; các bước UI được ghi đúng nguồn là xác nhận thủ công của người kiểm thử.
- History B6 `DA_XU_LY` có nội dung chứa RUN_ID và exact-ID trong manifest; các history cũ vẫn được giữ nguyên, không sửa/xóa.
- 15 nhóm vẫn `Not Run`; 13 nhóm T42–T43 vẫn `Blocked – Chưa tích hợp Frontend`.
- Không có Playwright trong dependency. Computer Use không khởi tạo được do lỗi kernel assets của môi trường, vì vậy B6 không tạo screenshot/trace Browser và không dùng unit/mock để thay thế bằng chứng E2E còn thiếu.
- Chưa có bằng chứng cho toàn bộ ma trận phân quyền, validation, giới hạn upload và fault handling.
- Trước cleanup thật phải giữ USER ở `HOAT_DONG`, chạy lại hard guard và dry-run, đối chiếu chính xác các ID ở trên, sau đó mới được cấp phép rõ ràng cho `--execute`.
- Sau cleanup phải SELECT xác nhận các ID trên không còn, xác nhận tệp vật lý đã được xóa và kiểm tra baseline `dulich` vẫn không đổi.

## 8. Đánh giá hiện tại

- Luồng P0 chính T44 → T45 → T41: đã được người kiểm thử thực hiện thành công.
- Dữ liệu trước cleanup: nhất quán và đủ điều kiện kỹ thuật để cleanup thật.
- Toàn bộ T50: chưa hoàn thành vì còn 15 Not Run và 13 Blocked.
- Cleanup thật: chưa được thực hiện trong lượt này.

## 9. Ưu tiên tiếp theo

1. Khi có công cụ browser automation, chạy Browser interception cho JSON Blob/lỗi mạng và xác minh notification/no-download để hoàn tất T50-45-08.
2. Dùng 14 support hiện có để kiểm tra điều khiển trang 1/2, pageSize, search/filter và tổng giảm trên UI trước khi xét Pass T50-45-05; không cần tạo thêm support.
3. Chạy Browser interception/trace cho stale detail A/B, GET 500/retry, 404/refetch, 401/403 session, PATCH trùng và refetch lỗi của T50-45-15; không phá MySQL để tạo lỗi.
4. Trước mọi thao tác ghi tiếp theo, chạy guard, SELECT, tracker và dry-run mới; dừng nếu không khớp 3/14/8/5 và 8 file vật lý.
