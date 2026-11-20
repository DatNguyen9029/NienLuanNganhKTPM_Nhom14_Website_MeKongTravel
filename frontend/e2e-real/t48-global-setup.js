import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend')

// Tạo lại tài khoản T48 (đang hoạt động + bị khóa) và xóa tài khoản đăng ký từ lần chạy trước.
export default function globalSetup() {
  execFileSync(process.execPath, ['--env-file=.env.test.local', 'scripts/t48/prepare-t48-fixture.js'], {
    cwd: backendDirectory,
    stdio: 'inherit',
  })
}
