// Existing contributor assets; never persist these presentation fallbacks to the API.
const folder = (name, files) => files.map((file) => `${name}/${file}`)
const photos = (name, ...numbers) => folder(name, ['images.jpg', ...numbers.map((n) => `images (${n}).jpg`)])
const pair = (name) => folder(name, ['anh1.jpg', 'anh2.jpg'])
const numbered = (name, count = 4) => Array.from({ length: count }, (_, i) => `${name}_${i + 1}.jpg`)

// Exact seed names + province disambiguate records; DB IDs are generated UUIDs.
const rows = [
  ['Chợ nổi Cái Răng', 'Cần Thơ', 'Đô', photos('cho_noi_cai_rang', 2)],
  ['Bến Ninh Kiều', 'Cần Thơ', 'Đô', photos('ben ninh kieu', 1, 3)],
  ['Nhà cổ Bình Thủy', 'Cần Thơ', 'Duy', numbered('nha_co_binh_thuy')],
  ['Thiền viện Trúc Lâm Phương Nam', 'Cần Thơ', 'Duy', numbered('thien_vien_truc_lam_phuong_nam')],
  ['Làng nổi Tân Lập', 'Long An', 'Duy', numbered('lang_noi_tan_lap')],
  ['Nhà trăm cột', 'Long An', 'Duy', numbered('nha_tram_cot')],
  ['Chùa Vĩnh Tràng', 'Tiền Giang', 'Đô', photos('chua vinh trang', 1, 2)],
  ['Cù lao Thới Sơn', 'Tiền Giang', 'Đô', pair('cu_lao_thoi_son')],
  ['Chợ nổi Cái Bè', 'Tiền Giang', 'Đô', photos('cho_noi_cai_be', 1)],
  ['Cồn Phụng', 'Bến Tre', 'Đô', pair('con_phung')],
  ['Làng nghề kẹo dừa Bến Tre', 'Bến Tre', 'Duy', numbered('lang_nghe_keo_dua_ben_tre', 3)],
  ['Cù lao An Bình', 'Vĩnh Long', 'Đô', pair('cu_lao_an_binh')],
  ['Văn Thánh Miếu Vĩnh Long', 'Vĩnh Long', 'Duy', numbered('van_thanh_mieu_vinh_long')],
  ['Làng gốm Mang Thít', 'Vĩnh Long', 'Duy', numbered('lang_gom_mang_thit')],
  ['Ao Bà Om', 'Trà Vinh', 'Đô', photos('ao ba om', 1, 2)],
  ['Chùa Âng', 'Trà Vinh', 'Đô', photos('chua ang', 2)],
  ['Biển Ba Động', 'Trà Vinh', 'Đô', photos('bien ba dong', 1, 3)],
  ['Vườn quốc gia Tràm Chim', 'Đồng Tháp', 'Duy', numbered('vqg_tram_chim')],
  ['Làng hoa Sa Đéc', 'Đồng Tháp', 'Duy', numbered('lang_hoa_sa_dec')],
  ['Nhà cổ Huỳnh Thủy Lê', 'Đồng Tháp', 'Duy', numbered('nha_co_huynh_thuy_le', 3)],
  ['Khu di tích Gò Tháp', 'Đồng Tháp', 'Đô', folder('go_thap', ['go_thap1.webp', 'Di tích đền Thần Mặt Trời.jpeg', 'Đền thần Vishnu.png'])],
  ['Rừng tràm Trà Sư', 'An Giang', 'Duy', numbered('rung_tram_tra_su')],
  ['Miếu Bà Chúa Xứ Núi Sam', 'An Giang', 'Duy', numbered('mieu_ba_chua_xu_nui_sam')],
  ['Núi Cấm', 'An Giang', 'Duy', numbered('nui_cam')],
  ['Chợ nổi Long Xuyên', 'An Giang', 'Đô', photos('cho_noi_long-xuyen', 1)],
  ['Bãi Sao', 'Kiên Giang', 'Đô', photos('bai sao', 1, 2)],
  ['Cáp treo Hòn Thơm', 'Kiên Giang', 'Đô', pair('cap_treo_hon_thom')],
  ['Mũi Nai Hà Tiên', 'Kiên Giang', 'Duy', numbered('mui_nai_ha_tien')],
  ['Chợ nổi Ngã Bảy', 'Hậu Giang', 'Đô', photos('cho_noi_nga_bay', 2)],
  ['Khu bảo tồn thiên nhiên Lung Ngọc Hoàng', 'Hậu Giang', 'Đô', pair('lung_ngoc_hoang')],
  ['Chùa Dơi', 'Sóc Trăng', 'Đô', photos('chua doi', 1, 3)],
  ['Chùa Chén Kiểu', 'Sóc Trăng', 'Đô', photos('chua chen kieu', 1, 2)],
  ['Nhà Công tử Bạc Liêu', 'Bạc Liêu', 'Duy', numbered('nha_cong_tu_bac_lieu')],
  ['Cánh đồng điện gió Bạc Liêu', 'Bạc Liêu', 'Đô', photos('canh_dong_dien_gio_bl', 1)],
  ['Khu lưu niệm Cao Văn Lầu', 'Bạc Liêu', 'Duy', numbered('khu_tuong_niem_cao_van_lau')],
  ['Mũi Cà Mau', 'Cà Mau', 'Duy', numbered('mui_ca_mau')],
  ['Vườn quốc gia U Minh Hạ', 'Cà Mau', 'Duy', numbered('vqg_u_minh_ha')],
]

export const normalizeDestinationImageName = (value) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const key = (name, province) => `${normalizeDestinationImageName(province)}|${normalizeDestinationImageName(name)}`

export const destinationImageCatalog = rows.map(([name, province, contributor, files]) => ({
  name, province, contributor,
  urls: files.map((file) => `/images/destinations/${file.split('/').map(encodeURIComponent).join('/')}`),
}))
const byNameAndProvince = new Map(destinationImageCatalog.map((entry) => [key(entry.name, entry.province), entry.urls]))

export function getDestinationImages(destination = {}) {
  const local = byNameAndProvince.get(key(destination.DD_TEN, destination.TT_TEN)) ?? []
  const candidates = [
    { DDHA_MA: 'cover', DDHA_URL: destination.DD_HINH_ANH_URL },
    ...(Array.isArray(destination.DD_HINH_ANH_LIST) ? destination.DD_HINH_ANH_LIST : []),
    ...local.map((url) => ({ DDHA_MA: `local:${url}`, DDHA_URL: url })),
  ]
  const seen = new Set()
  return candidates.filter((image) => {
    if (typeof image?.DDHA_URL !== 'string' || !image.DDHA_URL.trim()) return false
    let url = image.DDHA_URL
    try { url = decodeURI(url) } catch { /* Keep malformed existing URLs for the image error fallback. */ }
    if (seen.has(url)) return false
    seen.add(url)
    return true
  })
}

export const getDestinationCover = (destination) => getDestinationImages(destination)[0]?.DDHA_URL
