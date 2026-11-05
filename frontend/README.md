# Mekong Travel Frontend

React + Vite frontend. UI dùng React Router, Axios, Ant Design và dnd-kit theo tài liệu Thiết kế.

## Chạy local

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

Vite hiển thị URL local trong terminal. Build production bằng `npm run build`; chạy kiểm tra code bằng `npm run lint`.

`VITE_API_BASE_URL` mặc định `/api`. Vite dev/preview proxy `/api` tới `http://localhost:3000`, khớp cổng mặc định của backend; đổi backend bằng `API_PROXY_TARGET` trong `.env.local` rồi khởi động lại Vite. Có thể đặt `VITE_API_BASE_URL` thành URL API đầy đủ để kết nối trực tiếp. Luồng kiểm thử T50 có thể dùng cổng riêng `3001`. Khi triển khai bản build, web server cần reverse proxy `/api` hoặc cấu hình URL API lúc build. Chỉ cấu hình giá trị public phía client; không đặt Gemini/API key, JWT secret hay thông tin database trong biến `VITE_*`.

Layout và route nền tảng đã có cho khu vực public/user/admin; đăng ký và đăng nhập đã nối API backend. Các trang nghiệp vụ còn lại hiện là placeholder cho task sau. Xem [README_FE.md](./README_FE.md) để biết API client, auth và hợp đồng PATCH lịch trình.
