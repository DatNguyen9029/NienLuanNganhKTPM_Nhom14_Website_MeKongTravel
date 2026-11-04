import { formatVietnamDate } from '../lib/date-time.js'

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

  return formatVietnamDate(value, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }) || 'Chưa có thông tin'
}
