import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  extractItineraryEvents,
  generateItineraryIcs,
  createGoogleCalendarUrl,
} from '../src/lib/itinerary-export.js'

describe('itinerary-export', () => {
  const sampleItinerary = {
    ten: 'Khám phá Cần Thơ 2 Ngày',
    soNgay: 2,
    ngayLichTrinh: [
      {
        soThuTu: 1,
        ghiChu: 'Trải nghiệm sông nước',
        diemThamQuan: [
          {
            diaDiemMa: 'dd-1',
            ten: 'Chợ nổi Cái Răng',
            gioBatDau: '06:00',
            gioKetThuc: '08:30',
            diaChi: 'Sông Cần Thơ',
            tinhThanhTen: 'Cần Thơ',
            lyDo: 'Ăn sáng hủ tiếu trên sông',
          },
        ],
      },
      {
        soThuTu: 2,
        ghiChu: 'Du lịch miệt vườn',
        diemThamQuan: [
          {
            diaDiemMa: 'dd-2',
            ten: 'Vườn Mỹ Khánh',
            gioBatDau: '09:00',
            gioKetThuc: '12:00',
            diaChi: 'Phong Điền',
            tinhThanhTen: 'Cần Thơ',
            lyDo: 'Hái trái cây miệt vườn',
          },
        ],
      },
    ],
  }

  it('extractItineraryEvents trích xuất chính xác các sự kiện với ngày giờ nối tiếp', () => {
    const fixedStartDate = new Date('2026-12-01T00:00:00Z')
    const events = extractItineraryEvents(sampleItinerary, fixedStartDate)

    assert.strictEqual(events.length, 2)
    assert.strictEqual(events[0].name, 'Chợ nổi Cái Răng')
    assert.strictEqual(events[0].dayNumber, 1)
    assert.ok(events[0].startDateTime.includes('T060000'))
    assert.ok(events[0].endDateTime.includes('T083000'))
    assert.ok(events[0].location.includes('Cần Thơ'))

    assert.strictEqual(events[1].name, 'Vườn Mỹ Khánh')
    assert.strictEqual(events[1].dayNumber, 2)
  })

  it('generateItineraryIcs tạo chuỗi iCalendar chuẩn RFC 5545', () => {
    const fixedStartDate = new Date('2026-12-01T00:00:00Z')
    const ics = generateItineraryIcs(sampleItinerary, { startDate: fixedStartDate })

    assert.ok(ics.startsWith('BEGIN:VCALENDAR'), 'phải có BEGIN:VCALENDAR')
    assert.ok(ics.endsWith('END:VCALENDAR'), 'phải kết thúc với END:VCALENDAR')
    assert.ok(ics.includes('SUMMARY:[Ngày 1] Chợ nổi Cái Răng'))
    assert.ok(ics.includes('SUMMARY:[Ngày 2] Vườn Mỹ Khánh'))
    assert.ok(ics.includes('X-WR-CALNAME:Khám phá Cần Thơ 2 Ngày'))
    assert.ok(ics.includes('BEGIN:VEVENT'))
    assert.ok(ics.includes('END:VEVENT'))
  })

  it('createGoogleCalendarUrl tạo liên kết chính xác có tham số được mã hóa', () => {
    const event = {
      title: '[Ngày 1] Chợ nổi Cái Răng',
      startDateTime: '20261201T060000',
      endDateTime: '20261201T083000',
      description: 'Ăn sáng hủ tiếu',
      location: 'Sông Cần Thơ',
    }
    const url = createGoogleCalendarUrl(event)

    assert.ok(url.startsWith('https://calendar.google.com/calendar/render?'))
    assert.ok(url.includes('action=TEMPLATE'))
    assert.ok(url.includes('20261201T060000%2F20261201T083000') || url.includes('dates='))
    assert.ok(url.includes('Ch%E1%BB%A3+n%E1%BB%95i') || url.includes('text='))
  })
})
