# Hướng dẫn frontend tích hợp API

API base URL khi chạy local: `http://localhost:3000`. [README_BE.md](./README_BE.md) và code validator là nguồn chuẩn cho endpoint, schema request/response và quy tắc validation.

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
