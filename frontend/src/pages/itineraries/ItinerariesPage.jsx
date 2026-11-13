import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, Col, Empty, Input, Popconfirm, Row, Space, Tag, Typography } from 'antd'
import { ErrorState } from '../../components/AsyncState'
import Reveal from '../../components/Reveal'
import LinkButton from '../../components/LinkButton'
import { deleteItinerary, fetchItineraries } from '../../lib/itinerary-api'
import { formatItineraryBudget, formatItineraryDate } from './itinerary-utils'
import './Itineraries.css'

export default function ItinerariesPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [searchText, setSearchText] = useState('')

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

  const removeItinerary = async (id) => {
    setDeletingId(id)
    setDeleteError(null)
    try {
      await deleteItinerary(id)
      setItems((current) => current.filter((item) => item.LT_MA !== id))
    } catch (deleteRequestError) {
      setDeleteError(deleteRequestError?.message || 'Không thể xóa lịch trình. Vui lòng thử lại.')
    } finally {
      setDeletingId(null)
    }
  }

  useEffect(() => {
    let active = true
    fetchItineraries()
      .then((items) => { if (active) setItems(items) })
      .catch((loadError) => { if (active) setError(loadError) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const normalizeName = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi')
  const filteredItems = items.filter((item) => normalizeName(item.LT_TEN).includes(normalizeName(searchText.trim())))

  return (
    <>
      <div className="page-heading itinerary-heading">
        <div>
          <Typography.Title level={1}>Lịch trình của tôi</Typography.Title>
          <Typography.Paragraph>Những lịch trình đã lưu trong tài khoản của bạn.</Typography.Paragraph>
        </div>
        <LinkButton to="/itineraries/new" type="primary">Tạo lịch trình AI</LinkButton>
      </div>
      {deleteError && <Alert className="itinerary-form-alert" type="error" showIcon message={deleteError} />}
      {error ? (
        <ErrorState title="Không tải được lịch trình" description={error.message} onRetry={load} />
      ) : loading ? (
        <Row gutter={[16, 16]}>
          {[0, 1, 2].map((i) => (
            <Col key={i} xs={24} md={12} xl={8}>
              <Card className="page-card">
                <div className="skeleton" style={{ height: 20, width: '60%', marginBottom: 12 }} />
                <div className="skeleton" style={{ height: 14, width: '80%', marginBottom: 8 }} />
                <div className="skeleton" style={{ height: 14, width: '40%' }} />
              </Card>
            </Col>
          ))}
        </Row>
      ) : items.length === 0 ? (
        <Card className="page-card"><Empty description="Bạn chưa lưu lịch trình nào."><LinkButton to="/itineraries/new" type="primary">Tạo lịch trình đầu tiên</LinkButton></Empty></Card>
      ) : (
        <>
        <Input.Search
          aria-label="Tìm lịch trình theo tên"
          placeholder="Tìm theo tên lịch trình"
          allowClear
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          style={{ maxWidth: 420, marginBottom: 16 }}
        />
        {filteredItems.length === 0 ? (
          <Card className="page-card"><Empty description="Không tìm thấy lịch trình phù hợp." /></Card>
        ) : (
        <Row gutter={[16, 16]}>
          {filteredItems.map((itinerary, index) => (
            <Col key={itinerary.LT_MA} xs={24} md={12} xl={8}>
              <Reveal delay={index * 70}>
                <Card className="page-card itinerary-list-card" title={itinerary.LT_TEN}>
                <Space wrap>
                  <Tag color="blue">{itinerary.LT_SO_NGAY} ngày</Tag>
                  {(itinerary.tinhThanh ?? []).map((province) => <Tag key={province.TT_MA}>{province.TT_TEN}</Tag>)}
                </Space>
                <Typography.Paragraph className="itinerary-list-meta">
                  {formatItineraryBudget(itinerary.LT_NGAN_SACH)} · Tạo ngày {formatItineraryDate(itinerary.LT_NGAY_TAO)}
                </Typography.Paragraph>
                <Space wrap>
                  <LinkButton to={`/itineraries/${encodeURIComponent(itinerary.LT_MA)}`} type="primary">Xem chi tiết</LinkButton>
                  <Popconfirm
                    title="Xóa lịch trình này?"
                    description="Bạn không thể khôi phục lịch trình sau khi xóa."
                    okText="Xóa"
                    cancelText="Hủy"
                    okButtonProps={{ danger: true, loading: deletingId === itinerary.LT_MA }}
                    onConfirm={() => removeItinerary(itinerary.LT_MA)}
                  >
                    <Button danger loading={deletingId === itinerary.LT_MA}>Xóa</Button>
                  </Popconfirm>
                </Space>
              </Card>
              </Reveal>
            </Col>
          ))}
        </Row>
        )}
        </>
      )}
    </>
  )
}
