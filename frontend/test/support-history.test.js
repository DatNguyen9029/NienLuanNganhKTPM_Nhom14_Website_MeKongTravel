import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchUserSupportDetail,
  fetchUserSupportList,
  getSupportHistoryActionLabel,
  getSupportHistoryStatusLabel,
  normalizeUserSupportList,
} from '../src/pages/support-history-utils.js'

const request = {
  YCHT_MA: 'support-1',
  YCHT_TIEU_DE: 'Không thể đăng nhập',
  YCHT_TRANG_THAI: 'DANG_XU_LY',
  YCHT_NGAY_TAO: '2026-11-01T01:00:00.000Z',
  YCHT_NGAY_CAP_NHAT: null,
  YCHT_PHIEN_BAN: 6,
  YCHT_NOI_DUNG: 'Không được hiển thị trong danh sách',
  sender: { ND_EMAIL: 'not-needed@example.com' },
}

const detail = {
  ...request,
  YCHT_NOI_DUNG: 'Tôi không thể đăng nhập vào tài khoản.',
  attachments: [{
    TEP_MA: 'attachment-1',
    TEP_TEN: 'document.pdf',
    TEP_LOAI_MIME: 'application/pdf',
    TEP_DUNG_LUONG: 1024,
    TEP_NGAY_TAI_LEN: '2026-11-01T01:05:00.000Z',
    TEP_DUONG_DAN: 'private-storage-path',
  }],
  history: [{
    LSHT_MA: 'history-1',
    LSHT_LOAI_THAO_TAC: 'PHAN_HOI',
    LSHT_TRANG_THAI_CU: null,
    LSHT_TRANG_THAI_MOI: null,
    LSHT_NOI_DUNG: 'Đang kiểm tra',
    LSHT_NGAY_TAO: '2026-11-01T02:00:00.000Z',
    admin: {
      ND_HO_TEN: 'Quản trị viên',
      ND_EMAIL: 'admin@example.com',
      ND_MAT_KHAU_HASH: 'must-not-leak',
    },
  }],
}

test('Support history list normalizes safe fields and omits request content', () => {
  const result = normalizeUserSupportList({
    supportRequests: [request],
    pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
  })

  assert.equal(result.supportRequests[0].YCHT_MA, 'support-1')
  assert.equal(result.supportRequests[0].YCHT_PHIEN_BAN, 6)
  assert.equal(Object.hasOwn(result.supportRequests[0], 'YCHT_NOI_DUNG'), false)
  assert.equal(Object.hasOwn(result.supportRequests[0], 'sender'), false)
  assert.deepEqual(result.pagination, { page: 1, pageSize: 10, total: 1, totalPages: 1 })
})

test('Support history list bounds pagination and forwards AbortSignal', async () => {
  let received
  const client = {
    async get(url, config) {
      received = { url, config }
      return {
        data: {
          supportRequests: [],
          pagination: { page: 3, pageSize: 100, total: 0, totalPages: 0 },
        },
      }
    },
  }
  const signal = new AbortController().signal
  await fetchUserSupportList(client, { page: 3, pageSize: 500 }, { signal })

  assert.equal(received.url, '/support')
  assert.deepEqual(received.config.params, { page: 3, pageSize: 100 })
  assert.equal(received.config.signal, signal)
})

test('Support history detail encodes IDs and retains only public metadata', async () => {
  let received
  const client = {
    async get(url, config) {
      received = { url, config }
      return { data: { supportRequest: detail } }
    },
  }
  const signal = new AbortController().signal
  const result = await fetchUserSupportDetail(client, 'support/1', { signal })

  assert.deepEqual(received, { url: '/support/support%2F1', config: { signal } })
  assert.equal(result.YCHT_NOI_DUNG, detail.YCHT_NOI_DUNG)
  assert.equal(result.YCHT_PHIEN_BAN, 6)
  assert.equal(Object.hasOwn(result.attachments[0], 'TEP_DUONG_DAN'), false)
  assert.deepEqual(result.history[0].admin, { ND_HO_TEN: 'Quản trị viên' })
  assert.equal(Object.hasOwn(result.history[0].admin, 'ND_EMAIL'), false)
  assert.equal(Object.hasOwn(result.history[0].admin, 'ND_MAT_KHAU_HASH'), false)
})

test('Support history rejects malformed list and detail responses', async () => {
  assert.throws(() => normalizeUserSupportList({ supportRequests: [] }), /không hợp lệ/)
  await assert.rejects(
    fetchUserSupportDetail({ get: async () => ({ data: { supportRequest: { ...detail, history: null } } }) }, 'support-1'),
    /không hợp lệ/,
  )
})

test('Support history formats known statuses and response actions', () => {
  assert.equal(getSupportHistoryStatusLabel('cho_xu_ly'), 'Chờ xử lý')
  assert.equal(getSupportHistoryStatusLabel('DANG_XU_LY'), 'Đang xử lý')
  assert.equal(getSupportHistoryStatusLabel('unknown'), 'Không xác định')
  assert.equal(getSupportHistoryActionLabel('PHAN_HOI'), 'Phản hồi từ đội ngũ hỗ trợ')
  assert.equal(getSupportHistoryActionLabel('CAP_NHAT_TRANG_THAI'), 'Cập nhật trạng thái')
})
