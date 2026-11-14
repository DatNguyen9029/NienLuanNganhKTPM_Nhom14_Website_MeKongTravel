import { formatVietnamDate } from '../../lib/date-time.js'

const toCount = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? Math.trunc(number) : 0
}

const toObject = (value) => (value && typeof value === 'object' ? value : {})

// API trả về đúng contract; hàm này vẫn chuẩn hoá phòng thủ để dashboard không
// vỡ khi backend cũ hơn hoặc một nhóm dữ liệu bị thiếu.
export function normalizeAdminStats(payload) {
  const source = toObject(payload)
  const users = toObject(source.users)
  const destinations = toObject(source.destinations)
  const itineraries = toObject(source.itineraries)
  const supportRequests = toObject(source.supportRequests)

  return {
    users: {
      total: toCount(users.total),
      active: toCount(users.active),
      locked: toCount(users.locked),
      admins: toCount(users.admins),
      newLast30Days: toCount(users.newLast30Days),
    },
    destinations: {
      total: toCount(destinations.total),
      active: toCount(destinations.active),
      suspended: toCount(destinations.suspended),
    },
    itineraries: {
      total: toCount(itineraries.total),
      createdLast30Days: toCount(itineraries.createdLast30Days),
    },
    supportRequests: {
      total: toCount(supportRequests.total),
      pending: toCount(supportRequests.pending),
      inProgress: toCount(supportRequests.inProgress),
      resolved: toCount(supportRequests.resolved),
      rejected: toCount(supportRequests.rejected),
    },
    generatedAt: typeof source.generatedAt === 'string' ? source.generatedAt : null,
  }
}

export function hasAdminStatsData(stats) {
  if (!stats) return false
  return stats.users.total > 0
    || stats.destinations.total > 0
    || stats.itineraries.total > 0
    || stats.supportRequests.total > 0
}

export function formatAdminStatsUpdatedAt(value) {
  return formatVietnamDate(value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }) || 'Chưa có thời điểm cập nhật'
}

export async function fetchAdminStats(client, { signal } = {}) {
  const config = signal ? { signal } : undefined
  const { data } = await client.get('/admin/stats', config)
  return normalizeAdminStats(data)
}