import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  destinationImageCatalog,
  getDestinationCover,
  getDestinationImageSummary,
  getDestinationImages,
  isManageableDestinationImage,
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

test('API cover/gallery take precedence over bundled fallback and remain deduplicated', () => {
  const originalImage = Object.freeze({ DDHA_MA: 'uploaded', DDHA_URL: '/uploads/destination-images/custom.jpg', DDHA_THU_TU: 1 })
  const destination = Object.freeze({
    DD_MA: 'db-uuid', DD_TEN: 'Chợ nổi Cái Răng', TT_TEN: 'Cần Thơ',
    DD_HINH_ANH_URL: '/uploads/destination-images/cover.jpg',
    DD_HINH_ANH_LIST: Object.freeze([
      Object.freeze({ DDHA_URL: '/uploads/destination-images/cover.jpg' }), originalImage,
      Object.freeze({ DDHA_URL: '/images/destinations/cho_noi_cai_rang/images.jpg' }),
    ]),
  })
  const images = getDestinationImages(destination)
  assert.equal(getDestinationCover(destination), '/uploads/destination-images/cover.jpg')
  assert.equal(images.length, 2)
  assert.equal(images[0].DDHA_SOURCE, 'uploaded')
  assert.equal(images[0].DDHA_PRIMARY, true)
  assert.equal(images[1].DDHA_MA, originalImage.DDHA_MA)
  assert.equal(images[1].DDHA_SOURCE, 'uploaded')
  assert.equal(isManageableDestinationImage(images[1]), true)
  assert.equal(isManageableDestinationImage(images[0]), true)
  assert.equal(destination.DD_HINH_ANH_LIST.length, 3)
})

test('raw and encoded local paths deduplicate; gallery-only and unknown destinations keep API images', () => {
  const images = getDestinationImages({
    DD_TEN: 'Bến Ninh Kiều', TT_TEN: 'Cần Thơ',
    DD_HINH_ANH_URL: '/images/destinations/ben ninh kieu/images.jpg',
  })
  assert.equal(images.length, 3)
  assert.match(images[0].DDHA_MA, /^local:/)
  assert.equal(getDestinationCover({ DD_HINH_ANH_LIST: [{ DDHA_URL: '/custom.jpg' }] }), '/custom.jpg')
  assert.deepEqual(getDestinationImages({ DD_HINH_ANH_LIST: [null, {}, { DDHA_URL: '' }] }), [])
  assert.equal(getDestinationCover({}), undefined)
})

test('null destination input safely resolves to an empty image list', () => {
  assert.deepEqual(getDestinationImages(null), [])
  assert.equal(getDestinationCover(null), undefined)
  assert.deepEqual(getDestinationImageSummary(null), { primary: null, total: 0, images: [] })
})

test('bundled catalog is read-only fallback and image summary uses the same public resolution rules', () => {
  const destination = { DD_TEN: 'Bến Ninh Kiều', TT_TEN: 'Cần Thơ' }
  const summary = getDestinationImageSummary(destination)
  assert.equal(summary.total, 3)
  assert.equal(summary.primary, summary.images[0])
  assert.equal(summary.primary.DDHA_PRIMARY, true)
  assert.ok(summary.images.every((image) => image.DDHA_SOURCE === 'bundled'))
  assert.ok(summary.images.every((image) => !isManageableDestinationImage(image)))
})

test('API primary covers are manageable; remote API images are not mislabeled as bundled', () => {
  const images = getDestinationImages({
    DD_HINH_ANH_URL: 'https://example.com/cover.jpg',
    DD_HINH_ANH_LIST: [
      { DDHA_MA: null, DDHA_URL: 'https://example.com/cover.jpg', DDHA_THU_TU: 0 },
      { DDHA_MA: 'gallery-1', DDHA_URL: '/uploads/destination-images/one.webp', DDHA_THU_TU: 1 },
    ],
  })
  assert.deepEqual(images.map((image) => image.DDHA_SOURCE), ['api', 'uploaded'])
  assert.deepEqual(images.map(isManageableDestinationImage), [true, true])
})

test('first ordered API gallery image is the public primary when no cover is set and remains deletable by its API ID', () => {
  const images = getDestinationImages({
    DD_HINH_ANH_LIST: [
      { DDHA_MA: 'gallery-1', DDHA_URL: '/uploads/destination-images/one.webp', DDHA_THU_TU: 1 },
      { DDHA_MA: 'gallery-2', DDHA_URL: '/uploads/destination-images/two.webp', DDHA_THU_TU: 2 },
    ],
  })
  assert.deepEqual(images.map((image) => image.DDHA_PRIMARY), [true, false])
  assert.deepEqual(images.map(isManageableDestinationImage), [true, true])
  assert.equal(getDestinationCover({ DD_HINH_ANH_LIST: images }), images[0].DDHA_URL)
})

test('primary cover and matching API gallery row resolve once while preserving the manageable row ID', () => {
  const images = getDestinationImages({
    DD_HINH_ANH_URL: '/uploads/destination-images/primary.webp',
    DD_HINH_ANH_LIST: [
      { DDHA_MA: null, DDHA_URL: '/uploads/destination-images/primary.webp', DDHA_THU_TU: 0 },
      { DDHA_MA: 'primary-row', DDHA_URL: '/uploads/destination-images/primary.webp', DDHA_THU_TU: 1 },
      { DDHA_MA: 'other-row', DDHA_URL: '/uploads/destination-images/other.webp', DDHA_THU_TU: 2 },
    ],
  })
  assert.equal(images.length, 2)
  assert.equal(images[0].DDHA_MA, 'primary-row')
  assert.equal(images[0].DDHA_PRIMARY, true)
  assert.equal(isManageableDestinationImage(images[0]), true)
})

test('catalog-imported managed images are distinct from Admin uploads and remain manageable', () => {
  const image = getDestinationImages({
    DD_HINH_ANH_LIST: [{
      DDHA_MA: 'catalog-imported-row',
      DDHA_URL: '/uploads/destination-images/3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b--Ảnh gốc.jpg',
      DDHA_THU_TU: 1,
    }],
  })[0]
  assert.equal(image.DDHA_SOURCE, 'imported')
  assert.equal(isManageableDestinationImage(image), true)
})

test('a refreshed public list switches to uploaded API gallery images, then falls back to bundled images after deletion', () => {
  const base = { DD_TEN: 'Bến Ninh Kiều', TT_TEN: 'Cần Thơ', DD_HINH_ANH_URL: null }
  const initial = getDestinationImageSummary(base)
  assert.equal(initial.primary.DDHA_SOURCE, 'bundled')

  const refreshedAfterUpload = getDestinationImageSummary({
    ...base,
    DD_HINH_ANH_LIST: [{
      DDHA_MA: 'uploaded-1',
      DDHA_URL: 'http://localhost:3001/uploads/destination-images/new.jpg',
      DDHA_THU_TU: 1,
    }],
  })
  assert.equal(refreshedAfterUpload.total, 1)
  assert.equal(refreshedAfterUpload.primary.DDHA_SOURCE, 'uploaded')
  assert.equal(refreshedAfterUpload.primary.DDHA_URL, 'http://localhost:3001/uploads/destination-images/new.jpg')

  const refreshedAfterDelete = getDestinationImageSummary({ ...base, DD_HINH_ANH_LIST: [] })
  assert.equal(refreshedAfterDelete.primary.DDHA_SOURCE, 'bundled')
  assert.equal(refreshedAfterDelete.total, initial.total)
})
