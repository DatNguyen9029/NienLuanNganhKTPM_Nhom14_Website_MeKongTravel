import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCreateItineraryPayload,
  buildUpdateItineraryPayload,
  estimateItineraryCost,
  getItineraryBudgetStatus,
  formatItineraryBudget,
  formatItineraryDate,
  getItinerarySaveFeedback,
  getSuggestionErrorMessage,
  isValidItinerarySuggestion,
  mapSuggestionDays,
  moveItinerarySpot,
  reorderItems,
  toItineraryFormValues,
  toSuggestionRequest,
} from '../src/pages/itineraries/itinerary-utils.js'
import { ITINERARY_SUGGESTION_TIMEOUT_MS } from '../src/lib/itinerary-api.js'

const request = {
  tinhThanhIds: ['province-1'],
  diemXuatPhatTinhThanhId: 'province-start',
  diemKetThucTinhThanhId: 'province-end',
  gioKhoiHanh: '06:00',
  gioVeMuonNhat: '21:30',
  soNgay: 1,
  soNguoi: 2,
  nganSach: 1500000,
  soThich: ['Ẩm thực'],
  moTaThem: 'Đi chợ nổi',
}

const suggestion = {
  soNgay: 1,
  nhanXet: 'Chuyến đi kết hợp nhịp sống sông nước với nét văn hóa địa phương, phù hợp để khám phá Cần Thơ nhẹ nhàng.',
  lichTrinh: [{
    thuTu: 1,
    nhanXet: 'Bắt đầu nhẹ nhàng ở khu vực trung tâm để thuận tiện di chuyển và làm quen nhịp chuyến đi.',
    diaDiem: [{
      maDiaDiem: 'destination-1',
      gioBatDau: '08:00',
      gioKetThuc: '09:30',
      lyDo: 'Gần trung tâm',
    }],
  }],
}

test('T34: tạo request AI chuẩn hóa số, sở thích và trường tùy chọn', () => {
  assert.deepEqual(toSuggestionRequest({
    ...request,
    soNgay: '2',
    soNguoi: '3',
    nganSach: undefined,
    soThich: [' Ẩm thực ', '', 'Thiên nhiên'],
    moTaThem: '  Đi chậm  ',
    diemXuatPhatTinhThanhId: 'province-start',
    diemKetThucTinhThanhId: 'province-end',
    gioKhoiHanh: '06:00',
    gioVeMuonNhat: '21:30',
  }), {
    tinhThanhIds: ['province-1'],
    diemXuatPhatTinhThanhId: 'province-start',
    diemKetThucTinhThanhId: 'province-end',
    gioKhoiHanh: '06:00',
    gioVeMuonNhat: '21:30',
    soNgay: 2,
    soNguoi: 3,
    soThich: ['Ẩm thực', 'Thiên nhiên'],
    moTaThem: 'Đi chậm',
  })
})

test('T35: ghép mã địa điểm từ AI với thông tin đã được Backend trả về', () => {
  assert.deepEqual(mapSuggestionDays(suggestion, [{
    DD_MA: 'destination-1',
    DD_TEN: 'Bến Ninh Kiều',
    DD_DIA_CHI: 'Cần Thơ',
    DD_DIA_CHI_MOI: 'Phường Ninh Kiều, TP. Cần Thơ',
    TT_TEN: 'Cần Thơ',
  }]), [{
    dayNumber: 1,
    review: 'Bắt đầu nhẹ nhàng ở khu vực trung tâm để thuận tiện di chuyển và làm quen nhịp chuyến đi.',
    spots: [{
      id: 'destination-1',
      name: 'Bến Ninh Kiều',
      address: 'Cần Thơ',
      newAddress: 'Phường Ninh Kiều, TP. Cần Thơ',
      type: '',
      province: 'Cần Thơ',
      startTime: '08:00',
      endTime: '09:30',
      reason: 'Gần trung tâm',
    }],
  }])
})

test('đề xuất chỉ hợp lệ khi đủ ngày, có địa điểm và giờ tham quan hợp lệ', () => {
  assert.equal(isValidItinerarySuggestion(suggestion, 1), true)
  assert.equal(isValidItinerarySuggestion({ ...suggestion, nhanXet: '' }, 1), false)
  assert.equal(isValidItinerarySuggestion({ ...suggestion, nhanXet: 'x'.repeat(601) }, 1), false)
  assert.equal(isValidItinerarySuggestion({ ...suggestion, soNgay: 2 }, 1), false)
  assert.equal(isValidItinerarySuggestion({
    ...suggestion,
    lichTrinh: [{ ...suggestion.lichTrinh[0], nhanXet: '' }],
  }, 1), false)
  assert.equal(isValidItinerarySuggestion({ ...suggestion, lichTrinh: [{ thuTu: 1, diaDiem: [] }] }, 1), false)
  assert.equal(isValidItinerarySuggestion({
    ...suggestion,
    lichTrinh: [{
      thuTu: 1,
      nhanXet: suggestion.lichTrinh[0].nhanXet,
      diaDiem: [
        ...suggestion.lichTrinh[0].diaDiem,
        { maDiaDiem: 'destination-2', gioBatDau: '09:30', gioKetThuc: '10:00' },
      ],
    }],
  }, 1), true)
  assert.equal(isValidItinerarySuggestion({
    ...suggestion,
    lichTrinh: [{
      thuTu: 1,
      nhanXet: suggestion.lichTrinh[0].nhanXet,
      diaDiem: [
        ...suggestion.lichTrinh[0].diaDiem,
        { maDiaDiem: 'destination-2', gioBatDau: '09:30', gioKetThuc: '10:00' },
        { maDiaDiem: 'destination-3', gioBatDau: '09:15', gioKetThuc: '10:00' },
      ],
    }],
  }, 1), false)
})

test('đề xuất không được lặp cùng một địa điểm ở các ngày khác nhau', () => {
  const repeatedSuggestion = {
    ...suggestion,
    soNgay: 2,
    lichTrinh: [
      suggestion.lichTrinh[0],
      {
        thuTu: 2,
        nhanXet: suggestion.lichTrinh[0].nhanXet,
        diaDiem: [{
          ...suggestion.lichTrinh[0].diaDiem[0],
          gioBatDau: '10:00',
          gioKetThuc: '11:00',
        }],
      },
    ],
  }
  assert.equal(isValidItinerarySuggestion(repeatedSuggestion, 2), false)
})

test('T38: chỉ tạo payload lưu khi có đề xuất đầy đủ và gửi kèm deXuatMa', () => {
  assert.deepEqual(buildCreateItineraryPayload({
    title: '  Một ngày Cần Thơ ',
    request,
    suggestion: { ...suggestion, deXuatMa: 'de-xuat-1' },
  }), {
    ten: 'Một ngày Cần Thơ',
    soNgay: 1,
    nganSach: 1500000,
    tinhThanhIds: ['province-1'],
    diemXuatPhatTinhThanhId: 'province-start',
    diemKetThucTinhThanhId: 'province-end',
    gioKhoiHanh: '06:00',
    gioVeMuonNhat: '21:30',
    deXuatMa: 'de-xuat-1',
    ngayLichTrinh: [{
      soThuTu: 1,
      diemThamQuan: [{
        diaDiemMa: 'destination-1',
        gioBatDau: '08:00',
        gioKetThuc: '09:30',
        lyDo: 'Gần trung tâm',
      }],
    }],
  })
  const withoutProposalId = buildCreateItineraryPayload({
    title: 'Không mã đề xuất',
    request,
    suggestion: { ...suggestion, deXuatMa: '   ' },
  })
  assert.equal(Object.hasOwn(withoutProposalId, 'deXuatMa'), false)
  assert.throws(() => buildCreateItineraryPayload({
    title: 'Thiếu ngày',
    request: { ...request, soNgay: 2 },
    suggestion,
  }), /không đầy đủ/)
  assert.throws(() => buildCreateItineraryPayload({
    title: 'Trùng địa điểm',
    request,
    suggestion: {
      ...suggestion,
      lichTrinh: [{
        ...suggestion.lichTrinh[0],
        diaDiem: [...suggestion.lichTrinh[0].diaDiem, ...suggestion.lichTrinh[0].diaDiem],
      }],
    },
  }), /không được lặp lại/)
  assert.throws(() => buildCreateItineraryPayload({
    title: 'Trùng địa điểm giữa ngày',
    request: { ...request, soNgay: 2 },
    suggestion: {
      ...suggestion,
      soNgay: 2,
      lichTrinh: [
        suggestion.lichTrinh[0],
        {
          thuTu: 2,
          diaDiem: [{
            ...suggestion.lichTrinh[0].diaDiem[0],
            gioBatDau: '10:00',
            gioKetThuc: '11:00',
          }],
        },
      ],
    },
  }), /nhiều ngày/)
})

test('T40: chuyển lịch trình chi tiết về payload đầy đủ và đánh lại thứ tự ngày', () => {
  const values = toItineraryFormValues({
    LT_TEN: 'Cần Thơ',
    LT_SO_NGAY: 1,
    LT_NGAN_SACH: '100000',
    tinhThanh: [{ TT_MA: 'province-1' }],
    ngayLichTrinh: [{
      NLT_SO_THU_TU: 5,
      diemThamQuan: [{
        diaDiem: { DD_MA: 'destination-1' },
        DTQ_GIO_BAT_DAU: '08:00:00',
        DTQ_GIO_KET_THUC: '09:00:00',
        DTQ_LY_DO: 'Gần trung tâm',
      }],
    }],
  })
  assert.equal(values.ngayLichTrinh[0].soThuTu, 5)
  const payload = buildUpdateItineraryPayload(values, new Map([[
    'destination-1',
    { DD_MA: 'destination-1', DD_TRANG_THAI: 'HOAT_DONG' },
  ]]))
  assert.deepEqual(payload.ngayLichTrinh[0], {
    soThuTu: 1,
    diemThamQuan: [{
      diaDiemMa: 'destination-1',
      gioBatDau: '08:00',
      gioKetThuc: '09:00',
      lyDo: 'Gần trung tâm',
    }],
  })
})

test('lịch trình đã lưu giữ nơi đi, nơi về và thời gian tuyến', () => {
  const values = toItineraryFormValues({
    LT_TEN: 'Miền Tây',
    LT_SO_NGAY: 1,
    LT_NGAN_SACH: null,
    route: {
      diemXuatPhat: { TT_MA: 'province-start', TT_TEN: 'Cần Thơ', gio: '06:00:00' },
      diemKetThuc: { TT_MA: 'province-end', TT_TEN: 'Cà Mau', gio: '21:30:00' },
    },
    tinhThanh: [{ TT_MA: 'province-1' }],
    ngayLichTrinh: [{
      NLT_SO_THU_TU: 1,
      diemThamQuan: [{
        diaDiem: { DD_MA: 'destination-1' },
        DTQ_GIO_BAT_DAU: '08:00:00',
        DTQ_GIO_KET_THUC: '09:00:00',
      }],
    }],
  })

  assert.equal(values.diemXuatPhatTinhThanhId, 'province-start')
  assert.equal(values.diemKetThucTinhThanhId, 'province-end')
  assert.equal(values.gioKhoiHanh, '06:00')
  assert.equal(values.gioVeMuonNhat, '21:30')
  const payload = buildUpdateItineraryPayload(values, new Map([[
    'destination-1',
    { DD_MA: 'destination-1', DD_TRANG_THAI: 'HOAT_DONG' },
  ]]))
  assert.equal(payload.diemXuatPhatTinhThanhId, 'province-start')
  assert.equal(payload.diemKetThucTinhThanhId, 'province-end')
  assert.equal(payload.gioKhoiHanh, '06:00')
  assert.equal(payload.gioVeMuonNhat, '21:30')
})

test('T40: không cho gửi địa điểm đã ngừng hoạt động trong payload thay thế', () => {
  assert.throws(() => buildUpdateItineraryPayload({
    ten: 'Cần Thơ',
    soNgay: 1,
    tinhThanhIds: ['province-1'],
    ngayLichTrinh: [{
      diemThamQuan: [{ diaDiemMa: 'destination-1', gioBatDau: '08:00', gioKetThuc: '09:00' }],
    }],
  }, new Map([['destination-1', { DD_TRANG_THAI: 'NGUNG_SU_DUNG' }]])), /không còn khả dụng/)
})

test('T40: không cho lặp địa điểm trong cùng ngày khi cập nhật', () => {
  const spot = { diaDiemMa: 'destination-1', gioBatDau: '08:00', gioKetThuc: '09:00' }
  assert.throws(() => buildUpdateItineraryPayload({
    ten: 'Cần Thơ',
    soNgay: 1,
    tinhThanhIds: ['province-1'],
    ngayLichTrinh: [{ diemThamQuan: [spot, { ...spot, gioBatDau: '10:00', gioKetThuc: '11:00' }] }],
  }, new Map([['destination-1', { DD_TRANG_THAI: 'HOAT_DONG' }]])), /không được lặp lại/)
})

test('T40: chặn ngày rỗng, giờ sai và giờ kết thúc không hợp lệ trước khi gọi API', () => {
  const activeDestination = new Map([['destination-1', { DD_TRANG_THAI: 'HOAT_DONG' }]])
  const values = {
    ten: 'Cần Thơ',
    soNgay: 1,
    tinhThanhIds: ['province-1'],
    ngayLichTrinh: [{
      diemThamQuan: [{
        diaDiemMa: 'destination-1',
        gioBatDau: '08:00',
        gioKetThuc: '08:00',
        lyDo: '',
      }],
    }],
  }
  assert.throws(() => buildUpdateItineraryPayload(values, activeDestination), /kết thúc phải sau/)
  assert.throws(() => buildUpdateItineraryPayload({
    ...values,
    ngayLichTrinh: [{ diemThamQuan: [] }],
  }, activeDestination), /ít nhất một địa điểm/)
})

test('T40: chặn các lượt tham quan chồng lấn thời gian khi lưu chỉnh sửa', () => {
  const destinations = new Map([
    ['destination-1', { DD_TRANG_THAI: 'HOAT_DONG' }],
    ['destination-2', { DD_TRANG_THAI: 'HOAT_DONG' }],
  ])
  const values = {
    ten: 'Cần Thơ',
    soNgay: 1,
    tinhThanhIds: ['province-1'],
    ngayLichTrinh: [{
      diemThamQuan: [
        { diaDiemMa: 'destination-1', gioBatDau: '08:00', gioKetThuc: '10:00' },
        { diaDiemMa: 'destination-2', gioBatDau: '09:30', gioKetThuc: '11:00' },
      ],
    }],
  }

  assert.throws(
    () => buildUpdateItineraryPayload(values, destinations),
    /không được chồng lấn/,
  )
})

test('T40: kéo thả đổi thứ tự ổn định và bỏ qua ID không hợp lệ', () => {
  const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }]
  assert.deepEqual(reorderItems(items, 'c', 'a').map(({ key }) => key), ['c', 'a', 'b'])
  assert.equal(reorderItems(items, 'missing', 'a'), items)
})

test('kéo thả điểm giữa các ngày và giữ mỗi ngày không rỗng', () => {
  const days = [
    { key: 'day-1', spots: [{ key: 'spot-a' }, { key: 'spot-b' }] },
    { key: 'day-2', spots: [{ key: 'spot-c' }] },
    { key: 'day-3', spots: [] },
  ]

  const movedBeforeSpot = moveItinerarySpot(days, 'spot-b', 'spot-c')
  assert.deepEqual(movedBeforeSpot.map((day) => day.spots.map((spot) => spot.key)), [
    ['spot-a'],
    ['spot-b', 'spot-c'],
    [],
  ])

  const movedToEmptyDay = moveItinerarySpot(movedBeforeSpot, 'spot-c', 'day-3')
  assert.deepEqual(movedToEmptyDay.map((day) => day.spots.map((spot) => spot.key)), [
    ['spot-a'],
    ['spot-b'],
    ['spot-c'],
  ])
  assert.equal(moveItinerarySpot(movedToEmptyDay, 'spot-a', 'day-2'), movedToEmptyDay)
})

test('T39: ngày tạo và ngân sách có trạng thái fallback dễ hiểu', () => {
  assert.equal(formatItineraryDate('not-a-date'), 'Chưa rõ ngày tạo')
  assert.equal(formatItineraryBudget(null), 'Chưa đặt ngân sách')
  assert.equal(formatItineraryBudget(0), 'Chưa giới hạn ngân sách')
  assert.match(formatItineraryBudget(1500000), /1\.500\.000/)
})

test('ước tính chi phí không xem địa điểm chưa có giá là miễn phí', () => {
  const estimate = estimateItineraryCost(
    [{ diaDiem: [
      { maDiaDiem: 'paid' },
      { maDiaDiem: 'unknown' },
      { maDiaDiem: 'free' },
    ] }],
    [
      { DD_MA: 'paid', DD_CHI_PHI_THAM_KHAO: 25000 },
      { DD_MA: 'unknown', DD_CHI_PHI_THAM_KHAO: null },
      { DD_MA: 'free', DD_CHI_PHI_THAM_KHAO: 0 },
    ],
    2,
  )

  assert.deepEqual(estimate, { total: 50000, unpricedCount: 1 })
})

test('phân biệt ngân sách đủ, vượt ngân sách và chưa thể xác nhận vì thiếu giá', () => {
  assert.equal(getItineraryBudgetStatus({ estimatedCost: 50000, budget: 100000, unpricedCount: 0 }), 'within')
  assert.equal(getItineraryBudgetStatus({ estimatedCost: 150000, budget: 100000, unpricedCount: 0 }), 'over')
  assert.equal(getItineraryBudgetStatus({ estimatedCost: 50000, budget: 100000, unpricedCount: 1 }), 'uncertain')
  assert.equal(getItineraryBudgetStatus({ estimatedCost: 50000, budget: undefined, unpricedCount: 1 }), 'unlimited')
})

test('T35/T37: phân loại thông báo timeout, quota và JSON lỗi Gemini', () => {
  assert.match(getSuggestionErrorMessage({ code: 'AI_TIMEOUT' }), /mất nhiều thời gian/)
  assert.match(getSuggestionErrorMessage({ status: 429 }), /hạn mức/)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Không được lặp lại địa điểm ở nhiều ngày' }],
  }), /lặp lại một địa điểm/)
  assert.match(getSuggestionErrorMessage({ code: 'AI_CONFIGURATION_ERROR' }), /cấu hình đúng/)
  assert.match(getSuggestionErrorMessage({ code: 'AI_PARSE_ERROR' }), /đề xuất hợp lệ/)
})

test('lỗi tạo lịch trình đưa ra hướng chỉnh sửa cụ thể', () => {
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Ngày cuối cần chừa ít nhất 240 phút để về nơi kết thúc' }],
  }), /giờ về.*điểm cuối|đổi điểm về/i)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Thứ tự tỉnh/thành bị quay đầu' }],
  }), /ít tỉnh hơn|tăng số ngày/i)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Giữa hai ngày phải có ít nhất 10 giờ nghỉ qua đêm' }],
  }), /di chuyển quá dồn|ngủ nghỉ/i)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Nơi xuất phát không tồn tại hoặc đã ngừng hoạt động' }],
  }), /chọn lại.*điểm đi|tỉnh\/thành/i)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    message: 'Không có địa điểm nào cho các tỉnh/thành đã chọn',
  }), /chọn tỉnh khác|giảm số tỉnh/i)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Thời gian tham quan phải nằm trong giờ mở cửa 05:00-09:00' }],
  }), /giờ mở cửa.*05:00-09:00/)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Thời gian tham quan phải kết thúc trước giờ đóng cửa 17:00' }],
  }), /giờ đóng cửa.*17:00/)
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{ message: 'Thời lượng tham quan không được vượt quá 2.5 giờ' }],
  }), /thời lượng tham quan.*2.5 giờ/)
})

test('lỗi chặng đầu hiển thị địa điểm, giờ thực tế và số phút còn thiếu', () => {
  assert.match(getSuggestionErrorMessage({
    code: 'VALIDATION_ERROR',
    details: [{
      code: 'FIRST_DESTINATION_TRAVEL_TOO_SHORT',
      message: 'Ngày 1 cần ít nhất 150 phút từ nơi xuất phát',
      meta: {
        destinationName: 'Chùa Dơi',
        departureTime: '06:00',
        firstStartTime: '07:00',
        availableMinutes: 60,
        requiredMinutes: 150,
      },
    }],
  }), /Chùa Dơi.*07:00.*06:00.*60 phút.*150 phút/)
})

test('payload lưu lịch không gửi metadata tự điều chỉnh của backend', () => {
  const payload = buildCreateItineraryPayload({
    title: 'Lịch đã tự cân giờ',
    request,
    suggestion: { ...suggestion, dieuChinhTuDong: { daDieuChinh: true, soLan: 1 } },
  })

  assert.equal(Object.hasOwn(payload, 'dieuChinhTuDong'), false)
})

test('phản hồi lưu đề xuất đã lưu trước đó trả mã lịch trình cũ để mở lại', () => {
  assert.deepEqual(getItinerarySaveFeedback({
    code: 'DE_XUAT_DA_LUU',
    message: 'Đề xuất AI này đã được lưu thành lịch trình',
    details: [{ field: 'deXuatMa', existingId: 'lt-1' }],
  }), {
    message: 'Đề xuất AI này đã được lưu trước đó. Đang mở lịch trình đã lưu.',
    existingId: 'lt-1',
  })

  assert.deepEqual(getItinerarySaveFeedback({
    code: 'ITINERARY_NAME_EXISTS',
    details: [{ field: 'ten', existingId: 'lt-2' }],
  }), {
    message: 'Tên lịch trình này đã được dùng cho một lịch trình khác. Hãy đổi tên rồi lưu lại.',
    existingId: null,
  })

  assert.deepEqual(getItinerarySaveFeedback({ message: 'Mất kết nối' }), {
    message: 'Mất kết nối',
    existingId: null,
  })

  assert.deepEqual(getItinerarySaveFeedback({ kind: 'network', message: 'Mất kết nối' }), {
    message: 'Kết nối bị gián đoạn khi lưu. Bấm lưu lại sẽ không tạo lịch trùng vì hệ thống trả lại kết quả của lần lưu trước.',
    existingId: null,
  })
  assert.deepEqual(getItinerarySaveFeedback({ kind: 'timeout' }), {
    message: 'Kết nối bị gián đoạn khi lưu. Bấm lưu lại sẽ không tạo lịch trùng vì hệ thống trả lại kết quả của lần lưu trước.',
    existingId: null,
  })
})

test('timeout tạo lịch đủ cho tối đa hai lần gọi AI', () => {
  assert.equal(ITINERARY_SUGGESTION_TIMEOUT_MS, 65000)
})
