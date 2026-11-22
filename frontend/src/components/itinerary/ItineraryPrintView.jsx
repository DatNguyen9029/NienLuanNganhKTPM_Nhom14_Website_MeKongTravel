import { formatVietnamDate } from '../../lib/date-time.js'
import './ItineraryPrintView.css'

export default function ItineraryPrintView({ itinerary }) {
  if (!itinerary) return null

  const title = itinerary.ten || itinerary.LT_TEN || 'Lịch trình du lịch Mekong'
  const days = itinerary.ngayLichTrinh || itinerary.lichTrinh || []
  const daysCount = itinerary.soNgay || itinerary.LT_SO_NGAY || days.length || 1
  const budget = itinerary.nganSach || itinerary.LT_NGAN_SACH || itinerary.tongChiPhiDuKien
  const budgetText = budget ? `${Number(budget).toLocaleString('vi-VN')} VNĐ` : 'Chưa định ngân sách'
  const createdDate = formatVietnamDate(itinerary.LT_NGAY_TAO)

  return (
    <div className="print-only-container" aria-hidden="true">
      <header className="print-guide-header">
        <div>
          <div className="print-brand">🌿 Mekong Travel</div>
          <div className="print-tagline">Cẩm nang đồng hành khám phá Đồng bằng sông Cửu Long</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12, color: '#8c8c8c' }}>
          {createdDate && <div>Ngày tạo: {createdDate}</div>}
          <div>Bản quyền © Mekong Travel</div>
        </div>
      </header>

      <h1 className="print-itinerary-title">{title}</h1>

      <div className="print-metadata-grid">
        <div className="print-meta-item">
          <strong>Thời gian:</strong> {daysCount} ngày
        </div>
        <div className="print-meta-item">
          <strong>Dự toán ngân sách:</strong> {budgetText}
        </div>
        <div className="print-meta-item">
          <strong>Số ngày chi tiết:</strong> {days.length} ngày
        </div>
      </div>

      <div className="print-days-list">
        {days.map((day, idx) => {
          const dayNumber = day.thuTu || day.soThuTu || day.NLT_SO_THU_TU || (idx + 1)
          const note = day.nhanXet || day.ghiChu || ''
          const spots = day.diaDiem || day.diemThamQuan || []

          return (
            <div key={`print-day-${dayNumber}`} className="print-day-block">
              <div className="print-day-heading">
                Ngày {dayNumber}{note ? ` — ${note}` : ''}
              </div>
              <div className="print-spot-timeline">
                {spots.map((spot, spotIdx) => {
                  const name = spot.ten || spot.DD_TEN || spot.name || `Điểm tham quan ${spotIdx + 1}`
                  const start = spot.gioBatDau || spot.DTQ_GIO_BAT_DAU || spot.startTime || '08:00'
                  const end = spot.gioKetThuc || spot.DTQ_GIO_KET_THUC || spot.endTime || '10:00'
                  const address = spot.diaChi || spot.DD_DIA_CHI || spot.address || ''
                  const province = spot.tinhThanhTen || spot.province || ''
                  const fullAddress = [address, province].filter(Boolean).join(', ')
                  const reason = spot.lyDo || spot.DTQ_LY_DO || spot.reason || ''

                  return (
                    <div key={`print-spot-${spotIdx}`} className="print-spot-row">
                      <div className="print-spot-time">
                        {start} - {end}
                      </div>
                      <div className="print-spot-details">
                        <div className="print-spot-name">{name}</div>
                        {fullAddress && <div className="print-spot-address">📍 {fullAddress}</div>}
                        {reason && <div className="print-spot-reason">💡 {reason}</div>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      <footer className="print-guide-footer">
        <div>
          <strong>Lưu ý an toàn:</strong> Trang bị áo phao khi tham gia giao thông thủy; chuẩn bị trang phục lịch sự khi ghé chùa/đền.
        </div>
        <div>
          Hỗ trợ du khách: <strong>Mekong Travel Portal</strong>
        </div>
      </footer>
    </div>
  )
}
