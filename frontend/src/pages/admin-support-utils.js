import { downloadSupportAttachment } from './support-attachment-utils.js'
import { formatVietnamDate } from '../lib/date-time.js'
import { normalizeVersion, withIfMatch } from '../lib/version.js'

export const DEFAULT_ADMIN_SUPPORT_PAGE_SIZE = 20
export const MAX_ADMIN_SUPPORT_PAGE_SIZE = 100
export const MAX_ADMIN_SUPPORT_SEARCH_LENGTH = 254
export const MAX_ADMIN_SUPPORT_CONTENT_LENGTH = 1000
export const ADMIN_SUPPORT_AI_TIMEOUT_MS = 45000

export const ADMIN_SUPPORT_AI_CATEGORIES = Object.freeze({
  DU_LICH: 'Du lịch',
  THANH_TOAN: 'Thanh toán',
  KHAC: 'Khác',
})

export const ADMIN_SUPPORT_STATUSES = [
  'CHO_XU_LY',
  'DANG_XU_LY',
  'DA_XU_LY',
  'TU_CHOI',
]

// Máy trạng thái yêu cầu hỗ trợ, đồng bộ với Backend:
//   CHO_XU_LY → DANG_XU_LY | TU_CHOI
//   DANG_XU_LY → DA_XU_LY | TU_CHOI
//   DA_XU_LY / TU_CHOI (kết thúc): không chuyển sang trạng thái khác.
export const SUPPORT_STATUS_TRANSITIONS = Object.freeze({
  CHO_XU_LY: Object.freeze(['DANG_XU_LY', 'TU_CHOI']),
  DANG_XU_LY: Object.freeze(['DA_XU_LY', 'TU_CHOI']),
  DA_XU_LY: Object.freeze([]),
  TU_CHOI: Object.freeze([]),
})

export const getAllowedSupportTransitions = (status) => (
  SUPPORT_STATUS_TRANSITIONS[status] ?? []
)

export const initialAdminSupportQuery = Object.freeze({
  search: '',
  status: '',
  page: 1,
  pageSize: DEFAULT_ADMIN_SUPPORT_PAGE_SIZE,
})

const toPositiveInteger = (value, fallback) => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : fallback
}

const normalizeId = (value) => value == null ? '' : String(value).trim()

const toSafeSender = (sender) => ({
  ND_MA: sender?.ND_MA ?? null,
  ND_HO_TEN: sender?.ND_HO_TEN ?? null,
  ND_EMAIL: sender?.ND_EMAIL ?? null,
})

const toSafeAttachment = (attachment) => ({
  TEP_MA: attachment?.TEP_MA ?? null,
  TEP_TEN: attachment?.TEP_TEN ?? null,
  TEP_LOAI_MIME: attachment?.TEP_LOAI_MIME ?? null,
  TEP_DUNG_LUONG: attachment?.TEP_DUNG_LUONG ?? null,
  TEP_NGAY_TAI_LEN: attachment?.TEP_NGAY_TAI_LEN ?? null,
  YCHT_MA: attachment?.YCHT_MA ?? null,
})

const toSafeHistoryEntry = (entry) => ({
  LSHT_MA: entry?.LSHT_MA ?? null,
  LSHT_LOAI_THAO_TAC: entry?.LSHT_LOAI_THAO_TAC ?? null,
  LSHT_TRANG_THAI_CU: entry?.LSHT_TRANG_THAI_CU ?? null,
  LSHT_TRANG_THAI_MOI: entry?.LSHT_TRANG_THAI_MOI ?? null,
  LSHT_NOI_DUNG: entry?.LSHT_NOI_DUNG ?? null,
  LSHT_NGAY_TAO: entry?.LSHT_NGAY_TAO ?? null,
  admin: {
    ND_MA: entry?.admin?.ND_MA ?? null,
    ND_HO_TEN: entry?.admin?.ND_HO_TEN ?? null,
    ND_EMAIL: entry?.admin?.ND_EMAIL ?? null,
  },
})

export function toSafeAdminSupportRequest(request, { includeDetail = false } = {}) {
  if (!request || !normalizeId(request.YCHT_MA)) {
    throw new Error('Máy chủ trả về yêu cầu hỗ trợ không hợp lệ.')
  }

  const safeRequest = {
    YCHT_MA: normalizeId(request.YCHT_MA),
    YCHT_TIEU_DE: request.YCHT_TIEU_DE ?? '',
    YCHT_TRANG_THAI: request.YCHT_TRANG_THAI ?? '',
    YCHT_NGAY_TAO: request.YCHT_NGAY_TAO ?? null,
    YCHT_NGAY_CAP_NHAT: request.YCHT_NGAY_CAP_NHAT ?? null,
    YCHT_PHIEN_BAN: normalizeVersion(request.YCHT_PHIEN_BAN),
    sender: toSafeSender(request.sender),
  }

  if (includeDetail) {
    if (!Array.isArray(request.attachments) || !Array.isArray(request.history)) {
      throw new Error('Máy chủ trả về chi tiết yêu cầu hỗ trợ không hợp lệ.')
    }
    safeRequest.YCHT_NOI_DUNG = request.YCHT_NOI_DUNG ?? ''
    safeRequest.attachments = request.attachments.map(toSafeAttachment)
    safeRequest.history = request.history.map(toSafeHistoryEntry)
  }

  return safeRequest
}

export function normalizeAdminSupportList(payload) {
  if (!payload || !Array.isArray(payload.supportRequests) || !payload.pagination) {
    throw new Error('Máy chủ trả về danh sách yêu cầu hỗ trợ không hợp lệ.')
  }

  const total = Math.max(0, Number(payload.pagination.total) || 0)
  const pageSize = Math.min(
    toPositiveInteger(payload.pagination.pageSize, DEFAULT_ADMIN_SUPPORT_PAGE_SIZE),
    MAX_ADMIN_SUPPORT_PAGE_SIZE,
  )
  const page = toPositiveInteger(payload.pagination.page, 1)

  return {
    supportRequests: payload.supportRequests.map((request) => toSafeAdminSupportRequest(request)),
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

export function adminSupportQueryReducer(state, action) {
  switch (action.type) {
    case 'search': {
      const search = String(action.value ?? '').trim().slice(0, MAX_ADMIN_SUPPORT_SEARCH_LENGTH)
      if (search === state.search && state.page === 1) return state
      return { ...state, search, page: 1 }
    }
    case 'status': {
      const status = ADMIN_SUPPORT_STATUSES.includes(action.value) ? action.value : ''
      if (status === state.status && state.page === 1) return state
      return { ...state, status, page: 1 }
    }
    case 'pagination': {
      const pageSize = Math.min(
        toPositiveInteger(action.pageSize, state.pageSize),
        MAX_ADMIN_SUPPORT_PAGE_SIZE,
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

export function buildAdminSupportParams(query) {
  const params = {
    page: toPositiveInteger(query.page, 1),
    pageSize: Math.min(
      toPositiveInteger(query.pageSize, DEFAULT_ADMIN_SUPPORT_PAGE_SIZE),
      MAX_ADMIN_SUPPORT_PAGE_SIZE,
    ),
  }
  const search = String(query.search ?? '').trim().slice(0, MAX_ADMIN_SUPPORT_SEARCH_LENGTH)
  if (search) params.search = search
  if (ADMIN_SUPPORT_STATUSES.includes(query.status)) params.status = query.status
  return params
}

export function getLastAdminSupportPage(total, pageSize) {
  const safeTotal = Math.max(0, Number(total) || 0)
  const safePageSize = toPositiveInteger(pageSize, DEFAULT_ADMIN_SUPPORT_PAGE_SIZE)
  return Math.max(1, Math.ceil(safeTotal / safePageSize))
}

export function createAdminSupportRequestTracker() {
  let latestRequestId = 0
  return {
    next() {
      latestRequestId += 1
      return latestRequestId
    },
    isLatest(requestId) {
      return requestId === latestRequestId
    },
    invalidate() {
      latestRequestId += 1
    },
  }
}

export function createAdminSupportMutationLock() {
  let locked = false
  return {
    acquire() {
      if (locked) return false
      locked = true
      return true
    },
    release() {
      locked = false
    },
    isLocked() {
      return locked
    },
  }
}

export async function fetchAdminSupportList(client, query, { signal } = {}) {
  const config = { params: buildAdminSupportParams(query) }
  if (signal) config.signal = signal
  const { data } = await client.get('/admin/support', config)
  return normalizeAdminSupportList(data)
}

export async function fetchAdminSupportDetail(client, supportRequestId, { signal } = {}) {
  const normalizedId = normalizeId(supportRequestId)
  if (!normalizedId) throw new Error('Mã yêu cầu hỗ trợ không hợp lệ.')
  const config = signal ? { signal } : undefined
  const { data } = await client.get(
    `/admin/support/${encodeURIComponent(normalizedId)}`,
    config,
  )
  return toSafeAdminSupportRequest(data?.supportRequest, { includeDetail: true })
}

export function buildAdminSupportUpdatePayload({ currentStatus, nextStatus, content }) {
  const normalizedCurrentStatus = ADMIN_SUPPORT_STATUSES.includes(currentStatus)
    ? currentStatus
    : ''
  const normalizedNextStatus = ADMIN_SUPPORT_STATUSES.includes(nextStatus)
    ? nextStatus
    : ''
  const normalizedContent = String(content ?? '').trim()

  if (nextStatus && !normalizedNextStatus) {
    const error = new Error('Trạng thái yêu cầu hỗ trợ không hợp lệ.')
    error.field = 'trangThai'
    throw error
  }
  if (normalizedContent.length > MAX_ADMIN_SUPPORT_CONTENT_LENGTH) {
    const error = new Error('Nội dung không được vượt quá 1000 ký tự.')
    error.field = 'noiDung'
    throw error
  }

  const payload = {}
  if (normalizedNextStatus && normalizedNextStatus !== normalizedCurrentStatus && normalizedCurrentStatus) {
    const allowed = getAllowedSupportTransitions(normalizedCurrentStatus)
    if (!allowed.includes(normalizedNextStatus)) {
      const error = new Error(
        allowed.length === 0
          ? `Yêu cầu đã ở trạng thái kết thúc (${normalizedCurrentStatus}) nên không thể chuyển sang ${normalizedNextStatus}.`
          : `Không thể chuyển trực tiếp từ ${normalizedCurrentStatus} sang ${normalizedNextStatus}. Chỉ được chuyển sang: ${allowed.join(', ')}.`,
      )
      error.field = 'trangThai'
      throw error
    }
  }
  if (normalizedNextStatus && normalizedNextStatus !== normalizedCurrentStatus) {
    payload.trangThai = normalizedNextStatus
  }
  if (normalizedContent) payload.noiDung = normalizedContent

  if (payload.trangThai === 'TU_CHOI' && !payload.noiDung) {
    const error = new Error('Từ chối yêu cầu hỗ trợ phải có lý do.')
    error.field = 'noiDung'
    throw error
  }
  if (!payload.trangThai && !payload.noiDung) {
    const error = new Error('Vui lòng chọn trạng thái mới hoặc nhập nội dung phản hồi.')
    error.field = 'noiDung'
    throw error
  }
  return payload
}

export async function updateAdminSupportRequest(client, supportRequestId, values) {
  const normalizedId = normalizeId(supportRequestId)
  if (!normalizedId) throw new Error('Mã yêu cầu hỗ trợ không hợp lệ.')
  const payload = buildAdminSupportUpdatePayload(values)
  const { data } = await client.patch(
    `/admin/support/${encodeURIComponent(normalizedId)}`,
    payload,
    withIfMatch(values?.version),
  )
  if (!data?.supportRequest?.YCHT_MA || !data?.historyEntry?.LSHT_MA) {
    throw new Error('Máy chủ trả về kết quả cập nhật không hợp lệ.')
  }
  return {
    supportRequest: toSafeAdminSupportRequest(data.supportRequest),
    historyEntry: toSafeHistoryEntry(data.historyEntry),
  }
}

export async function draftAdminSupportReply(client, { tieuDe, noiDung } = {}) {
  const normalizedTitle = String(tieuDe ?? '').trim()
  const normalizedContent = String(noiDung ?? '').trim()
  if (!normalizedTitle || !normalizedContent) {
    throw new Error('Cần có tiêu đề và nội dung yêu cầu để tạo gợi ý phản hồi.')
  }

  const { data } = await client.post(
    '/ai/draft-reply',
    { tieuDe: normalizedTitle, noiDung: normalizedContent },
    { timeout: ADMIN_SUPPORT_AI_TIMEOUT_MS },
  )
  const reply = String(data?.reply ?? '').trim()
  if (!reply) throw new Error('Máy chủ không trả về nội dung gợi ý phản hồi.')
  return reply
}

export async function classifyAdminSupportRequest(client, { tieuDe, noiDung } = {}) {
  const normalizedTitle = String(tieuDe ?? '').trim()
  const normalizedContent = String(noiDung ?? '').trim()
  if (!normalizedTitle || !normalizedContent) {
    throw new Error('Cần có tiêu đề và nội dung yêu cầu để phân loại bằng AI.')
  }

  const { data } = await client.post(
    '/ai/classify',
    { tieuDe: normalizedTitle, noiDung: normalizedContent },
    { timeout: ADMIN_SUPPORT_AI_TIMEOUT_MS },
  )
  const category = String(data?.category ?? '').trim().toUpperCase()
  if (!category) throw new Error('Máy chủ không trả về nhóm phân loại của yêu cầu.')
  return {
    category,
    label: ADMIN_SUPPORT_AI_CATEGORIES[category] || ADMIN_SUPPORT_AI_CATEGORIES.KHAC,
  }
}

export { downloadSupportAttachment as downloadAdminSupportAttachment }

export async function getAdminSupportDownloadError(error) {
  const blob = error?.cause?.response?.data
  if (blob instanceof Blob) {
    try {
      const payload = JSON.parse(await blob.text())
      return {
        status: error.status,
        code: payload?.error?.code || error.code,
        message: payload?.error?.message || error.message,
      }
    } catch {
      // Keep the normalized Axios error when the Blob is not JSON.
    }
  }
  return {
    status: error?.status ?? null,
    code: error?.code || 'DOWNLOAD_ERROR',
    message: error?.message || 'Không thể tải tệp đính kèm.',
  }
}

export function formatAdminSupportDate(value) {
  return formatVietnamDate(value, {
    dateStyle: 'short',
    timeStyle: 'short',
  }) || 'Chưa cập nhật'
}

export function formatAdminSupportFileSize(value) {
  const bytes = Math.max(0, Number(value) || 0)
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

export function getAdminSupportStatusLabel(status) {
  if (status === 'CHO_XU_LY') return 'Chờ xử lý'
  if (status === 'DANG_XU_LY') return 'Đang xử lý'
  if (status === 'DA_XU_LY') return 'Đã xử lý'
  if (status === 'TU_CHOI') return 'Từ chối'
  return 'Không xác định'
}

export function getAdminSupportActionLabel(action) {
  if (action === 'CAP_NHAT_TRANG_THAI') return 'Cập nhật trạng thái'
  if (action === 'PHAN_HOI') return 'Phản hồi / ghi chú'
  return 'Thao tác xử lý'
}
