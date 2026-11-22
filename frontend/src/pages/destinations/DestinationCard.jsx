import { Card, Tag } from 'antd'
import { EnvironmentOutlined } from '@ant-design/icons'
import { Link, useLocation } from 'react-router-dom'
import DestinationAddress from './DestinationAddress'
import DestinationImage from './DestinationImage'
import { formatAreaLabel, formatCost } from './destination-utils'
import { getDestinationCover } from './destination-images.js'

export default function DestinationCard({ destination, backTo }) {
  const location = useLocation()
  // Gửi kèm URL danh sách để nút Quay lại ở trang chi tiết giữ bộ lọc/trang.
  const linkState = { from: backTo || `${location.pathname}${location.search}` }

  return (
    <Link
      className="destination-card-link"
      to={`/destinations/${encodeURIComponent(destination.DD_MA)}`}
      state={linkState}
    >
      <Card
        className="destination-card"
        hoverable
        cover={<DestinationImage src={getDestinationCover(destination)} alt={destination.DD_TEN} />}
      >
        <Tag color="blue" className="destination-card-type">{destination.LDD_TEN}</Tag>
        <h3 className="destination-card-title">{destination.DD_TEN}</h3>
        <p className="destination-card-province">
          <EnvironmentOutlined /> {formatAreaLabel(destination.TT_TEN)}
        </p>
        <DestinationAddress
          className="destination-card-address"
          oldAddress={destination.DD_DIA_CHI}
          newAddress={destination.DD_DIA_CHI_MOI}
        />
        <p className="destination-card-cost">
          <span>Chi phí tham khảo/người</span>
          <strong>{formatCost(destination.DD_CHI_PHI_THAM_KHAO)}</strong>
        </p>
      </Card>
    </Link>
  )
}
