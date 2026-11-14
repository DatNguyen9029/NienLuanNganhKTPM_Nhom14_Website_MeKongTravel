import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchAdminStats,
  formatAdminStatsUpdatedAt,
  hasAdminStatsData,
  normalizeAdminStats,
} from '../src/pages/admin/admin-dashboard-utils.js'

const apiStats = {
  users: {
    total: 10, active: 8, locked: 2, admins: 1, newLast30Days: 3,
  },
  destinations: { total: 40, active: 37, suspended: 3 },
  itineraries: { total: 12, createdLast30Days: 5 },
  supportRequests: {
    total: 7, pending: 2, inProgress: 1, resolved: 3, rejected: 1,
  },
  generatedAt: '2026-11-14T10:00:00.000Z',
}

test('dashboard admin chuẩn hoá đúng contract thống kê', () => {
  const stats = normalizeAdminStats(apiStats)
  assert.deepEqual(stats.users, apiStats.users)
  assert.deepEqual(stats.destinations, apiStats.destinations)
  assert.deepEqual(stats.itineraries, apiStats.itineraries)
  assert.deepEqual(stats.supportRequests, apiStats.supportRequests)
  assert.equal(stats.generatedAt, apiStats.generatedAt)
})

test('dashboard admin chịu được payload thiếu hoặc sai kiểu', () => {
  const stats = normalizeAdminStats({
    users: { total: '5', active: -2, locked: 'abc' },
    destinations: null,
    itineraries: { createdLast30Days: 1.9 },
    supportRequests: { pending: undefined },
  })
  assert.deepEqual(stats.users, {
    total: 5, active: 0, locked: 0, admins: 0, newLast30Days: 0,
  })
  assert.deepEqual(stats.destinations, { total: 0, active: 0, suspended: 0 })
  assert.deepEqual(stats.itineraries, { total: 0, createdLast30Days: 1 })
  assert.deepEqual(stats.supportRequests, {
    total: 0, pending: 0, inProgress: 0, resolved: 0, rejected: 0,
  })
  assert.equal(stats.generatedAt, null)

  const empty = normalizeAdminStats(null)
  assert.equal(empty.users.total, 0)
  assert.equal(empty.supportRequests.total, 0)
})

test('dashboard admin nhận biết trạng thái rỗng', () => {
  assert.equal(hasAdminStatsData(normalizeAdminStats(null)), false)
  assert.equal(hasAdminStatsData(normalizeAdminStats({ users: { total: 1 } })), true)
  assert.equal(hasAdminStatsData(normalizeAdminStats({ supportRequests: { total: 1 } })), true)
})

test('fetchAdminStats gọi đúng endpoint và trả dữ liệu đã chuẩn hoá', async () => {
  const calls = []
  const client = {
    async get(url, config) {
      calls.push({ url, config })
      return { data: apiStats }
    },
  }

  const stats = await fetchAdminStats(client)

  assert.deepEqual(calls, [{ url: '/admin/stats', config: undefined }])
  assert.equal(stats.users.total, 10)
  assert.equal(stats.supportRequests.pending, 2)
})

test('fetchAdminStats truyền AbortSignal khi có', async () => {
  const controller = new AbortController()
  let received
  const client = {
    async get(url, config) {
      received = config
      return { data: apiStats }
    },
  }

  await fetchAdminStats(client, { signal: controller.signal })

  assert.equal(received.signal, controller.signal)
})

test('formatAdminStatsUpdatedAt có fallback khi thiếu hoặc sai thời gian', () => {
  assert.equal(formatAdminStatsUpdatedAt(null), 'Chưa có thời điểm cập nhật')
  assert.equal(formatAdminStatsUpdatedAt('not-a-date'), 'Chưa có thời điểm cập nhật')
  assert.notEqual(formatAdminStatsUpdatedAt('2026-11-14T10:00:00.000Z'), 'Chưa có thời điểm cập nhật')
})