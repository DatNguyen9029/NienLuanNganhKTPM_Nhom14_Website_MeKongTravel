import { createRequire } from 'node:module'
import { normalizeDestinationImageName } from '../src/pages/destinations/destination-images.js'

const require = createRequire(import.meta.url)
export const DESTINATION_PREVIEW_PATH = '/__dev/destination-images'
const virtualId = 'virtual:destination-image-preview'

// Presentation-only IDs; every descriptive field comes from existing source data.
export function createDestinationPreviewData() {
  // Chỉ cần dữ liệu seed khi plugin dev thực sự chạy; nhờ vậy build production
  // của frontend không phụ thuộc vào thư mục backend.
  const { destinations } = require('../../backend/database/seed-data.js')
  return destinations.map((destination) => ({
    DD_MA: `preview-${normalizeDestinationImageName(`${destination.tinhThanh} ${destination.ten}`).replaceAll(' ', '-')}`,
    DD_TEN: destination.ten,
    TT_TEN: destination.tinhThanh,
    LDD_TEN: destination.loai,
    DD_DIA_CHI: destination.diaChi,
    DD_MO_TA: destination.moTa,
    DD_GIO_MO: destination.gioMo,
    DD_GIO_DONG: destination.gioDong,
    DD_CHI_PHI_THAM_KHAO: destination.chiPhiThamKhao,
    DD_THOI_GIAN_THAM_QUAN: destination.thoiGianThamQuan,
  }))
}

export function destinationImagePreviewPlugin() {
  return {
    name: 'development-destination-image-preview',
    apply: 'serve',
    resolveId(id) {
      if (id === virtualId) return `\0${virtualId}`
    },
    load(id) {
      if (id === `\0${virtualId}`) return `export default ${JSON.stringify(createDestinationPreviewData())}`
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url?.split('?')[0]
        if (pathname !== DESTINATION_PREVIEW_PATH && !pathname?.startsWith(`${DESTINATION_PREVIEW_PATH}/`)) return next()
        try {
          const html = await server.transformIndexHtml(req.url, '<!doctype html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Xem trước ảnh điểm đến — Development</title></head><body><div id="root"></div><script type="module" src="/src/dev/DestinationImagePreview.jsx"></script></body></html>')
          res.statusCode = 200
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(html)
        } catch (error) { next(error) }
      })
    },
  }
}
