import axios from 'axios'
import { notifyAuthExpired } from './auth-events.js'
import { normalizeApiError } from './api-error.js'

const isAuthEndpoint = (url = '') => /\/auth\/(login|register)\/?$/.test(url)

export function unwrapApiResponse(response) {
  const payload = response?.data
  if (
    payload
    && typeof payload === 'object'
    && !Array.isArray(payload)
    && Object.hasOwn(payload, 'success')
    && Object.hasOwn(payload, 'data')
  ) {
    return { ...response, data: payload.data }
  }
  return response
}

export function createApiClient({
  baseURL = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000/api',
  timeout = 15000,
  storage = globalThis.localStorage,
  onUnauthorized = notifyAuthExpired,
  adapter,
} = {}) {
  const client = axios.create({
    baseURL,
    timeout,
    headers: { 'Content-Type': 'application/json' },
    ...(adapter ? { adapter } : {}),
  })

  client.interceptors.request.use((config) => {
    const accessToken = storage?.getItem('accessToken')
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
    return config
  })

  client.interceptors.response.use(
    unwrapApiResponse,
    (error) => {
      const apiError = normalizeApiError(error)
      const hasToken = Boolean(storage?.getItem('accessToken'))
      if (apiError.status === 401 && hasToken && !isAuthEndpoint(error.config?.url)) {
        storage.removeItem('accessToken')
        storage.removeItem('authUser')
        onUnauthorized(apiError)
      }
      return Promise.reject(apiError)
    },
  )

  return client
}

const api = createApiClient()

export default api
