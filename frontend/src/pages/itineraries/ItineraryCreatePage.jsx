import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Form, Input, InputNumber, Select, Space, Spin, Tag, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/AsyncState'
import { fetchProvinces } from '../../lib/destination-api'
import {
  createItinerary,
  fetchDestinationsForProvinces,
  fetchItinerarySuggestion,
} from '../../lib/itinerary-api'
import {
  buildCreateItineraryPayload,
  getSuggestionErrorMessage,
  mapSuggestionDays,
  toSuggestionRequest,
} from './itinerary-utils'
import './Itineraries.css'
const interestOptions = [
  'Ẩm thực địa phương',
  'Chợ nổi',
  'Văn hóa - lịch sử',
  'Tâm linh',
  'Thiên nhiên',
  'Du lịch sinh thái',
  'Trải nghiệm sông nước',
  'Nghỉ dưỡng',
  'Chụp ảnh',
]

export default function ItineraryCreatePage() {
  const [form] = Form.useForm()
  const navigate = useNavigate()
  const [provinces, setProvinces] = useState([])
  const [provinceError, setProvinceError] = useState(null)
  const [loadingProvinces, setLoadingProvinces] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [suggestion, setSuggestion] = useState(null)
  const [request, setRequest] = useState(null)
  const [destinations, setDestinations] = useState([])
  const [destinationError, setDestinationError] = useState(null)
  const [error, setError] = useState(null)
  const provinceOptions = useMemo(() => provinces.map((province) => ({
    value: province.TT_MA,
    label: province.TT_TEN,
  })), [provinces])
  const days = useMemo(() => mapSuggestionDays(suggestion, destinations), [destinations, suggestion])
  const provinceNames = useMemo(() => {
    const names = new Map(provinces.map((province) => [province.TT_MA, province.TT_TEN]))
    return (request?.tinhThanhIds ?? []).map((id) => names.get(id)).filter(Boolean)
  }, [provinces, request])

  const loadProvinces = async () => {
    setLoadingProvinces(true)
    setProvinceError(null)
    try {
      setProvinces(await fetchProvinces())
    } catch (loadError) {
      setProvinceError(loadError)
    } finally {
      setLoadingProvinces(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchProvinces()
      .then((items) => { if (active) setProvinces(items) })
      .catch((loadError) => { if (active) setProvinceError(loadError) })
      .finally(() => { if (active) setLoadingProvinces(false) })
    return () => { active = false }
  }, [])

  const generate = async (values) => {
    const normalized = toSuggestionRequest(values)
    setGenerating(true)
    setError(null)
    setSuggestion(null)
    setRequest(null)
    setDestinations([])
    setDestinationError(null)
    try {
      const result = await fetchItinerarySuggestion(normalized)
      setSuggestion(result)
      setRequest(normalized)
      if (!form.getFieldValue('ten')) {
        const names = normalized.tinhThanhIds.map((id) => provinceOptions.find((option) => option.value === id)?.label).filter(Boolean)
        form.setFieldValue('ten', `Hành trình ${names.join(' - ')}`.slice(0, 150))
      }
      try {
        setDestinations(await fetchDestinationsForProvinces(normalized.tinhThanhIds))
      } catch (lookupError) {
        setDestinationError(lookupError)
      }
    } catch (requestError) {
      setError(getSuggestionErrorMessage(requestError))
    } finally {
      setGenerating(false)
    }
  }

  const save = async () => {
    if (!request || !suggestion) return
    setSaving(true)
    setError(null)
    try {
      const title = form.getFieldValue('ten') || `Hành trình ${provinceNames.join(' - ')}`
      const saved = await createItinerary(buildCreateItineraryPayload({ title, request, suggestion }))
      const id = saved?.LT_MA ?? saved?.itinerary?.LT_MA
      if (!id) throw new Error('Backend chưa trả mã lịch trình đã lưu. Vui lòng tải lại danh sách trước khi thử lại.')
      navigate(`/itineraries/${encodeURIComponent(id)}`)
    } catch (saveError) {
      setError(saveError?.message || 'Không thể lưu lịch trình. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-heading itinerary-heading">
        <div>
          <Typography.Title level={1}>Tạo lịch trình cùng AI</Typography.Title>
          <Typography.Paragraph>
            Chọn tỉnh/thành và nhu cầu chuyến đi. Đề xuất sẽ chỉ dùng các địa điểm đang hoạt động trong hệ thống.
          </Typography.Paragraph>
        </div>
        <Button onClick={() => navigate('/itineraries')}>Lịch trình đã lưu</Button>
      </div>

      <Card className="page-card itinerary-request-card">
        {provinceError ? (
          <ErrorState title="Không tải được tỉnh/thành" description={provinceError.message} onRetry={loadProvinces} />
        ) : (
          <Form
            form={form}
            layout="vertical"
            initialValues={{ soNgay: 2, soNguoi: 2, soThich: [] }}
            onFinish={generate}
            onValuesChange={(changedValues) => {
              if (Object.keys(changedValues).some((key) => key !== 'ten')) {
                setSuggestion(null)
                setRequest(null)
                setError(null)
              }
            }}
          >
            <Form.Item
              label="Tỉnh/thành muốn khám phá"
              name="tinhThanhIds"
              rules={[
                { required: true, message: 'Chọn ít nhất một tỉnh/thành.' },
                { type: 'array', min: 1, message: 'Chọn ít nhất một tỉnh/thành.' },
                { type: 'array', max: 3, message: 'Chọn tối đa 3 tỉnh/thành.' },
              ]}
            >
              <Select
                mode="multiple"
                aria-label="Tỉnh/thành muốn khám phá"
                placeholder="Chọn tối đa 3 tỉnh/thành"
                loading={loadingProvinces}
                options={provinceOptions}
                maxCount={3}
                showSearch
                optionFilterProp="label"
              />
            </Form.Item>
            <div className="itinerary-form-grid">
              <Form.Item label="Số ngày" name="soNgay" rules={[{ required: true, message: 'Nhập số ngày.' }]}>
                <InputNumber min={1} max={7} precision={0} aria-label="Số ngày" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="Số người" name="soNguoi" rules={[{ required: true, message: 'Nhập số người.' }]}>
                <InputNumber min={1} max={50} precision={0} aria-label="Số người" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="Ngân sách (VNĐ)" name="nganSach">
                <InputNumber min={0} max={9999999999} precision={0} aria-label="Ngân sách" style={{ width: '100%' }} placeholder="Không bắt buộc" />
              </Form.Item>
            </div>
            <Form.Item label="Sở thích" name="soThich">
              <Select
                mode="tags"
                aria-label="Sở thích"
                placeholder="Chọn hoặc nhập sở thích"
                options={interestOptions.map((value) => ({ value, label: value }))}
                maxCount={10}
                tokenSeparators={[',']}
              />
            </Form.Item>
            <Form.Item
              label="Mô tả thêm"
              name="moTaThem"
              rules={[{ max: 1000, message: 'Mô tả thêm tối đa 1000 ký tự.' }]}
            >
              <Input.TextArea aria-label="Mô tả thêm" rows={3} maxLength={1000} showCount placeholder="Ví dụ: ưu tiên lịch trình nhẹ nhàng, tránh di chuyển xa..." />
            </Form.Item>
            <Form.Item label="Tên lịch trình (có thể đổi trước khi lưu)" name="ten" rules={[{ max: 150, message: 'Tên lịch trình tối đa 150 ký tự.' }]}>
              <Input aria-label="Tên lịch trình" maxLength={150} placeholder="Tự tạo theo tỉnh/thành đã chọn" />
            </Form.Item>
            {error && <Alert className="itinerary-form-alert" type="error" showIcon title="Chưa hoàn tất" description={error} />}
            <Button type="primary" htmlType="submit" loading={generating} disabled={loadingProvinces || Boolean(provinceError)}>
              Tạo đề xuất lịch trình
            </Button>
          </Form>
        )}
      </Card>

      {generating && (
        <Card className="page-card itinerary-progress" aria-live="polite">
          <Spin />
          <span>AI đang đối chiếu địa điểm và xây dựng lịch trình. Có thể mất đến khoảng 90 giây.</span>
        </Card>
      )}

      {suggestion && (
        <section className="itinerary-suggestion" aria-labelledby="suggestion-title">
          <div className="itinerary-section-heading">
            <div>
              <Typography.Title level={2} id="suggestion-title">Đề xuất của bạn</Typography.Title>
              <Typography.Paragraph>Đây là gợi ý tham khảo; lịch trình chỉ được lưu khi bạn chủ động chọn lưu.</Typography.Paragraph>
            </div>
            <Space>
              <Tag color="blue">{suggestion.soNgay} ngày</Tag>
              <Tag>{provinceNames.join(' · ')}</Tag>
            </Space>
          </div>
          {destinationError && (
            <Alert
              type="warning"
              showIcon
              title="Thiếu một phần thông tin địa điểm"
              description="Đề xuất vẫn được giữ lại; tên địa điểm có thể hiển thị bằng mã cho đến khi tải lại được danh sách."
              action={<Button type="link" onClick={async () => {
                try {
                  setDestinations(await fetchDestinationsForProvinces(request.tinhThanhIds))
                  setDestinationError(null)
                } catch (reloadError) {
                  setDestinationError(reloadError)
                }
              }}>Tải lại địa điểm</Button>}
            />
          )}
          {days.length === 0 ? (
            <Card className="page-card"><EmptyState description="AI chưa trả về ngày tham quan nào." /></Card>
          ) : days.map((day) => (
            <Card className="page-card itinerary-day-card" key={day.dayNumber} title={`Ngày ${day.dayNumber}`}>
              {day.spots.map((spot) => (
                <div className="itinerary-spot" key={`${day.dayNumber}-${spot.id}`}>
                  <div className="itinerary-spot-time">{spot.startTime} – {spot.endTime}</div>
                  <div>
                    <Typography.Title level={4}>{spot.name}</Typography.Title>
                    <Typography.Text type="secondary">{[spot.address, spot.province, spot.type].filter(Boolean).join(' · ')}</Typography.Text>
                    {spot.reason && <Typography.Paragraph>{spot.reason}</Typography.Paragraph>}
                  </div>
                </div>
              ))}
            </Card>
          ))}
          {error && <Alert className="itinerary-form-alert" type="error" showIcon title="Không thể lưu lịch trình" description={error} />}
          <Button type="primary" size="large" loading={saving} onClick={save}>Lưu lịch trình của tôi</Button>
        </section>
      )}
    </>
  )
}
