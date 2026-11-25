// Tiện ích xuất lịch trình du lịch: iCalendar (.ics), Google Calendar và In ấn / Xuất PDF

// Chuẩn hóa chuỗi ngày giờ theo định dạng iCalendar: YYYYMMDDTHHmmSS
function formatIcsDateTime(date, timeString) {
  const d = new Date(date)
  const [hours, minutes] = (timeString || '08:00').split(':').map(Number)
  d.setHours(hours || 8, minutes || 0, 0, 0)

  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')

  return `${year}${month}${day}T${hh}${mm}${ss}`
}

function escapeIcsText(text) {
  if (!text) return ''
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

// Trích xuất danh sách điểm tham quan phẳng từ đối tượng lịch trình (hỗ trợ cả dạng suggestion và saved)
export function extractItineraryEvents(itinerary, startDate = null) {
  const baseDate = startDate ? new Date(startDate) : new Date(Date.now() + 24 * 60 * 60 * 1000)
  baseDate.setHours(0, 0, 0, 0)

  const days = itinerary?.ngayLichTrinh || itinerary?.lichTrinh || []
  const events = []

  days.forEach((day, dayIndex) => {
    const dayNumber = day.thuTu || day.soThuTu || day.NLT_SO_THU_TU || (dayIndex + 1)
    const eventDate = new Date(baseDate)
    eventDate.setDate(baseDate.getDate() + (dayNumber - 1))

    const spots = day.diaDiem || day.diemThamQuan || []
    spots.forEach((spot, spotIndex) => {
      const name = spot.ten || spot.DD_TEN || spot.name || `Điểm tham quan ${spotIndex + 1}`
      const startTime = spot.gioBatDau || spot.DTQ_GIO_BAT_DAU || spot.startTime || '08:00'
      const endTime = spot.gioKetThuc || spot.DTQ_GIO_KET_THUC || spot.endTime || '10:00'
      const address = spot.diaChi || spot.DD_DIA_CHI || spot.address || ''
      const province = spot.tinhThanhTen || spot.province || ''
      const fullLocation = [address, province].filter(Boolean).join(', ')
      const reason = spot.lyDo || spot.DTQ_LY_DO || spot.reason || ''
      const notes = day.nhanXet || day.ghiChu || ''

      events.push({
        id: spot.diaDiemMa || spot.maDiaDiem || spot.DD_MA || spot.DTQ_MA || `${dayNumber}-${spotIndex}`,
        dayNumber,
        title: `[Ngày ${dayNumber}] ${name}`,
        name,
        startTime,
        endTime,
        startDateTime: formatIcsDateTime(eventDate, startTime),
        endDateTime: formatIcsDateTime(eventDate, endTime),
        location: fullLocation,
        description: [reason, notes ? `Lưu ý ngày ${dayNumber}: ${notes}` : ''].filter(Boolean).join('\n'),
      })
    })
  })

  return events
}

// Tạo chuỗi nội dung iCalendar (.ics) chuẩn RFC 5545
export function generateItineraryIcs(itinerary, { startDate = null } = {}) {
  const title = itinerary?.ten || itinerary?.LT_TEN || 'Lịch trình du lịch Mekong'
  const events = extractItineraryEvents(itinerary, startDate)
  const nowIcs = formatIcsDateTime(new Date(), '00:00')

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mekong Travel//Travel Guide//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(title)}`,
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
  ]

  events.forEach((evt) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${evt.id}-${evt.startDateTime}@mekongtravel.vn`,
      `DTSTAMP:${nowIcs}`,
      `DTSTART:${evt.startDateTime}`,
      `DTEND:${evt.endDateTime}`,
      `SUMMARY:${escapeIcsText(evt.title)}`,
      `DESCRIPTION:${escapeIcsText(evt.description)}`,
      `LOCATION:${escapeIcsText(evt.location)}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
    )
  })

  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

// Tải file .ics về máy client
export function downloadIcsFile(itinerary, options = {}) {
  const content = generateItineraryIcs(itinerary, options)
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const title = itinerary?.ten || itinerary?.LT_TEN || 'lich-trinh-mekong'
  const safeFilename = `${title.toLowerCase().replace(/[^a-z0-9]/gi, '_')}.ics`

  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', safeFilename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// Tạo URL thêm nhanh một sự kiện vào Google Calendar
export function createGoogleCalendarUrl(event) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${event.startDateTime}/${event.endDateTime}`,
    details: event.description || '',
    location: event.location || '',
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

// In ấn hoặc mở hộp thoại Save as PDF
export function triggerItineraryPrint() {
  if (typeof window !== 'undefined' && window.print) {
    window.print()
  }
}
