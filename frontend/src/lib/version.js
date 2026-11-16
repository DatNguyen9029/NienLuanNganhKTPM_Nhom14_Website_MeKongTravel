// Ghép phiên bản bản ghi thành If-Match/ETag. Backend chấp nhận "3", W/"3"
// và số trần; giao diện luôn gửi dạng ETag chuẩn.
export function normalizeVersion(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 ? number : null
}

export function formatVersionTag(value) {
  const version = normalizeVersion(value)
  return version === null ? null : `"${version}"`
}

export function withIfMatch(value, config = {}) {
  const tag = formatVersionTag(value)
  if (!tag) return config
  return {
    ...config,
    headers: {
      ...(config.headers ?? {}),
      'If-Match': tag,
    },
  }
}

const VERSION_CONFLICT_CODES = new Set([
  'VERSION_CONFLICT',
  'CONFLICT_RETRY',
  'PRECONDITION_REQUIRED',
])

export function isVersionConflict(error) {
  if (!error) return false
  if (error.status === 412 || error.status === 428) return true
  return VERSION_CONFLICT_CODES.has(error.code)
}

export function getVersionConflictMessage(error, fallback = 'Dữ liệu đã được người khác cập nhật. Vui lòng tải lại trước khi lưu.') {
  if (error?.status === 428 || error?.code === 'PRECONDITION_REQUIRED') {
    return 'Trình duyệt chưa gửi phiên bản dữ liệu. Vui lòng tải lại trang rồi thử lại.'
  }
  return error?.message || fallback
}
