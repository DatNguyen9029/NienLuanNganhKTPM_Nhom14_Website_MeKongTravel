export function hasProfileNameChanged(value, originalName) {
  return typeof value === 'string' && value.trim() !== originalName
}

export function formatProfileRole(role) {
  const normalizedRole = role?.toUpperCase()
  if (normalizedRole === 'ADMIN') return 'Quản trị viên'
  if (normalizedRole === 'USER') return 'Người dùng'
  return role || 'Chưa xác định'
}

export function formatRegistrationDate(value) {
  if (!value) return 'Chưa có thông tin'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa có thông tin'

  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}
