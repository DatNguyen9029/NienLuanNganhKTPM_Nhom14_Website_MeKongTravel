import test from 'node:test'
import assert from 'node:assert/strict'
import { performLogout } from '../src/auth/logout.js'
import {
  formatProfileRole,
  formatRegistrationDate,
  hasProfileNameChanged,
} from '../src/pages/profile-utils.js'

test('họ tên chỉ được coi là thay đổi sau khi trim', () => {
  assert.equal(hasProfileNameChanged(' Nguyễn Văn A ', 'Nguyễn Văn A'), false)
  assert.equal(hasProfileNameChanged('Nguyễn Văn B', 'Nguyễn Văn A'), true)
  assert.equal(hasProfileNameChanged(undefined, 'Nguyễn Văn A'), false)
})

test('hồ sơ hiển thị vai trò và ngày đăng ký an toàn', () => {
  assert.equal(formatProfileRole('ADMIN'), 'Quản trị viên')
  assert.equal(formatProfileRole('USER'), 'Người dùng')
  assert.equal(formatRegistrationDate(null), 'Chưa có thông tin')
  assert.notEqual(formatRegistrationDate('not-a-date'), 'not-a-date')
})

test('logout xác nhận với API trước khi xóa session và điều hướng', async () => {
  const events = []

  await performLogout({
    requestLogout: async () => { events.push('request') },
    clearSession: () => { events.push('clear') },
    navigate: (...args) => { events.push(['navigate', ...args]) },
    onSuccess: () => { events.push('success') },
  })

  assert.deepEqual(events, [
    'request',
    'success',
    'clear',
    ['navigate', '/', { replace: true }],
  ])
})

test('logout vẫn xóa session cục bộ và báo lỗi nếu API không khả dụng', async () => {
  const events = []

  await performLogout({
    requestLogout: async () => { throw new Error('offline') },
    clearSession: () => { events.push('clear') },
    navigate: (...args) => { events.push(['navigate', ...args]) },
    onRequestError: (error) => { events.push(['request-error', error.message]) },
  })

  assert.deepEqual(events, [
    ['request-error', 'offline'],
    'clear',
    ['navigate', '/', { replace: true }],
  ])
})
