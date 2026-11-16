import test from 'node:test'
import assert from 'node:assert/strict'
import api from '../src/lib/api.js'
import { createDestination, hideDestination, updateDestination } from '../src/lib/destination-api.js'
import { updateItinerary } from '../src/lib/itinerary-api.js'
import { normalizeApiError } from '../src/lib/api-error.js'
import {
  formatVersionTag,
  getVersionConflictMessage,
  isVersionConflict,
  normalizeVersion,
  withIfMatch,
} from '../src/lib/version.js'

test('P2 chuẩn hóa phiên bản số nguyên và bỏ qua giá trị không hợp lệ', () => {
  assert.equal(normalizeVersion(3), 3)
  assert.equal(normalizeVersion('7'), 7)
  assert.equal(normalizeVersion(0), 0)
  assert.equal(normalizeVersion(''), null)
  assert.equal(normalizeVersion(null), null)
  assert.equal(normalizeVersion('W/"3"'), null)
  assert.equal(normalizeVersion(1.5), null)
  assert.equal(normalizeVersion(-1), null)
})

test('P2 tạo ETag và header If-Match đúng định dạng HTTP', () => {
  assert.equal(formatVersionTag(4), '"4"')
  assert.equal(formatVersionTag(null), null)
  assert.deepEqual(withIfMatch(4), { headers: { 'If-Match': '"4"' } })
  assert.deepEqual(
    withIfMatch('2', { headers: { 'X-Test': '1' }, timeout: 100 }),
    { headers: { 'X-Test': '1', 'If-Match': '"2"' }, timeout: 100 },
  )
  assert.deepEqual(withIfMatch(undefined), {})
})

test('P2 nhận diện xung đột phiên bản nhưng không nhầm lỗi trùng dữ liệu', () => {
  assert.equal(isVersionConflict({ status: 412 }), true)
  assert.equal(isVersionConflict({ status: 428 }), true)
  assert.equal(isVersionConflict({ code: 'CONFLICT_RETRY' }), true)
  assert.equal(isVersionConflict({ status: 409, code: 'DESTINATION_EXISTS' }), false)
  assert.equal(isVersionConflict(null), false)
})

test('P2 phân loại 412/428/CONFLICT_RETRY thành kind conflict', () => {
  const stale = normalizeApiError({
    response: {
      status: 412,
      data: { success: false, error: { code: 'VERSION_CONFLICT', message: 'Dữ liệu đã thay đổi' } },
    },
  })
  assert.equal(stale.kind, 'conflict')
  assert.equal(stale.status, 412)

  const required = normalizeApiError({
    response: {
      status: 428,
      data: { success: false, error: { code: 'PRECONDITION_REQUIRED', message: 'Thiếu If-Match' } },
    },
  })
  assert.equal(required.kind, 'conflict')

  const retry = normalizeApiError({
    response: {
      status: 409,
      data: { success: false, error: { code: 'CONFLICT_RETRY', message: 'Thử lại' } },
    },
  })
  assert.equal(retry.kind, 'conflict')

  const duplicate = normalizeApiError({
    response: {
      status: 409,
      data: { success: false, error: { code: 'DESTINATION_EXISTS', message: 'Tên đã tồn tại' } },
    },
  })
  assert.equal(duplicate.kind, 'validation')
})

test('P2 thông báo 428 hướng dẫn tải lại thay vì ghi đè', () => {
  assert.match(
    getVersionConflictMessage({ status: 428 }),
    /tải lại trang/,
  )
  assert.equal(
    getVersionConflictMessage({ status: 412, message: 'Bản ghi đã được cập nhật' }),
    'Bản ghi đã được cập nhật',
  )
})

test('P2 API địa điểm gửi If-Match khi cập nhật và ngừng sử dụng', async (t) => {
  const originalPatch = api.patch
  const originalDelete = api.delete
  const originalPost = api.post
  const calls = []
  api.patch = async (url, body, config) => {
    calls.push({ method: 'PATCH', url, body, config })
    return { data: { destination: { DD_MA: 'dd-1', ...body } } }
  }
  api.delete = async (url, config) => {
    calls.push({ method: 'DELETE', url, config })
    return { data: { destination: { DD_MA: 'dd-1', DD_TRANG_THAI: 'NGUNG_SU_DUNG' } } }
  }
  api.post = async (url, body, config) => {
    calls.push({ method: 'POST', url, body, config })
    return { data: { destination: { DD_MA: 'dd-new', ...body } } }
  }
  t.after(() => {
    api.patch = originalPatch
    api.delete = originalDelete
    api.post = originalPost
  })

  await updateDestination('dd/1', { ten: 'Mới' }, { version: 5 })
  await hideDestination('dd-1', { version: 6 })
  await createDestination({ ten: 'Mới' })

  assert.equal(calls[0].url, '/admin/destinations/dd%2F1')
  assert.equal(calls[0].config.headers['If-Match'], '"5"')
  assert.equal(calls[1].url, '/admin/destinations/dd-1')
  assert.equal(calls[1].config.headers['If-Match'], '"6"')
  assert.equal(calls[2].config, undefined)
})

test('P2 API lịch trình gửi If-Match khi cập nhật', async (t) => {
  const originalPatch = api.patch
  let received
  api.patch = async (url, body, config) => {
    received = { url, body, config }
    return { data: { LT_MA: 'lt-1' } }
  }
  t.after(() => {
    api.patch = originalPatch
  })

  await updateItinerary('lt/1', { ten: 'Lịch trình' }, { version: '9' })

  assert.equal(received.url, '/itineraries/lt%2F1')
  assert.equal(received.config.headers['If-Match'], '"9"')
})
