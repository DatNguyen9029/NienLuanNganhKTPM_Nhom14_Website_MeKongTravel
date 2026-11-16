# Frontend setup và tích hợp API

React + Vite; dùng React Router, Axios, Ant Design và dnd-kit theo tài liệu Thiết kế.

## Chạy local (T25)

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

API base URL mặc định: `/api`; Vite dev/preview proxy tới `http://localhost:3000`, khớp cổng mặc định của backend. Đổi backend qua `API_PROXY_TARGET` trong `.env.local` rồi khởi động lại Vite, hoặc dùng `VITE_API_BASE_URL` đầy đủ. Các luồng kiểm thử T50 có thể dùng cổng riêng `3001`. Production cần reverse proxy `/api` hoặc URL API cấu hình lúc build. Không đặt Gemini/API key, JWT secret hay thông tin database trong biến `VITE_*`. Xem [README_BE.md](../backend/README_BE.md) để biết endpoint và contract API đầy đủ.

### Xem trước ảnh điểm đến (chỉ development)

Chạy `npm.cmd run dev`, mở `/__dev/destination-images/` trên cổng Vite hiện tại
(phiên kiểm tra: `http://127.0.0.1:5187/__dev/destination-images/`). Trang riêng này
dùng nguyên thông tin của 37 điểm đến trong `backend/database/seed-data.js` và
116 ảnh hiện có, hỗ trợ card, chi tiết, gallery và thumbnail. ID có tiền tố
`preview-`, không phải ID MySQL. Trang không gọi API hoặc ghi DB, không đổi
`/destinations`, không có trong production build hay Vite preview.

## Layout và route (T26)

- User/public: thanh điều hướng trên cùng, menu thu gọn trên mobile; route `/`, `/destinations`, `/itineraries/new`, `/itineraries`, `/support`, `/support/requests`, `/account`, `/login`, `/register`.
- Admin: sidebar trái ở `/admin`, `/admin/destinations`, `/admin/destination-types`, `/admin/users`, `/admin/support`; chuyển thành drawer trên mobile.
- Các trang địa điểm là public; `/support`, `/support/requests`, `/account` và các route lịch trình yêu cầu đăng nhập. Hai trang hỗ trợ chỉ dành cho `USER`; route `/admin/*` yêu cầu role `ADMIN`.
- Component dùng chung: `FormField` (Ant Design Form validation), `ConfirmAction` (modal xác nhận), `LoadingState`, `EmptyState`, `ErrorState`, `FormErrorState`.

## API client (T27)

`src/lib/api.js` tạo Axios instance theo `VITE_API_BASE_URL`, timeout 15 giây và tự gắn Bearer token. Response dạng `{ success, data }` được unwrap; lỗi chuẩn hóa thành `ApiError` gồm `status`, `code`, `message`, `details`, `kind`. API `401` khi đang có phiên sẽ xóa session và báo AuthProvider; request login/register vẫn giữ nguyên phiên nếu thông tin đăng nhập sai. Có thông báo phân loại cho `403`, `412`/`428`/`CONFLICT_RETRY` (`kind: 'conflict'`), lỗi máy chủ, timeout và mất kết nối.

Đồng thời lạc quan: backend trả phiên bản `DD_PHIEN_BAN`, `LT_PHIEN_BAN`, `YCHT_PHIEN_BAN`, `ND_PHIEN_BAN` trong JSON body và header `ETag`. `src/lib/version.js` chuẩn hóa phiên bản và gắn `If-Match: "<version>"` cho các request ghi có kiểm soát (cập nhật/ngừng sử dụng địa điểm, cập nhật lịch trình, khóa/mở khóa tài khoản, cập nhật hồ sơ, cập nhật yêu cầu hỗ trợ). Giao diện lấy phiên bản từ JSON body chứ không đọc header vì header không đi qua lớp unwrap. Khi backend trả `412 VERSION_CONFLICT` hoặc `428 PRECONDITION_REQUIRED`, giao diện giữ form, yêu cầu tải dữ liệu mới thay vì ghi đè im lặng; xung đột `409 CONFLICT_RETRY` (ghi xen giữa đọc và ghi) cũng được coi là conflict. Trùng tên `409` (ví dụ `DESTINATION_EXISTS`) vẫn là lỗi validation. Trong giai đoạn chuyển tiếp backend chấp nhận request thiếu `If-Match`; đặt `REQUIRE_IF_MATCH=true` trong `backend/.env` để buộc mọi client gửi phiên bản.

Chống tạo lặp: `src/lib/idempotency.js` sinh `Idempotency-Key` (UUID) cho từng hành trình tạo. Gắn header khi gọi `POST /api/support` (tạo yêu cầu hỗ trợ) và `POST /api/itineraries` (lưu lịch trình AI hoặc tạo thủ công); lặp lại request với cùng khóa trả về đúng kết quả lần tạo đầu, không tạo bản ghi thứ hai. Trang gửi yêu cầu hỗ trợ và trang lưu lịch trình AI giữ một khóa ổn định cho đến khi thành công và đổi khóa sau mỗi lần gửi thành công, nên mất kết nối rồi gửi lại không tạo yêu cầu/lịch trùng.

Chạy kiểm thử adapter mock API bằng `npm test` (2xx, 4xx, 401/403, 5xx, timeout, offline).

## Đăng ký và đăng nhập (T28)

- Đăng ký qua API thật: họ tên 2–120 ký tự, email tối đa 254 và chuẩn hóa lowercase, mật khẩu 8–72 ký tự gồm chữ/số, xác nhận mật khẩu; hỗ trợ hiện/ẩn mật khẩu.
- Đăng nhập bằng email/mật khẩu; Enter gửi form. Nút submit bị khóa trong khi request đang chạy.
- Sai thông tin hiển thị hướng dẫn đăng nhập/đăng ký; tài khoản bị khóa và lỗi máy chủ/mạng có thông báo riêng. Lỗi validation backend hiển thị dưới trường tương ứng.
- Đăng ký thành công chuyển đến đăng nhập; User chuyển về trang chính, Admin chuyển vào `/admin`.

## Hồ sơ và đăng xuất (T29–T30)

- `/account` tải hồ sơ qua `GET /api/users/me`. Email, ngày đăng ký và vai trò chỉ đọc; chỉ họ tên được cập nhật (`PATCH /api/users/me`) với giới hạn 2–120 ký tự.
- Nút Cập nhật chỉ bật khi họ tên thay đổi. Hủy khôi phục giá trị đã tải và không gửi request; lỗi API/validation được hiển thị trên trang.
- Đăng xuất trong menu tài khoản User hoặc cuối sidebar Admin yêu cầu xác nhận. Khi đồng ý, client gọi `POST /api/auth/logout`, xóa access token và auth state rồi điều hướng về trang chủ; Hủy giữ phiên. Nếu máy chủ không xác nhận được, client vẫn xóa phiên cục bộ và thông báo.

## Quản lý người dùng dành cho Admin (T41)

- `/admin/users` dùng lại `AdminRoute`, `AdminLayout`, phiên đăng nhập và Axios client hiện có.
- Danh sách lấy từ `GET /api/admin/users`, hỗ trợ tìm theo họ tên/email, lọc trạng thái và phân trang server-side mặc định 20 người/trang.
- Admin có thể xem chi tiết từ dữ liệu danh sách và khóa/mở khóa qua `PATCH /api/admin/users/:id/status`; thao tác tự khóa tài khoản đang đăng nhập bị vô hiệu hóa ở giao diện và tiếp tục được Backend kiểm tra.
- Tìm kiếm họ tên/email được debounce đúng 400 ms; request cũ bị hủy và không được ghi đè kết quả mới. Trang tự điều chỉnh khi tổng số bản ghi giảm sau cập nhật.

Chạy kiểm tra T41 cùng toàn bộ Frontend bằng `npm test`, `npm run lint` và `npm run build` trong thư mục `frontend`.

## Gửi yêu cầu hỗ trợ (T44)

- Route `/support` chỉ dành cho tài khoản `USER`; khách được chuyển tới đăng nhập và quay lại trang sau khi đăng nhập thành công. `ADMIN` được chuyển về khu vực quản lý hỗ trợ.
- Form gửi đúng `tieuDe`, `noiDung` qua `POST /api/support`; không gửi mã người dùng. Tiêu đề được kiểm tra 5–200 ký tự và nội dung 10–1000 ký tự sau khi trim.
- Có thể chọn tối đa 3 tệp JPG, PNG hoặc PDF, mỗi tệp tối đa 5 MiB. Frontend kiểm tra metadata và chữ ký tệp trước khi tạo yêu cầu.
- Sau khi nhận `YCHT_MA`, tệp được upload tuần tự, mỗi request một field `file`, bằng `POST /api/support/:id/attachments` và `api.postForm()`.
- Nếu upload thành công một phần, trang giữ mã yêu cầu và phân biệt tệp thành công, thất bại, chưa xác định. Lỗi mạng/timeout/5xx không được tự động retry để tránh tạo dữ liệu trùng.
- Khi hoàn tất, trang xác nhận “Yêu cầu đã được tiếp nhận” và hiển thị trạng thái do Backend trả về (mới tạo là “Chờ xử lý”). Lỗi phát sinh khi thử lại tệp được giữ trên trang và hiển thị rõ thay vì bị bỏ qua.
- Sau khi gửi, người dùng có thể mở `/support/requests` để xem danh sách yêu cầu, trạng thái và thời điểm cập nhật.

### Theo dõi yêu cầu hỗ trợ

- `/support/requests` gọi `GET /api/support` để phân trang các yêu cầu do tài khoản hiện tại tạo; không nhận mã người dùng từ client.
- Mở chi tiết gọi `GET /api/support/:id`; Backend chỉ trả dữ liệu khi yêu cầu thuộc `sub` trong JWT, nếu không trả `404 RESOURCE_NOT_FOUND`.
- Chi tiết hiển thị nội dung đã gửi, trạng thái, lịch sử phản hồi/thay đổi trạng thái và metadata tệp. Email nội bộ và đường dẫn lưu vật lý không được trả cho người dùng.
- Tệp tải qua endpoint có JWT `GET /api/support/attachments/:attachmentId/download`; Backend kiểm tra quyền sở hữu trước khi trả nội dung.

Chạy kiểm tra T44 cùng toàn bộ Frontend trong thư mục `frontend`:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Quản lý yêu cầu hỗ trợ dành cho Admin (T45)

- `/admin/support` dùng lại `AdminRoute`, `AdminLayout`, phiên đăng nhập và Axios client hiện có; chỉ tài khoản `ADMIN` truy cập được.
- Danh sách lấy từ `GET /api/admin/support`, hỗ trợ tìm theo tiêu đề, họ tên hoặc email, lọc bốn trạng thái và phân trang server-side mặc định 20 yêu cầu/trang.
- Drawer chi tiết lấy dữ liệu từ `GET /api/admin/support/:id`, hiển thị người gửi, nội dung, metadata tệp đính kèm và lịch sử xử lý nhưng không hiển thị mật khẩu băm hoặc đường dẫn vật lý.
- Admin phản hồi và/hoặc đổi trạng thái qua `PATCH /api/admin/support/:id`. Khi chọn `TU_CHOI`, giao diện bắt buộc nhập lý do; thao tác được xác nhận trước khi gửi và làm mới lại danh sách lẫn chi tiết sau khi thành công.
- Danh sách trạng thái chỉ mở đúng các bước được phép của máy trạng thái phía Backend: `CHO_XU_LY → DANG_XU_LY | TU_CHOI`, `DANG_XU_LY → DA_XU_LY | TU_CHOI`; `DA_XU_LY`/`TU_CHOI` là kết thúc nên chỉ phản hồi nội dung, không đổi trạng thái. Chuyển sai trả `409 SUPPORT_STATUS_TRANSITION_INVALID` và không ghi lịch sử.
- Tệp được tải bằng JWT qua `GET /api/support/attachments/:attachmentId/download` với `responseType: 'blob'`; Frontend tạo URL tạm thời để tải rồi thu hồi URL, không mở đường dẫn upload hoặc dùng `express.static`.
- Trang có trạng thái loading, empty, error/retry, chặn gửi trùng, bỏ qua response cũ và tự điều chỉnh trang khi tổng kết quả thay đổi.

Chạy kiểm tra T45 cùng toàn bộ Frontend trong thư mục `frontend` bằng `npm.cmd test`, `npm.cmd run lint` và `npm.cmd run build`.

## Khám phá địa điểm (T31–T33)

- `/destinations`: lưới 12 card/trang (ảnh, tên, khu vực, loại, chi phí tham khảo), chỉ hiện địa điểm đang hoạt động. Tìm theo tên/địa chỉ (tối đa 100 ký tự), lọc khu vực và loại, sắp xếp Tên A–Z / Chi phí tăng dần / Mới cập nhật qua `GET /api/destinations` (`keyword`, `provinceId`, `typeId`, `sort`, `page`, `pageSize=12`).
- Bộ lọc và trang hiện tại lưu trên URL nên đổi filter không tải lại trang, F5 hoặc quay lại vẫn giữ kết quả. CSDL trống hiện "Chưa có địa điểm du lịch", tra cứu 0 kết quả hiện "Không tìm thấy địa điểm phù hợp".
- `/destinations/:id`: thư viện ảnh 4:3 có thể kéo/swipe, nút điều hướng và thumbnail; thiếu ảnh thì dùng ảnh mặc định. Trường thiếu hiện "Đang cập nhật"; ID sai hoặc địa điểm ngừng sử dụng hiện trang không tìm thấy; nút Quay lại về đúng danh sách/bộ lọc trước đó.

## Quản trị địa điểm và loại địa điểm (T42–T43)

- Khu vực là 13 tỉnh ĐBSCL cũ (bảng `TINH_THANH`). Ô lọc, form Admin và trang chi tiết hiện kèm tỉnh/thành sau sắp xếp 1/7/2025, ví dụ "Kiên Giang (nay thuộc An Giang)" (`formatAreaLabel` trong `destination-utils.js`).
- `/admin/destinations`: bảng 20 dòng/trang, tìm theo tên/địa chỉ, lọc tỉnh/loại/trạng thái (Admin thấy cả địa điểm ngừng sử dụng). Form thêm/sửa bắt buộc tên, loại, tỉnh/thành, địa chỉ, mô tả; chi phí ≥ 0; thời gian tham quan > 0; giờ HH:mm và giờ đóng sau giờ mở. Ảnh bìa: chọn tệp JPG/PNG/WebP tối đa 2 MB hoặc dán đường dẫn http/https. Có thể tải nhiều ảnh phụ (tối đa 10 ảnh/lượt, 2 MB/ảnh), xem trước và xóa ảnh trong thư viện. Ảnh được tải lên qua `/api/admin/destinations/:id/image` và `/api/admin/destinations/:id/images`.
- Ngừng sử dụng gọi `DELETE /api/admin/destinations/:id` (không xóa vật lý); hộp thoại xác nhận nêu số lịch trình đang dùng địa điểm (`itineraryCount` từ `GET /api/destinations/:id` với token Admin). Có thể kích hoạt lại bằng PATCH `trangThai`.
- `/admin/destination-types`: bảng loại sắp theo tên, cột số địa điểm (tính cả địa điểm ngừng sử dụng). Tên bắt buộc 2–100 ký tự, không trùng (không phân biệt hoa thường); mô tả tối đa 254 ký tự. Không cho xóa loại còn địa điểm tham chiếu.
- Kiểm thử hàm xử lý bộ lọc/payload/thông báo lỗi: `npm test` (`test/destinations.test.js`).

## AI và lịch trình (T34–T40)

- `/itineraries/new` lấy tỉnh/thành từ API, kiểm tra số tỉnh (1–3), ngày (1–7), người (1–50), ngân sách, sở thích và mô tả trước khi gọi `POST /api/ai/itineraries/suggestions`.
- Đề xuất chỉ hiển thị sau khi Backend kiểm tra cấu trúc và mã địa điểm. Timeout, giới hạn dịch vụ và phản hồi AI không hợp lệ có thông báo riêng; đề xuất không tự lưu.
- Người dùng chủ động chọn lưu; lịch trình được tạo qua `POST /api/itineraries`. `/itineraries` và `/itineraries/:id` chỉ hiển thị dữ liệu thuộc tài khoản đang đăng nhập.
- Trang chi tiết cho phép thêm/xóa ngày và điểm, đổi ngày, kéo-thả sắp thứ tự trong ngày, sửa thời gian/lý do; khi lưu gửi đầy đủ `ngayLichTrinh` theo semantics replace-all của T24.
- Mỗi ngày phải có ít nhất một địa điểm hợp lệ; giờ kết thúc phải sau giờ bắt đầu. Địa điểm đã ngừng hoạt động phải được thay bằng địa điểm đang hoạt động trước khi lưu.
- Chạy `npm test`, `npm run lint`, `npm run build` tại `frontend`. Luồng tạo đề xuất có E2E Playwright tại `e2e/t50-browser.spec.js` (mock API nội bộ): `npx playwright install chromium` rồi `npm run test:e2e:t50`.

## Đăng nhập và phiên người dùng (T23)

- Gọi `POST /api/auth/login`; dùng `data.accessToken` làm Bearer token cho API cần đăng nhập.
- Khi logout, gọi `POST /api/auth/logout` nếu cần xác nhận phía server, sau đó xóa access token và toàn bộ user/auth state phía client, rồi điều hướng về trạng thái khách.
- Logout không revoke JWT phía server. Bản sao token còn dùng được đến lúc hết hạn nếu tài khoản chưa bị khóa/xóa.
- Backend kiểm tra trạng thái và quyền hiện tại ở mỗi request: token của tài khoản bị khóa/xóa nhận `401`; token đã hạ quyền không còn vào được API Admin và nhận `403`. Khi nhận `401`, xóa phiên phía client và yêu cầu đăng nhập lại; khi nhận `403`, giữ phiên nhưng hiển thị lỗi không đủ quyền.
- Sau khi role đổi, đăng nhập lại để đồng bộ claim/token mới; quyền thực tế ở backend luôn theo dữ liệu DB hiện tại.

## Chỉnh sửa lịch trình (T24)

`PATCH /api/itineraries/:id` là cập nhật một phần metadata, nhưng các mảng có semantics thay thế:

- Gửi `tinhThanhIds`: thay toàn bộ danh sách tỉnh/thành; bỏ field để giữ nguyên.
- Gửi `ngayLichTrinh`: thay toàn bộ ngày và điểm tham quan. Frontend cần tải chi tiết, chỉnh trên full state, rồi gửi đầy đủ ngày/điểm muốn giữ. Phần bị bỏ khỏi payload sẽ bị xóa.
- Khi đổi `soNgay`, phải gửi đủ `ngayLichTrinh` mới với số ngày khớp. Mỗi ngày phải có ít nhất một điểm.
- Chỉ sửa tên/ngân sách thì không gửi các mảng, để giữ nguyên dữ liệu con.

Lịch trình AI mới luôn gửi thêm `diemXuatPhatTinhThanhId`, `diemKetThucTinhThanhId`, `gioKhoiHanh` và `gioVeMuonNhat`. Trang chi tiết hiển thị tuyến này; lịch trình cũ chưa có dữ liệu tuyến hiển thị trạng thái chưa khai báo.

Ví dụ payload đầy đủ cho lịch trình hai ngày:

```json
{
  "soNgay": 2,
  "tinhThanhIds": ["<TT_MA>"],
  "ngayLichTrinh": [
    {
      "soThuTu": 1,
      "diemThamQuan": [
        {
          "diaDiemMa": "<DD_MA>",
          "gioBatDau": "08:00",
          "gioKetThuc": "09:00",
          "lyDo": "Tham quan"
        }
      ]
    },
    {
      "soThuTu": 2,
      "diemThamQuan": [
        {
          "diaDiemMa": "<DD_MA_KHAC>",
          "gioBatDau": "09:00",
          "gioKetThuc": "10:00"
        }
      ]
    }
  ]
}
```

ID bản ghi ngày/điểm cũ không được giữ nguyên sau PATCH có `ngayLichTrinh`; backend tạo lại các bản ghi con. Dùng ID địa điểm thật còn hoạt động và gửi đủ các ngày/điểm cần giữ.

## Thông báo

Ngày giờ trả về từ API được hiển thị theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7). Chuông thông báo xuất hiện trên thanh điều hướng User và Admin. Frontend tải thông báo phân trang từ `GET /api/notifications`, cập nhật số chưa đọc định kỳ, hỗ trợ tải thêm, đánh dấu từng mục khi mở, đánh dấu tất cả đã đọc và xóa từng thông báo sau khi xác nhận. Xóa thông báo chỉ ẩn nó khỏi tài khoản hiện tại. Nội dung và liên kết điều hướng được lấy từ API; chỉ điều hướng đến đường dẫn nội bộ.
