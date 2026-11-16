import { formatVietnamDate } from '../lib/date-time.js'
import { normalizeVersion } from '../lib/version.js'

export const DEFAULT_SUPPORT_HISTORY_PAGE_SIZE = 10
export const MAX_SUPPORT_HISTORY_PAGE_SIZE = 100

const normalizeId = (value) => value == null ? '' : String(value).trim()

const toPositiveInteger = (value, fallback) => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : fallback
}

const toSafeAttachment = (attachment) => ({
  TEP_MA: normalizeId(attachment?.TEP_MA),
  TEP_TEN: String(attachment?.TEP_TEN ?? ''),
  TEP_LOAI_MIME: String(attachment?.TEP_LOAI_MIME ?? ''),
  TEP_DUNG_LUONG: Math.max(0, Number(attachment?.TEP_DUNG_LUONG) || 0),
  TEP_NGAY_TAI_LEN: attachment?.TEP_NGAY_TAI_LEN ?? null,
})

const toSafeHistoryEntry = (entry) => ({
  LSHT_MA: normalizeId(entry?.LSHT_MA),
  LSHT_LOAI_THAO_TAC: String(entry?.LSHT_LOAI_THAO_TAC ?? ''),
  LSHT_TRANG_THAI_CU: entry?.LSHT_TRANG_THAI_CU ?? null,
  LSHT_TRANG_THAI_MOI: entry?.LSHT_TRANG_THAI_MOI ?? null,
  LSHT_NOI_DUNG: entry?.LSHT_NOI_DUNG ?? null,
  LSHT_NGAY_TAO: entry?.LSHT_NGAY_TAO ?? null,
  admin: {
    ND_HO_TEN: String(entry?.admin?.ND_HO_TEN ?? ''),
  },
})

export function toSafeUserSupportRequest(request, { includeDetail = false } = {}) {
  const id = normalizeId(request?.YCHT_MA)
  if (!id) throw new Error('Máy chủ trả về yêu cầu hỗ trợ không hợp lệ.')

  const safeRequest = {
    YCHT_MA: id,
    YCHT_TIEU_DE: String(request.YCHT_TIEU_DE ?? ''),
    YCHT_TRANG_THAI: String(request.YCHT_TRANG_THAI ?? ''),
    YCHT_NGAY_TAO: request.YCHT_NGAY_TAO ?? null,
    YCHT_NGAY_CAP_NHAT: request.YCHT_NGAY_CAP_NHAT ?? null,
    YCHT_PHIEN_BAN: normalizeVersion(request.YCHT_PHIEN_BAN),
  }

  if (includeDetail) {
    if (!Array.isArray(request.attachments) || !Array.isArray(request.history)) {
      throw new Error('Máy chủ trả về chi tiết yêu cầu hỗ trợ không hợp lệ.')
    }
    safeRequest.YCHT_NOI_DUNG = String(request.YCHT_NOI_DUNG ?? '')
    safeRequest.attachments = request.attachments.map(toSafeAttachment)
    safeRequest.history = request.history.map(toSafeHistoryEntry)
  }

  return safeRequest
}

export function normalizeUserSupportList(payload) {
  if (!payload || !Array.isArray(payload.supportRequests) || !payload.pagination) {
    throw new Error('Máy chủ trả về danh sách yêu cầu hỗ trợ không hợp lệ.')
  }

  const pageSize = Math.min(
    toPositiveInteger(payload.pagination.pageSize, DEFAULT_SUPPORT_HISTORY_PAGE_SIZE),
    MAX_SUPPORT_HISTORY_PAGE_SIZE,
  )
  const page = toPositiveInteger(payload.pagination.page, 1)
  const total = Math.max(0, Number(payload.pagination.total) || 0)

  return {
    supportRequests: payload.supportRequests.map((request) => toSafeUserSupportRequest(request)),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total
        ? toPositiveInteger(payload.pagination.totalPages, Math.ceil(total / pageSize))
        : 0,
    },
  }
}

export async function fetchUserSupportList(client, { page = 1, pageSize = DEFAULT_SUPPORT_HISTORY_PAGE_SIZE } = {}, { signal } = {}) {
  const params = {
    page: toPositiveInteger(page, 1),
    pageSize: Math.min(
      toPositiveInteger(pageSize, DEFAULT_SUPPORT_HISTORY_PAGE_SIZE),
      MAX_SUPPORT_HISTORY_PAGE_SIZE,
    ),
  }
  const config = { params }
  if (signal) config.signal = signal
  const { data } = await client.get('/support', config)
  return normalizeUserSupportList(data)
}

export async function fetchUserSupportDetail(client, supportRequestId, { signal } = {}) {
  const id = normalizeId(supportRequestId)
  if (!id) throw new Error('Mã yêu cầu hỗ trợ không hợp lệ.')
  const config = signal ? { signal } : undefined
  const { data } = await client.get(`/support/${encodeURIComponent(id)}`, config)
  return toSafeUserSupportRequest(data?.supportRequest, { includeDetail: true })
}

export function getSupportHistoryActionLabel(action) {
  if (action === 'CAP_NHAT_TRANG_THAI') return 'Cập nhật trạng thái'
  if (action === 'PHAN_HOI') return 'Phản hồi từ đội ngũ hỗ trợ'
  return 'Cập nhật yêu cầu'
}

export function getSupportHistoryStatusLabel(status) {
  const labels = {
    CHO_XU_LY: 'Chờ xử lý',
    DANG_XU_LY: 'Đang xử lý',
    DA_XU_LY: 'Đã xử lý',
    TU_CHOI: 'Từ chối',
  }
  return labels[String(status ?? '').toUpperCase()] || 'Không xác định'
}

export function formatSupportHistoryDate(value) {
  return formatVietnamDate(value, {
    dateStyle: 'short',
    timeStyle: 'short',
  }) || 'Chưa cập nhật'
}

export function formatSupportHistoryFileSize(value) {
  const bytes = Math.max(0, Number(value) || 0)
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}
