# Frontend setup và tích hợp API

React + Vite; dùng React Router, Axios, Ant Design và dnd-kit theo tài liệu Thiết kế.

## Chạy local (T25)

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

API base URL mặc định: `http://localhost:3000/api`; đổi bằng `VITE_API_BASE_URL`. Không đặt Gemini/API key, JWT secret hay thông tin database trong biến `VITE_*`. Xem [README_BE.md](../backend/README_BE.md) để biết endpoint và contract API đầy đủ.

## Layout và route (T26)

- User/public: thanh điều hướng trên cùng, menu thu gọn trên mobile; route `/`, `/destinations`, `/itineraries/new`, `/itineraries`, `/support`, `/account`, `/login`, `/register`.
- Admin: sidebar trái ở `/admin`, `/admin/destinations`, `/admin/destination-types`, `/admin/users`, `/admin/support`; chuyển thành drawer trên mobile.
- Route user yêu cầu session; route admin yêu cầu role `ADMIN`. Các trang nghiệp vụ hiện là placeholder để task sau triển khai.
- Component dùng chung: `FormField` (Ant Design Form validation), `ConfirmAction` (modal xác nhận), `LoadingState`, `EmptyState`, `ErrorState`, `FormErrorState`.

## API client (T27)

`src/lib/api.js` tạo Axios instance theo `VITE_API_BASE_URL`, timeout 15 giây và tự gắn Bearer token. Response dạng `{ success, data }` được unwrap; lỗi chuẩn hóa thành `ApiError` gồm `status`, `code`, `message`, `details`, `kind`. API `401` khi đang có phiên sẽ xóa session và báo AuthProvider; request login/register vẫn giữ nguyên phiên nếu thông tin đăng nhập sai. Có thông báo phân loại cho `403`, lỗi máy chủ, timeout và mất kết nối.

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

## Khám phá địa điểm (T31–T33)

- `/destinations`: lưới 12 card/trang (ảnh, tên, tỉnh/thành, loại, chi phí tham khảo), chỉ hiện địa điểm đang hoạt động. Tìm theo tên/địa chỉ (tối đa 100 ký tự), lọc tỉnh/thành và loại, sắp xếp Tên A–Z / Chi phí tăng dần / Mới cập nhật qua `GET /api/destinations` (`keyword`, `provinceId`, `typeId`, `sort`, `page`, `pageSize=12`).
- Bộ lọc và trang hiện tại lưu trên URL nên đổi filter không tải lại trang, F5 hoặc quay lại vẫn giữ kết quả. CSDL trống hiện "Chưa có địa điểm du lịch", tra cứu 0 kết quả hiện "Không tìm thấy địa điểm phù hợp".
- `/destinations/:id`: ảnh 4:3 lazy-load, ảnh mặc định khi thiếu hoặc lỗi; trường thiếu hiện "Đang cập nhật"; ID sai hoặc địa điểm ngừng sử dụng hiện trang không tìm thấy; nút Quay lại về đúng danh sách/bộ lọc trước đó.

## Quản trị địa điểm và loại địa điểm (T42–T43)

- `/admin/destinations`: bảng 20 dòng/trang, tìm theo tên/địa chỉ, lọc tỉnh/loại/trạng thái (Admin thấy cả địa điểm ngừng sử dụng). Form thêm/sửa bắt buộc tên, loại, tỉnh/thành, địa chỉ, mô tả; chi phí ≥ 0; thời gian tham quan > 0; giờ HH:mm và giờ đóng sau giờ mở. Ảnh: chọn tệp JPG/PNG/WebP tối đa 2 MB (kiểm tra ngay khi chọn, có xem trước) hoặc dán đường dẫn http/https. Tệp được gửi lên `POST /api/admin/destinations/:id/image` sau khi lưu thông tin; nếu upload lỗi thì địa điểm vẫn được lưu và hiện cảnh báo để Admin chọn lại ảnh.
- Ngừng sử dụng gọi `DELETE /api/admin/destinations/:id` (không xóa vật lý); hộp thoại xác nhận nêu số lịch trình đang dùng địa điểm (`itineraryCount` từ `GET /api/destinations/:id` với token Admin). Có thể kích hoạt lại bằng PATCH `trangThai`.
- `/admin/destination-types`: bảng loại sắp theo tên, cột số địa điểm (tính cả địa điểm ngừng sử dụng). Tên bắt buộc 2–100 ký tự, không trùng (không phân biệt hoa thường); mô tả tối đa 254 ký tự. Không cho xóa loại còn địa điểm tham chiếu.
- Kiểm thử hàm xử lý bộ lọc/payload/thông báo lỗi: `npm test` (`test/destinations.test.js`).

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
