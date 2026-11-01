export function validateName(_, value) {
  if (value === undefined || value === null || value === '') return Promise.resolve()
  const name = value?.trim() || ''
  if (name.length < 2 || name.length > 120) {
    return Promise.reject(new Error('Họ tên phải có từ 2 đến 120 ký tự'))
  }
  return Promise.resolve()
}

export function validatePassword(_, value) {
  if (!value) return Promise.resolve()
  if (value.length < 8 || value.length > 72) {
    return Promise.reject(new Error('Mật khẩu phải có từ 8 đến 72 ký tự'))
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return Promise.reject(new Error('Mật khẩu phải gồm ít nhất một chữ cái và một chữ số'))
  }
  return Promise.resolve()
}
