import { useCallback, useEffect, useState } from 'react'
import { Button, Card, Col, Empty, Row, Space, Spin, Tag, Typography } from 'antd'
import { Link } from 'react-router-dom'
import { ErrorState } from '../../components/AsyncState'
import { fetchItineraries } from '../../lib/itinerary-api'
import { formatItineraryBudget, formatItineraryDate } from './itinerary-utils'
import './Itineraries.css'

export default function ItinerariesPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setItems(await fetchItineraries())
    } catch (loadError) {
      setError(loadError)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchItineraries()
      .then((items) => { if (active) setItems(items) })
      .catch((loadError) => { if (active) setError(loadError) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <>
      <div className="page-heading itinerary-heading">
        <div>
          <Typography.Title level={1}>Lịch trình của tôi</Typography.Title>
          <Typography.Paragraph>Những lịch trình đã lưu trong tài khoản của bạn.</Typography.Paragraph>
        </div>
        <Button type="primary"><Link to="/itineraries/new">Tạo lịch trình AI</Link></Button>
      </div>
      {error ? (
        <ErrorState title="Không tải được lịch trình" description={error.message} onRetry={load} />
      ) : loading ? (
        <div className="itinerary-progress"><Spin description="Đang tải lịch trình..." /></div>
      ) : items.length === 0 ? (
        <Card className="page-card"><Empty description="Bạn chưa lưu lịch trình nào."><Button type="primary"><Link to="/itineraries/new">Tạo lịch trình đầu tiên</Link></Button></Empty></Card>
      ) : (
        <Row gutter={[16, 16]}>
          {items.map((itinerary) => (
            <Col key={itinerary.LT_MA} xs={24} md={12} xl={8}>
              <Card className="page-card itinerary-list-card" title={itinerary.LT_TEN}>
                <Space wrap>
                  <Tag color="blue">{itinerary.LT_SO_NGAY} ngày</Tag>
                  {(itinerary.tinhThanh ?? []).map((province) => <Tag key={province.TT_MA}>{province.TT_TEN}</Tag>)}
                </Space>
                <Typography.Paragraph className="itinerary-list-meta">
                  {formatItineraryBudget(itinerary.LT_NGAN_SACH)} · Tạo ngày {formatItineraryDate(itinerary.LT_NGAY_TAO)}
                </Typography.Paragraph>
                <Button type="primary"><Link to={`/itineraries/${encodeURIComponent(itinerary.LT_MA)}`}>Xem chi tiết</Link></Button>
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </>
  )
}
