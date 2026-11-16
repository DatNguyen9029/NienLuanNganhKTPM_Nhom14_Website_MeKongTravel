import test from 'node:test'
import assert from 'node:assert/strict'
import api from '../src/lib/api.js'
import { createSupportRequest } from '../src/pages/support-request-utils.js'
import { createItinerary } from '../src/lib/itinerary-api.js'
import {
  createIdempotencyKey,
  normalizeIdempotencyKey,
  withIdempotencyKey,
} from '../src/lib/idempotency.js'

const createdRequest = {
  YCHT_MA: 'support-1',
  YCHT_TRANG_THAI: 'CHO_XU_LY',
}

test('P4 tạo khóa idempotency đúng định dạng và không trùng nhau', () => {
  const first = createIdempotencyKey()
  const second = createIdempotencyKey()
  assert.match(first, /^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/)
  assert.match(second, /^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/)
  assert.notEqual(first, second)
})

test('P4 chuẩn hóa khóa idempotency, bỏ qua giá trị sai', () => {
  assert.equal(normalizeIdempotencyKey('key-Hop.Le:1_abc'), 'key-Hop.Le:1_abc')
  assert.equal(normalizeIdempotencyKey(' ngắn '), null)
  assert.equal(normalizeIdempotencyKey('có khoảng trắng'), null)
  assert.equal(normalizeIdempotencyKey(null), null)
})

test('P4 withIdempotencyKey gắn header đúng định dạng', () => {
  assert.deepEqual(withIdempotencyKey('key-Hop.Le:1_abc'), {
    headers: { 'Idempotency-Key': 'key-Hop.Le:1_abc' },
  })
  assert.deepEqual(
    withIdempotencyKey('key-Hop.Le:1_abc', { headers: { 'X-Test': '1' } }),
    { headers: { 'X-Test': '1', 'Idempotency-Key': 'key-Hop.Le:1_abc' } },
  )
  assert.deepEqual(withIdempotencyKey(null), {})
})

test('P4 tạo yêu cầu hỗ trợ gửi Idempotency-Key khi được cung cấp', async () => {
  let received
  const client = {
    async post(url, body, config) {
      received = { url, body, config }
      return { data: { supportRequest: createdRequest } }
    },
  }
  await createSupportRequest(client, {
    tieuDe: 'Không thể đăng nhập',
    noiDung: 'Tôi không thể đăng nhập vào tài khoản.',
  }, { idempotencyKey: 'key-Hop.Le:1_abc' })

  assert.equal(received.url, '/support')
  assert.equal(received.config.headers['Idempotency-Key'], 'key-Hop.Le:1_abc')
})

test('P4 tạo yêu cầu hỗ trợ không gửi header khi không có khóa', async () => {
  let received
  const client = {
    async post(url, body, config) {
      received = { url, body, config }
      return { data: { supportRequest: createdRequest } }
    },
  }
  await createSupportRequest(client, {
    tieuDe: 'Không thể đăng nhập',
    noiDung: 'Tôi không thể đăng nhập vào tài khoản.',
  })

  assert.equal(received.config.headers, undefined)
})

test('P4 tạo lịch trình gửi Idempotency-Key khi được cung cấp', async (t) => {
  const originalPost = api.post
  let received
  api.post = async (url, body, config) => {
    received = { url, body, config }
    return { data: { LT_MA: 'lt-1' } }
  }
  t.after(() => {
    api.post = originalPost
  })

  await createItinerary(
    { ten: 'Lịch trình', soNgay: 1, tinhThanhIds: ['tt-1'], ngayLichTrinh: [] },
    { idempotencyKey: 'key-Hop.Le:1_abc' },
  )

  assert.equal(received.url, '/itineraries')
  assert.equal(received.config.headers['Idempotency-Key'], 'key-Hop.Le:1_abc')

  await createItinerary({ ten: 'Lịch trình', soNgay: 1, tinhThanhIds: ['tt-1'], ngayLichTrinh: [] })
  assert.equal(received.config.headers, undefined)
})
