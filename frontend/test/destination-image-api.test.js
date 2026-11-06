import test from 'node:test'
import assert from 'node:assert/strict'
import api from '../src/lib/api.js'
import {
  deleteDestinationImage,
  reorderDestinationImages,
  replaceDestinationImage,
  setPrimaryDestinationImage,
  uploadDestinationImages,
} from '../src/lib/destination-api.js'

test('Admin image APIs use the existing upload/delete routes and the supported primary/order operations', async (t) => {
  const calls = []
  const destination = { DD_MA: 'destination-1', DD_HINH_ANH_URL: '/uploads/new-cover.jpg' }
  t.mock.method(api, 'post', async (url, body, options) => {
    calls.push({ method: 'POST', url, body, options })
    return { data: { destination } }
  })
  t.mock.method(api, 'put', async (url, body, options) => {
    calls.push({ method: 'PUT', url, body, options })
    return { data: { destination } }
  })
  t.mock.method(api, 'delete', async (url) => {
    calls.push({ method: 'DELETE', url })
    return { data: { image: { DDHA_MA: 'image-1' } } }
  })

  const file = new Blob(['replacement'], { type: 'image/jpeg' })
  assert.equal(await replaceDestinationImage('destination-1', 'image-1', file), destination)
  assert.equal(await setPrimaryDestinationImage('destination-1', 'image-1'), destination)
  assert.equal(await reorderDestinationImages('destination-1', ['image-2', 'image-1']), destination)
  assert.deepEqual(await deleteDestinationImage('destination-1', 'image-1'), { DDHA_MA: 'image-1' })
  assert.equal(await uploadDestinationImages('destination-1', [file]), destination)

  assert.deepEqual(calls.map(({ method, url }) => [method, url]), [
    ['PUT', '/admin/destinations/destination-1/images/image-1'],
    ['POST', '/admin/destinations/destination-1/images/image-1/primary'],
    ['PUT', '/admin/destinations/destination-1/images/order'],
    ['DELETE', '/admin/destinations/destination-1/images/image-1'],
    ['POST', '/admin/destinations/destination-1/images'],
  ])
  assert.equal(calls[0].body.get('image').type, 'image/jpeg')
  assert.deepEqual(calls[2].body, { imageIds: ['image-2', 'image-1'] })
  assert.equal(calls[4].body.getAll('images').length, 1)
})
