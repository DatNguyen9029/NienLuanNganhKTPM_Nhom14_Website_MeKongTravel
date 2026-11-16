import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { createApiClient } from '../src/lib/api.js'
import { ApiError } from '../src/lib/api-error.js'

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    has: (key) => values.has(key),
  }
}

const responseAdapter = (status, data) => async (config) => ({
  data,
  status,
  statusText: '',
  headers: {},
  config,
})

const errorAdapter = (status, data, code) => async (config) => {
  const error = new Error(data?.error?.message || code || 'Request failed')
  error.config = config
  if (code) error.code = code
  if (status) {
    error.response = {
      data,
      status,
      statusText: '',
      headers: {},
      config,
    }
  }
  throw error
}

test('API client mặc định dùng /api cùng origin để đi qua Vite proxy', async () => {
  const client = createApiClient({
    storage: createStorage(),
    adapter: responseAdapter(200, { success: true, data: { destinations: [] } }),
  })
  const response = await client.get('/destinations')
  assert.equal(response.config.baseURL, '/api')
  assert.deepEqual(response.data, { destinations: [] })
})

test('API client gắn Bearer token và unwrap success/data', async () => {
  const storage = createStorage({ accessToken: 'test-token' })
  const api = createApiClient({
    baseURL: 'http://localhost/api',
    storage,
    adapter: responseAdapter(200, { success: true, data: { user: { ND_MA: 'u1' } } }),
  })

  const response = await api.get('/users/me')

  assert.deepEqual(response.data, { user: { ND_MA: 'u1' } })
  assert.equal(response.config.headers.Authorization, 'Bearer test-token')
})

test('API client chuẩn hóa lỗi validation 4xx và giữ details từ backend', async () => {
  const api = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(400, {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu không hợp lệ',
        details: [{ field: 'email', message: 'Email không hợp lệ' }],
      },
    }),
  })

  await assert.rejects(api.post('/auth/register', {}), (error) => {
    assert.ok(error instanceof ApiError)
    assert.equal(error.status, 400)
    assert.equal(error.code, 'VALIDATION_ERROR')
    assert.equal(error.kind, 'validation')
    assert.deepEqual(error.details, [{ field: 'email', message: 'Email không hợp lệ' }])
    return true
  })
})

test('API client phân loại 401, xóa phiên cũ và phát một sự kiện hết hạn', async () => {
  const storage = createStorage({ accessToken: 'expired', authUser: '{"ND_MA":"u1"}' })
  const unauthorized = []
  const api = createApiClient({
    storage,
    onUnauthorized: (error) => unauthorized.push(error),
    adapter: errorAdapter(401, {
      success: false,
      error: { code: 'AUTH_ACCOUNT_LOCKED', message: 'Tài khoản đã bị khóa' },
    }),
  })

  await assert.rejects(api.get('/users/me'), (error) => {
    assert.equal(error.status, 401)
    assert.equal(error.code, 'AUTH_ACCOUNT_LOCKED')
    assert.equal(error.kind, 'unauthorized')
    return true
  })
  assert.equal(storage.has('accessToken'), false)
  assert.equal(storage.has('authUser'), false)
  assert.equal(unauthorized.length, 1)
})

test('401 từ login không bị xử lý như phiên đã đăng nhập hết hạn', async () => {
  const storage = createStorage({ accessToken: 'existing' })
  let expiredCount = 0
  const api = createApiClient({
    storage,
    onUnauthorized: () => { expiredCount += 1 },
    adapter: errorAdapter(401, {
      success: false,
      error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không chính xác' },
    }),
  })

  await assert.rejects(api.post('/auth/login', {}), (error) => error.code === 'AUTH_INVALID_CREDENTIALS')

  assert.equal(expiredCount, 0)
  assert.equal(storage.has('accessToken'), true)
})

test('API client phân loại 403 forbidden', async () => {
  const api = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(403, {
      success: false,
      error: { code: 'AUTH_ADMIN_REQUIRED', message: 'Bạn không có quyền quản trị' },
    }),
  })

  await assert.rejects(api.get('/admin/users'), (error) => {
    assert.equal(error.status, 403)
    assert.equal(error.code, 'AUTH_ADMIN_REQUIRED')
    assert.equal(error.kind, 'forbidden')
    return true
  })
})

test('API client phân loại lỗi máy chủ 5xx', async () => {
  const api = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(503, {
      success: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Máy chủ gặp sự cố' },
    }),
  })

  await assert.rejects(api.get('/health'), (error) => {
    assert.equal(error.status, 503)
    assert.equal(error.kind, 'server')
    assert.equal(error.message, 'Máy chủ gặp sự cố')
    return true
  })
})

test('API client phân biệt timeout và mất kết nối', async () => {
  const timeoutApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(null, null, 'ECONNABORTED'),
  })
  const offlineApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(null, null, 'ERR_NETWORK'),
  })

  await assert.rejects(timeoutApi.get('/health'), (error) => {
    assert.equal(error.kind, 'timeout')
    assert.equal(error.code, 'REQUEST_TIMEOUT')
    return true
  })
  await assert.rejects(offlineApi.get('/health'), (error) => {
    assert.equal(error.kind, 'network')
    assert.equal(error.code, 'NETWORK_ERROR')
    return true
  })
})

test('API client phân loại 412/428 là xung đột phiên bản, 409 trùng dữ liệu vẫn là validation', async () => {
  const staleApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(412, {
      success: false,
      error: { code: 'VERSION_CONFLICT', message: 'Bản ghi đã được người khác cập nhật' },
    }),
  })
  const requiredApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(428, {
      success: false,
      error: { code: 'PRECONDITION_REQUIRED', message: 'Thiếu If-Match' },
    }),
  })
  const retryApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(409, {
      success: false,
      error: { code: 'CONFLICT_RETRY', message: 'Va chạm ghi đồng thời' },
    }),
  })
  const duplicateApi = createApiClient({
    storage: createStorage(),
    adapter: errorAdapter(409, {
      success: false,
      error: { code: 'DESTINATION_EXISTS', message: 'Tên địa điểm đã tồn tại' },
    }),
  })

  await assert.rejects(staleApi.patch('/admin/destinations/1', {}), (error) => {
    assert.equal(error.status, 412)
    assert.equal(error.kind, 'conflict')
    return true
  })
  await assert.rejects(requiredApi.patch('/admin/destinations/1', {}), (error) => {
    assert.equal(error.status, 428)
    assert.equal(error.kind, 'conflict')
    return true
  })
  await assert.rejects(retryApi.patch('/admin/destinations/1', {}), (error) => {
    assert.equal(error.code, 'CONFLICT_RETRY')
    assert.equal(error.kind, 'conflict')
    return true
  })
  await assert.rejects(duplicateApi.post('/admin/destinations', {}), (error) => {
    assert.equal(error.code, 'DESTINATION_EXISTS')
    assert.equal(error.kind, 'validation')
    return true
  })
})

test('API client preserves an aborted gallery request instead of reporting a network outage', async () => {
  const controller = new AbortController()
  let notifyAdapterStarted
  const adapterStarted = new Promise((resolve) => { notifyAdapterStarted = resolve })
  const api = createApiClient({
    storage: createStorage(),
    adapter: (config) => new Promise((resolve, reject) => {
      config.signal.addEventListener('abort', () => {
        reject(new axios.CanceledError('Request was superseded', config))
      }, { once: true })
      notifyAdapterStarted(config)
    }),
  })

  const request = api.get('/destinations/ao-ba-om-id', { signal: controller.signal })
  const config = await adapterStarted
  controller.abort()

  await assert.rejects(request, (error) => {
    assert.equal(error.name, 'CanceledError')
    assert.equal(error.code, 'ERR_CANCELED')
    assert.equal(error.kind, undefined)
    return true
  })
  assert.equal(config.baseURL, '/api')
  assert.equal(config.url, '/destinations/ao-ba-om-id')
  assert.equal(config.signal.aborted, true)
})
