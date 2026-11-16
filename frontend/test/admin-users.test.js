import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_USERS_SEARCH_DEBOUNCE_MS,
  adminUsersQueryReducer,
  buildAdminUsersParams,
  createLatestRequestTracker,
  createMutationLock,
  fetchAdminUsers,
  getAdminUserMutationErrorFeedback,
  getLastAvailablePage,
  initialAdminUsersQuery,
  isCurrentAdmin,
  normalizeAdminUsersPayload,
  updateAdminUserStatus,
} from '../src/pages/admin-users-utils.js'

test('T41 dùng debounce tìm kiếm đúng 400 ms theo kế hoạch', () => {
  assert.equal(ADMIN_USERS_SEARCH_DEBOUNCE_MS, 400)
})

const apiUser = {
  ND_MA: 'user-1',
  ND_HO_TEN: 'Nguyễn Văn A',
  ND_EMAIL: 'user@example.com',
  ND_VAI_TRO: 'USER',
  ND_TRANG_THAI: 'HOAT_DONG',
  ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  ND_NGAY_CAP_NHAT: null,
  ND_MAT_KHAU_HASH: 'khong-duoc-luu-o-frontend',
}

test('T41 tạo query GET danh sách đúng contract và mặc định 20 người mỗi trang', () => {
  assert.deepEqual(buildAdminUsersParams(initialAdminUsersQuery), {
    page: 1,
    pageSize: 20,
  })
  assert.deepEqual(buildAdminUsersParams({
    search: '  Nguyen  ',
    status: 'DA_KHOA',
    page: 3,
    pageSize: 50,
  }), {
    search: 'Nguyen',
    status: 'DA_KHOA',
    page: 3,
    pageSize: 50,
  })
})

test('T41 không gửi trạng thái sai và không để pageSize vượt giới hạn Backend', () => {
  assert.deepEqual(buildAdminUsersParams({
    search: '',
    status: 'KHONG_HOP_LE',
    page: 0,
    pageSize: 500,
  }), {
    page: 1,
    pageSize: 100,
  })
})

test('T41 đưa phân trang về trang 1 khi tìm kiếm, lọc hoặc đổi pageSize', () => {
  const current = { search: '', status: '', page: 4, pageSize: 20 }
  const searched = adminUsersQueryReducer(current, { type: 'search', value: 'user@example.com' })
  const filtered = adminUsersQueryReducer(current, { type: 'status', value: 'HOAT_DONG' })
  const resized = adminUsersQueryReducer(current, { type: 'pagination', page: 2, pageSize: 50 })

  assert.equal(searched.page, 1)
  assert.equal(searched.search, 'user@example.com')
  assert.equal(filtered.page, 1)
  assert.equal(filtered.status, 'HOAT_DONG')
  assert.equal(resized.page, 1)
  assert.equal(resized.pageSize, 50)
})

test('T41 gọi GET đúng endpoint, query và giữ danh sách rỗng là kết quả hợp lệ', async () => {
  let received
  const client = {
    async get(url, config) {
      received = { url, config }
      return {
        data: {
          users: [],
          pagination: { page: 2, pageSize: 20, total: 0, totalPages: 0 },
        },
      }
    },
  }

  const result = await fetchAdminUsers(client, {
    search: 'missing',
    status: 'DA_KHOA',
    page: 2,
    pageSize: 20,
  })

  assert.equal(received.url, '/admin/users')
  assert.deepEqual(received.config.params, {
    search: 'missing',
    status: 'DA_KHOA',
    page: 2,
    pageSize: 20,
  })
  assert.deepEqual(result.users, [])
  assert.equal(result.pagination.total, 0)
})

test('T41 chỉ giữ các trường người dùng an toàn từ response Backend', () => {
  const result = normalizeAdminUsersPayload({
    users: [apiUser],
    pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
  })

  assert.equal(result.users[0].ND_EMAIL, 'user@example.com')
  assert.equal(Object.hasOwn(result.users[0], 'ND_MAT_KHAU_HASH'), false)
  assert.deepEqual(Object.keys(result.users[0]), [
    'ND_MA',
    'ND_HO_TEN',
    'ND_EMAIL',
    'ND_VAI_TRO',
    'ND_TRANG_THAI',
    'ND_NGAY_TAO',
    'ND_NGAY_CAP_NHAT',
    'ND_PHIEN_BAN',
  ])
})

test('T41 gọi PATCH khóa và mở khóa đúng contract', async () => {
  const calls = []
  const client = {
    async patch(url, body, config) {
      calls.push({ url, body, config })
      return {
        data: {
          user: { ...apiUser, ND_TRANG_THAI: body.trangThai },
        },
      }
    },
  }

  const locked = await updateAdminUserStatus(client, 'user/1', 'DA_KHOA', { version: 4 })
  const unlocked = await updateAdminUserStatus(client, 'user/1', 'HOAT_DONG', { version: 5 })

  assert.deepEqual(calls, [
    {
      url: '/admin/users/user%2F1/status',
      body: { trangThai: 'DA_KHOA' },
      config: { headers: { 'If-Match': '"4"' } },
    },
    {
      url: '/admin/users/user%2F1/status',
      body: { trangThai: 'HOAT_DONG' },
      config: { headers: { 'If-Match': '"5"' } },
    },
  ])
  assert.equal(locked.ND_TRANG_THAI, 'DA_KHOA')
  assert.equal(unlocked.ND_TRANG_THAI, 'HOAT_DONG')
  assert.equal(Object.hasOwn(locked, 'ND_MAT_KHAU_HASH'), false)
})

test('T41 chuẩn hóa ID khi kiểm tra Admin tự khóa', () => {
  assert.equal(isCurrentAdmin(15, '15'), true)
  assert.equal(isCurrentAdmin('admin-1', 'user-1'), false)
  assert.equal(isCurrentAdmin(null, null), false)
})

test('T41 chỉ chấp nhận response của request mới nhất', () => {
  const tracker = createLatestRequestTracker()
  const oldRequest = tracker.next()
  const newRequest = tracker.next()

  assert.equal(tracker.isLatest(oldRequest), false)
  assert.equal(tracker.isLatest(newRequest), true)
})

test('T41 khóa thao tác theo ID để không gửi PATCH trùng', () => {
  const lock = createMutationLock()

  assert.equal(lock.acquire('user-1'), true)
  assert.equal(lock.acquire('user-1'), false)
  assert.equal(lock.has('user-1'), true)
  lock.release('user-1')
  assert.equal(lock.acquire('user-1'), true)
})

test('T41 xác định trang hợp lệ cuối cùng khi tổng số bản ghi giảm', () => {
  assert.equal(getLastAvailablePage(41, 20), 3)
  assert.equal(getLastAvailablePage(20, 20), 1)
  assert.equal(getLastAvailablePage(0, 20), 1)
})

test('T41 diễn giải lỗi cập nhật trạng thái theo ApiError hiện có', () => {
  assert.deepEqual(
    getAdminUserMutationErrorFeedback({ status: 400, code: 'ADMIN_SELF_LOCK_FORBIDDEN' }),
    {
      message: 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.',
      shouldReload: false,
    },
  )
  assert.deepEqual(
    getAdminUserMutationErrorFeedback({ status: 404, code: 'RESOURCE_NOT_FOUND' }),
    {
      message: 'Tài khoản không còn tồn tại. Danh sách sẽ được làm mới.',
      shouldReload: true,
    },
  )
  assert.deepEqual(
    getAdminUserMutationErrorFeedback({ status: 401, message: 'Phiên hết hạn' }),
    { message: null, shouldReload: false },
  )
  assert.deepEqual(
    getAdminUserMutationErrorFeedback({ status: 412, code: 'VERSION_CONFLICT' }),
    {
      message: 'Thông tin tài khoản vừa được người khác cập nhật. Danh sách sẽ được làm mới.',
      shouldReload: true,
    },
  )
  assert.equal(
    getAdminUserMutationErrorFeedback({ status: 403, message: 'Không đủ quyền' }).message,
    'Không đủ quyền',
  )
  assert.equal(
    getAdminUserMutationErrorFeedback({ status: 500, message: 'Lỗi máy chủ' }).message,
    'Lỗi máy chủ',
  )
  assert.equal(
    getAdminUserMutationErrorFeedback({ code: 'NETWORK_ERROR', message: 'Mất kết nối' }).message,
    'Mất kết nối',
  )
})
