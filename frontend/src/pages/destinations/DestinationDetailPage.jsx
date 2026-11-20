import { useCallback, useEffect } from 'react'
import { Card, Descriptions, Result, Tag } from 'antd'
import { ArrowLeftOutlined, EnvironmentOutlined } from '@ant-design/icons'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ErrorState, LoadingState } from '../../components/AsyncState'
import LinkButton from '../../components/LinkButton'
import { fetchDestination } from '../../lib/destination-api'
import DestinationCard from './DestinationCard'
import DestinationGallery from './DestinationGallery'
import useAsyncData from './useAsyncData'
import {
  AREA_LABEL,
  MISSING_TEXT,
  formatCost,
  formatDateTime,
  formatAreaLabel,
  getAddressLines,
  formatDuration,
  formatOpeningHours,
  getDestinationErrorMessage,
  textOrMissing,
} from './destination-utils'
import './Destinations.css'

// Chỉ nhận đường dẫn nội bộ của trang danh sách để tránh điều hướng tới URL lạ.
const getBackTarget = (state) => (
  typeof state?.from === 'string' && (
    state.from.startsWith('/destinations') ||
    state.from === '/itineraries/new' ||
    /^\/itineraries\/[\w-]+$/.test(state.from)
  ) ? state.from : '/destinations'
)
const isItineraryBackTarget = (target) => (
  target === '/itineraries/new' || /^\/itineraries\/[\w-]+$/.test(target)
)

// UC-07: chi tiết địa điểm.
export default function DestinationDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const backTo = getBackTarget(location.state)
  const fetcher = useCallback((signal) => fetchDestination(id, { signal }), [id])
  const { data, loading, error, reload } = useAsyncData(fetcher)

  useEffect(() => {
    if (data) window.scrollTo({ top: 0 })
  }, [data])

  const backLink = (
    <Link className="destination-back" to={backTo} state={{ restoreItinerary: backTo === '/itineraries/new' }}>
      <ArrowLeftOutlined /> {isItineraryBackTarget(backTo) ? 'Quay lại lịch trình' : 'Quay lại danh sách'}
    </Link>
  )

  if (loading) return <LoadingState label="Đang tải chi tiết địa điểm..." />

  // ID sai hoặc địa điểm đã ngừng sử dụng đều trả 404 với Guest/User.
  if (error?.status === 404 || (error?.status === 400 && error.code === 'VALIDATION_ERROR')) {
    return (
      <Card className="page-card">
        <Result
          status="404"
          title="Không tìm thấy địa điểm"
          subTitle="Địa điểm không tồn tại hoặc hiện không còn khả dụng."
          extra={(
            <LinkButton
              to={backTo}
              state={{ restoreItinerary: backTo === '/itineraries/new' }}
              type="primary"
            >
              {isItineraryBackTarget(backTo) ? 'Quay lại lịch trình' : 'Quay lại danh sách'}
            </LinkButton>
          )}
        />
      </Card>
    )
  }

  if (error) {
    return (
      <>
        {backLink}
        <ErrorState
          title="Không thể tải chi tiết địa điểm"
          description={getDestinationErrorMessage(error)}
          onRetry={reload}
        />
      </>
    )
  }

  const { destination, relatedDestinations = [] } = data

  return (
    <>
      {backLink}
      <Card className="page-card destination-detail">
        <div className="destination-detail-layout">
          <div>
            <DestinationGallery destination={destination} />
          </div>
          <div>
            <div className="destination-detail-tags">
              <Tag color="blue">{textOrMissing(destination.LDD_TEN)}</Tag>
              <Tag icon={<EnvironmentOutlined />}>{formatAreaLabel(destination.TT_TEN)}</Tag>
            </div>
            <h1 className="destination-detail-title">{destination.DD_TEN}</h1>
            <Descriptions
              className="destination-detail-info"
              column={1}
              bordered
              size="small"
              items={[
                ...getAddressLines(destination.DD_DIA_CHI, destination.DD_DIA_CHI_MOI).map((line) => ({
                  key: `address-${line.key}`,
                  label: line.label,
                  children: line.value,
                })),
                { key: 'province', label: AREA_LABEL, children: formatAreaLabel(destination.TT_TEN) },
                { key: 'type', label: 'Loại địa điểm', children: textOrMissing(destination.LDD_TEN) },
                {
                  key: 'hours',
                  label: 'Giờ mở cửa',
                  children: formatOpeningHours(destination.DD_GIO_MO, destination.DD_GIO_DONG),
                },
                { key: 'cost', label: 'Chi phí tham khảo/người', children: formatCost(destination.DD_CHI_PHI_THAM_KHAO) },
                {
                  key: 'duration',
                  label: 'Thời gian tham quan',
                  children: formatDuration(destination.DD_THOI_GIAN_THAM_QUAN),
                },
                {
                  key: 'updated',
                  label: 'Cập nhật lần cuối',
                  children: formatDateTime(destination.DD_NGAY_CAP_NHAT || destination.DD_NGAY_TAO),
                },
              ]}
            />
          </div>
        </div>
        <section className="destination-detail-description">
          <h2>Giới thiệu</h2>
          <p>{destination.DD_MO_TA?.trim() || MISSING_TEXT}</p>
        </section>
      </Card>

      {relatedDestinations.length > 0 && (
        <section className="destination-related">
          <h2>Địa điểm khác ở {destination.TT_TEN}</h2>
          <div className="destination-grid">
            {relatedDestinations.map((related) => (
              <DestinationCard key={related.DD_MA} destination={related} backTo={backTo} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}
