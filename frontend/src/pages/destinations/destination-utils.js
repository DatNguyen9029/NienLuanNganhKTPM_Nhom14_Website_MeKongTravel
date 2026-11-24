import { formatVietnamDate } from '../../lib/date-time.js'

export const PUBLIC_PAGE_SIZE = 12
export const ADMIN_PAGE_SIZE = 20
export const KEYWORD_MAX_LENGTH = 100
export const MISSING_TEXT = 'Đang cập nhật'

// Bảng TINH_THANH giữ 13 tỉnh ĐBSCL cũ làm khu vực du lịch. Từ 1/7/2025 (Nghị quyết 202/2025/QH15)
// các tỉnh này được sắp xếp lại; giao diện hiện thêm tỉnh/thành hiện nay để người dùng không hiểu nhầm.
export const AREA_LABEL = 'Khu vực (tỉnh cũ)'
export const CURRENT_PROVINCE_BY_AREA = {
  'An Giang': 'An Giang',
  'Kiên Giang': 'An Giang',
  'Bạc Liêu': 'Cà Mau',
  'Cà Mau': 'Cà Mau',
  'Cần Thơ': 'TP. Cần Thơ',
  'Hậu Giang': 'TP. Cần Thơ',
  'Sóc Trăng': 'TP. Cần Thơ',
  'Bến Tre': 'Vĩnh Long',
  'Trà Vinh': 'Vĩnh Long',
  'Vĩnh Long': 'Vĩnh Long',
  'Tiền Giang': 'Đồng Tháp',
  'Đồng Tháp': 'Đồng Tháp',
  'Long An': 'Tây Ninh',
}

// "Kiên Giang" -> "Kiên Giang (nay thuộc An Giang)"; khu vực trùng tên tỉnh mới hoặc chưa có trong bảng thì giữ nguyên.
export function formatAreaLabel(areaName) {
  if (!areaName) return MISSING_TEXT
  const current = CURRENT_PROVINCE_BY_AREA[areaName]
  if (!current || current.replace(/^TP\. /, '') === areaName) return areaName
  return `${areaName} (nay thuộc ${current})`
}

// Mỗi địa điểm hiện song song 2 dòng địa chỉ: địa chỉ cũ (DD_DIA_CHI, còn cấp huyện, tỉnh trước sắp xếp)
// và địa chỉ mới (DD_DIA_CHI_MOI, theo đơn vị hành chính từ 1/7/2025). Thiếu dòng nào thì ghi "Đang cập nhật".
export const OLD_ADDRESS_LABEL = 'Địa chỉ cũ'
export const NEW_ADDRESS_LABEL = 'Địa chỉ mới'

export function getAddressLines(oldAddress, newAddress) {
  return [
    { key: 'old', label: OLD_ADDRESS_LABEL, value: textOrMissing(oldAddress) },
    { key: 'new', label: NEW_ADDRESS_LABEL, value: textOrMissing(newAddress) },
  ]
}

export const DESTINATION_STATUS = {
  ACTIVE: 'HOAT_DONG',
  HIDDEN: 'NGUNG_SU_DUNG',
}

export const STATUS_LABELS = {
  [DESTINATION_STATUS.ACTIVE]: 'Đang hoạt động',
  [DESTINATION_STATUS.HIDDEN]: 'Ngừng sử dụng',
}

export const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Tên A–Z' },
  { value: 'cost_asc', label: 'Chi phí tăng dần' },
  { value: 'updated_desc', label: 'Mới cập nhật' },
]

const SORT_VALUES = new Set(SORT_OPTIONS.map(({ value }) => value))
const STATUS_VALUES = new Set(Object.values(DESTINATION_STATUS))

const toPositiveInt = (value, fallback) => {
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 ? number : fallback
}

// Đọc bộ lọc từ URL để F5, quay lại từ trang chi tiết và chia sẻ link đều giữ nguyên kết quả.
export function readDestinationFilters(searchParams, { allowStatus = false } = {}) {
  const sort = searchParams.get('sort') || ''
  const status = searchParams.get('status') || ''
  return {
    keyword: (searchParams.get('keyword') || '').slice(0, KEYWORD_MAX_LENGTH),
    provinceId: searchParams.get('provinceId') || '',
    typeId: searchParams.get('typeId') || '',
    sort: SORT_VALUES.has(sort) ? sort : '',
    status: allowStatus && STATUS_VALUES.has(status) ? status : '',
    page: toPositiveInt(searchParams.get('page'), 1),
  }
}

// Chỉ ghi các giá trị có nghĩa lên URL; page=1 được bỏ để URL gọn.
export function toSearchParams(filters) {
  const params = new URLSearchParams()
  for (const key of ['keyword', 'provinceId', 'typeId', 'status', 'sort']) {
    const value = typeof filters[key] === 'string' ? filters[key].trim() : filters[key]
    if (value) params.set(key, value)
  }
  if (filters.page > 1) params.set('page', String(filters.page))
  return params
}

// Tham số gửi cho GET /destinations theo contract backend.
export function toListQuery(filters, pageSize) {
  const query = { page: filters.page || 1, pageSize }
  for (const key of ['keyword', 'provinceId', 'typeId', 'status', 'sort']) {
    const value = typeof filters[key] === 'string' ? filters[key].trim() : filters[key]
    if (value) query[key] = value
  }
  return query
}

export function hasActiveFilters(filters) {
  return Boolean(filters.keyword?.trim() || filters.provinceId || filters.typeId || filters.status)
}

// UC-05: phân biệt CSDL chưa có địa điểm với tra cứu không có kết quả.
export function getEmptyMessage(filters) {
  return hasActiveFilters(filters) ? 'Không tìm thấy địa điểm phù hợp' : 'Chưa có địa điểm du lịch'
}

export function formatCost(value) {
  if (value === null || value === undefined || value === '') return MISSING_TEXT
  const number = Number(value)
  if (!Number.isFinite(number)) return MISSING_TEXT
  if (number === 0) return 'Miễn phí'
  return `${number.toLocaleString('vi-VN')} đ`
}

export function formatDuration(hours) {
  if (hours === null || hours === undefined || hours === '') return MISSING_TEXT
  const number = Number(hours)
  if (!Number.isFinite(number) || number <= 0) return MISSING_TEXT
  return `${number.toLocaleString('vi-VN')} giờ`
}

// MySQL TIME trả "HH:mm:ss"; chỉ hiển thị HH:mm.
export function formatTime(value) {
  if (!value) return null
  const match = /^(\d{2}):(\d{2})/.exec(String(value))
  return match ? `${match[1]}:${match[2]}` : null
}

export function formatOpeningHours(open, close) {
  const from = formatTime(open)
  const to = formatTime(close)
  if (from && to) return `${from} – ${to}`
  if (from) return `Từ ${from}`
  if (to) return `Đến ${to}`
  return MISSING_TEXT
}

export function formatDateTime(value) {
  if (!value) return MISSING_TEXT
  const day = formatVietnamDate(value, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const time = formatVietnamDate(value, { hour: '2-digit', minute: '2-digit' })
  if (!day || !time) return MISSING_TEXT
  return `${day} ${time}`
}

export function textOrMissing(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : MISSING_TEXT
}

// Đổi bản ghi DIA_DIEM sang giá trị form Admin.
export function toDestinationFormValues(destination) {
  if (!destination) {
    return { trangThai: DESTINATION_STATUS.ACTIVE }
  }
  return {
    ten: destination.DD_TEN,
    loaiMa: destination.LDD_MA,
    tinhThanhMa: destination.TT_MA,
    diaChi: destination.DD_DIA_CHI,
    diaChiMoi: destination.DD_DIA_CHI_MOI || '',
    moTa: destination.DD_MO_TA,
    hinhAnhUrl: destination.DD_HINH_ANH_URL || '',
    gioMo: formatTime(destination.DD_GIO_MO) || '',
    gioDong: formatTime(destination.DD_GIO_DONG) || '',
    chiPhiThamKhao: destination.DD_CHI_PHI_THAM_KHAO ?? null,
    thoiGianThamQuan: destination.DD_THOI_GIAN_THAM_QUAN === null || destination.DD_THOI_GIAN_THAM_QUAN === undefined
      ? null
      : Number(destination.DD_THOI_GIAN_THAM_QUAN),
    trangThai: destination.DD_TRANG_THAI,
  }
}

const OPTIONAL_FIELDS = ['diaChiMoi', 'hinhAnhUrl', 'gioMo', 'gioDong', 'chiPhiThamKhao', 'thoiGianThamQuan']

// Tạo payload đúng contract POST/PATCH /admin/destinations: trim chuỗi, ô trống gửi null để xóa giá trị.
// Khi sửa (initial có giá trị) chỉ gửi field đã thay đổi.
const normalizeFormValue = (key, raw) => {
  const value = typeof raw === 'string' ? raw.trim() : raw
  if (OPTIONAL_FIELDS.includes(key) && (value === '' || value === null || value === undefined)) {
    return key === 'hinhAnhUrl' ? '' : null
  }
  return value
}

export function toDestinationPayload(values, initial = null) {
  const payload = {}
  for (const [key, raw] of Object.entries(values)) {
    if (raw === undefined && !OPTIONAL_FIELDS.includes(key)) continue
    payload[key] = normalizeFormValue(key, raw)
  }

  if (!initial) {
    for (const key of OPTIONAL_FIELDS) {
      if (payload[key] === null || payload[key] === '') delete payload[key]
    }
    return payload
  }

  const changed = {}
  for (const [key, value] of Object.entries(payload)) {
    if (value !== normalizeFormValue(key, initial[key])) changed[key] = value
  }
  return changed
}

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function validateTimeRange(open, close) {
  if (!open || !close || !TIME_PATTERN.test(open) || !TIME_PATTERN.test(close)) return true
  return open < close
}

export function isHttpUrl(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export const MAX_IMAGE_SIZE = 2 * 1024 * 1024
export const IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const IMAGE_EXTENSION = /\.(jpe?g|png|webp)$/i

// Kiểm tra sơ bộ trước khi upload; backend vẫn kiểm tra lại theo nội dung tệp.
export function validateImageFile(file) {
  if (!file) return 'Vui lòng chọn ảnh'
  const typeOk = file.type ? IMAGE_TYPES.has(file.type) : IMAGE_EXTENSION.test(file.name || '')
  if (!typeOk) return 'Chỉ nhận ảnh JPG, PNG hoặc WebP'
  if (file.size > MAX_IMAGE_SIZE) return 'Ảnh không được vượt quá 2 MB'
  return null
}

// So trùng tên loại không phân biệt hoa thường và khoảng trắng thừa (UC-14).
export function isDuplicateTypeName(name, types, currentId = null) {
  const normalized = (name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi')
  if (!normalized) return false
  return types.some((type) => (
    type.LDD_MA !== currentId
    && type.LDD_TEN.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi') === normalized
  ))
}

export function getDestinationErrorMessage(error, fallback = 'Không thể xử lý yêu cầu. Vui lòng thử lại.') {
  if (!error) return fallback
  switch (error.code) {
    case 'DESTINATION_EXISTS':
      return error.message || 'Khu vực này đã có địa điểm cùng tên.'
    case 'DESTINATION_TYPE_EXISTS':
      return 'Tên loại địa điểm đã tồn tại.'
    case 'DESTINATION_TYPE_IN_USE':
      return error.message || 'Loại địa điểm đang được sử dụng nên không thể xóa.'
    case 'DESTINATION_IMAGE_TOO_LARGE':
      return 'Ảnh không được vượt quá 2 MB.'
    case 'DESTINATION_IMAGE_INVALID_TYPE':
      return 'Ảnh chỉ nhận định dạng JPG, PNG hoặc WebP.'
    case 'DESTINATION_IMAGE_REQUIRED':
    case 'DESTINATION_IMAGE_UPLOAD_INVALID':
      return 'Không đọc được tệp ảnh. Hãy chọn lại ảnh.'
    case 'RESOURCE_NOT_FOUND':
      return 'Dữ liệu không còn tồn tại. Hãy tải lại danh sách.'
    default:
      break
  }
  if (error.kind === 'network') return 'Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.'
  if (error.kind === 'timeout') return 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.'
  if (error.kind === 'server') return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  return error.message || fallback
}
