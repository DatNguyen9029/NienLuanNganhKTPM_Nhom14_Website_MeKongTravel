import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_DEMO_ACCOUNT,
  DEMO_ACCOUNTS,
  fillDemoAccount,
  getDemoAccount,
} from '../src/pages/demo-accounts.js'

test('tài khoản demo mặc định khớp seed và README', () => {
  assert.deepEqual(DEMO_ACCOUNTS.map((account) => account.vaiTro), ['USER', 'ADMIN'])
  assert.equal(DEFAULT_DEMO_ACCOUNT.email, 'demo.user@example.com')
  assert.equal(DEFAULT_DEMO_ACCOUNT.matKhau, 'DemoUser123')
  assert.equal(getDemoAccount('ADMIN').email, 'demo.admin@example.com')
  assert.equal(getDemoAccount('admin').matKhau, 'DemoAdmin123')
})

test('fillDemoAccount điền email, mật khẩu và xóa lỗi cũ', () => {
  const calls = []
  const form = {
    setFieldsValue: (values) => calls.push(['values', values]),
    setFields: (fields) => calls.push(['fields', fields]),
  }

  const account = fillDemoAccount(form, 'ADMIN')

  assert.equal(account.vaiTro, 'ADMIN')
  assert.deepEqual(calls[0], ['values', {
    email: 'demo.admin@example.com',
    matKhau: 'DemoAdmin123',
  }])
  assert.deepEqual(calls[1], ['fields', [
    { name: 'email', errors: [] },
    { name: 'matKhau', errors: [] },
  ]])
})

test('fillDemoAccount bỏ qua vai trò không tồn tại', () => {
  const form = {
    setFieldsValue: () => assert.fail('không được ghi giá trị'),
    setFields: () => assert.fail('không được xóa lỗi'),
  }

  assert.equal(fillDemoAccount(form, 'GUEST'), null)
  assert.equal(getDemoAccount(null), null)
})
