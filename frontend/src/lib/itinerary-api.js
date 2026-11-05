import api from './api.js'
import { fetchDestinations } from './destination-api.js'

export async function fetchItinerarySuggestion(payload) {
  // Backend kết thúc xử lý AI trong 30 giây; chừa 2 giây để lỗi/response truyền về UI.
  const { data } = await api.post('/ai/itineraries/suggestions', payload, { timeout: 32000 })
  return data
}

export async function createItinerary(payload) {
  const { data } = await api.post('/itineraries', payload)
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

export async function updateItinerary(id, payload) {
  const { data } = await api.patch(`/itineraries/${encodeURIComponent(id)}`, payload)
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
