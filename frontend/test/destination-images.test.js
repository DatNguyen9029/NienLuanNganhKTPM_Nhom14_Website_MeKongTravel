import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  destinationImageCatalog,
  getDestinationCover,
  getDestinationImages,
  normalizeDestinationImageName,
} from '../src/pages/destinations/destination-images.js'

const require = createRequire(import.meta.url)
const { destinations } = require('../../backend/database/seed-data.js')
const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const imageDir = path.join(publicDir, 'images', 'destinations')
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
  entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
))

test('all 37 seed destinations match one exact name/province entry; all 116 contributed files are used', () => {
  assert.equal(destinationImageCatalog.length, destinations.length)
  const keys = destinationImageCatalog.map(({ name, province }) => `${name}|${province}`)
  assert.equal(new Set(keys).size, keys.length)
  const urls = destinationImageCatalog.flatMap((entry) => entry.urls)
  assert.equal(urls.length, 116)
  assert.equal(new Set(urls).size, urls.length)
  assert.deepEqual(new Set(urls.map((url) => path.join(publicDir, decodeURIComponent(url)))), new Set(walk(imageDir)))
  for (const destination of destinations) {
    const matches = destinationImageCatalog.filter((entry) => entry.name === destination.ten && entry.province === destination.tinhThanh)
    assert.equal(matches.length, 1, destination.ten)
    const images = getDestinationImages({ DD_TEN: destination.ten, TT_TEN: destination.tinhThanh })
    assert.ok(images.length >= 2)
    assert.deepEqual(images.map((image) => image.DDHA_URL), matches[0].urls)
  }
  assert.deepEqual(destinationImageCatalog.reduce((totals, entry) => {
    totals[entry.contributor] = (totals[entry.contributor] ?? 0) + entry.urls.length
    return totals
  }, {}), { 'Đô': 46, Duy: 70 })
})

test('every encoded URL uses exact on-disk casing and resolves to nonempty JPEG, PNG or WebP data', () => {
  for (const { urls } of destinationImageCatalog) {
    for (const url of urls) {
      assert.equal(new URL(url, 'http://localhost').pathname, url)
      let current = publicDir
      for (const part of decodeURIComponent(url).split('/').filter(Boolean)) {
        assert.ok(fs.readdirSync(current).includes(part), `${url}: wrong case or missing file`)
        current = path.join(current, part)
      }
      const bytes = fs.readFileSync(current)
      const jpeg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
      assert.ok(jpeg || png || webp, `${url}: invalid image signature`)
    }
  }
})

test('Vietnamese normalization tolerates accents, case, separators and whitespace without fuzzy matching', () => {
  assert.equal(normalizeDestinationImageName('  CÁNH_ĐỒNG-ĐIỆN GIÓ  '), 'canh dong dien gio')
  const images = getDestinationImages({ DD_TEN: '  cho_noi-cai RANG ', TT_TEN: 'CAN THO' })
  assert.equal(images.length, 2)
  for (const destination of [
    { DD_TEN: 'Chợ nổi Cái Răng', TT_TEN: 'Tiền Giang' },
    { DD_TEN: 'Chợ nổi Cái Răng' },
    { DD_TEN: 'Cái Răng', TT_TEN: 'Cần Thơ' },
    { DD_MA: 'unknown' },
  ]) assert.deepEqual(getDestinationImages(destination), [])
})

test('API cover/gallery remain first and unchanged; contributed gallery is appended without duplicates', () => {
  const originalImage = Object.freeze({ DDHA_MA: 'uploaded', DDHA_URL: '/uploads/custom.jpg', DDHA_THU_TU: 1 })
  const destination = Object.freeze({
    DD_MA: 'db-uuid', DD_TEN: 'Chợ nổi Cái Răng', TT_TEN: 'Cần Thơ',
    DD_HINH_ANH_URL: '/uploads/cover.jpg',
    DD_HINH_ANH_LIST: Object.freeze([
      Object.freeze({ DDHA_URL: '/uploads/cover.jpg' }), originalImage,
      Object.freeze({ DDHA_URL: '/images/destinations/cho_noi_cai_rang/images.jpg' }),
    ]),
  })
  const images = getDestinationImages(destination)
  assert.equal(getDestinationCover(destination), '/uploads/cover.jpg')
  assert.equal(images.length, 4)
  assert.equal(images[1], originalImage)
  assert.equal(destination.DD_HINH_ANH_LIST.length, 3)
})

test('raw and encoded local paths deduplicate; gallery-only and unknown destinations keep API images', () => {
  const images = getDestinationImages({
    DD_TEN: 'Bến Ninh Kiều', TT_TEN: 'Cần Thơ',
    DD_HINH_ANH_URL: '/images/destinations/ben ninh kieu/images.jpg',
  })
  assert.equal(images.length, 3)
  assert.equal(images[0].DDHA_MA, 'cover')
  assert.equal(getDestinationCover({ DD_HINH_ANH_LIST: [{ DDHA_URL: '/custom.jpg' }] }), '/custom.jpg')
  assert.deepEqual(getDestinationImages({ DD_HINH_ANH_LIST: [null, {}, { DDHA_URL: '' }] }), [])
  assert.equal(getDestinationCover({}), undefined)
})
