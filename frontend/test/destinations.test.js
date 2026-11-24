import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ADMIN_PAGE_SIZE,
  MISSING_TEXT,
  getAddressLines,
  PUBLIC_PAGE_SIZE,
  CURRENT_PROVINCE_BY_AREA,
  formatAreaLabel,
  formatCost,
  formatDuration,
  formatOpeningHours,
  getDestinationErrorMessage,
  getEmptyMessage,
  isDuplicateTypeName,
  isHttpUrl,
  readDestinationFilters,
  textOrMissing,
  toDestinationFormValues,
  toDestinationPayload,
  toListQuery,
  toSearchParams,
  validateImageFile,
  validateTimeRange,
} from '../src/pages/destinations/destination-utils.js'

test('UC-05/06: bộ lọc đọc từ URL, bỏ giá trị lạ và giữ khi chuyển trang', () => {
  const filters = readDestinationFilters(new URLSearchParams(
    'keyword=cai%20rang&provinceId=tt-1&typeId=ldd-2&sort=cost_asc&page=3&status=NGUNG_SU_DUNG',
  ))
  assert.deepEqual(filters, {
    keyword: 'cai rang',
    provinceId: 'tt-1',
    typeId: 'ldd-2',
    sort: 'cost_asc',
    status: '',
    page: 3,
  })

  const invalid = readDestinationFilters(new URLSearchParams(`sort=DD_TEN&page=-2&keyword=${'a'.repeat(150)}`))
  assert.equal(invalid.sort, '')
  assert.equal(invalid.page, 1)
  assert.equal(invalid.keyword.length, 100)

  const admin = readDestinationFilters(new URLSearchParams('status=NGUNG_SU_DUNG'), { allowStatus: true })
  assert.equal(admin.status, 'NGUNG_SU_DUNG')

  // Chuyển sang trang 2 vẫn giữ nguyên từ khóa/tỉnh/loại/sắp xếp.
  const next = toSearchParams({ ...filters, page: 2 })
  assert.equal(next.toString(), 'keyword=cai+rang&provinceId=tt-1&typeId=ldd-2&sort=cost_asc&page=2')
  assert.equal(toSearchParams({ ...filters, keyword: '  ', page: 1 }).has('keyword'), false)
})

test('UC-05/06: query gửi API đúng contract, 12 card/trang cho User và 20 dòng cho Admin', () => {
  assert.equal(PUBLIC_PAGE_SIZE, 12)
  assert.equal(ADMIN_PAGE_SIZE, 20)
  assert.deepEqual(
    toListQuery({ keyword: ' chợ ', provinceId: '', typeId: 'ldd-1', sort: '', status: '', page: 2 }, PUBLIC_PAGE_SIZE),
    { page: 2, pageSize: 12, keyword: 'chợ', typeId: 'ldd-1' },
  )
})

test('UC-05: phân biệt CSDL trống với tra cứu không có kết quả', () => {
  assert.equal(getEmptyMessage({ keyword: '', provinceId: '', typeId: '' }), 'Chưa có địa điểm du lịch')
  assert.equal(getEmptyMessage({ keyword: 'xyz', provinceId: '', typeId: '' }), 'Không tìm thấy địa điểm phù hợp')
  assert.equal(getEmptyMessage({ keyword: '', provinceId: 'tt-1', typeId: '' }), 'Không tìm thấy địa điểm phù hợp')
})

test('UC-07: trường thiếu hiển thị "Đang cập nhật"', () => {
  assert.equal(MISSING_TEXT, 'Đang cập nhật')
  assert.equal(formatCost(null), MISSING_TEXT)
  assert.equal(formatCost(0), 'Miễn phí')
  assert.match(formatCost(150000), /150\.000 đ/)
  assert.equal(formatDuration(null), MISSING_TEXT)
  assert.match(formatDuration(2.5), /2,5 giờ/)
  assert.equal(formatOpeningHours('05:00:00', '09:30:00'), '05:00 – 09:30')
  assert.equal(formatOpeningHours(null, null), MISSING_TEXT)
  assert.equal(textOrMissing('  '), MISSING_TEXT)
  assert.equal(textOrMissing(' Cần Thơ '), 'Cần Thơ')
})

test('UC-13: payload tạo mới bỏ field tùy chọn trống, payload sửa chỉ gửi field thay đổi', () => {
  const created = toDestinationPayload({
    ten: '  Chợ nổi Cái Răng ',
    loaiMa: 'ldd-1',
    tinhThanhMa: 'tt-1',
    diaChi: 'Cái Răng, Cần Thơ',
    moTa: 'Chợ nổi nổi tiếng miền Tây',
    hinhAnhUrl: '',
    gioMo: '',
    gioDong: undefined,
    chiPhiThamKhao: 0,
    thoiGianThamQuan: null,
  })
  assert.deepEqual(created, {
    ten: 'Chợ nổi Cái Răng',
    loaiMa: 'ldd-1',
    tinhThanhMa: 'tt-1',
    diaChi: 'Cái Răng, Cần Thơ',
    moTa: 'Chợ nổi nổi tiếng miền Tây',
    chiPhiThamKhao: 0,
  })

  const initial = toDestinationFormValues({
    DD_TEN: 'Chợ nổi Cái Răng',
    LDD_MA: 'ldd-1',
    TT_MA: 'tt-1',
    DD_DIA_CHI: 'Cái Răng, Cần Thơ',
    DD_MO_TA: 'Chợ nổi nổi tiếng miền Tây',
    DD_HINH_ANH_URL: null,
    DD_GIO_MO: '05:00:00',
    DD_GIO_DONG: null,
    DD_CHI_PHI_THAM_KHAO: 150000,
    DD_THOI_GIAN_THAM_QUAN: '2.50',
    DD_TRANG_THAI: 'HOAT_DONG',
  })
  assert.equal(initial.gioMo, '05:00')
  assert.equal(initial.thoiGianThamQuan, 2.5)

  assert.deepEqual(toDestinationPayload({ ...initial }, initial), {})
  assert.deepEqual(
    toDestinationPayload({ ...initial, ten: 'Chợ nổi Cái Răng mới', gioMo: '', chiPhiThamKhao: null }, initial),
    { ten: 'Chợ nổi Cái Răng mới', gioMo: null, chiPhiThamKhao: null },
  )
})

test('UC-13: kiểm tra giờ mở/đóng cửa và đường dẫn ảnh', () => {
  assert.equal(validateTimeRange('07:00', '17:00'), true)
  assert.equal(validateTimeRange('17:00', '07:00'), false)
  assert.equal(validateTimeRange('', '07:00'), true)
  assert.equal(isHttpUrl(''), true)
  assert.equal(isHttpUrl('https://example.com/a.webp'), true)
  assert.equal(isHttpUrl('javascript:alert(1)'), false)
  assert.equal(isHttpUrl('anh.jpg'), false)
})

test('UC-14: tên loại trùng không phân biệt hoa thường, bỏ qua chính loại đang sửa', () => {
  const types = [{ LDD_MA: 'ldd-1', LDD_TEN: 'Chợ nổi' }, { LDD_MA: 'ldd-2', LDD_TEN: 'Di tích lịch sử' }]
  assert.equal(isDuplicateTypeName('  CHỢ   NỔI ', types), true)
  assert.equal(isDuplicateTypeName('Chợ nổi', types, 'ldd-1'), false)
  assert.equal(isDuplicateTypeName('Vườn trái cây', types), false)
})

test('thông báo lỗi module địa điểm dễ hiểu', () => {
  assert.match(
    getDestinationErrorMessage({ code: 'DESTINATION_TYPE_IN_USE', message: 'Loại địa điểm đang được 3 địa điểm sử dụng' }),
    /3 địa điểm/,
  )
  assert.equal(getDestinationErrorMessage({ code: 'DESTINATION_TYPE_EXISTS' }), 'Tên loại địa điểm đã tồn tại.')
  assert.match(getDestinationErrorMessage({ kind: 'network' }), /kết nối/)
  assert.match(getDestinationErrorMessage(null), /thử lại/)
})

test('T42: kiểm tra ảnh trước khi upload (JPG/PNG/WebP, tối đa 2 MB)', () => {
  const MB = 1024 * 1024
  assert.equal(validateImageFile({ name: 'a.jpg', type: 'image/jpeg', size: 2 * MB }), null)
  assert.equal(validateImageFile({ name: 'a.webp', type: 'image/webp', size: 10 }), null)
  assert.equal(validateImageFile({ name: 'a.png', type: '', size: 10 }), null)
  assert.equal(validateImageFile({ name: 'a.gif', type: 'image/gif', size: 10 }), 'Chỉ nhận ảnh JPG, PNG hoặc WebP')
  assert.equal(validateImageFile({ name: 'a.png', type: 'image/png', size: 2 * MB + 1 }), 'Ảnh không được vượt quá 2 MB')
  assert.equal(validateImageFile(null), 'Vui lòng chọn ảnh')
  assert.equal(getDestinationErrorMessage({ code: 'DESTINATION_IMAGE_TOO_LARGE' }), 'Ảnh không được vượt quá 2 MB.')
})

test('Khu vực tỉnh cũ hiện kèm tỉnh/thành sau sắp xếp 1/7/2025', () => {
  assert.equal(Object.keys(CURRENT_PROVINCE_BY_AREA).length, 13)
  assert.equal(formatAreaLabel('Kiên Giang'), 'Kiên Giang (nay thuộc An Giang)')
  assert.equal(formatAreaLabel('Sóc Trăng'), 'Sóc Trăng (nay thuộc TP. Cần Thơ)')
  assert.equal(formatAreaLabel('Long An'), 'Long An (nay thuộc Tây Ninh)')
  assert.equal(formatAreaLabel('Cần Thơ'), 'Cần Thơ')
  assert.equal(formatAreaLabel('An Giang'), 'An Giang')
  assert.equal(formatAreaLabel('Khu vực mới do Admin thêm'), 'Khu vực mới do Admin thêm')
  assert.equal(formatAreaLabel(null), MISSING_TEXT)
})

test('mỗi địa điểm có 2 dòng địa chỉ cũ/mới, thiếu dòng nào thì báo đang cập nhật', () => {
  assert.deepEqual(
    getAddressLines('Xã Phương Bình, huyện Phụng Hiệp, tỉnh Hậu Giang', ' Xã Phương Bình, TP. Cần Thơ '),
    [
      { key: 'old', label: 'Địa chỉ cũ', value: 'Xã Phương Bình, huyện Phụng Hiệp, tỉnh Hậu Giang' },
      { key: 'new', label: 'Địa chỉ mới', value: 'Xã Phương Bình, TP. Cần Thơ' },
    ],
  )
  assert.deepEqual(getAddressLines('Phường 8, TP. Trà Vinh', null).map(({ value }) => value), ['Phường 8, TP. Trà Vinh', MISSING_TEXT])
})

test('form Admin gửi diaChiMoi: tạo mới bỏ qua ô trống, khi sửa xóa trắng thì gửi null', () => {
  const base = { ten: 'Lung Ngọc Hoàng', loaiMa: 't', tinhThanhMa: 'p', diaChi: 'Xã Phương Bình, huyện Phụng Hiệp', moTa: 'Mô tả đủ dài' }
  assert.equal('diaChiMoi' in toDestinationPayload({ ...base, diaChiMoi: '  ' }), false)
  assert.equal(toDestinationPayload({ ...base, diaChiMoi: ' Xã Phương Bình, TP. Cần Thơ ' }).diaChiMoi, 'Xã Phương Bình, TP. Cần Thơ')

  const initial = toDestinationFormValues({ DD_TEN: 'Lung Ngọc Hoàng', DD_DIA_CHI: 'cũ', DD_DIA_CHI_MOI: 'Xã Phương Bình, TP. Cần Thơ' })
  assert.equal(initial.diaChiMoi, 'Xã Phương Bình, TP. Cần Thơ')
  assert.deepEqual(toDestinationPayload({ ...initial, diaChiMoi: '' }, initial), { diaChiMoi: null })
  assert.equal(toDestinationFormValues({ DD_TEN: 'x', DD_DIA_CHI: 'cũ', DD_DIA_CHI_MOI: null }).diaChiMoi, '')
})
