export function formatVietnamDate(value, options) {
  if (!value) return null

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null

  return new Intl.DateTimeFormat('vi-VN', {
    ...options,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}
