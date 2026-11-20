// Tài khoản chỉ dùng cho database test T50/T48 (dulich_t50_test), không dùng ở môi trường thật.
const T48_EMAIL_PREFIX = "t48-";
const T48_PASSWORD = "T48kiemthu2026";

const T48_ACCOUNTS = {
  user: { name: "Người dùng T48", email: "t48-user@example.com", password: T48_PASSWORD, role: "USER", status: "HOAT_DONG" },
  admin: { name: "Quản trị T48", email: "t48-admin@example.com", password: T48_PASSWORD, role: "ADMIN", status: "HOAT_DONG" },
  locked: { name: "Tài khoản khóa T48", email: "t48-locked@example.com", password: T48_PASSWORD, role: "USER", status: "DA_KHOA" },
};

module.exports = { T48_ACCOUNTS, T48_EMAIL_PREFIX, T48_PASSWORD };
