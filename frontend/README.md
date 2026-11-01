# Mekong Travel Frontend

React + Vite frontend. UI dùng React Router, Axios, Ant Design và dnd-kit theo tài liệu Thiết kế.

## Chạy local

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

Vite hiển thị URL local trong terminal. Build production bằng `npm run build`; chạy kiểm tra code bằng `npm run lint`.

`VITE_API_BASE_URL` trỏ đến API backend, mặc định `http://localhost:3000/api`. Chỉ cấu hình giá trị public phía client; không đặt Gemini/API key, JWT secret hay thông tin database trong biến `VITE_*`.

Layout và route nền tảng đã có cho khu vực public/user/admin. Các trang nghiệp vụ hiện là placeholder để những task sau bổ sung chức năng. Hướng dẫn route, JWT/logout và hợp đồng PATCH lịch trình nằm trong [README_FE.md](./README_FE.md).
