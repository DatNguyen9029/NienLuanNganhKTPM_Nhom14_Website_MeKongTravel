import test from 'node:test'
import assert from 'node:assert/strict'
import { applyApiFieldErrors, getLoginErrorMessage, getRegisterErrorMessage } from '../src/pages/auth-form-utils.js'
import { validateName, validatePassword } from '../src/pages/auth-validation.js'

test('đăng ký xác thực họ tên theo giới hạn đã thống nhất với backend', async () => {
  await assert.rejects(validateName(null, ' A '), /2 đến 120/)
  await validateName(null, ' Nguyễn Văn A ')
  await assert.rejects(validateName(null, `A${'a'.repeat(120)}`), /2 đến 120/)
})

test('đăng ký yêu cầu mật khẩu 8-72 ký tự gồm chữ và số', async () => {
  await validatePassword(null, 'Password123')
  await assert.rejects(validatePassword(null, 'Pass12'), /8 đến 72/)
  await assert.rejects(validatePassword(null, 'PasswordOnly'), /chữ cái và một chữ số/)
  await assert.rejects(validatePassword(null, '12345678'), /chữ cái và một chữ số/)
  await assert.rejects(validatePassword(null, `Pass1234${'a'.repeat(65)}`), /8 đến 72/)
})

test('frontend diễn giải lỗi tài khoản khóa, thông tin sai và email đã tồn tại', () => {
  assert.match(
    getLoginErrorMessage({ code: 'AUTH_ACCOUNT_LOCKED' }),
    /đã bị khóa/,
  )
  assert.match(
    getLoginErrorMessage({ code: 'AUTH_INVALID_CREDENTIALS' }),
    /đăng ký/,
  )
  assert.match(
    getRegisterErrorMessage({ code: 'ACCOUNT_EXISTS' }),
    /đã được đăng ký/,
  )
  assert.match(
    getLoginErrorMessage({ kind: 'server' }),
    /Máy chủ/,
  )
})

test('lỗi validation từ API được ánh xạ về field trong form', () => {
  let receivedFields
  applyApiFieldErrors(
    { setFields: (fields) => { receivedFields = fields } },
    [
      { field: 'email', message: 'Email không hợp lệ' },
      { field: 'xacNhanMatKhau', message: 'Không khớp' },
      { message: 'Thiếu field' },
    ],
  )

  assert.deepEqual(receivedFields, [
    { name: ['email'], errors: ['Email không hợp lệ'] },
    { name: ['xacNhanMatKhau'], errors: ['Không khớp'] },
  ])
})
