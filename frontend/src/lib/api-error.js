export class ApiError extends Error {
  constructor({ message, code = 'API_ERROR', status = null, details = [], kind = 'unknown', cause }) {
    super(message, { cause })
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = Array.isArray(details) ? details : []
    this.kind = kind
  }
}

export function normalizeApiError(error) {
  if (error instanceof ApiError) return error
  // Axios cancellations are expected when an effect is cleaned up or superseded.
  // Keep their identity so callers can ignore them without treating them as outages.
  if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.__CANCEL__ === true) {
    return error
  }

  const status = error.response?.status ?? null
  const body = error.response?.data
  const payload = body?.error ?? body
  let code = payload?.code ?? error.code ?? 'API_ERROR'
  const details = payload?.details ?? []
  let kind = 'unknown'
  let fallbackMessage = 'Đã xảy ra lỗi. Vui lòng thử lại.'

  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    kind = 'timeout'
    code = 'REQUEST_TIMEOUT'
    fallbackMessage = 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.'
  } else if (status === 401) {
    kind = 'unauthorized'
    fallbackMessage = 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
  } else if (status === 403) {
    kind = 'forbidden'
    fallbackMessage = 'Bạn không có quyền thực hiện thao tác này.'
  } else if (status >= 500) {
    kind = 'server'
    fallbackMessage = 'Máy chủ gặp sự cố. Vui lòng thử lại sau.'
  } else if (status === 412 || status === 428 || code === 'CONFLICT_RETRY') {
    // 412/428 và CONFLICT_RETRY là xung đột phiên bản, không phải lỗi nhập liệu.
    // Tách kind để giao diện đề nghị tải lại thay vì chỉ báo lỗi trường.
    kind = 'conflict'
    fallbackMessage = 'Dữ liệu vừa được người khác cập nhật. Vui lòng tải lại và thử lại.'
  } else if (status === 400 || status === 409 || status === 422) {
    kind = 'validation'
    fallbackMessage = 'Vui lòng kiểm tra lại thông tin đã nhập.'
  } else if (error.code === 'ERR_NETWORK' || !error.response) {
    kind = 'network'
    code = 'NETWORK_ERROR'
    fallbackMessage = 'Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.'
  }

  return new ApiError({
    message: payload?.message || fallbackMessage,
    code,
    status,
    details,
    kind,
    cause: error,
  })
}
