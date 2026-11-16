import api from './api.js'
import { withIfMatch } from './version.js'

// Gọi API module địa điểm (T13–T16). api client đã unwrap { success, data } và tự gắn token,
// nên Admin gọi cùng endpoint public vẫn xem được địa điểm ngừng sử dụng.

export async function fetchDestinations(params, { signal } = {}) {
  const { data } = await api.get('/destinations', { params, signal })
  return {
    destinations: data?.destinations ?? [],
    pagination: data?.pagination ?? { page: 1, pageSize: params.pageSize, totalItems: 0, totalPages: 0 },
  }
}

export async function fetchDestination(id, { signal } = {}) {
  const { data } = await api.get(`/destinations/${encodeURIComponent(id)}`, { signal })
  return data
}

export async function fetchProvinces() {
  const { data } = await api.get('/provinces')
  return data?.provinces ?? []
}

export async function fetchDestinationTypes() {
  const { data } = await api.get('/destination-types')
  return data?.destinationTypes ?? []
}

export async function createDestination(payload) {
  const { data } = await api.post('/admin/destinations', payload)
  return data.destination
}

export async function updateDestination(id, payload, { version } = {}) {
  const { data } = await api.patch(
    `/admin/destinations/${encodeURIComponent(id)}`,
    payload,
    withIfMatch(version),
  )
  return data.destination
}

// T42: gửi một tệp ảnh ở field "image". Header multipart để axios không ép sang JSON,
// trình duyệt sẽ tự gắn boundary.
export async function uploadDestinationImage(id, file) {
  const formData = new FormData()
  formData.append('image', file)
  const { data } = await api.post(`/admin/destinations/${encodeURIComponent(id)}/image`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data.destination
}

export async function uploadDestinationImages(id, files) {
  const formData = new FormData()
  files.forEach((file) => formData.append('images', file))
  const { data } = await api.post(`/admin/destinations/${encodeURIComponent(id)}/images`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data.destination
}

export async function deleteDestinationImage(id, imageId) {
  const { data } = await api.delete(
    `/admin/destinations/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
  )
  return data.image
}

export async function replaceDestinationImage(id, imageId, file) {
  const formData = new FormData()
  formData.append('image', file)
  const { data } = await api.put(
    `/admin/destinations/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  )
  return data.destination
}

export async function setPrimaryDestinationImage(id, imageId) {
  const { data } = await api.post(
    `/admin/destinations/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}/primary`,
  )
  return data.destination
}

export async function reorderDestinationImages(id, imageIds) {
  const { data } = await api.put(`/admin/destinations/${encodeURIComponent(id)}/images/order`, { imageIds })
  return data.destination
}

// DELETE là chuyển sang NGUNG_SU_DUNG, không xóa vật lý.
export async function hideDestination(id, { version } = {}) {
  const { data } = await api.delete(
    `/admin/destinations/${encodeURIComponent(id)}`,
    withIfMatch(version),
  )
  return data.destination
}

export async function createDestinationType(payload) {
  const { data } = await api.post('/admin/destination-types', payload)
  return data.destinationType
}

export async function updateDestinationType(id, payload) {
  const { data } = await api.patch(`/admin/destination-types/${encodeURIComponent(id)}`, payload)
  return data.destinationType
}

export async function deleteDestinationType(id) {
  await api.delete(`/admin/destination-types/${encodeURIComponent(id)}`)
}
