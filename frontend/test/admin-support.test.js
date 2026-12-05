import test from 'node:test'
import assert from 'node:assert/strict'
import {
  adminSupportQueryReducer,
  buildAdminSupportParams,
  buildAdminSupportUpdatePayload,
  classifyAdminSupportRequest,
  createAdminSupportMutationLock,
  createAdminSupportRequestTracker,
  downloadAdminSupportAttachment,
  draftAdminSupportReply,
  fetchAdminSupportDetail,
  fetchAdminSupportList,
  getAdminSupportDownloadError,
  getAllowedSupportTransitions,
  getLastAdminSupportPage,
  initialAdminSupportQuery,
  normalizeAdminSupportList,
  updateAdminSupportRequest,
} from '../src/pages/admin-support-utils.js'

const listRequest = {
  YCHT_MA: 'support-1',
  YCHT_TIEU_DE: 'Không thể đăng nhập',
  YCHT_TRANG_THAI: 'CHO_XU_LY',
  YCHT_NGAY_TAO: '2026-11-01T01:00:00.000Z',
  YCHT_NGAY_CAP_NHAT: null,
  YCHT_PHIEN_BAN: 3,
  YCHT_NOI_DUNG: 'Không được xuất hiện trong danh sách',
  sender: {
    ND_MA: 'user-1',
    ND_HO_TEN: 'Nguyễn Văn A',
    ND_EMAIL: 'user@example.com',
    ND_MAT_KHAU_HASH: 'khong-duoc-giu',
  },
}

const detailRequest = {
  ...listRequest,
  YCHT_NOI_DUNG: 'Tôi không thể đăng nhập vào tài khoản.',
  attachments: [{
    TEP_MA: 'attachment-1',
    TEP_TEN: 'document.pdf',
    TEP_LOAI_MIME: 'application/pdf',
    TEP_DUNG_LUONG: 1024,
    TEP_NGAY_TAI_LEN: '2026-11-01T01:05:00.000Z',
    YCHT_MA: 'support-1',
    TEP_DUONG_DAN: 'duong-dan-bi-mat.pdf',
  }],
  history: [{
    LSHT_MA: 'history-1',
    LSHT_LOAI_THAO_TAC: 'CAP_NHAT_TRANG_THAI',
    LSHT_TRANG_THAI_CU: 'CHO_XU_LY',
    LSHT_TRANG_THAI_MOI: 'DANG_XU_LY',
    LSHT_NOI_DUNG: 'Đang kiểm tra',
    LSHT_NGAY_TAO: '2026-11-01T02:00:00.000Z',
    admin: {
      ND_MA: 'admin-1',
      ND_HO_TEN: 'Quản trị viên',
      ND_EMAIL: 'admin@example.com',
      ND_MAT_KHAU_HASH: 'khong-duoc-giu',
    },
  }],
}

test('T45 tạo query danh sách mặc định 20 dòng và giới hạn tối đa 100', () => {
  assert.deepEqual(buildAdminSupportParams(initialAdminSupportQuery), {
    page: 1,
    pageSize: 20,
  })
  assert.deepEqual(buildAdminSupportParams({
    search: ' user@example.com ',
    status: 'DANG_XU_LY',
    page: 3,
    pageSize: 500,
  }), {
    search: 'user@example.com',
    status: 'DANG_XU_LY',
    page: 3,
    pageSize: 100,
  })
})

test('T45 đưa phân trang về trang 1 khi tìm kiếm, lọc hoặc đổi pageSize', () => {
  const current = { search: '', status: '', page: 4, pageSize: 20 }
  assert.deepEqual(
    adminSupportQueryReducer(current, { type: 'search', value: 'dang nhap' }),
    { search: 'dang nhap', status: '', page: 1, pageSize: 20 },
  )
  assert.deepEqual(
    adminSupportQueryReducer(current, { type: 'status', value: 'TU_CHOI' }),
    { search: '', status: 'TU_CHOI', page: 1, pageSize: 20 },
  )
  assert.deepEqual(
    adminSupportQueryReducer(current, { type: 'pagination', page: 3, pageSize: 50 }),
    { search: '', status: '', page: 1, pageSize: 50 },
  )
})

test('T45 gọi GET danh sách đúng endpoint, query và hỗ trợ danh sách rỗng', async () => {
  let received
  const client = {
    async get(url, config) {
      received = { url, config }
      return {
        data: {
          supportRequests: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        },
      }
    },
  }
  const signal = new AbortController().signal
  const result = await fetchAdminSupportList(client, {
    search: 'user@example.com', status: 'CHO_XU_LY', page: 1, pageSize: 20,
  }, { signal })
  assert.equal(received.url, '/admin/support')
  assert.deepEqual(received.config.params, {
    search: 'user@example.com', status: 'CHO_XU_LY', page: 1, pageSize: 20,
  })
  assert.equal(received.config.signal, signal)
  assert.deepEqual(result.supportRequests, [])
  assert.equal(result.pagination.totalPages, 0)
})

test('T45 danh sách chỉ giữ field an toàn và loại nội dung, password hash', () => {
  const result = normalizeAdminSupportList({
    supportRequests: [listRequest],
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  })
  const request = result.supportRequests[0]
  assert.equal(request.sender.ND_EMAIL, 'user@example.com')
  assert.equal(request.YCHT_PHIEN_BAN, 3)
  assert.equal(Object.hasOwn(request, 'YCHT_NOI_DUNG'), false)
  assert.equal(Object.hasOwn(request.sender, 'ND_MAT_KHAU_HASH'), false)
})

test('T45 gọi GET chi tiết đúng ID và loại đường dẫn file, password hash', async () => {
  let received
  const client = {
    async get(url, config) {
      received = { url, config }
      return { data: { supportRequest: detailRequest } }
    },
  }
  const result = await fetchAdminSupportDetail(client, 'support/1')
  assert.equal(received.url, '/admin/support/support%2F1')
  assert.equal(result.YCHT_NOI_DUNG, detailRequest.YCHT_NOI_DUNG)
  assert.equal(result.attachments.length, 1)
  assert.equal(result.history.length, 1)
  assert.equal(Object.hasOwn(result.attachments[0], 'TEP_DUONG_DAN'), false)
  assert.equal(Object.hasOwn(result.history[0].admin, 'ND_MAT_KHAU_HASH'), false)
})

test('T45 request tracker không cho response cũ ghi đè dữ liệu mới', () => {
  const tracker = createAdminSupportRequestTracker()
  const oldRequest = tracker.next()
  const newRequest = tracker.next()
  assert.equal(tracker.isLatest(oldRequest), false)
  assert.equal(tracker.isLatest(newRequest), true)
  tracker.invalidate()
  assert.equal(tracker.isLatest(newRequest), false)
})

test('T45 xác định trang hợp lệ cuối khi tổng bản ghi giảm', () => {
  assert.equal(getLastAdminSupportPage(41, 20), 3)
  assert.equal(getLastAdminSupportPage(20, 20), 1)
  assert.equal(getLastAdminSupportPage(0, 20), 1)
})

test('T45 tạo body chỉ phản hồi và không gửi trạng thái hiện tại', () => {
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY',
    nextStatus: '',
    content: ' Cần bổ sung thêm thông tin. ',
  }), {
    noiDung: 'Cần bổ sung thêm thông tin.',
  })
})

test('T45 tạo body chỉ đổi trạng thái hoặc vừa đổi trạng thái vừa phản hồi', () => {
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'CHO_XU_LY', nextStatus: 'DANG_XU_LY', content: '',
  }), {
    trangThai: 'DANG_XU_LY',
  })
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: 'DA_XU_LY', content: ' Đã xử lý ',
  }), {
    trangThai: 'DA_XU_LY',
    noiDung: 'Đã xử lý',
  })
})

test('T45 chặn từ chối thiếu lý do, submit rỗng và trạng thái không đổi', () => {
  assert.throws(() => buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: 'TU_CHOI', content: '  ',
  }), /phải có lý do/)
  assert.throws(() => buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: '', content: '',
  }), /chọn trạng thái mới/)
  assert.throws(() => buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: 'DANG_XU_LY', content: '',
  }), /chọn trạng thái mới/)
})

test('T45 máy trạng thái cho phép đúng các chuyển trạng thái hợp lệ', () => {
  assert.deepEqual(getAllowedSupportTransitions('CHO_XU_LY'), ['DANG_XU_LY', 'TU_CHOI'])
  assert.deepEqual(getAllowedSupportTransitions('DANG_XU_LY'), ['DA_XU_LY', 'TU_CHOI'])
  assert.deepEqual(getAllowedSupportTransitions('DA_XU_LY'), [])
  assert.deepEqual(getAllowedSupportTransitions('TU_CHOI'), [])

  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'CHO_XU_LY', nextStatus: 'DANG_XU_LY', content: '',
  }), { trangThai: 'DANG_XU_LY' })
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: 'DA_XU_LY', content: '',
  }), { trangThai: 'DA_XU_LY' })
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'CHO_XU_LY', nextStatus: 'TU_CHOI', content: 'Không thuộc phạm vi',
  }), { trangThai: 'TU_CHOI', noiDung: 'Không thuộc phạm vi' })
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'DANG_XU_LY', nextStatus: 'TU_CHOI', content: 'Không thuộc phạm vi',
  }), { trangThai: 'TU_CHOI', noiDung: 'Không thuộc phạm vi' })
  // Giữ nguyên trạng thái: chỉ gửi nội dung phản hồi, không gửi trangThai.
  assert.deepEqual(buildAdminSupportUpdatePayload({
    currentStatus: 'DA_XU_LY', nextStatus: '', content: 'Đã xử lý',
  }), { noiDung: 'Đã xử lý' })
})

test('T45 máy trạng thái chặn chuyển trạng thái không hợp lệ từ mọi bước', () => {
  const cases = [
    ['CHO_XU_LY', 'DA_XU_LY'],
    ['DA_XU_LY', 'DANG_XU_LY'],
    ['DA_XU_LY', 'CHO_XU_LY'],
    ['TU_CHOI', 'DANG_XU_LY'],
    ['TU_CHOI', 'CHO_XU_LY'],
    ['DANG_XU_LY', 'CHO_XU_LY'],
  ]
  for (const [currentStatus, nextStatus] of cases) {
    assert.throws(
      () => buildAdminSupportUpdatePayload({ currentStatus, nextStatus, content: 'nội dung bất kỳ đủ dài' }),
      (error) => error.field === 'trangThai' && error.message.length > 0,
      `không được phép ${currentStatus} -> ${nextStatus}`,
    )
  }
})

test('T45 PATCH đúng endpoint, không gửi Admin ID và chuẩn hóa response', async () => {
  let received
  const client = {
    async patch(url, body, config) {
      received = { url, body, config }
      return {
        data: {
          supportRequest: { ...listRequest, YCHT_TRANG_THAI: 'DANG_XU_LY' },
          historyEntry: detailRequest.history[0],
        },
      }
    },
  }
  const result = await updateAdminSupportRequest(client, 'support/1', {
    currentStatus: 'CHO_XU_LY',
    nextStatus: 'DANG_XU_LY',
    content: ' Đang kiểm tra ',
    version: 3,
    adminId: 'khong-duoc-gui',
  })
  assert.deepEqual(received, {
    url: '/admin/support/support%2F1',
    body: { trangThai: 'DANG_XU_LY', noiDung: 'Đang kiểm tra' },
    config: { headers: { 'If-Match': '"3"' } },
  })
  assert.equal(result.supportRequest.YCHT_TRANG_THAI, 'DANG_XU_LY')
  assert.equal(result.historyEntry.LSHT_MA, 'history-1')
})

test('T45 gọi AI phân loại và soạn phản hồi đúng endpoint, timeout và dữ liệu chuẩn hóa', async () => {
  const calls = []
  const client = {
    async post(url, body, config) {
      calls.push({ url, body, config })
      if (url === '/ai/classify') return { data: { category: 'du_lich' } }
      if (url === '/ai/draft-reply') return { data: { reply: '  Cảm ơn bạn đã liên hệ.  ' } }
      throw new Error(`unexpected endpoint ${url}`)
    },
  }
  const classified = await classifyAdminSupportRequest(client, {
    tieuDe: ' Hỏi tour ',
    noiDung: ' Tôi muốn đi Cần Thơ ',
  })
  assert.deepEqual(classified, { category: 'DU_LICH', label: 'Du lịch' })

  const reply = await draftAdminSupportReply(client, {
    tieuDe: ' Hỏi tour ',
    noiDung: ' Tôi muốn đi Cần Thơ ',
  })
  assert.equal(reply, 'Cảm ơn bạn đã liên hệ.')

  assert.deepEqual(calls.map((call) => call.url), ['/ai/classify', '/ai/draft-reply'])
  assert.deepEqual(calls[0].body, { tieuDe: 'Hỏi tour', noiDung: 'Tôi muốn đi Cần Thơ' })
  assert.deepEqual(calls[0].config, { timeout: 45000 })
})

test('T45 chặn gọi AI khi thiếu dữ liệu hoặc response rỗng', async () => {
  const unexpectedClient = {
    async post() {
      throw new Error('không được gọi AI khi thiếu dữ liệu')
    },
  }
  await assert.rejects(
    () => classifyAdminSupportRequest(unexpectedClient, { tieuDe: ' ', noiDung: 'Nội dung' }),
    /tiêu đề và nội dung/,
  )
  await assert.rejects(
    () => draftAdminSupportReply(unexpectedClient, { tieuDe: 'Tiêu đề', noiDung: ' ' }),
    /tiêu đề và nội dung/,
  )

  const emptyClient = { async post() { return { data: {} } } }
  await assert.rejects(
    () => classifyAdminSupportRequest(emptyClient, { tieuDe: 'Tiêu đề', noiDung: 'Nội dung' }),
    /nhóm phân loại/,
  )
  await assert.rejects(
    () => draftAdminSupportReply(emptyClient, { tieuDe: 'Tiêu đề', noiDung: 'Nội dung' }),
    /nội dung gợi ý/,
  )
})

test('T45 giữ nguyên lỗi 400, 401, 403, 404 và 500 để giao diện xử lý đúng contract', async () => {
  for (const status of [400, 401, 403, 404, 500]) {
    const expectedError = Object.assign(new Error(`HTTP ${status}`), { status })
    const client = {
      async patch() {
        throw expectedError
      },
    }
    await assert.rejects(
      updateAdminSupportRequest(client, 'support-1', {
        currentStatus: 'CHO_XU_LY',
        nextStatus: 'DANG_XU_LY',
        content: '',
      }),
      (error) => error === expectedError,
    )
  }
})

test('T45 mutation lock ngăn PATCH trùng', () => {
  const lock = createAdminSupportMutationLock()
  assert.equal(lock.acquire(), true)
  assert.equal(lock.acquire(), false)
  assert.equal(lock.isLocked(), true)
  lock.release()
  assert.equal(lock.acquire(), true)
})

test('T45 download dùng attachment ID, responseType blob, tên metadata và revoke URL sau click', async () => {
  const blob = new Blob(['pdf-content'], { type: 'application/pdf' })
  let received
  let clicked = false
  let removed = false
  let appended = false
  let revoked = false
  let scheduledCallback
  const anchor = {
    style: {},
    href: '',
    download: '',
    click() { clicked = true },
    remove() { removed = true },
  }
  const client = {
    async get(url, config) {
      received = { url, config }
      return { data: blob }
    },
  }
  const documentRef = {
    createElement: () => anchor,
    body: { appendChild: () => { appended = true } },
  }
  const urlApi = {
    createObjectURL(receivedBlob) {
      assert.equal(receivedBlob, blob)
      return 'blob:test-url'
    },
    revokeObjectURL(url) {
      assert.equal(url, 'blob:test-url')
      revoked = true
    },
  }
  const result = await downloadAdminSupportAttachment(client, {
    TEP_MA: 'attachment/1',
    TEP_TEN: 'document.pdf',
    TEP_LOAI_MIME: 'application/pdf',
  }, {
    documentRef,
    urlApi,
    schedule: (callback) => { scheduledCallback = callback },
  })
  assert.deepEqual(received, {
    url: '/support/attachments/attachment%2F1/download',
    config: { responseType: 'blob' },
  })
  assert.equal(anchor.download, 'document.pdf')
  assert.equal(appended, true)
  assert.equal(clicked, true)
  assert.equal(removed, true)
  assert.equal(revoked, false)
  scheduledCallback()
  assert.equal(revoked, true)
  assert.equal(result.fileName, 'document.pdf')
})

test('T45 đọc lỗi JSON được trả dưới dạng Blob khi download thất bại', async () => {
  const payload = {
    error: { code: 'ATTACHMENT_FORBIDDEN', message: 'Không có quyền tải tệp' },
  }
  const feedback = await getAdminSupportDownloadError({
    status: 403,
    code: 'API_ERROR',
    message: 'Lỗi tải tệp',
    cause: {
      response: {
        data: new Blob([JSON.stringify(payload)], { type: 'application/json' }),
      },
    },
  })
  assert.deepEqual(feedback, {
    status: 403,
    code: 'ATTACHMENT_FORBIDDEN',
    message: 'Không có quyền tải tệp',
  })
})

test('T45 lỗi mạng khi download không tạo URL hoặc click nhầm file', async () => {
  const networkError = Object.assign(new Error('Không thể kết nối máy chủ.'), {
    status: null,
    code: 'NETWORK_ERROR',
  })
  let createdObjectUrl = false
  let appended = false
  const client = {
    async get() {
      throw networkError
    },
  }
  await assert.rejects(
    downloadAdminSupportAttachment(client, {
      TEP_MA: 'attachment-network-error',
      TEP_TEN: 'khong-duoc-tai.pdf',
      TEP_LOAI_MIME: 'application/pdf',
    }, {
      documentRef: {
        createElement() {
          throw new Error('Không được tạo anchor khi request thất bại')
        },
        body: { appendChild() { appended = true } },
      },
      urlApi: {
        createObjectURL() {
          createdObjectUrl = true
          return 'blob:unexpected'
        },
      },
    }),
    (error) => error === networkError,
  )
  const feedback = await getAdminSupportDownloadError(networkError)
  assert.deepEqual(feedback, {
    status: null,
    code: 'NETWORK_ERROR',
    message: 'Không thể kết nối máy chủ.',
  })
  assert.equal(createdObjectUrl, false)
  assert.equal(appended, false)
})

test('T45 response chi tiết cũ về muộn không ghi đè response mới', async () => {
  const tracker = createAdminSupportRequestTracker()
  let resolveOld
  let resolveNew
  const oldResponse = new Promise((resolve) => { resolveOld = resolve })
  const newResponse = new Promise((resolve) => { resolveNew = resolve })
  let rendered = null

  const apply = async (promise) => {
    const requestId = tracker.next()
    const value = await promise
    if (tracker.isLatest(requestId)) rendered = value
  }
  const oldTask = apply(oldResponse)
  const newTask = apply(newResponse)
  resolveNew('support-B')
  await newTask
  resolveOld('support-A')
  await oldTask
  assert.equal(rendered, 'support-B')
})

test('T45 lỗi danh sách 500 có thể retry bằng request mới thành công', async () => {
  let attempts = 0
  const client = {
    async get() {
      attempts += 1
      if (attempts === 1) throw Object.assign(new Error('Lỗi máy chủ'), { status: 500 })
      return {
        data: {
          supportRequests: [listRequest],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      }
    },
  }
  await assert.rejects(
    fetchAdminSupportList(client, initialAdminSupportQuery),
    (error) => error.status === 500,
  )
  const result = await fetchAdminSupportList(client, initialAdminSupportQuery)
  assert.equal(attempts, 2)
  assert.equal(result.supportRequests[0].YCHT_MA, 'support-1')
})
