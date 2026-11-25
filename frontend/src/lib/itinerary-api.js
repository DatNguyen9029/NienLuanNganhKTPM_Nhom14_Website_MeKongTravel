import api from './api.js'
import { withIfMatch } from './version.js'
import { withIdempotencyKey } from './idempotency.js'
import { fetchDestinations } from './destination-api.js'

export const ITINERARY_SUGGESTION_TIMEOUT_MS = 65000

export async function fetchItinerarySuggestion(payload) {
  // Backend có thể tạo lại một lần và tự kiểm tra lịch trước khi trả kết quả.
  const { data } = await api.post('/ai/itineraries/suggestions', payload, { timeout: ITINERARY_SUGGESTION_TIMEOUT_MS })
  return data
}

export async function refineItinerarySuggestion(payload) {
  const { data } = await api.post('/ai/itineraries/refine', payload, { timeout: ITINERARY_SUGGESTION_TIMEOUT_MS })
  return data
}

export async function createItinerary(payload, { idempotencyKey } = {}) {
  const { data } = await api.post('/itineraries', payload, withIdempotencyKey(idempotencyKey))
  return data
}

export async function fetchItineraries() {
  const { data } = await api.get('/itineraries')
  return Array.isArray(data) ? data : data?.itineraries ?? []
}

export async function fetchItinerary(id) {
  const { data } = await api.get(`/itineraries/${encodeURIComponent(id)}`)
  return data?.itinerary ?? data
}

export async function updateItinerary(id, payload, { version } = {}) {
  const { data } = await api.patch(
    `/itineraries/${encodeURIComponent(id)}`,
    payload,
    withIfMatch(version),
  )
  return data
}

export async function deleteItinerary(id) {
  await api.delete(`/itineraries/${encodeURIComponent(id)}`)
}

export async function fetchDestinationsForProvinces(provinceIds) {
  const pages = await Promise.all(provinceIds.map(async (provinceId) => {
    const firstPage = await fetchDestinations({ provinceId, page: 1, pageSize: 100 })
    const totalPages = firstPage.pagination?.totalPages ?? 1
    const rest = await Promise.all(Array.from({ length: Math.max(totalPages - 1, 0) }, (_, index) => (
      fetchDestinations({ provinceId, page: index + 2, pageSize: 100 })
    )))
    return [firstPage, ...rest].flatMap((page) => page.destinations)
  }))

  return [...new Map(pages.flat().map((destination) => [destination.DD_MA, destination])).values()]
}
