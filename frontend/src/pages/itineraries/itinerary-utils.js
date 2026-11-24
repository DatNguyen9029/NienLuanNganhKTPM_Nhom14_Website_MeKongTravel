import { formatVietnamDate } from '../../lib/date-time.js'

export const MAX_PROVINCES = 3
export const MAX_DAYS = 7
export const MAX_TRAVELERS = 50
export const MAX_INTERESTS = 5
export const DEFAULT_DEPARTURE_TIME = '06:00'
export const DEFAULT_RETURN_TIME = '21:30'

// Lịch trình là tính năng của USER; ADMIN được đưa về khu quản trị.
export function getItineraryRoleRedirect(role) {
  const normalizedRole = String(role ?? '').toUpperCase()
  if (normalizedRole === 'USER') return null
  if (normalizedRole === 'ADMIN') return '/admin'
  return '/'
}

const getValidationMessages = (error) => (error?.details ?? [])
  .map((detail) => detail?.message)
  .filter(Boolean)

export function getSuggestionErrorMessage(error) {
  const details = getValidationMessages(error)
  const detailText = details.join(' ')

  if (error?.code === 'VALIDATION_ERROR') {
    if (details.some((message) => message.includes('lặp lại địa điểm'))) {
      return 'AI đã lặp lại một địa điểm. Hãy giảm số điểm mỗi ngày hoặc bấm Tạo lại để nhận lịch không trùng.'
    }
    if (details.some((message) => message.includes('Nơi xuất phát') || message.includes('diemXuatPhatTinhThanhId'))) {
      return 'Điểm đi chưa hợp lệ. Hãy chọn lại một tỉnh/thành đang hoạt động trong danh sách.'
    }
    if (details.some((message) => message.includes('Nơi kết thúc') || message.includes('diemKetThucTinhThanhId'))) {
      return 'Điểm về chưa hợp lệ. Hãy chọn lại một tỉnh/thành đang hoạt động trong danh sách.'
    }
    if (error?.message?.includes('Không có địa điểm nào')) {
      return 'Chưa có điểm tham quan hoạt động ở các tỉnh đã chọn. Hãy chọn tỉnh khác hoặc giảm số tỉnh.'
    }
    const firstTravelDetail = (error?.details ?? []).find((detail) => detail?.code === 'FIRST_DESTINATION_TRAVEL_TOO_SHORT')
    if (firstTravelDetail?.meta) {
      const { destinationName, departureTime, firstStartTime, availableMinutes, requiredMinutes } = firstTravelDetail.meta
      return `Lịch AI chưa chừa đủ thời gian đến ${destinationName || 'địa điểm đầu tiên'}: bắt đầu lúc ${firstStartTime}, từ ${departureTime} mới có ${availableMinutes} phút nhưng cần ${requiredMinutes} phút. Hãy khởi hành sớm hơn, chọn điểm đi gần hơn hoặc tăng số ngày.`
    }
    const lastReturnDetail = (error?.details ?? []).find((detail) => detail?.code === 'LAST_DESTINATION_RETURN_TOO_SHORT')
    if (lastReturnDetail?.meta) {
      const { destinationName, returnTime, lastEndTime, availableMinutes, requiredMinutes } = lastReturnDetail.meta
      return `Lịch AI chưa chừa đủ thời gian từ ${destinationName || 'điểm cuối'} về nơi kết thúc: kết thúc lúc ${lastEndTime}, trước ${returnTime} chỉ còn ${availableMinutes} phút nhưng cần ${requiredMinutes} phút. Hãy chọn giờ về muộn hơn, đổi điểm về gần hơn hoặc tăng số ngày.`
    }
    if (detailText.includes('quay đầu')) {
      return 'Tuyến đang bị quay đầu. Hãy chọn ít tỉnh hơn, tăng số ngày hoặc đổi điểm đi/điểm về để đi thuận chiều.'
    }
    if (detailText.includes('Ngày 1 cần ít nhất')) {
      return 'Thời gian từ điểm đi đến địa điểm đầu tiên chưa đủ. Hãy khởi hành sớm hơn, chọn điểm đi gần hơn hoặc tăng số ngày.'
    }
    if (detailText.includes('Ngày cuối cần chừa')) {
      return 'Giờ về đang quá gấp so với điểm cuối. Hãy chọn giờ về muộn hơn, đổi điểm về gần hơn hoặc tăng số ngày.'
    }
    if (detailText.includes('nghỉ qua đêm') || detailText.includes('chuyển tỉnh')) {
      return 'Lịch đang di chuyển quá dồn. Hãy tăng số ngày hoặc giảm số tỉnh để có đủ thời gian đi xe và ngủ nghỉ.'
    }
    if (detailText.includes('ăn uống và nghỉ') || detailText.includes('ăn tối')) {
      return 'Lịch chưa chừa đủ thời gian ăn uống và nghỉ. Hãy tăng số ngày hoặc giảm số điểm tham quan.'
    }
    const openingHoursDetail = details.find((message) => message.includes('giờ mở cửa'))
    if (openingHoursDetail) {
      return `Lịch chưa thể xếp một địa điểm trong giờ mở cửa (${openingHoursDetail}). Hãy thử tạo lại, chọn điểm khác hoặc tăng số ngày.`
    }
    const closingHoursDetail = details.find((message) => message.includes('giờ đóng cửa'))
    if (closingHoursDetail) {
      return `Lịch chưa thể xếp một địa điểm kết thúc trước giờ đóng cửa (${closingHoursDetail}). Hãy thử tạo lại, chọn điểm khác hoặc tăng số ngày.`
    }
    const visitDurationDetail = details.find((message) => message.includes('Thời lượng tham quan'))
    if (visitDurationDetail) {
      return `Lịch chưa thể xếp thời lượng tham quan phù hợp (${visitDurationDetail}). Hãy thử tạo lại, chọn điểm khác hoặc tăng số ngày.`
    }
    return 'Chưa thể tạo lịch trình với các điều kiện hiện tại. Hãy thử tăng số ngày, giảm số tỉnh hoặc nới thời gian đi/về.'
  }
  if (error?.kind === 'timeout' || error?.code === 'AI_TIMEOUT') {
    return 'AI đang mất nhiều thời gian xử lý. Hãy thử lại với ít ngày hoặc tỉnh/thành hơn.'
  }
  if (error?.code === 'AI_RATE_LIMIT' || error?.status === 429) {
    return 'Dịch vụ AI đang quá tải hoặc hết hạn mức. Vui lòng chờ một chút rồi thử lại.'
  }
  if (error?.code === 'AI_CONFIGURATION_ERROR') {
    return 'Dịch vụ AI chưa được cấu hình đúng hoặc không có quyền truy cập model. Vui lòng liên hệ quản trị viên.'
  }
  if (error?.code === 'AI_PARSE_ERROR' || error?.code === 'AI_PROVIDER_ERROR') {
    return 'Chưa thể tạo đề xuất hợp lệ. Hãy thử lại; nếu vẫn lỗi, giảm số tỉnh hoặc số ngày trong một lần tạo.'
  }
  return error?.message || 'Không thể tạo đề xuất lúc này.'
}

export function getItinerarySaveFeedback(error) {
  const details = error?.details ?? []
  const existingId = details.find((detail) => detail?.existingId)?.existingId ?? null
  if (error?.code === 'DE_XUAT_DA_LUU') {
    return {
      message: 'Đề xuất AI này đã được lưu trước đó. Đang mở lịch trình đã lưu.',
      existingId,
    }
  }
  if (error?.code === 'ITINERARY_NAME_EXISTS') {
    return {
      message: 'Tên lịch trình này đã được dùng cho một lịch trình khác. Hãy đổi tên rồi lưu lại.',
      existingId: null,
    }
  }
  if (['network', 'timeout', 'server'].includes(error?.kind)) {
    return {
      message: 'Kết nối bị gián đoạn khi lưu. Bấm lưu lại sẽ không tạo lịch trùng vì hệ thống trả lại kết quả của lần lưu trước.',
      existingId: null,
    }
  }
  return {
    message: error?.message || 'Không thể lưu lịch trình. Vui lòng thử lại.',
    existingId: null,
  }
}

export function toSuggestionRequest(values) {
  return {
    tinhThanhIds: values.tinhThanhIds,
    diemXuatPhatTinhThanhId: values.diemXuatPhatTinhThanhId,
    diemKetThucTinhThanhId: values.diemKetThucTinhThanhId,
    gioKhoiHanh: values.gioKhoiHanh,
    gioVeMuonNhat: values.gioVeMuonNhat,
    soNgay: Number(values.soNgay),
    soNguoi: Number(values.soNguoi),
    ...(values.nganSach !== undefined && values.nganSach !== null && values.nganSach !== ''
      ? { nganSach: Number(values.nganSach) }
      : {}),
    soThich: (values.soThich ?? []).map((interest) => interest.trim()).filter(Boolean),
    moTaThem: (values.moTaThem ?? '').trim(),
  }
}

export function mapSuggestionDays(suggestion, destinations) {
  const destinationsById = new Map(destinations.map((destination) => [destination.DD_MA, destination]))

  return (suggestion?.lichTrinh ?? []).map((day, index) => ({
    dayNumber: day.thuTu ?? index + 1,
    review: day.nhanXet ?? '',
    spots: (day.diaDiem ?? []).map((spot) => {
      const destination = destinationsById.get(spot.maDiaDiem)
      return {
        id: spot.maDiaDiem,
        name: destination?.DD_TEN ?? spot.ten ?? `Địa điểm ${spot.maDiaDiem}`,
        address: destination?.DD_DIA_CHI ?? spot.diaChi ?? '',
        newAddress: destination?.DD_DIA_CHI_MOI ?? spot.newAddress ?? '',
        type: destination?.LDD_TEN ?? spot.loaiTen ?? '',
        province: destination?.TT_TEN ?? spot.tinhThanhTen ?? '',
        startTime: spot.gioBatDau,
        endTime: spot.gioKetThuc,
        reason: spot.lyDo ?? '',
      }
    }),
  }))
}

export function isValidItinerarySuggestion(suggestion, expectedDays) {
  if (
    !suggestion ||
    suggestion.soNgay !== expectedDays ||
    typeof suggestion.nhanXet !== 'string' ||
    suggestion.nhanXet.trim().length < 20 ||
    suggestion.nhanXet.trim().length > 600 ||
    !Array.isArray(suggestion.lichTrinh) ||
    suggestion.lichTrinh.length !== expectedDays
  ) return false

  const timeToMinutes = (value) => {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  }

  const seenIds = new Set()
  return suggestion.lichTrinh.every((day, dayIndex) => {
    if (
      day?.thuTu !== dayIndex + 1
      || typeof day.nhanXet !== 'string'
      || day.nhanXet.trim().length < 20
      || day.nhanXet.trim().length > 300
      || !Array.isArray(day.diaDiem)
      || day.diaDiem.length === 0
    ) return false
    let previousEnd = -1

    return day.diaDiem.every((spot) => {
      if (typeof spot?.maDiaDiem !== 'string' || !spot.maDiaDiem || seenIds.has(spot.maDiaDiem)) return false
      const start = timeToMinutes(spot.gioBatDau)
      const end = timeToMinutes(spot.gioKetThuc)
      if (start === null || end === null || start >= end || start < previousEnd) return false
      seenIds.add(spot.maDiaDiem)
      previousEnd = end
      return true
    })
  })
}

export function buildCreateItineraryPayload({ title, request, suggestion }) {
  if (!suggestion || !Array.isArray(suggestion.lichTrinh) || suggestion.lichTrinh.length !== request.soNgay) {
    throw new Error('Đề xuất lịch trình không đầy đủ; vui lòng tạo lại trước khi lưu.')
  }

  const visitedIds = new Set()
  const payload = {
    ten: title.trim(),
    soNgay: request.soNgay,
    nganSach: request.nganSach ?? null,
    tinhThanhIds: request.tinhThanhIds,
    diemXuatPhatTinhThanhId: request.diemXuatPhatTinhThanhId,
    diemKetThucTinhThanhId: request.diemKetThucTinhThanhId,
    gioKhoiHanh: request.gioKhoiHanh,
    gioVeMuonNhat: request.gioVeMuonNhat,
    ngayLichTrinh: suggestion.lichTrinh.map((day, index) => {
      const spots = day.diaDiem ?? []
      if (new Set(spots.map((spot) => spot.maDiaDiem)).size !== spots.length) {
        throw new Error(`Ngày ${index + 1} không được lặp lại địa điểm.`)
      }
      if (spots.some((spot) => visitedIds.has(spot.maDiaDiem))) {
        throw new Error('Không được lặp lại địa điểm ở nhiều ngày.')
      }
      spots.forEach((spot) => visitedIds.add(spot.maDiaDiem))
      return {
        soThuTu: index + 1,
        diemThamQuan: spots.map((spot) => ({
          diaDiemMa: spot.maDiaDiem,
          gioBatDau: spot.gioBatDau,
          gioKetThuc: spot.gioKetThuc,
          lyDo: spot.lyDo ?? '',
        })),
      }
    }),
  }

  // Mã đề xuất giúp backend chặn lưu trùng khi người dùng bấm hoặc mở lại tab cũ.
  if (typeof suggestion.deXuatMa === 'string' && suggestion.deXuatMa.trim()) {
    payload.deXuatMa = suggestion.deXuatMa.trim()
  }
  return payload
}

export function toItineraryFormValues(itinerary) {
  const route = itinerary.route ?? {}
  return {
    ten: itinerary.LT_TEN,
    soNgay: itinerary.LT_SO_NGAY,
    nganSach: itinerary.LT_NGAN_SACH ?? undefined,
    diemXuatPhatTinhThanhId: route.diemXuatPhat?.TT_MA ?? itinerary.LT_DIEM_XUAT_PHAT_TT_MA ?? undefined,
    diemKetThucTinhThanhId: route.diemKetThuc?.TT_MA ?? itinerary.LT_DIEM_KET_THUC_TT_MA ?? undefined,
    gioKhoiHanh: String(route.diemXuatPhat?.gio ?? itinerary.LT_GIO_KHOI_HANH ?? '').slice(0, 5) || undefined,
    gioVeMuonNhat: String(route.diemKetThuc?.gio ?? itinerary.LT_GIO_VE_MUON_NHAT ?? '').slice(0, 5) || undefined,
    tinhThanhIds: (itinerary.tinhThanh ?? []).map((province) => province.TT_MA),
    ngayLichTrinh: (itinerary.ngayLichTrinh ?? []).map((day) => ({
      soThuTu: day.NLT_SO_THU_TU,
      diemThamQuan: day.diemThamQuan.map((spot) => ({
        diaDiemMa: spot.diaDiem.DD_MA,
        gioBatDau: String(spot.DTQ_GIO_BAT_DAU).slice(0, 5),
        gioKetThuc: String(spot.DTQ_GIO_KET_THUC).slice(0, 5),
        lyDo: spot.DTQ_LY_DO ?? '',
      })),
    })),
  }
}

export function reorderItems(items, activeId, overId) {
  const from = items.findIndex((item) => item.key === activeId)
  const to = items.findIndex((item) => item.key === overId)
  if (from < 0 || to < 0 || from === to) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

export function moveItinerarySpot(days, activeId, overId) {
  const sourceDayIndex = days.findIndex((day) => day.spots.some((spot) => spot.key === activeId))
  const targetDayIndex = days.findIndex((day) => (
    day.key === overId || day.spots.some((spot) => spot.key === overId)
  ))
  if (sourceDayIndex < 0 || targetDayIndex < 0) return days

  const sourceSpotIndex = days[sourceDayIndex].spots.findIndex((spot) => spot.key === activeId)
  if (sourceDayIndex !== targetDayIndex && days[sourceDayIndex].spots.length <= 1) return days

  const next = days.map((day) => ({ ...day, spots: [...day.spots] }))
  if (sourceDayIndex === targetDayIndex) {
    const targetSpotIndex = next[targetDayIndex].spots.findIndex((spot) => spot.key === overId)
    if (targetSpotIndex < 0 || sourceSpotIndex === targetSpotIndex) return days
    const [spot] = next[sourceDayIndex].spots.splice(sourceSpotIndex, 1)
    next[sourceDayIndex].spots.splice(targetSpotIndex, 0, spot)
    return next
  }

  const [spot] = next[sourceDayIndex].spots.splice(sourceSpotIndex, 1)
  const targetSpotIndex = next[targetDayIndex].spots.findIndex((item) => item.key === overId)
  next[targetDayIndex].spots.splice(targetSpotIndex < 0 ? next[targetDayIndex].spots.length : targetSpotIndex, 0, spot)
  return next
}

export function buildUpdateItineraryPayload(values, destinationsById) {
  if (!values.ten.trim()) throw new Error('Tên lịch trình không được để trống.')
  if (!Number.isInteger(Number(values.soNgay)) || Number(values.soNgay) < 1 || Number(values.soNgay) > MAX_DAYS) {
    throw new Error(`Lịch trình phải có từ 1 đến ${MAX_DAYS} ngày.`)
  }
  if (values.ngayLichTrinh.length !== Number(values.soNgay)) {
    throw new Error('Số ngày không khớp với nội dung lịch trình.')
  }

  return {
    ten: values.ten.trim(),
    soNgay: Number(values.soNgay),
    nganSach: values.nganSach ?? null,
    tinhThanhIds: values.tinhThanhIds,
    ...(values.diemXuatPhatTinhThanhId && values.diemKetThucTinhThanhId && values.gioKhoiHanh && values.gioVeMuonNhat
      ? {
          diemXuatPhatTinhThanhId: values.diemXuatPhatTinhThanhId,
          diemKetThucTinhThanhId: values.diemKetThucTinhThanhId,
          gioKhoiHanh: values.gioKhoiHanh,
          gioVeMuonNhat: values.gioVeMuonNhat,
        }
      : {}),
    ngayLichTrinh: values.ngayLichTrinh.map((day, index) => {
      if (!day.diemThamQuan.length || day.diemThamQuan.some((spot) => !spot.diaDiemMa)) {
        throw new Error(`Ngày ${index + 1} cần có ít nhất một địa điểm hợp lệ.`)
      }
      if (new Set(day.diemThamQuan.map((spot) => spot.diaDiemMa)).size !== day.diemThamQuan.length) {
        throw new Error(`Ngày ${index + 1} không được lặp lại địa điểm.`)
      }

      let previousEndTime = null
      return {
        soThuTu: index + 1,
        diemThamQuan: day.diemThamQuan.map((spot) => {
          const destination = destinationsById.get(spot.diaDiemMa)
          if (!destination || destination.DD_TRANG_THAI === 'NGUNG_SU_DUNG') {
            throw new Error('Lịch trình có địa điểm không còn khả dụng. Hãy chọn địa điểm khác.')
          }
          const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
          if (!timePattern.test(spot.gioBatDau) || !timePattern.test(spot.gioKetThuc)) {
            throw new Error(`Ngày ${index + 1}: nhập giờ theo định dạng HH:mm.`)
          }
          const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
          if (toMinutes(spot.gioKetThuc) <= toMinutes(spot.gioBatDau)) {
            throw new Error(`Ngày ${index + 1}: giờ kết thúc phải sau giờ bắt đầu.`)
          }
          if (previousEndTime !== null && toMinutes(spot.gioBatDau) < previousEndTime) {
            throw new Error(`Ngày ${index + 1}: thời gian tham quan không được chồng lấn.`)
          }
          previousEndTime = toMinutes(spot.gioKetThuc)
          return {
            diaDiemMa: spot.diaDiemMa,
            gioBatDau: spot.gioBatDau,
            gioKetThuc: spot.gioKetThuc,
            lyDo: spot.lyDo?.trim() ?? '',
          }
        }),
      }
    }),
  }
}

export function formatItineraryDate(value) {
  return formatVietnamDate(value, { dateStyle: 'medium' }) || 'Chưa rõ ngày tạo'
}

export function formatItineraryBudget(value) {
  if (value === null || value === undefined || value === '') return 'Chưa đặt ngân sách'
  if (Number(value) === 0) return 'Chưa giới hạn ngân sách'
  return `${new Intl.NumberFormat('vi-VN').format(Number(value))} đ`
}

export function getItineraryBudgetStatus({ estimatedCost, budget, unpricedCount }) {
  if (budget === null || budget === undefined || budget === '') return 'unlimited'
  if (estimatedCost > Number(budget)) return 'over'
  if (unpricedCount > 0) return 'uncertain'
  return 'within'
}

export function estimateItineraryCost(lichTrinh, destinations, soNguoi = 1) {
  const destinationsById = new Map(destinations.map((destination) => [destination.DD_MA, destination]))
  const travelerCount = Number.isInteger(Number(soNguoi)) && Number(soNguoi) > 0
    ? Number(soNguoi)
    : 1
  let total = 0
  let unpricedCount = 0

  for (const day of lichTrinh ?? []) {
    for (const spot of day.diaDiem ?? []) {
      const value = destinationsById.get(spot.maDiaDiem)?.DD_CHI_PHI_THAM_KHAO
      if (value === null || value === undefined || value === '') {
        unpricedCount += 1
        continue
      }

      const cost = Number(value)
      if (!Number.isFinite(cost) || cost < 0) {
        unpricedCount += 1
        continue
      }

      total += cost * travelerCount
    }
  }

  return { total, unpricedCount }
}
