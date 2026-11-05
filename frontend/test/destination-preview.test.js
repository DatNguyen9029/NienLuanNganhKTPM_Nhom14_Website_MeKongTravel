import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createDestinationPreviewData, destinationImagePreviewPlugin, DESTINATION_PREVIEW_PATH } from '../dev/destination-image-preview.js'
import { getDestinationImages } from '../src/pages/destinations/destination-images.js'

const require = createRequire(import.meta.url)
const { destinations } = require('../../backend/database/seed-data.js')

test('preview uses all real source records and image matches without inventing details or DB IDs', () => {
  const rows = createDestinationPreviewData()
  assert.equal(rows.length, 37)
  assert.equal(new Set(rows.map((row) => row.DD_MA)).size, 37)
  assert.equal(rows.reduce((n, row) => n + getDestinationImages(row).length, 0), 116)
  for (const [index, row] of rows.entries()) {
    const original = destinations[index]
    assert.ok(row.DD_MA.startsWith('preview-'))
    assert.deepEqual([row.DD_TEN, row.TT_TEN, row.LDD_TEN, row.DD_DIA_CHI, row.DD_MO_TA, row.DD_GIO_MO, row.DD_GIO_DONG, row.DD_CHI_PHI_THAM_KHAO, row.DD_THOI_GIAN_THAM_QUAN],
      [original.ten, original.tinhThanh, original.loai, original.diaChi, original.moTa, original.gioMo, original.gioDong, original.chiPhiThamKhao, original.thoiGianThamQuan])
  }
})

test('preview middleware is development-only and never intercepts production API/pages', async () => {
  const plugin = destinationImagePreviewPlugin()
  assert.equal(plugin.apply, 'serve')
  assert.equal(plugin.configurePreviewServer, undefined)
  let middleware
  plugin.configureServer({ middlewares: { use(fn) { middleware = fn } }, async transformIndexHtml(url, html) { return html } })
  for (const url of ['/api/destinations', '/destinations', '/admin/destinations', '/__dev/destination-images-extra']) {
    let passed = false
    await middleware({ url }, { end() { assert.fail('Intercepted production route') } }, () => { passed = true })
    assert.equal(passed, true)
  }
  let html
  await middleware({ url: `${DESTINATION_PREVIEW_PATH}/destinations/preview-test` }, { setHeader() {}, end(value) { html = value } }, (error) => { throw error })
  assert.ok(html.includes('/src/dev/DestinationImagePreview.jsx'))
  assert.equal(plugin.resolveId('unrelated'), undefined)
})
