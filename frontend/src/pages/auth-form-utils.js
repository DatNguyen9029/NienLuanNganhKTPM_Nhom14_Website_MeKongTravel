export function applyApiFieldErrors(form, details = []) {
  const fields = details
    .filter((detail) => detail?.field && detail?.message)
    .map((detail) => ({
      name: detail.field.split('.'),
      errors: [detail.message],
    }))

  if (fields.length > 0) form.setFields(fields)
}

export function getLoginErrorMessage(error) {
  if (error.code === 'AUTH_ACCOUNT_LOCKED') {
    return 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.'
  }
  if (error.code === 'AUTH_INVALID_CREDENTIALS') {
    return 'Email hoặc mật khẩu không chính xác. Nếu chưa có tài khoản, hãy đăng ký.'
  }
  if (error.kind === 'network') {
    return 'Không thể kết nối máy chủ. Hãy kiểm tra kết nối mạng rồi thử lại.'
  }
  if (error.kind === 'timeout') {
    return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'
  }
  if (error.kind === 'server') {
    return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  }
  return error.message || 'Không thể đăng nhập. Vui lòng thử lại.'
}

export function getRegisterErrorMessage(error) {
  if (error.code === 'ACCOUNT_EXISTS') {
    return 'Email này đã được đăng ký. Hãy đăng nhập hoặc sử dụng email khác.'
  }
  if (error.kind === 'network') {
    return 'Không thể kết nối máy chủ. Hãy kiểm tra kết nối mạng rồi thử lại.'
  }
  if (error.kind === 'timeout') {
    return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'
  }
  if (error.kind === 'server') {
    return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  }
  return error.message || 'Không thể tạo tài khoản. Vui lòng thử lại.'
}
