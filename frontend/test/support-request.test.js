import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_SUPPORT_ATTACHMENT_SIZE,
  classifyAttachmentError,
  createSubmissionLock,
  createSupportRequest,
  detectAttachmentKind,
  getSupportStatusLabel,
  getSupportRoleRedirect,
  isUncertainRequestError,
  retryFailedAttachments,
  submitSupportRequest,
  uploadAttachmentsSequentially,
  validateAttachmentMetadata,
  validateAttachmentSelection,
  validateSupportFields,
} from '../src/pages/support-request-utils.js'

const signatures = {
  jpg: [0xff, 0xd8, 0xff, 0xe0, 0x00],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00],
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37],
}

const makeFile = (name, type, bytes = signatures.png) => {
  const file = new Blob([new Uint8Array(bytes)], { type })
  Object.defineProperty(file, 'name', { value: name })
  Object.defineProperty(file, 'lastModified', { value: 1 })
  return file
}

const createdRequest = {
  YCHT_MA: 'support-1',
  YCHT_TIEU_DE: 'Không thể đăng nhập',
  YCHT_NOI_DUNG: 'Tôi không thể đăng nhập vào tài khoản.',
  YCHT_TRANG_THAI: 'CHO_XU_LY',
}

test('T44 hiển thị trạng thái tiếp nhận theo trạng thái do Backend trả về', () => {
  assert.equal(getSupportStatusLabel('CHO_XU_LY'), 'Chờ xử lý')
  assert.equal(getSupportStatusLabel('dang_xu_ly'), 'Đang xử lý')
  assert.equal(getSupportStatusLabel('unknown'), 'Không xác định')
})

test('T44 validate tiêu đề 5-200 và nội dung 10-1000 ký tự sau khi trim', () => {
  assert.equal(validateSupportFields({ tieuDe: ' 12345 ', noiDung: ' 1234567890 ' }).isValid, true)
  assert.equal(validateSupportFields({
    tieuDe: 'x'.repeat(200),
    noiDung: 'x'.repeat(1000),
  }).isValid, true)

  const tooShort = validateSupportFields({ tieuDe: ' 1234 ', noiDung: ' 123456789 ' })
  assert.match(tooShort.errors.tieuDe, /ít nhất 5/)
  assert.match(tooShort.errors.noiDung, /ít nhất 10/)

  const tooLong = validateSupportFields({
    tieuDe: 'x'.repeat(201),
    noiDung: 'x'.repeat(1001),
  })
  assert.match(tooLong.errors.tieuDe, /200/)
  assert.match(tooLong.errors.noiDung, /1000/)
})

test('T44 từ chối dữ liệu chỉ có khoảng trắng', () => {
  const result = validateSupportFields({ tieuDe: '   ', noiDung: '\n\t ' })
  assert.equal(result.isValid, false)
  assert.match(result.errors.tieuDe, /bắt buộc/)
  assert.match(result.errors.noiDung, /bắt buộc/)
})

test('T44 nhận diện đúng magic bytes JPG, PNG, PDF và từ chối dữ liệu giả', () => {
  assert.equal(detectAttachmentKind(new Uint8Array(signatures.jpg)), 'jpg')
  assert.equal(detectAttachmentKind(new Uint8Array(signatures.png)), 'png')
  assert.equal(detectAttachmentKind(new Uint8Array(signatures.pdf)), 'pdf')
  assert.equal(detectAttachmentKind(new Uint8Array([1, 2, 3, 4])), null)
})

test('T44 kiểm tra phần mở rộng, MIME và giới hạn 5 MiB', () => {
  assert.equal(validateAttachmentMetadata({
    name: 'photo.jpg', type: 'image/jpeg', size: MAX_SUPPORT_ATTACHMENT_SIZE,
  }), null)
  assert.match(validateAttachmentMetadata({
    name: 'photo.jpg', type: 'image/jpeg', size: MAX_SUPPORT_ATTACHMENT_SIZE + 1,
  }), /5 MiB/)
  assert.match(validateAttachmentMetadata({ name: 'script.exe', type: '', size: 100 }), /JPG, PNG hoặc PDF/)
  assert.match(validateAttachmentMetadata({ name: 'photo.png', type: 'application/pdf', size: 100 }), /không khớp/)
})

test('T44 chấp nhận 0-3 tệp hợp lệ và từ chối hơn 3 tệp', async () => {
  const files = [
    makeFile('photo.jpg', 'image/jpeg', signatures.jpg),
    makeFile('image.png', 'image/png', signatures.png),
    makeFile('document.pdf', 'application/pdf', signatures.pdf),
  ]
  assert.equal((await validateAttachmentSelection([])).isValid, true)
  assert.equal((await validateAttachmentSelection(files.slice(0, 1))).isValid, true)
  assert.equal((await validateAttachmentSelection(files.slice(0, 2))).isValid, true)
  assert.equal((await validateAttachmentSelection(files)).isValid, true)
  assert.equal((await validateAttachmentSelection([...files, files[0]])).isValid, false)
})

test('T44 từ chối file có phần mở rộng hợp lệ nhưng magic bytes sai', async () => {
  const result = await validateAttachmentSelection([
    makeFile('fake.pdf', 'application/pdf', [1, 2, 3, 4, 5, 6]),
  ])
  assert.equal(result.isValid, false)
  assert.match(result.error, /Nội dung tệp không đúng định dạng/)
})

test('T44 phân quyền route: USER được dùng, ADMIN về trang quản lý hỗ trợ', () => {
  assert.equal(getSupportRoleRedirect('USER'), null)
  assert.equal(getSupportRoleRedirect('user'), null)
  assert.equal(getSupportRoleRedirect('ADMIN'), '/admin/support')
  assert.equal(getSupportRoleRedirect(null), '/')
})

test('T44 T09 chỉ gửi tiêu đề, nội dung đã trim và lấy YCHT_MA từ response', async () => {
  let request
  const client = {
    async post(url, body) {
      request = { url, body }
      return { data: { supportRequest: createdRequest } }
    },
  }
  const result = await createSupportRequest(client, {
    tieuDe: ' Không thể đăng nhập ',
    noiDung: ' Tôi không thể đăng nhập vào tài khoản. ',
    ND_MA: 'khong-duoc-gui',
  })

  assert.deepEqual(request, {
    url: '/support',
    body: {
      tieuDe: 'Không thể đăng nhập',
      noiDung: 'Tôi không thể đăng nhập vào tài khoản.',
    },
  })
  assert.equal(result.YCHT_MA, 'support-1')
})

test('T44 coi response tạo yêu cầu thiếu YCHT_MA là kết quả chưa xác định', async () => {
  const client = {
    async post() {
      return { data: { supportRequest: {} } }
    },
  }
  await assert.rejects(
    createSupportRequest(client, {
      tieuDe: 'Không thể đăng nhập',
      noiDung: 'Tôi không thể đăng nhập vào tài khoản.',
    }),
    (error) => error.code === 'INVALID_SUPPORT_RESPONSE'
      && isUncertainRequestError(error),
  )
})

test('T44 gửi yêu cầu không tệp chỉ gọi T09 đúng một lần', async () => {
  let createCalls = 0
  const client = {
    async post() {
      createCalls += 1
      return { data: { supportRequest: createdRequest } }
    },
  }
  const result = await submitSupportRequest(client, {
    tieuDe: 'Không thể đăng nhập',
    noiDung: 'Tôi không thể đăng nhập vào tài khoản.',
  })
  assert.equal(createCalls, 1)
  assert.deepEqual(result.attachmentResults, [])
})

test('T44 upload nhiều file tuần tự, mỗi request dùng một field file', async () => {
  const files = [
    makeFile('one.png', 'image/png'),
    makeFile('two.png', 'image/png'),
    makeFile('three.png', 'image/png'),
  ]
  let activeRequests = 0
  let maximumActiveRequests = 0
  const calls = []
  const client = {
    async postForm(url, formData) {
      activeRequests += 1
      maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests)
      calls.push({ url, entries: [...formData.keys()] })
      await Promise.resolve()
      activeRequests -= 1
      return { data: { attachment: { TEP_MA: `file-${calls.length}` } } }
    },
  }

  const results = await uploadAttachmentsSequentially(client, 'support/1', files)
  assert.equal(maximumActiveRequests, 1)
  assert.equal(results.every((result) => result.outcome === 'success'), true)
  assert.deepEqual(calls.map((call) => call.url), [
    '/support/support%2F1/attachments',
    '/support/support%2F1/attachments',
    '/support/support%2F1/attachments',
  ])
  assert.deepEqual(calls.map((call) => call.entries), [['file'], ['file'], ['file']])
})

test('T44 giữ kết quả thành công, thất bại và chưa xác định khi upload một phần', async () => {
  const files = [
    makeFile('one.png', 'image/png'),
    makeFile('two.png', 'image/png'),
    makeFile('three.png', 'image/png'),
  ]
  let call = 0
  const client = {
    async postForm() {
      call += 1
      if (call === 1) return { data: { attachment: { TEP_MA: 'file-1' } } }
      if (call === 2) throw { status: 400, code: 'ATTACHMENT_UPLOAD_INVALID' }
      throw { kind: 'network', code: 'NETWORK_ERROR' }
    },
  }
  const results = await uploadAttachmentsSequentially(client, 'support-1', files)
  assert.deepEqual(results.map((result) => result.outcome), ['success', 'failed', 'uncertain'])
  assert.equal(results[1].canRetry, true)
  assert.equal(results[2].canRetry, false)
})

test('T44 retry file an toàn không tạo lại yêu cầu T09 và không upload lại file thành công', async () => {
  const successfulFile = makeFile('done.png', 'image/png')
  const failedFile = makeFile('retry.png', 'image/png')
  let createCalls = 0
  let uploadCalls = 0
  const client = {
    async post() {
      createCalls += 1
      return { data: { supportRequest: createdRequest } }
    },
    async postForm() {
      uploadCalls += 1
      return { data: { attachment: { TEP_MA: 'retried-file' } } }
    },
  }
  const results = await retryFailedAttachments(client, 'support-1', [
    { file: successfulFile, outcome: 'success', canRetry: false },
    { file: failedFile, outcome: 'failed', canRetry: true },
  ])

  assert.equal(createCalls, 0)
  assert.equal(uploadCalls, 1)
  assert.deepEqual(results.map((result) => result.outcome), ['success', 'success'])
})

test('T44 không retry lỗi mạng, timeout, 500 hoặc kết quả chưa chắc chắn', () => {
  assert.equal(isUncertainRequestError({ kind: 'network' }), true)
  assert.equal(isUncertainRequestError({ kind: 'timeout' }), true)
  assert.equal(isUncertainRequestError({ status: 500 }), true)
  assert.deepEqual(classifyAttachmentError({ status: 500 }), {
    outcome: 'uncertain', canRetry: false,
  })
})

test('T44 diễn giải an toàn lỗi Backend 400, 401, 403, 404, 409, 413 và 500', () => {
  const definiteStatuses = [400, 401, 403, 404, 409, 413]
  for (const status of definiteStatuses) {
    assert.equal(classifyAttachmentError({ status }).outcome, 'failed')
  }
  assert.equal(classifyAttachmentError({ status: 500 }).outcome, 'uncertain')
  assert.equal(classifyAttachmentError({
    status: 400, code: 'ATTACHMENT_UPLOAD_INVALID',
  }).canRetry, true)
  assert.equal(classifyAttachmentError({
    status: 413, code: 'ATTACHMENT_TOO_LARGE',
  }).canRetry, false)
})

test('T44 khóa đồng bộ ngăn submit trùng', () => {
  const lock = createSubmissionLock()
  assert.equal(lock.acquire(), true)
  assert.equal(lock.acquire(), false)
  assert.equal(lock.isLocked(), true)
  lock.release()
  assert.equal(lock.acquire(), true)
})
