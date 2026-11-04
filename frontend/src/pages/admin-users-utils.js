export const DEFAULT_ADMIN_USERS_PAGE_SIZE = 20
export const MAX_ADMIN_USERS_PAGE_SIZE = 100
export const ADMIN_USER_STATUSES = ['HOAT_DONG', 'DA_KHOA']
export const ADMIN_USERS_SEARCH_DEBOUNCE_MS = 400

export const initialAdminUsersQuery = Object.freeze({
  search: '',
  status: '',
  page: 1,
  pageSize: DEFAULT_ADMIN_USERS_PAGE_SIZE,
})

const safeUserFields = [
  'ND_MA',
  'ND_HO_TEN',
  'ND_EMAIL',
  'ND_VAI_TRO',
  'ND_TRANG_THAI',
  'ND_NGAY_TAO',
  'ND_NGAY_CAP_NHAT',
]

const toPositiveInteger = (value, fallback) => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : fallback
}

export const normalizeUserId = (value) => value == null ? '' : String(value)

export const isCurrentAdmin = (currentUserId, targetUserId) => (
  normalizeUserId(currentUserId) !== ''
  && normalizeUserId(currentUserId) === normalizeUserId(targetUserId)
)

export function adminUsersQueryReducer(state, action) {
  switch (action.type) {
    case 'search': {
      const search = String(action.value ?? '').trim().slice(0, 254)
      if (search === state.search && state.page === 1) return state
      return { ...state, search, page: 1 }
    }
    case 'status': {
      const status = ADMIN_USER_STATUSES.includes(action.value) ? action.value : ''
      if (status === state.status && state.page === 1) return state
      return { ...state, status, page: 1 }
    }
    case 'pagination': {
      const pageSize = Math.min(
        toPositiveInteger(action.pageSize, state.pageSize),
        MAX_ADMIN_USERS_PAGE_SIZE,
      )
      const page = pageSize === state.pageSize
        ? toPositiveInteger(action.page, state.page)
        : 1
      if (page === state.page && pageSize === state.pageSize) return state
      return { ...state, page, pageSize }
    }
    case 'ensure-page': {
      const page = toPositiveInteger(action.page, 1)
      return page === state.page ? state : { ...state, page }
    }
    default:
      return state
  }
}

export function buildAdminUsersParams(query) {
  const params = {
    page: toPositiveInteger(query.page, 1),
    pageSize: Math.min(
      toPositiveInteger(query.pageSize, DEFAULT_ADMIN_USERS_PAGE_SIZE),
      MAX_ADMIN_USERS_PAGE_SIZE,
    ),
  }
  const search = String(query.search ?? '').trim().slice(0, 254)
  if (search) params.search = search
  if (ADMIN_USER_STATUSES.includes(query.status)) params.status = query.status
  return params
}

export function toSafeAdminUser(user) {
  if (!user || user.ND_MA == null) {
    throw new Error('Máy chủ trả về dữ liệu người dùng không hợp lệ.')
  }

  return Object.fromEntries(safeUserFields.map((field) => [field, user[field] ?? null]))
}

export function normalizeAdminUsersPayload(payload) {
  if (!payload || !Array.isArray(payload.users) || !payload.pagination) {
    throw new Error('Máy chủ trả về danh sách người dùng không hợp lệ.')
  }

  const total = Math.max(0, Number(payload.pagination.total) || 0)
  const pageSize = Math.min(
    toPositiveInteger(payload.pagination.pageSize, DEFAULT_ADMIN_USERS_PAGE_SIZE),
    MAX_ADMIN_USERS_PAGE_SIZE,
  )
  const page = toPositiveInteger(payload.pagination.page, 1)

  return {
    users: payload.users.map(toSafeAdminUser),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0
        ? 0
        : toPositiveInteger(payload.pagination.totalPages, Math.ceil(total / pageSize)),
    },
  }
}

export function getLastAvailablePage(total, pageSize) {
  const safeTotal = Math.max(0, Number(total) || 0)
  const safePageSize = toPositiveInteger(pageSize, DEFAULT_ADMIN_USERS_PAGE_SIZE)
  return Math.max(1, Math.ceil(safeTotal / safePageSize))
}

export function createLatestRequestTracker() {
  let latestRequestId = 0
  return {
    next() {
      latestRequestId += 1
      return latestRequestId
    },
    isLatest(requestId) {
      return requestId === latestRequestId
    },
  }
}

export function createMutationLock() {
  const activeKeys = new Set()
  return {
    acquire(key) {
      const normalizedKey = normalizeUserId(key)
      if (!normalizedKey || activeKeys.has(normalizedKey)) return false
      activeKeys.add(normalizedKey)
      return true
    },
    release(key) {
      activeKeys.delete(normalizeUserId(key))
    },
    has(key) {
      return activeKeys.has(normalizeUserId(key))
    },
  }
}

export async function fetchAdminUsers(client, query, { signal } = {}) {
  const config = { params: buildAdminUsersParams(query) }
  if (signal) config.signal = signal
  const { data } = await client.get('/admin/users', config)
  return normalizeAdminUsersPayload(data)
}

export async function updateAdminUserStatus(client, userId, status) {
  const normalizedId = normalizeUserId(userId)
  if (!normalizedId) throw new Error('Mã người dùng không hợp lệ.')
  if (!ADMIN_USER_STATUSES.includes(status)) throw new Error('Trạng thái tài khoản không hợp lệ.')

  const { data } = await client.patch(
    `/admin/users/${encodeURIComponent(normalizedId)}/status`,
    { trangThai: status },
  )
  return toSafeAdminUser(data?.user)
}

export function getAdminUserMutationErrorFeedback(error) {
  if (error?.status === 401) return { message: null, shouldReload: false }
  if (error?.code === 'ADMIN_SELF_LOCK_FORBIDDEN') {
    return {
      message: 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.',
      shouldReload: false,
    }
  }
  if (error?.code === 'RESOURCE_NOT_FOUND') {
    return {
      message: 'Tài khoản không còn tồn tại. Danh sách sẽ được làm mới.',
      shouldReload: true,
    }
  }
  return {
    message: error?.message || 'Không thể cập nhật trạng thái tài khoản.',
    shouldReload: false,
  }
}

export function formatAdminUserDate(value) {
  if (!value) return 'Chưa có thông tin'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa có thông tin'
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

export function getAdminUserStatusLabel(status) {
  if (status === 'HOAT_DONG') return 'Hoạt động'
  if (status === 'DA_KHOA') return 'Đã khóa'
  return 'Không xác định'
}

export function getAdminUserRoleLabel(role) {
  if (role === 'ADMIN') return 'Quản trị viên'
  if (role === 'USER') return 'Người dùng'
  return role || 'Không xác định'
}
