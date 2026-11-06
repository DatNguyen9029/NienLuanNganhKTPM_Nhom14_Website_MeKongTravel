import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Form, Input, InputNumber, Row, Select, Space, Spin, Tag, Typography } from 'antd'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/AsyncState'
import { fetchProvinces } from '../../lib/destination-api'
import {
  createItinerary,
  fetchDestinationsForProvinces,
  fetchItinerarySuggestion,
} from '../../lib/itinerary-api'
import {
  buildCreateItineraryPayload,
  estimateItineraryCost,
  getItineraryBudgetStatus,
  getSuggestionErrorMessage,
  isValidItinerarySuggestion,
  MAX_INTERESTS,
  mapSuggestionDays,
  toSuggestionRequest,
} from './itinerary-utils'
import './Itineraries.css'
const interestOptions = [
  'Ẩm thực',
  'Bãi biển',
  'Cắm trại',
  'Cà phê',
  'Chăm sóc sức khỏe',
  'Chụp ảnh',
  'Công viên',
  'Du lịch cộng đồng',
  'Đi bộ khám phá',
  'Giải trí về đêm',
  'Làng nghề',
  'Mua sắm',
  'Nghỉ dưỡng',
  'Quan sát động vật',
  'Tâm linh',
  'Thiên nhiên',
  'Thể thao ngoài trời',
  'Văn hóa',
  'Vườn trái cây',
  'Vui chơi giải trí',
].sort((a, b) => a.localeCompare(b, 'vi'))
const ITINERARY_RETURN_DRAFT_KEY = 'itinerary-create-return-draft'
const ITINERARY_RETURN_DRAFT_TTL = 30 * 60 * 1000

const readReturnDraft = (location) => {
  try {
    const serializedDraft = window.sessionStorage.getItem(ITINERARY_RETURN_DRAFT_KEY)
    if (!serializedDraft) return null
    const draft = JSON.parse(serializedDraft)
    const shouldRestore = location.state?.restoreItinerary === true || location.key === draft.originKey
    if (
      !shouldRestore ||
      Date.now() - draft.savedAt > ITINERARY_RETURN_DRAFT_TTL ||
      !Array.isArray(draft.request?.tinhThanhIds) ||
      !isValidItinerarySuggestion(draft.suggestion, draft.request.soNgay)
    ) return null
    return {
      ...draft,
      formValues: draft.formValues && typeof draft.formValues === 'object' && !Array.isArray(draft.formValues)
        ? draft.formValues
        : {},
      destinations: Array.isArray(draft.destinations) ? draft.destinations : [],
    }
  } catch {
    return null
  }
}

export default function ItineraryCreatePage() {
  const [form] = Form.useForm()
  const itineraryName = Form.useWatch('ten', form)
  const location = useLocation()
  const navigate = useNavigate()
  const [returnDraft] = useState(() => readReturnDraft(location))
  const [provinces, setProvinces] = useState([])
  const [provinceError, setProvinceError] = useState(null)
  const [loadingProvinces, setLoadingProvinces] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [suggestion, setSuggestion] = useState(returnDraft?.suggestion ?? null)
  const [request, setRequest] = useState(returnDraft?.request ?? null)
  const [destinations, setDestinations] = useState(returnDraft?.destinations ?? [])
  const [destinationError, setDestinationError] = useState(null)
  const [error, setError] = useState(null)
  const provinceOptions = useMemo(() => provinces.map((province) => ({
    value: province.TT_MA,
    label: province.TT_TEN,
  })), [provinces])
  const days = useMemo(() => mapSuggestionDays(suggestion, destinations), [destinations, suggestion])
  const routeProvinceNames = useMemo(
    () => [...new Set(days.flatMap((day) => day.spots.map((spot) => spot.province).filter(Boolean)))],
    [days],
  )
  const { total: estimatedCost, unpricedCount } = useMemo(
    () => estimateItineraryCost(suggestion?.lichTrinh, destinations, request?.soNguoi),
    [destinations, request?.soNguoi, suggestion],
  )
  const budgetStatus = getItineraryBudgetStatus({
    estimatedCost,
    budget: request?.nganSach,
    unpricedCount,
  })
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

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(ITINERARY_RETURN_DRAFT_KEY)
    } catch {
      // Storage may be unavailable in private browsing; rendering the form still works.
    }
    if (returnDraft) form.setFieldsValue(returnDraft.formValues ?? {})
  }, [form, returnDraft])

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
      if (!isValidItinerarySuggestion(result, normalized.soNgay)) {
        const invalidResponse = new Error('AI trả về lịch trình chưa đầy đủ hoặc không hợp lệ.')
        invalidResponse.code = 'AI_PARSE_ERROR'
        throw invalidResponse
      }
      setSuggestion(result)
      setRequest(normalized)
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
      const title = form.getFieldValue('ten')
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

  const preserveSuggestionForReturn = () => {
    try {
      const destinationIds = new Set((suggestion?.lichTrinh ?? []).flatMap((day) => (
        (day.diaDiem ?? []).map((spot) => spot.maDiaDiem)
      )))
      window.sessionStorage.setItem(ITINERARY_RETURN_DRAFT_KEY, JSON.stringify({
        savedAt: Date.now(),
        originKey: location.key,
        formValues: form.getFieldsValue(true),
        suggestion,
        request,
        destinations: destinations.filter((destination) => destinationIds.has(destination.DD_MA)),
      }))
    } catch {
      // If storage is unavailable, UC-07 still opens; only state restoration is skipped.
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

      <Row gutter={[16, 16]} className="itinerary-create-layout">
        <Col xs={24} lg={7}>
      <Card className="page-card itinerary-request-card">
        {provinceError ? (
          <ErrorState title="Không tải được tỉnh/thành" description={provinceError.message} onRetry={loadProvinces} />
        ) : (
          <Form
            form={form}
            layout="vertical"
            initialValues={{ ten: '', soNgay: 2, soNguoi: 2, soThich: [] }}
            onFinish={generate}
            onValuesChange={(changedValues) => {
              if (Object.keys(changedValues).some((key) => key !== 'ten')) {
                setSuggestion(null)
                setRequest(null)
                setError(null)
              }
            }}
          >
            <Form.Item label="Tên lịch trình" name="ten" rules={[{ required: true, whitespace: true, message: 'Nhập tên lịch trình.' }, { max: 150, message: 'Tên lịch trình tối đa 150 ký tự.' }]}>
              <Input aria-label="Tên lịch trình" maxLength={150} placeholder="Ví dụ: Khám phá miền Tây" />
            </Form.Item>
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
            <div className="itinerary-create-fields">
              <Form.Item label="Số ngày" name="soNgay" rules={[{ required: true, message: 'Nhập số ngày.' }]}>
                <InputNumber min={1} max={7} precision={0} aria-label="Số ngày" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="Số người" name="soNguoi" rules={[{ required: true, message: 'Nhập số người.' }]}>
                <InputNumber min={1} max={50} precision={0} aria-label="Số người" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                className="itinerary-budget-field"
                label="Ngân sách tổng cho cả nhóm (VNĐ)"
                name="nganSach"
                extra="AI dùng làm mức trần cho tổng vé/phí tham quan có dữ liệu trong toàn bộ chuyến đi. Chưa gồm ăn uống, lưu trú và di chuyển; bỏ trống nếu không muốn giới hạn."
                rules={[{
                  validator: (_, value) => value == null || value === '' || Number(value) >= 100000
                    ? Promise.resolve()
                    : Promise.reject(new Error('Ngân sách tối thiểu là 100.000đ.')),
                }]}
              >
                <InputNumber min={100000} max={9999999999} precision={0} step={100000} aria-label="Ngân sách" style={{ width: '100%' }} placeholder="Không bắt buộc" />
              </Form.Item>
            </div>
            <Form.Item label="Sở thích" name="soThich">
              <Select
                mode="multiple"
                aria-label="Sở thích"
                placeholder="Chọn các sở thích phù hợp"
                options={interestOptions.map((value) => ({ value, label: value }))}
                maxCount={MAX_INTERESTS}
              />
            </Form.Item>
            <Form.Item
              label="Mô tả thêm"
              name="moTaThem"
              rules={[{ max: 1000, message: 'Mô tả thêm tối đa 1000 ký tự.' }]}
            >
              <Input.TextArea aria-label="Mô tả thêm" rows={3} maxLength={1000} showCount placeholder="Ví dụ: ưu tiên lịch trình nhẹ nhàng, tránh di chuyển xa..." />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={generating} disabled={loadingProvinces || Boolean(provinceError)}>
              Tạo lịch trình
            </Button>
          </Form>
        )}
      </Card>
        </Col>
        <Col xs={24} lg={17}>
        <section className="itinerary-suggestion" aria-labelledby="suggestion-title">
          <Card className="page-card itinerary-result-card">
          <div className="itinerary-section-heading">
            <div>
              <Typography.Title level={2} id="suggestion-title">{itineraryName || 'Đề xuất lịch trình'}</Typography.Title>
              <Typography.Paragraph>{request
                ? `${request.soNgay} ngày${routeProvinceNames.length ? ` · ${routeProvinceNames.join(' · ')}` : ''}`
                : 'Điền yêu cầu chuyến đi để xem gợi ý tại đây.'}</Typography.Paragraph>
            </div>
            {request && <Space wrap><Tag color="blue">{suggestion?.soNgay} ngày</Tag>{routeProvinceNames.map((name) => <Tag key={name}>{name}</Tag>)}</Space>}
          </div>
          {generating && <Alert className="itinerary-result-alert" type="info" showIcon message={<Space><Spin size="small" />AI đang xây dựng lịch trình… (tối đa 30 giây)</Space>} />}
          {error && !suggestion && <Alert
            className="itinerary-result-alert"
            type="error"
            showIcon
            message={error}
            action={<Button type="link" onClick={() => form.submit()} disabled={generating}>Thử lại</Button>}
          />}
          {suggestion?.tinhThanhBoQua?.length > 0 && <Alert
            className="itinerary-result-alert"
            type="warning"
            showIcon
            message="Lịch trình chưa bao phủ toàn bộ tỉnh/thành đã chọn"
            description={`AI đã bỏ qua ${suggestion.tinhThanhBoQua.join(', ')} vì tuyến đường hoặc thời lượng chuyến đi chưa phù hợp. Nhận xét của AI: ${suggestion.nhanXet} Bạn vẫn có thể lưu lịch trình này hoặc tạo lại với nhiều ngày hơn.`}
          />}
          {suggestion && (estimatedCost > 0 || unpricedCount > 0 || request?.nganSach != null) && <Alert
            className="itinerary-result-alert"
            type={budgetStatus === 'over' || budgetStatus === 'uncertain' ? 'warning' : 'info'}
            showIcon
            message={`Phí tham quan đã biết: ${new Intl.NumberFormat('vi-VN').format(estimatedCost)} đ${request?.nganSach != null ? ` / ngân sách tổng ${new Intl.NumberFormat('vi-VN').format(request.nganSach)} đ` : ''}${budgetStatus === 'over' ? ' · Vượt ngân sách' : ''}`}
            description={[
              request?.nganSach != null
                ? 'AI dùng ngân sách tổng cho cả nhóm để ưu tiên lựa chọn. Ước tính chỉ tính phí tham quan có dữ liệu trong toàn bộ các ngày; chưa gồm ăn uống, lưu trú, di chuyển và dịch vụ tùy chọn.'
                : 'Ước tính phí tham quan có dữ liệu cho toàn bộ các ngày và số người; chưa gồm ăn uống, lưu trú, di chuyển và dịch vụ tùy chọn.',
              budgetStatus === 'over' ? 'Các mức giá tham khảo đã biết vượt ngân sách; hãy cân nhắc tạo lại với mức phù hợp hơn.' : '',
              unpricedCount > 0 ? `Có ${unpricedCount} lượt tham quan chưa có giá, nên chưa thể đảm bảo tổng phí nằm trong ngân sách.` : '',
              'Chi phí thực tế có thể thay đổi theo thời điểm và nhà cung cấp.',
            ].filter(Boolean).join(' ')}
          />}
          {suggestion?.nhanXet && <Card
            className="itinerary-ai-review"
            size="small"
            title="Nhận xét về trải nghiệm"
          >
            <Typography.Paragraph>{suggestion.nhanXet}</Typography.Paragraph>
            <Typography.Text type="secondary">Nhận xét do AI tạo dựa trên sở thích và các địa điểm trong lịch trình.</Typography.Text>
          </Card>}
          {suggestion && <Typography.Paragraph type="secondary">Đây là gợi ý tham khảo; lịch trình chỉ được lưu khi bạn chủ động chọn lưu.</Typography.Paragraph>}
          {!suggestion && !generating && <EmptyState description="Lịch trình gợi ý sẽ xuất hiện tại đây sau khi bạn tạo." />}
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
          {suggestion && days.map((day) => (
            <Card className="page-card itinerary-day-card" key={day.dayNumber} title={`Ngày ${day.dayNumber}`}>
              {day.review && <Alert
                className="itinerary-day-review"
                type="info"
                showIcon
                message="Tại sao AI lại chọn ngày này?"
                description={day.review}
              />}
              {day.spots.map((spot) => (
                <div className="itinerary-spot" key={`${day.dayNumber}-${spot.id}`}>
                  <div className="itinerary-spot-time">{spot.startTime} – {spot.endTime}</div>
                  <div>
                    <Typography.Title level={4}>
                      <Link
                        to={`/destinations/${encodeURIComponent(spot.id)}`}
                        state={{ from: '/itineraries/new' }}
                        onClick={preserveSuggestionForReturn}
                      >
                        {spot.name}
                      </Link>
                    </Typography.Title>
                    <Typography.Text type="secondary">{[spot.address, spot.province, spot.type].filter(Boolean).join(' · ')}</Typography.Text>
                    {spot.reason && <Typography.Paragraph>{spot.reason}</Typography.Paragraph>}
                  </div>
                </div>
              ))}
            </Card>
          ))}
          {error && suggestion && <Alert className="itinerary-form-alert" type="error" showIcon title="Không thể lưu lịch trình" description={error} action={<Button type="link" onClick={save} disabled={saving}>Thử lưu lại</Button>} />}
          {suggestion && <Space wrap className="itinerary-result-actions">
            <Button size="large" onClick={() => form.submit()} loading={generating}>Tạo lại</Button>
            <Button type="primary" size="large" loading={saving} onClick={save}>Lưu lịch trình</Button>
          </Space>}
          </Card>
        </section>
        </Col>
      </Row>
    </>
  )
}
