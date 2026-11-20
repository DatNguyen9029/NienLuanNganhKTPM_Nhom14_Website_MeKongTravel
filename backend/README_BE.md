# Mekong Travel - Backend

API Node.js/Express, MySQL cho website du lịch Đồng bằng sông Cửu Long. Hướng dẫn setup/tích hợp frontend nằm trong [README_FE.md](../frontend/README_FE.md).

## Chạy local

```powershell
Copy-Item .env.example .env
# Cấu hình DB và JWT_SECRET trong .env (MySQL mặc định của nhóm: localhost:3307)
npm install
npm run db:init
npm run db:seed
npm start
```

Với database đã có dữ liệu, không chạy lại `db:seed`. Sau khi cập nhật code có thay đổi schema, chạy `npm run db:migrate` (xem mục Database và kiểm thử).

Tạo hai tài khoản demo chỉ trên môi trường local: đặt `ALLOW_LOCAL_DEMO_SEED=true`, `DEMO_USER_PASSWORD` và `DEMO_ADMIN_PASSWORD` trong shell (mật khẩu 8–72 ký tự, có chữ và số), sau đó chạy `npm run db:seed:demo`. Lệnh không có mật khẩu mặc định, không in mật khẩu và từ chối chạy với `NODE_ENV=production`.

Server mặc định: `http://localhost:3000`. Dùng `npm run dev` để chạy chế độ watch; `GET /api/health` kiểm tra server.

## API

Endpoint cần đăng nhập nhận JWT qua header `Authorization: Bearer <accessToken>`.

| Nhóm | Endpoint | Quyền | Chức năng |
| --- | --- | --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login` | Công khai | Đăng ký, đăng nhập |
| Auth | `POST /api/auth/logout` | User | Xác nhận logout (stateless) |
| User | `GET/PATCH /api/users/me` | User | Xem/cập nhật hồ sơ |
| Admin | `GET /api/admin/users`, `PATCH /api/admin/users/:id/status` | Admin | Danh sách, khóa/mở khóa tài khoản |
| Admin | `GET /api/admin/stats` | Admin | Thống kê tổng quan người dùng, địa điểm, lịch trình, yêu cầu hỗ trợ |
| Địa điểm | `GET /api/destinations`, `GET /api/destinations/:id` | Công khai; token tùy chọn | Tìm kiếm, lọc, phân trang, xem chi tiết |
| Địa điểm | `GET /api/provinces`, `GET /api/destination-types`, `GET /api/destination-types/:id` | Công khai | Tỉnh/thành và loại địa điểm |
| Admin | `/api/admin/destinations`, `/api/admin/destination-types` | Admin | CRUD địa điểm và loại địa điểm, quản lý thư viện ảnh địa điểm |
| Lịch trình | `POST/GET /api/itineraries`, `GET/PATCH /api/itineraries/:id` | User | Tạo, xem, cập nhật lịch trình của mình |
| Hỗ trợ | `GET /api/support`, `GET /api/support/:id` | User | Xem danh sách và chi tiết yêu cầu của chính mình |
| Hỗ trợ | `POST /api/support`, `POST /api/support/:id/attachments` | User | Tạo yêu cầu, tải tệp đính kèm |
| Hỗ trợ | `GET /api/support/attachments/:attachmentId/download` | Owner/Admin | Tải tệp sau khi xác thực quyền |
| Admin | `GET /api/admin/support`, `GET/PATCH /api/admin/support/:id` | Admin | Quản lý yêu cầu và lịch sử xử lý |
| Thông báo | `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, `DELETE /api/notifications/:id` | User/Admin | Danh sách, đánh dấu đã đọc và xóa khỏi tài khoản |

`GET /api/destinations` hỗ trợ `keyword` (tìm theo tên hoặc địa chỉ), `provinceId`, `typeId`, `status`, `sort` (`name_asc` mặc định, `cost_asc`, `updated_desc`), `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100). Với token Admin, `GET /api/destinations/:id` trả thêm `itineraryCount` là số lịch trình đang dùng địa điểm. Guest/User chỉ xem địa điểm đang hoạt động; Admin xem được mọi trạng thái. Xóa địa điểm là chuyển trạng thái, không xóa vật lý.

Dữ liệu mẫu địa điểm nằm trong `database/seed-data.js`. Mỗi mô tả cần nêu đặc trưng và trải nghiệm thực tế; giờ, thời lượng và giá chỉ là tham khảo. Giá là mức cho một người đối với lượt tham quan cơ bản (có thể gồm phương tiện cơ bản tại điểm nếu cần để trải nghiệm); không gồm mặc định ăn uống, di chuyển đến điểm, gửi xe hoặc dịch vụ tùy chọn. `0` chỉ dùng khi tham quan cơ bản miễn phí, `null` dùng khi chưa xác minh. Sau khi thêm/sửa danh sách mẫu, chạy `npm run db:seed` để đồng bộ các bản ghi trùng tên và tỉnh/thành trong DB. Lệnh này cập nhật cả địa điểm mẫu hiện có theo seed, vì vậy không dùng các bản ghi mẫu đó để lưu nội dung quản trị riêng.

Một số giá vé đã được đối chiếu với nguồn du lịch công khai trong năm 2025 và ghi rõ phạm vi trong mô tả địa điểm: [Làng nổi Tân Lập](https://tourismcantho.vn/lang-noi-tan-lap-o-dau/), [Cồn Phụng](https://hanhtrinhmientay.com/gia-ve-con-phung/), [Vườn quốc gia Tràm Chim](https://www.bonboncar.vn/blog/gia-ve-vuon-quoc-gia-tram-chim-review-gia-ve-dia-chi-dac-san-ngon-nhat-2025/) và [Rừng tràm Trà Sư](https://tinviettravel.com.vn/cam-nang-du-lich/tin-tuc-du-lich/rung-tram-tra-su-2025-kinh-nghiem-di-gia-ve-duong-di-lich-trinh-chi-tiet-186.html). Đây không phải nguồn giá trực tiếp từ đơn vị vận hành và giá có thể đã thay đổi; cần xác nhận lại trước khi dùng cho đặt dịch vụ hoặc ước tính ngân sách chính thức.

`GET /api/support` phân trang mặc định 10, tối đa 100 yêu cầu và luôn lọc theo `sub` trong JWT. `GET /api/support/:id` chỉ trả nội dung, metadata tệp và lịch sử của yêu cầu thuộc người dùng hiện tại; ID không tồn tại hoặc thuộc tài khoản khác đều trả `404 RESOURCE_NOT_FOUND`. Phản hồi lịch sử cho User chỉ chứa tên hiển thị của Admin, không trả email nội bộ hay đường dẫn vật lý.

### Thông báo

Thời điểm trong các cột `DATETIME` được lưu theo UTC; kết nối MySQL đọc/ghi `Date` theo UTC, còn giao diện hiển thị theo múi giờ Việt Nam (UTC+7). Thông báo được lưu trong MySQL; danh sách mặc định 10 mục/trang, tối đa 50. User chỉ nhận thông báo riêng của mình và thông báo gửi tới vai trò `USER`; Admin chỉ nhận thông báo riêng hoặc thông báo gửi tới `ADMIN`. Trạng thái đã đọc và đã ẩn được lưu riêng theo từng tài khoản. `DELETE /api/notifications/:id` chỉ ẩn thông báo đối với tài khoản gọi API; thông báo dùng chung và bản ghi gốc vẫn được giữ cho người nhận khác. Các sự kiện đang phát thông báo: yêu cầu hỗ trợ mới tới Admin; phản hồi/cập nhật hỗ trợ tới chủ yêu cầu; địa điểm mới hoặc được mở lại tới User; lịch trình được tạo/cập nhật tới chủ lịch trình. Nội dung nhạy cảm của yêu cầu hỗ trợ không được đưa vào thông báo. Sau khi cập nhật schema, chạy `npm run db:init` để tạo các bảng `THONG_BAO`, `THONG_BAO_DA_XEM` và `THONG_BAO_DA_AN`.

`POST /api/admin/destinations/:id/image` (Admin) nhận một tệp field `image` làm ảnh bìa. `POST /api/admin/destinations/:id/images` nhận tối đa 10 tệp field `images` để thêm ảnh vào thư viện; `DELETE /api/admin/destinations/:id/images/:imageId` xóa ảnh phụ. Ảnh nhận JPG/PNG/WebP (xác thực theo nội dung), tối đa 2 MB mỗi ảnh, được lưu trong `DESTINATION_IMAGE_DIR` và phục vụ tại `/uploads/destination-images/<uuid>.<đuôi>`. Ảnh bìa lưu ở `DD_HINH_ANH_URL`; ảnh phụ lưu trong `DIA_DIEM_HINH_ANH`. Chi tiết địa điểm trả `DD_HINH_ANH_LIST` theo thứ tự ảnh bìa rồi đến ảnh phụ. Khi xóa/thay ảnh do hệ thống lưu, tệp tương ứng cũng được dọn. URL ảnh bìa có thể nhập trực tiếp bằng http/https. Chạy `npm run db:init` để tạo bảng ảnh phụ trong CSDL đã có. Lỗi upload: `400 DESTINATION_IMAGE_REQUIRED`, `400 DESTINATION_IMAGE_INVALID_TYPE`, `400 DESTINATION_IMAGE_UPLOAD_INVALID`, `413 DESTINATION_IMAGE_TOO_LARGE`, `404` khi địa điểm không tồn tại.

### Hợp đồng lịch trình

- Lịch trình thuộc người dùng theo `sub` trong JWT; không cho xem/sửa dữ liệu của người khác.
- Tạo/cập nhật dữ liệu lịch trình chạy trong transaction. Mỗi ngày cần ít nhất một điểm; `soNgay` tối đa 7 và phải khớp số ngày gửi.
- `PATCH` chỉ cập nhật các trường metadata được gửi. Nếu gửi `tinhThanhIds`, danh sách tỉnh/thành được thay toàn bộ.
- Nếu gửi `ngayLichTrinh`, backend xóa và tạo lại toàn bộ ngày/điểm theo payload. Ngày/điểm cần giữ phải được gửi lại; bỏ khỏi payload nghĩa là xóa. Khi đổi `soNgay`, bắt buộc gửi đủ `ngayLichTrinh`.
- Địa điểm ngừng sử dụng không được thêm mới. Mỗi tên lịch trình là duy nhất trong một tài khoản; trùng tên trả `409 ITINERARY_NAME_EXISTS`. Đề xuất AI trả `deXuatMa`; khi lưu phải gửi lại mã này, nếu đề xuất đã được lưu trước đó backend trả `409 DE_XUAT_DA_LUU` kèm `details[0].existingId` để mở lịch trình cũ.

### Đề xuất lịch trình bằng Gemini

`POST /api/ai/itineraries/suggestions` yêu cầu JWT User. Backend lấy các địa điểm đang hoạt động trong tỉnh/thành đã chọn, gửi dữ liệu điểm đến cùng số ngày, số người, ngân sách, sở thích và mô tả thêm đến Gemini. Kết quả gọn gồm `deXuatMa`, `soNgay`, `nhanXet` và `lichTrinh`. AI được hướng dẫn gom các điểm gần nhau theo số ngày, không bắt buộc ghé hết tỉnh/thành đã chọn nếu hành trình sẽ vòng xa hoặc quá gấp. Mỗi địa điểm chỉ được xuất hiện một lần trong toàn chuyến; Backend từ chối đề xuất lặp mã địa điểm ở các ngày khác nhau và giao diện không cho lưu lịch bị trùng. Khoảng cách liên tỉnh tham khảo trong prompt chỉ là ước tính thô, không phải dữ liệu chỉ đường. Ngân sách là mức tổng cho cả nhóm và toàn bộ chuyến đi; Gemini được hướng dẫn cộng phí tham quan đã biết của mọi địa điểm qua các ngày, nhân với số người, ưu tiên điểm miễn phí/giá thấp và tránh điểm chưa có giá nếu có lựa chọn khác. Phép ước tính chỉ gồm giá tham quan có dữ liệu, không gồm ăn uống, lưu trú, di chuyển và dịch vụ tùy chọn; giao diện cảnh báo nếu tổng giá đã biết vượt ngân sách hoặc còn lượt chưa rõ giá. AI chỉ được chọn mã địa điểm trong dữ liệu đó; Backend kiểm tra cấu trúc JSON, đủ số ngày, địa điểm hợp lệ và giờ tham quan không chồng lấn. Nếu địa điểm có giờ mở/đóng hợp lệ dạng `HH:mm`, Backend từ chối lịch nằm ngoài khung giờ; nếu có thời lượng tham quan dương, Backend cũng từ chối lượt ghé dài hơn thời lượng đã khai báo. Giờ/thời lượng chưa được khai báo không bị suy đoán. Đề xuất chưa được lưu cho đến khi User xác nhận lưu lịch trình.

Request tạo lịch trình AI bắt buộc có `diemXuatPhatTinhThanhId`, `diemKetThucTinhThanhId`, `gioKhoiHanh` và `gioVeMuonNhat`. Hai điểm đầu/cuối có thể nằm ngoài các tỉnh tham quan; Backend tính thứ tự tỉnh ưu tiên theo tổng thời gian di chuyển ước tính, từ chối tuyến quay đầu, kiểm tra chặng đi ngày đầu/chặng về ngày cuối và trả thêm `tinhThanhBoQua`, `loTrinhTinhThanh`. Giờ tuyến phải nằm trong khoảng `05:00-21:30`; các lịch trình đã lưu trước đây không có thông tin tuyến vẫn được đọc bình thường. Nếu Gemini trả lịch vi phạm ràng buộc nội dung, Backend gửi feedback cụ thể để tạo lại tối đa một lần. Sau lần thứ hai, chỉ lỗi thuần thời gian mới được bộ sửa deterministic dời giờ hoặc giảm điểm cuối ngày rồi validate lại; không tự sửa lỗi dữ liệu, tuyến hoặc lỗi provider. Khi có sửa, response thành công thêm `dieuChinhTuDong: { daDieuChinh: true, soLan }`.

Cấu hình `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-3.8-flash`) và `AI_TIMEOUT_MS` (mặc định 30000 ms, tức 30 giây) trong `backend/.env`. Timeout áp dụng cho cả yêu cầu AI và kết nối SDK. SDK thử lại tối đa một lần cho lỗi mạng/HTTP 5xx tạm thời; lỗi 429 không tự thử lại để tránh tăng tiêu thụ hạn mức. Lỗi provider 429 được ánh xạ thành `AI_RATE_LIMIT` (429), lỗi provider khác thành `AI_PROVIDER_ERROR` (502), quá thời gian thành `AI_TIMEOUT` (504), cấu hình thiếu/sai thành `AI_CONFIGURATION_ERROR` (503); không dùng lịch trình giả làm phương án thay thế. Ngoài hạn mức của Google, endpoint AI có rate limit ứng dụng 30 request/15 phút mỗi IP (chỉnh bằng `RATE_LIMIT_AI_MAX`, `RATE_LIMIT_AI_WINDOW_MS`, tắt bằng `RATE_LIMIT_DISABLED=true` khi đã có gateway); vượt ngưỡng trả `429 AI_RATE_LIMITED`. Nếu thiếu `GEMINI_API_KEY` hoặc `AI_TIMEOUT_MS` không hợp lệ, backend vẫn khởi động bình thường và các API khác hoạt động; chỉ các endpoint AI trả `503 AI_CONFIGURATION_ERROR` trước khi gọi provider.

### JWT và phân quyền (T23)

JWT dùng HS256, claim `sub` là `ND_MA`, thời hạn lấy từ `JWT_EXPIRES_IN` (mặc định 1 giờ). Mỗi request có token tra trạng thái/vai trò tài khoản hiện tại từ DB:

- Tài khoản không tồn tại: `401 AUTH_ACCOUNT_NOT_FOUND`.
- Tài khoản bị khóa: `401 AUTH_ACCOUNT_LOCKED`.
- Tài khoản đã hạ quyền nhưng gọi API Admin: `403 AUTH_ADMIN_REQUIRED`.

Không dùng blacklist/session table. Logout chỉ xác nhận request; client chịu trách nhiệm xóa token. Token bị sao chép vẫn có thể dùng đến khi hết hạn, trừ khi tài khoản bị khóa/xóa.

### Response và lỗi

Thành công có dạng `{ "success": true, "data": ... }`; lỗi có dạng `{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }`. Joi từ chối field ngoài contract; password hash, stack trace và thông tin kết nối không trả về client.

Các mã thường gặp: `VALIDATION_ERROR`, `AUTH_TOKEN_MISSING`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_ACCOUNT_NOT_FOUND`, `AUTH_ACCOUNT_LOCKED`, `AUTH_INVALID_CREDENTIALS`, `AUTH_ADMIN_REQUIRED`, `AUTH_USER_REQUIRED`, `RESOURCE_NOT_FOUND`, `ITINERARY_FORBIDDEN`, `ITINERARY_NAME_EXISTS`, `DE_XUAT_DA_LUU`, `ACCOUNT_EXISTS`, `DESTINATION_EXISTS`, `DESTINATION_TYPE_EXISTS`, `DESTINATION_TYPE_IN_USE`, `DUPLICATE_RESOURCE`, `CONFLICT_RETRY`, `VERSION_CONFLICT`, `PRECONDITION_REQUIRED`, `INVALID_IF_MATCH`, `SUPPORT_STATUS_TRANSITION_INVALID`, `INVALID_IDEMPOTENCY_KEY`, `IDEMPOTENCY_IN_PROGRESS`, `AI_CONFIGURATION_ERROR`, `AUTH_RATE_LIMITED`, `AI_RATE_LIMITED`, `UPLOAD_RATE_LIMITED`.

### Kiểm soát đồng thời lạc quan

Các bản ghi có thể bị nhiều người sửa cùng lúc dùng cột phiên bản số nguyên: `DD_PHIEN_BAN` (địa điểm), `LT_PHIEN_BAN` (lịch trình), `YCHT_PHIEN_BAN` (yêu cầu hỗ trợ), `ND_PHIEN_BAN` (người dùng). Mỗi lần ghi thành công, cột phiên bản tự tăng; response chi tiết/tạo/cập nhật trả phiên bản mới trong JSON và gắn header `ETag` dạng `"3"`.

Client gửi `If-Match: "<phiên bản>"` cho `PATCH` và `DELETE` có kiểm soát (hiện gồm cập nhật/ngừng sử dụng địa điểm, cập nhật lịch trình, cập nhật trạng thái người dùng, cập nhật hồ sơ và cập nhật yêu cầu hỗ trợ). Header chấp nhận `"3"`, `W/"3"`, số trần `3` hoặc `*`; giá trị sai trả `400 INVALID_IF_MATCH`.

- `If-Match` cũ hơn bản ghi hiện tại: `412 VERSION_CONFLICT`. Client phải tải lại dữ liệu trước khi thử lại.
- Không gửi `If-Match` trong giai đoạn chuyển tiếp: backend đọc phiên bản mới nhất rồi cập nhật bằng so sánh, nên nếu có người ghi xen giữa đọc và ghi vẫn trả `409 CONFLICT_RETRY`.
- Khi `REQUIRE_IF_MATCH=true`, thiếu header trả `428 PRECONDITION_REQUIRED`. Mặc định `false` để client cũ tiếp tục hoạt động; bật sau khi frontend đã phát hành bản gửi `If-Match`.
- `409` vì trùng tên/dữ liệu (`DESTINATION_EXISTS`, `DUPLICATE_RESOURCE`...) vẫn là lỗi validation, không phải xung đột phiên bản. Giao diện dựa vào `status`/`code` để phân biệt.

Ngoài kiểm tra phiên bản bằng CAS, các giao dịch còn khóa dòng để không trộn lẫn bước đọc tham chiếu và ghi:

- Địa điểm: khóa `FOR SHARE` dòng loại địa điểm và tỉnh/thành trong transaction tạo/sửa, khóa `FOR UPDATE` dòng địa điểm khi cập nhật và khi đổi ảnh bìa; ngừng/kích hoạt dùng CAS phiên bản trên `UPDATE`.
- Lịch trình: khóa `FOR UPDATE` dòng `LICH_TRINH` khi cập nhật; khóa `FOR SHARE` các địa điểm được tham chiếu trước khi kiểm tra trạng thái/khoảng giờ.
- Yêu cầu hỗ trợ: khóa `FOR UPDATE` dòng yêu cầu trong transaction cập nhật, đưa kiểm tra máy trạng thái vào cùng transaction đó.
- Lệnh lên lịch/ghi lịch sử và thông báo người nhận được thực hiện trong cùng transaction; xung đột thì rollback toàn bộ, không ghi một nửa.

Frontend lấy phiên bản từ JSON body (`DD_PHIEN_BAN`, `LT_PHIEN_BAN`, `YCHT_PHIEN_BAN`, `ND_PHIEN_BAN`) chứ không đọc header `ETag`, vì header không đi qua lớp unwrap `{ success, data }` và dễ mất khi qua proxy.

Migration `003_optimistic_concurrency` thêm bốn cột phiên bản với giá trị mặc định `1`; migration idempotent nên chạy an toàn trên database đã có dữ liệu. Không cần backfill thêm.

### Thống kê Admin

`GET /api/admin/stats` chỉ dành cho ADMIN và trả một lần gồm bốn nhóm:

```json
{
  "success": true,
  "data": {
    "users": { "total": 10, "active": 8, "locked": 2, "admins": 1, "newLast30Days": 3 },
    "destinations": { "total": 40, "active": 37, "suspended": 3 },
    "itineraries": { "total": 12, "createdLast30Days": 5 },
    "supportRequests": { "total": 7, "pending": 2, "inProgress": 1, "resolved": 3, "rejected": 1 },
    "generatedAt": "2026-11-14T10:00:00.000Z"
  }
}
```

Mỗi bảng dùng một câu aggregate có điều kiện trên các cột trạng thái đã đánh index; không trả danh sách bản ghi hay dữ liệu cá nhân. Dashboard Admin gọi API thật này và có loading, error + thử lại, empty state.

### Idempotency-Key khi tạo dữ liệu

`POST /api/support` (tạo yêu cầu hỗ trợ) và `POST /api/itineraries` (lưu lịch trình, gồm lưu đề xuất AI) chấp nhận header `Idempotency-Key` — khóa ngẫu nhiên 8–80 ký tự (`a-z`, `A-Z`, `0-9` và `.`, `_`, `:`, `-`). Frontend sinh UUID khi người dùng bắt đầu một hành trình tạo và giữ nguyên khóa khi gửi lại sau lỗi mất kết nối.

- Lặp lại request với cùng khóa: đúng một bản ghi được tạo; mọi lần lặp trả lại **chính kết quả của lần tạo đầu** (cùng `YCHT_MA`/`LT_MA`, cùng phiên bản), không chèn bản ghi thứ hai và không tạo thông báo thứ hai.
- Hai request đồng thời cùng khóa: yêu cầu đến sau khóa dòng `IDEMPOTENCY_KEYS` và thấy `ER_DUP_ENTRY` khi người thắng đã commit; request thua trả lại kết quả của người thắng.
- Khóa sai định dạng trả `400 INVALID_IDEMPOTENCY_KEY`. Nếu khóa có trong CSDL nhưng request gốc vẫn đang chạy, trả `409 IDEMPOTENCY_IN_PROGRESS` để client thử lại; trường hợp này gần như không xảy ra vì luồng là một transaction.
- Không gửi header vẫn hoạt động bình thường (tương thích ngược); chỉ là hành vi tạo không còn chính xác một lần khi retry.
- Bảng `IDEMPOTENCY_KEYS` giữ một dòng/khóa theo `(ND_MA, IDEMPOTENCY_KEY, ENDPOINT)`; nên dọn định kỳ bằng `DELETE FROM IDEMPOTENCY_KEYS WHERE NGAY_TAO < NOW() - INTERVAL 24 HOUR`.
- `Idempotency-Key` không thay thế kiểm tra trùng nghiệp vụ: lịch trình lưu cùng đề xuất vẫn trả `409 DE_XUAT_DA_LUU` nếu khóa khác, và tên lịch trình trùng vẫn trả `409 ITINERARY_NAME_EXISTS`.

### Máy trạng thái yêu cầu hỗ trợ

Admin cập nhật trạng thái qua `PATCH /api/admin/support/:id`. Chỉ các chuyển trạng thái tiến về phía trước được chấp nhận:

- `CHO_XU_LY` → `DANG_XU_LY` hoặc `TU_CHOI`.
- `DANG_XU_LY` → `DA_XU_LY` hoặc `TU_CHOI`.
- `DA_XU_LY` và `TU_CHOI` là trạng thái kết thúc: không thể chuyển sang bất kỳ trạng thái nào khác.
- Gửi lại đúng trạng thái hiện tại bị từ chối (`409 SUPPORT_STATUS_TRANSITION_INVALID`); dùng `noiDung` nếu chỉ cần phản hồi.
- Phản hồi (`noiDung`) vẫn được phép ở mọi trạng thái, kể cả trạng thái kết thúc; chỉ khóa thay đổi trạng thái.

Vi phạm máy trạng thái trả `409 SUPPORT_STATUS_TRANSITION_INVALID` với `details[0].field = "trangThai"` và không ghi lịch sử thao tác. Kiểm tra chạy trong cùng transaction khóa `FOR UPDATE` dòng yêu cầu, nên hai Admin thao tác đồng thời không thể cùng vượt qua kiểm tra. `TU_CHOI` vẫn bắt buộc có lý do trong `noiDung`. Trình tự xử lý chuẩn là `CHO_XU_LY` → `DANG_XU_LY` → `DA_XU_LY`.

### Tệp đính kèm hỗ trợ

- `POST /api/support/:id/attachments` (User, chủ yêu cầu) nhận field `file`; hỗ trợ `jpg`, `png`, `pdf` và kiểm tra magic bytes trước khi ghi. Mặc định tối đa 5 MB/tệp và 3 tệp/yêu cầu; chỉnh bằng `MAX_ATTACHMENT_SIZE_MB` (tối đa 25) và `MAX_ATTACHMENTS_PER_REQUEST` (tối đa 20). Vượt dung lượng trả `413 ATTACHMENT_TOO_LARGE`, vượt số tệp trả `409 ATTACHMENT_LIMIT_EXCEEDED`.
- Tệp được lưu với tên UUID trong `SUPPORT_UPLOAD_DIR` (quyền thư mục `0700`) và chỉ tải xuống qua route có kiểm tra quyền.
- Dọn tệp mồ côi (tệp còn trên đĩa nhưng không còn dòng `TEP_DINH_KEM`): `npm run attachments:cleanup` chỉ báo cáo; thêm `--apply` để xóa, `--older-than-hours=24` để đổi ngưỡng tuổi tệp. Chỉ xét tên đúng định dạng UUID do hệ thống sinh, bỏ qua thư mục và tệp lạ.

### CORS, security headers và rate limit

- `CORS_ALLOWED_ORIGINS` là danh sách origin cách nhau bởi dấu phẩy. Development/test mặc định cho phép `http://localhost:5173`, `http://127.0.0.1:5173` (Vite) và cổng preview `4173`. Production không có biến này thì không origin trình duyệt nào được phép gọi API; phải khai báo rõ domain frontend.
- Mọi response có `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; production bật HSTS trừ khi `ENABLE_HSTS=false`.
- Rate limit trong bộ nhớ theo IP: auth mặc định 20 request/15 phút, AI 30/15 phút, upload 60/15 phút. Chỉnh bằng `RATE_LIMIT_AUTH_MAX`, `RATE_LIMIT_AI_MAX`, `RATE_LIMIT_UPLOAD_MAX` và các biến `*_WINDOW_MS`. Khi vượt ngưỡng trả `429` kèm `Retry-After`. Đặt `RATE_LIMIT_DISABLED=true` chỉ khi vận hành có rate limit ở tầng gateway; `NODE_ENV=test` tự tắt để E2E không tích luỹ.
- `TRUST_PROXY` nhận `false` (mặc định), `true` hoặc số hop để lấy đúng IP sau reverse proxy.
- `GET /api/test-db` chỉ tồn tại khi `NODE_ENV != production` và `ENABLE_TEST_DB_ENDPOINT != false`; yêu cầu JWT ADMIN và chỉ trả `{ connected, serverTime }`, không trả dữ liệu bảng.

### Request ID, logging và tắt server

- Mọi response có header `X-Request-ID`. Client/proxy có thể gửi `X-Request-ID` đúng định dạng `[A-Za-z0-9._-]{1,128}`; giá trị không hợp lệ bị thay bằng UUID mới. Response lỗi có thêm `error.requestId` để đối chiếu log.
- Log là JSON một dòng ra stdout/stderr với `timestamp`, `level`, `message` và metadata an toàn (requestId, method, path không gồm query string, status, durationMs). Điều chỉnh bằng `LOG_LEVEL=debug|info|warn|error|silent`; tắt access log bằng `REQUEST_LOG_DISABLED=true` khi đã có gateway log.
- Khi nhận `SIGTERM`/`SIGINT`, server ngừng nhận kết nối mới, đóng HTTP server, gọi `pool.end()` và thoát. `SHUTDOWN_TIMEOUT_MS` (mặc định 10000) là thời gian tối đa trước khi buộc thoát với mã lỗi 1.

## Database và kiểm thử

`database/schema.sql` định nghĩa các bảng nghiệp vụ, bao gồm thư viện ảnh phụ địa điểm. `npm run db:init` tạo database theo `DB_NAME`, chạy schema và toàn bộ migration; `npm run db:seed` nạp dữ liệu demo (13 khu vực theo tỉnh cũ, 7 loại, 37 địa điểm; có thể chạy lại). Bảng `TINH_THANH` cố ý giữ 13 tỉnh ĐBSCL trước sắp xếp 1/7/2025 làm khu vực du lịch: du khách vẫn quen gọi theo tỉnh cũ, và AI ước tính đường đi theo đơn vị nhỏ này chính xác hơn 5 tỉnh mới. `TT_MO_TA` ghi rõ mỗi khu vực nay thuộc tỉnh/thành nào.

Mỗi migration nằm trong `database/migrations/NNN-ten-migration.js` và export `{ id, description, up(connection) }`. Runner `scripts/migrate-db.js` tạo bảng `SCHEMA_MIGRATIONS`, bỏ qua migration đã chạy và ghi version sau khi hoàn tất; migration phải idempotent vì MySQL tự commit DDL. Server **không** tự chạy migration lúc khởi động. Sau khi `git pull` có thay đổi schema, chạy:

```powershell
npm run db:migrate:status   # xem migration đã chạy/còn chờ
npm run db:migrate:dry-run  # liệt kê mà không thay đổi DB
npm run db:migrate          # áp dụng migration còn thiếu
```

Migration `002_unique_names` thêm `UQ_DD_TT_TEN (TT_MA, DD_TEN)` và `UQ_LT_ND_TEN (ND_MA, LT_TEN)` để database cũng chặn trùng tên khi hai request đến đồng thời. Migration dừng và in danh sách nếu còn dữ liệu trùng; kiểm tra chỉ đọc trước bằng `node scripts/checks/find-duplicate-records.js` (thêm `--json` khi cần máy đọc). Script không tự đổi tên, gộp hoặc xóa bản ghi; Admin xử lý thủ công rồi chạy lại migration.

Migration `003_optimistic_concurrency` thêm `NGUOI_DUNG.ND_PHIEN_BAN`, `DIA_DIEM.DD_PHIEN_BAN`, `LICH_TRINH.LT_PHIEN_BAN` và `YEU_CAU_HT.YCHT_PHIEN_BAN` (mặc định `1`). Đây là nền cho `If-Match`/`ETag`; xem mục Kiểm soát đồng thời lạc quan. Bật `REQUIRE_IF_MATCH=true` sau khi toàn bộ client đã gửi phiên bản.

Migration `004_idempotency_keys` thêm bảng `IDEMPOTENCY_KEYS` (khóa chính `ND_MA` + `IDEMPOTENCY_KEY` + `ENDPOINT`) cho hai endpoint tạo dữ liệu; xem mục Idempotency-Key khi tạo dữ liệu.

Migration `005_destination_new_address` thêm cột `DIA_DIEM.DD_DIA_CHI_MOI` (VARCHAR 254, NULL): địa chỉ theo đơn vị hành chính từ 1/7/2025 (bỏ cấp huyện), đặt cạnh `DD_DIA_CHI` (giữ nguyên là địa chỉ cũ). Migration tự điền địa chỉ mới cho 37 địa điểm seed nếu còn trống, không ghi đè địa chỉ Admin đã nhập. API địa điểm và chi tiết lịch trình trả thêm `DD_DIA_CHI_MOI`; Admin gửi `diaChiMoi` khi tạo/sửa (không bắt buộc, `null` hoặc chuỗi rỗng để xóa). Từ khóa tìm kiếm khớp cả địa chỉ cũ và mới.

```powershell
npm test
npm run test:db:check
npm run test:integration
npm run test:integration:destinations
```

`npm test` chạy unit/smoke tests và không cần MySQL; các test cần DB thật được skip có chủ đích. Trước khi chạy integration, copy `backend/.env.test.local.example` thành `backend/.env.test.local`, trỏ tới MySQL local và database có hậu tố `_test` (mặc định `dulich_t50_test`), rồi chạy `npm run db:init:test`. `npm run test:db:check` kiểm tra file env, chặn database không phải `_test`, kiểm tra kết nối/schema và in hướng dẫn thay vì skip khi MySQL chưa chạy. `npm run test:integration` sẽ fail rõ ràng nếu môi trường chưa sẵn sàng.

Với bộ T51 dùng database cách ly riêng: khai báo `T51_MYSQL=1` và `T51_DB_*` trong `.env.test.local`, chạy `npm run db:init:t51` (hoặc `npm run db:reset:t51` để xoá và tạo lại đúng database `t51_security_test*`), sau đó `npm run test:integration:t51`. `npm run db:reset:test` reset database T50 (`dulich_t50_test`) và chỉ chấp nhận tên DB cố định trong `config/test-safety.js`. Không commit `.env`, mật khẩu, JWT secret hoặc API key.
