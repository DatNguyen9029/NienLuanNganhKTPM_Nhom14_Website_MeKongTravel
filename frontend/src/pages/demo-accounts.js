const env = import.meta.env || {}

// Tài khoản demo khớp với seed trong backend/scripts/seed-demo-users.js và
// cấu hình mặc định của docker-compose.yml. Khi build Docker, có thể đổi mật khẩu
// bằng DEMO_USER_PASSWORD / DEMO_ADMIN_PASSWORD; Compose tự ánh xạ sang VITE_*.
export const DEMO_ACCOUNTS = Object.freeze([
  Object.freeze({
    vaiTro: 'USER',
    nhan: 'Khách hàng',
    email: 'demo.user@example.com',
    matKhau: env.VITE_DEMO_USER_PASSWORD || 'DemoUser123',
  }),
  Object.freeze({
    vaiTro: 'ADMIN',
    nhan: 'Quản trị viên',
    email: 'demo.admin@example.com',
    matKhau: env.VITE_DEMO_ADMIN_PASSWORD || 'DemoAdmin123',
  }),
])

export const DEFAULT_DEMO_ACCOUNT = DEMO_ACCOUNTS[0]

export function getDemoAccount(vaiTro) {
  const normalized = String(vaiTro || '').toUpperCase()
  return DEMO_ACCOUNTS.find((account) => account.vaiTro === normalized) ?? null
}

export function fillDemoAccount(form, vaiTro) {
  const account = getDemoAccount(vaiTro)
  if (!account) return null

  form.setFieldsValue({ email: account.email, matKhau: account.matKhau })
  form.setFields([
    { name: 'email', errors: [] },
    { name: 'matKhau', errors: [] },
  ])
  return account
}
