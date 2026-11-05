import { createRoot } from 'react-dom/client'
import { Alert, Card, ConfigProvider, Descriptions } from 'antd'
import { BrowserRouter, Link, Route, Routes, useParams } from 'react-router-dom'
import destinations from 'virtual:destination-image-preview'
import DestinationCard from '../pages/destinations/DestinationCard.jsx'
import DestinationGallery from '../pages/destinations/DestinationGallery.jsx'
import { formatCost, formatDuration, formatOpeningHours } from '../pages/destinations/destination-utils.js'
import '../pages/destinations/Destinations.css'

function PreviewDetail() {
  const { id } = useParams()
  const destination = destinations.find((item) => item.DD_MA === id)
  if (!destination) return <p>Không tìm thấy điểm đến trong bản xem trước. <Link to="/">Quay lại</Link></p>
  return (
    <>
      <Link to="/">← Xem tất cả 37 điểm đến</Link>
      <h1>{destination.DD_TEN}</h1>
      <Card>
        <div className="destination-detail-layout">
          <DestinationGallery key={destination.DD_MA} destination={destination} />
          <Descriptions column={1} bordered items={[
            { key: 'province', label: 'Tỉnh/thành', children: destination.TT_TEN },
            { key: 'type', label: 'Loại', children: destination.LDD_TEN },
            { key: 'address', label: 'Địa chỉ', children: destination.DD_DIA_CHI },
            { key: 'hours', label: 'Giờ mở cửa', children: formatOpeningHours(destination.DD_GIO_MO, destination.DD_GIO_DONG) },
            { key: 'cost', label: 'Chi phí tham khảo/người', children: formatCost(destination.DD_CHI_PHI_THAM_KHAO) },
            { key: 'duration', label: 'Thời gian tham quan', children: formatDuration(destination.DD_THOI_GIAN_THAM_QUAN) },
          ]} />
        </div>
        <h2>Giới thiệu</h2>
        <p>{destination.DD_MO_TA}</p>
      </Card>
    </>
  )
}

export default function DestinationImagePreview() {
  return (
    <ConfigProvider>
      <BrowserRouter basename="/__dev/destination-images">
        <main style={{ maxWidth: 1200, margin: '24px auto', padding: 16 }}>
          <Alert type="info" showIcon title="Bản xem trước development — 37 điểm đến, 116 ảnh của Đô và Duy"
            description="Dùng dữ liệu nguồn hiện có; giá và giờ chỉ mang tính tham khảo. ID chỉ dành cho preview. Không kết nối hoặc ghi MySQL, không thay thế dữ liệu API." />
          <p><a href="/destinations">Mở trang dùng dữ liệu API hiện tại</a></p>
          <Routes>
            <Route path="/" element={<><h1>37 điểm đến miền Tây</h1><div className="destination-grid">{destinations.map((destination) => <DestinationCard key={destination.DD_MA} destination={destination} />)}</div></>} />
            <Route path="/destinations/:id" element={<PreviewDetail />} />
            <Route path="*" element={<Link to="/">Quay lại bản xem trước</Link>} />
          </Routes>
        </main>
      </BrowserRouter>
    </ConfigProvider>
  )
}

createRoot(document.getElementById('root')).render(<DestinationImagePreview />)
