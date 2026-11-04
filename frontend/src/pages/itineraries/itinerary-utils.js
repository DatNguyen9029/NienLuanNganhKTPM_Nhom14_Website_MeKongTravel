export const MAX_PROVINCES = 3
export const MAX_DAYS = 7
export const MAX_TRAVELERS = 50
export const MAX_INTERESTS = 10

export function getSuggestionErrorMessage(error) {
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
    return 'Chưa thể tạo đề xuất hợp lệ. Hãy thử lại hoặc điều chỉnh yêu cầu.'
  }
  return error?.message || 'Không thể tạo đề xuất lúc này.'
}

export function toSuggestionRequest(values) {
  return {
    tinhThanhIds: values.tinhThanhIds,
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
    spots: (day.diaDiem ?? []).map((spot) => {
      const destination = destinationsById.get(spot.maDiaDiem)
      return {
        id: spot.maDiaDiem,
        name: destination?.DD_TEN ?? `Địa điểm ${spot.maDiaDiem}`,
        address: destination?.DD_DIA_CHI ?? '',
        type: destination?.LDD_TEN ?? '',
        province: destination?.TT_TEN ?? '',
        startTime: spot.gioBatDau,
        endTime: spot.gioKetThuc,
        reason: spot.lyDo ?? '',
      }
    }),
  }))
}

export function buildCreateItineraryPayload({ title, request, suggestion }) {
  if (!suggestion || !Array.isArray(suggestion.lichTrinh) || suggestion.lichTrinh.length !== request.soNgay) {
    throw new Error('Đề xuất lịch trình không đầy đủ; vui lòng tạo lại trước khi lưu.')
  }

  return {
    ten: title.trim(),
    soNgay: request.soNgay,
    nganSach: request.nganSach ?? null,
    tinhThanhIds: request.tinhThanhIds,
    ngayLichTrinh: suggestion.lichTrinh.map((day, index) => {
      const spots = day.diaDiem ?? []
      if (new Set(spots.map((spot) => spot.maDiaDiem)).size !== spots.length) {
        throw new Error(`Ngày ${index + 1} không được lặp lại địa điểm.`)
      }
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
}

export function toItineraryFormValues(itinerary) {
  return {
    ten: itinerary.LT_TEN,
    soNgay: itinerary.LT_SO_NGAY,
    nganSach: itinerary.LT_NGAN_SACH ?? undefined,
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
  if (!value) return 'Chưa rõ ngày tạo'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa rõ ngày tạo'
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date)
}

export function formatItineraryBudget(value) {
  if (value === null || value === undefined || value === '') return 'Chưa đặt ngân sách'
  if (Number(value) === 0) return 'Chưa giới hạn ngân sách'
  return `${new Intl.NumberFormat('vi-VN').format(Number(value))} đ`
}
