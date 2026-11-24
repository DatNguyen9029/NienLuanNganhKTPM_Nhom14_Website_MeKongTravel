import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Collapse, Col, Form, Input, InputNumber, Row, Select, Space, Tag, Typography } from 'antd'
import { RobotOutlined } from '@ant-design/icons'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/AsyncState'
import AiThinkingPanel from '../../components/AiThinkingPanel'
import Reveal from '../../components/Reveal'
import { fetchProvinces } from '../../lib/destination-api'
import ItineraryAIChatDrawer from '../../components/itinerary/ItineraryAIChatDrawer'
import {
  createItinerary,
  fetchDestinationsForProvinces,
  fetchItinerarySuggestion,
} from '../../lib/itinerary-api'
import {
  buildCreateItineraryPayload,
  estimateItineraryCost,
  getItineraryBudgetStatus,
  getItinerarySaveFeedback,
  getSuggestionErrorMessage,
  isValidItinerarySuggestion,
  MAX_INTERESTS,
  mapSuggestionDays,
  DEFAULT_DEPARTURE_TIME,
  DEFAULT_RETURN_TIME,
  toSuggestionRequest,
} from './itinerary-utils'
import { createMutationLock } from '../../lib/mutation-lock'
import { createIdempotencyKey } from '../../lib/idempotency.js'
import DestinationAddress from '../destinations/DestinationAddress'
import './Itineraries.css'
import useCountUp from '../../hooks/useCountUp'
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
const itineraryFieldLabels = {
  ten: 'tên lịch trình',
  tinhThanhIds: 'điểm đến',
  diemXuatPhatTinhThanhId: 'điểm đi',
  diemKetThucTinhThanhId: 'điểm về',
  gioKhoiHanh: 'giờ khởi hành',
  gioVeMuonNhat: 'giờ về muộn nhất',
  soNgay: 'số ngày',
  soNguoi: 'số người',
}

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
  const watchedDestinations = Form.useWatch('tinhThanhIds', form)
  const watchedStart = Form.useWatch('diemXuatPhatTinhThanhId', form)
  const watchedEnd = Form.useWatch('diemKetThucTinhThanhId', form)
  const location = useLocation()
  const navigate = useNavigate()
  const [returnDraft] = useState(() => readReturnDraft(location))
  const resultRef = useRef(null)
  const scrollOnResultRef = useRef(false)
  const saveLockRef = useRef(createMutationLock())
  // Một khóa cho từng lần lưu; giữ nguyên khi lỗi không xác định để gửi lại không tạo lịch trùng.
  const saveIdempotencyKeyRef = useRef(createIdempotencyKey())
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
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false)
  const provinceOptions = useMemo(() => provinces.map((province) => ({
    value: province.TT_MA,
    label: province.TT_TEN,
  })), [provinces])
  const provinceNamesById = useMemo(
    () => new Map(provinces.map((province) => [province.TT_MA, province.TT_TEN])),
    [provinces],
  )
  const days = useMemo(() => mapSuggestionDays(suggestion, destinations), [destinations, suggestion])
  const routeProvinceNames = useMemo(
    () => [...new Set(days.flatMap((day) => day.spots.map((spot) => spot.province).filter(Boolean)))],
    [days],
  )
  const omittedProvinceNames = useMemo(() => {
    const rawOmitted = suggestion?.tinhThanhBoQua ?? []
    return rawOmitted.filter((provName) => !routeProvinceNames.includes(provName))
  }, [suggestion?.tinhThanhBoQua, routeProvinceNames])
  const { total: estimatedCost, unpricedCount } = useMemo(
    () => estimateItineraryCost(suggestion?.lichTrinh, destinations, request?.soNguoi),
    [destinations, request?.soNguoi, suggestion],
  )
  const budgetStatus = getItineraryBudgetStatus({
    estimatedCost,
    budget: request?.nganSach,
    unpricedCount,
  })
  const animatedCost = useCountUp(estimatedCost)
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

  useEffect(() => {
    if (!suggestion || !scrollOnResultRef.current) return
    scrollOnResultRef.current = false
    const node = resultRef.current
    if (!node) return
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }, [suggestion])

  const generate = async (values) => {
    const normalized = toSuggestionRequest(values)
    scrollOnResultRef.current = true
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
    // Khóa ref chặn double-click/Enter trước khi React kịp disable nút.
    if (!saveLockRef.current.acquire('create')) return
    setSaving(true)
    setError(null)
    try {
      const title = form.getFieldValue('ten')
      const saved = await createItinerary(
        buildCreateItineraryPayload({ title, request, suggestion }),
        { idempotencyKey: saveIdempotencyKeyRef.current },
      )
      saveIdempotencyKeyRef.current = createIdempotencyKey()
      const id = saved?.LT_MA ?? saved?.itinerary?.LT_MA
      if (!id) throw new Error('Backend chưa trả mã lịch trình đã lưu. Vui lòng tải lại danh sách trước khi thử lại.')
      navigate(`/itineraries/${encodeURIComponent(id)}`)
    } catch (saveError) {
      const feedback = getItinerarySaveFeedback(saveError)
      if (feedback.existingId) {
        navigate(`/itineraries/${encodeURIComponent(feedback.existingId)}`, { replace: true })
        return
      }
      setError(feedback.message)
    } finally {
      saveLockRef.current.release('create')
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
      <section className="itinerary-hero" aria-labelledby="itinerary-hero-title">
        <div className="itinerary-hero-blobs" aria-hidden="true">
          <span className="blob blob--blue blob--float" style={{ width: 260, height: 260, top: -60, left: -40 }} />
          <span className="blob blob--teal blob--float-slow" style={{ width: 220, height: 220, top: 20, right: -30 }} />
        </div>
        <div className="itinerary-hero-content">
          <span className="itinerary-hero-badge">AI Trip Planner</span>
          <Typography.Title level={1} id="itinerary-hero-title" className="itinerary-hero-title">
            Tạo lịch trình cùng AI
          </Typography.Title>
          <Typography.Paragraph className="itinerary-hero-sub">
            Chọn điểm đến và nhịp chuyến. AI sẽ tự cân thời gian đi xe, ăn uống và nghỉ ngơi.
          </Typography.Paragraph>
          <div className="itinerary-hero-actions">
            <Button onClick={() => navigate('/itineraries')}>Lịch trình đã lưu</Button>
          </div>
        </div>
      </section>

      <Row gutter={[16, 16]} className="itinerary-create-layout">
        <Col xs={24} lg={9} xl={8}>
      <Card className="page-card itinerary-request-card">
        <div className="itinerary-form-steps" aria-hidden="true">
          {[
            { label: 'Điểm đến', done: (watchedDestinations?.length ?? 0) > 0 },
            { label: 'Tuyến đi', done: Boolean(watchedStart && watchedEnd) },
            { label: 'Nhóm & ngân sách', done: true },
            { label: 'Tùy chọn', done: true },
          ].map((step, i) => (
            <div key={step.label} className={`itinerary-form-step ${step.done ? 'is-done' : ''}`}>
              <span className="itinerary-form-step-dot">{step.done ? '✓' : i + 1}</span>
              <span className="itinerary-form-step-label">{step.label}</span>
            </div>
          ))}
        </div>
        {provinceError ? (
          <ErrorState title="Không tải được tỉnh/thành" description={provinceError.message} onRetry={loadProvinces} />
        ) : (
          <Form
            form={form}
            layout="vertical"
            initialValues={{
              ten: '',
              soNgay: 2,
              soNguoi: 2,
              soThich: [],
              gioKhoiHanh: DEFAULT_DEPARTURE_TIME,
              gioVeMuonNhat: DEFAULT_RETURN_TIME,
            }}
            onFinish={generate}
            onFinishFailed={({ errorFields }) => {
              const fields = [...new Set(errorFields.map(({ name }) => itineraryFieldLabels[name?.[0]]).filter(Boolean))]
              setError(fields.length ? `Hãy bổ sung hoặc chỉnh lại: ${fields.join(', ')}.` : 'Hãy kiểm tra lại các trường đang báo lỗi.')
            }}
            onValuesChange={(changedValues) => {
              if (Object.keys(changedValues).length > 0) {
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
              label="Điểm đến"
              name="tinhThanhIds"
              rules={[
                { required: true, message: 'Chọn ít nhất một tỉnh/thành.' },
                { type: 'array', min: 1, message: 'Chọn ít nhất một tỉnh/thành.' },
                { type: 'array', max: 3, message: 'Chọn tối đa 3 tỉnh/thành.' },
              ]}
              extra="Muốn ghé điểm tham quan tại nơi đi hoặc nơi về, hãy chọn tỉnh/thành đó ở đây. Ví dụ: đi từ Cần Thơ, ghé Cần Thơ và Sóc Trăng, rồi về Cần Thơ thì chọn cả hai tỉnh."
            >
              <Select
                mode="multiple"
                aria-label="Điểm đến"
                placeholder="Chọn tối đa 3 tỉnh/thành"
                loading={loadingProvinces}
                options={provinceOptions}
                maxCount={3}
                showSearch
                optionFilterProp="label"
              />
            </Form.Item>
            <div className="itinerary-form-section-heading">
              <Typography.Text strong>Tuyến đi</Typography.Text>
              <Typography.Text type="secondary">AI ưu tiên đi thuận chiều và tránh chạy xe ban đêm.</Typography.Text>
            </div>
            <div className="itinerary-route-fields">
              <Form.Item
                label="Điểm đi"
                name="diemXuatPhatTinhThanhId"
                rules={[{ required: true, message: 'Chọn nơi xuất phát.' }]}
              >
                <Select
                  aria-label="Điểm đi"
                  placeholder="Chọn tỉnh/thành xuất phát"
                  loading={loadingProvinces}
                  options={provinceOptions}
                  showSearch
                  optionFilterProp="label"
                />
              </Form.Item>
              <Form.Item
                label="Giờ khởi hành"
                name="gioKhoiHanh"
                rules={[{ required: true, message: 'Chọn giờ khởi hành.' }]}
              >
                <Input type="time" aria-label="Giờ khởi hành" min="05:00" max="21:30" />
              </Form.Item>
              <Form.Item
                label="Điểm về"
                name="diemKetThucTinhThanhId"
                rules={[{ required: true, message: 'Chọn nơi kết thúc.' }]}
              >
                <Select
                  aria-label="Điểm về"
                  placeholder="Chọn tỉnh/thành kết thúc"
                  loading={loadingProvinces}
                  options={provinceOptions}
                  showSearch
                  optionFilterProp="label"
                />
              </Form.Item>
              <Form.Item
                label="Về trước"
                name="gioVeMuonNhat"
                rules={[{ required: true, message: 'Chọn giờ về muộn nhất.' }]}
              >
                <Input type="time" aria-label="Về trước" min="05:00" max="21:30" />
              </Form.Item>
            </div>
            {(watchedStart || watchedEnd || (watchedDestinations?.length ?? 0) > 0) && (
              <div className="itinerary-route-ribbon" aria-hidden="true">
                <span className="itinerary-route-chip is-start">{provinceNamesById.get(watchedStart) || 'Điểm đi'}</span>
                {(watchedDestinations ?? []).map((id) => (
                  <span key={id} className="itinerary-route-chip">{provinceNamesById.get(id) || id}</span>
                ))}
                <span className="itinerary-route-chip is-end">{provinceNamesById.get(watchedEnd) || 'Điểm về'}</span>
                <span className="itinerary-route-traveler" />
              </div>
            )}
            <div className="itinerary-create-fields">
              <Form.Item label="Số ngày" name="soNgay" rules={[{ required: true, message: 'Nhập số ngày.' }]}>
                <InputNumber min={1} max={7} precision={0} aria-label="Số ngày" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item label="Số người" name="soNguoi" rules={[{ required: true, message: 'Nhập số người.' }]}>
                <InputNumber min={1} max={50} precision={0} aria-label="Số người" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                className="itinerary-budget-field"
                label="Ngân sách nhóm (VNĐ)"
                name="nganSach"
                tooltip="Mức trần phí tham quan đã biết; chưa gồm ăn uống, lưu trú và di chuyển."
                rules={[{
                  validator: (_, value) => value == null || value === '' || Number(value) >= 100000
                    ? Promise.resolve()
                    : Promise.reject(new Error('Ngân sách tối thiểu là 100.000đ.')),
                }]}
              >
                <InputNumber min={100000} max={9999999999} precision={0} step={100000} aria-label="Ngân sách" style={{ width: '100%' }} placeholder="Không bắt buộc" />
              </Form.Item>
            </div>
            <Collapse
              className="itinerary-optional-fields"
              ghost
              items={[{
                key: 'preferences',
                label: 'Tùy chọn thêm',
                children: (
                  <>
                    <Form.Item label="Sở thích" name="soThich">
                      <Select
                        mode="multiple"
                        aria-label="Sở thích"
                        placeholder="Ví dụ: thiên nhiên, ẩm thực"
                        options={interestOptions.map((value) => ({ value, label: value }))}
                        maxCount={MAX_INTERESTS}
                      />
                    </Form.Item>
                    <Form.Item
                      label="Ghi chú"
                      name="moTaThem"
                      rules={[{ max: 1000, message: 'Ghi chú tối đa 1000 ký tự.' }]}
                    >
                      <Input.TextArea aria-label="Ghi chú" rows={2} maxLength={1000} showCount placeholder="Ví dụ: đi chậm, ưu tiên điểm gần nhau..." />
                    </Form.Item>
                  </>
                ),
              }]}
            />
            <Button className="itinerary-request-submit" type="primary" htmlType="submit" block loading={generating} disabled={loadingProvinces || Boolean(provinceError)}>
              Tạo lịch trình
            </Button>
          </Form>
        )}
      </Card>
        </Col>
        <Col xs={24} lg={15} xl={16}>
        <section className="itinerary-suggestion" aria-labelledby="suggestion-title" ref={resultRef}>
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
          {request && (
            <Alert
              className="itinerary-route-summary"
              type="info"
              showIcon
              message="Tuyến đường dự kiến"
              description={`${(suggestion?.loTrinhTinhThanh ?? [
                provinceNamesById.get(request.diemXuatPhatTinhThanhId),
                ...routeProvinceNames,
                provinceNamesById.get(request.diemKetThucTinhThanhId),
              ]).filter(Boolean).join(' → ')} · khởi hành ${request.gioKhoiHanh} · về trước ${request.gioVeMuonNhat}`}
            />
          )}
          {suggestion?.dieuChinhTuDong?.daDieuChinh && <Alert
            className="itinerary-result-alert"
            type="warning"
            showIcon
            message="Đã tự điều chỉnh lịch để phù hợp các ràng buộc"
            description="Hệ thống đã dời giờ, điều chỉnh thời lượng hoặc giảm điểm để cân bằng giờ mở cửa, thời gian di chuyển và nghỉ ngơi."
          />}
          {generating && <AiThinkingPanel />}
          {error && !suggestion && <Alert
            className="itinerary-result-alert"
            type="error"
            showIcon
            message="Không thể tạo lịch trình"
            description={error}
            action={<Button type="link" onClick={() => form.submit()} disabled={generating}>Thử lại</Button>}
          />}
          {omittedProvinceNames.length > 0 && <Alert
            className="itinerary-result-alert"
            type="warning"
            showIcon
            message="Lịch trình chưa bao phủ toàn bộ tỉnh/thành đã chọn"
            description={`Bỏ qua: ${omittedProvinceNames.join(', ')}. Xem lý do trong nhận xét tổng thể bên dưới.`}
          />}
          {suggestion && (estimatedCost > 0 || unpricedCount > 0 || request?.nganSach != null) && <Alert
            className="itinerary-result-alert"
            type={budgetStatus === 'over' || budgetStatus === 'uncertain' ? 'warning' : 'info'}
            showIcon
            message={`Phí tham quan đã biết: ${new Intl.NumberFormat('vi-VN').format(estimatedCost)} đ${request?.nganSach != null ? ` / ngân sách tổng ${new Intl.NumberFormat('vi-VN').format(request.nganSach)} đ` : ''}${budgetStatus === 'over' ? ' · Vượt ngân sách' : ''}`}
            description={[
              request?.nganSach != null
                ? 'Tính theo phí tham quan đã biết của cả nhóm; chưa gồm ăn uống, lưu trú và di chuyển.'
                : 'Chỉ tính phí tham quan đã biết; chưa gồm ăn uống, lưu trú và di chuyển.',
              budgetStatus === 'over' ? 'Mức này đang vượt ngân sách.' : '',
              unpricedCount > 0 ? `${unpricedCount} lượt chưa có giá nên chưa thể chốt tổng phí.` : '',
            ].filter(Boolean).join(' ')}
          />}
          {suggestion && request?.nganSach != null && estimatedCost > 0 && (
            <div className="itinerary-budget-bar" role="img" aria-label={`Phí tham quan ${estimatedCost} trên ngân sách ${request.nganSach}`}>
              <div className="itinerary-budget-bar-track">
                <div
                  className={`itinerary-budget-bar-fill ${budgetStatus === 'over' ? 'is-over' : ''}`}
                  style={{ width: `${Math.min(100, (estimatedCost / request.nganSach) * 100)}%` }}
                />
              </div>
              <div className="itinerary-budget-bar-labels">
                <span>{new Intl.NumberFormat('vi-VN').format(animatedCost)} đ</span>
                <span>{new Intl.NumberFormat('vi-VN').format(request.nganSach)} đ</span>
              </div>
            </div>
          )}
          {suggestion?.nhanXet && <Card
            className="itinerary-ai-review"
            size="small"
            title="Nhận xét về trải nghiệm"
          >
            <Typography.Paragraph>{suggestion.nhanXet}</Typography.Paragraph>
            <Typography.Text type="secondary">Nhận xét do AI tạo dựa trên sở thích và các địa điểm trong lịch trình.</Typography.Text>
          </Card>}
          {suggestion && <Typography.Text type="secondary">Gợi ý tham khảo · bạn chủ động chọn lưu lịch trình.</Typography.Text>}
          {!suggestion && !generating && <EmptyState description="Lịch trình gợi ý sẽ xuất hiện tại đây sau khi bạn tạo." />}
          {destinationError && (
            <Alert
              type="warning"
              showIcon
              title="Thiếu một phần thông tin địa điểm"
              description="Đề xuất vẫn được giữ lại; hãy tải lại để xem đủ tên điểm."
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
          {suggestion && days.map((day, dayIndex) => (
            <Reveal key={day.dayNumber} delay={dayIndex * 90}>
              <Card className="page-card itinerary-day-card" title={`Ngày ${day.dayNumber}`}>
                {day.review && <div className="itinerary-day-review">
                  <Typography.Text type="secondary"><strong>AI sắp xếp:</strong> {day.review}</Typography.Text>
                </div>}
                <div className="itinerary-timeline">
                  {day.spots.map((spot, _spotIndex) => (
                    <div className="itinerary-spot" key={`${day.dayNumber}-${spot.id}`}>
                      <div className="itinerary-spot-time">
                        <span className="itinerary-spot-dot" aria-hidden="true" />
                        {spot.startTime} – {spot.endTime}
                      </div>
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
                        <DestinationAddress oldAddress={spot.address} newAddress={spot.newAddress} />
                        <Typography.Text type="secondary">{[spot.province, spot.type].filter(Boolean).join(' · ')}</Typography.Text>
                        {spot.reason && <Typography.Paragraph>{spot.reason}</Typography.Paragraph>}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </Reveal>
          ))}
          {error && suggestion && <Alert className="itinerary-form-alert" type="error" showIcon title="Không thể lưu lịch trình" description={error} action={<Button type="link" onClick={save} disabled={saving}>Thử lưu lại</Button>} />}
          {suggestion && (
            <Reveal delay={120}>
              <Space wrap className="itinerary-result-actions">
                <Button size="large" onClick={() => form.submit()} loading={generating}>Tạo lại</Button>
                <Button size="large" icon={<RobotOutlined />} onClick={() => setAiDrawerOpen(true)}>Trợ lý AI tinh chỉnh</Button>
                <Button type="primary" size="large" loading={saving} onClick={save}>Lưu lịch trình</Button>
              </Space>
            </Reveal>
          )}
          </Card>
        </section>
        </Col>
      </Row>

      {suggestion && (
        <ItineraryAIChatDrawer
          open={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
          itinerary={{
            ...suggestion,
            tinhThanhIds: request?.tinhThanhIds,
            nganSach: request?.nganSach,
          }}
          onApplyRefinement={(refined) => {
            setSuggestion((prev) => ({
              ...prev,
              soNgay: refined.soNgay || prev.soNgay,
              nhanXet: refined.nhanXet || prev.nhanXet,
              lichTrinh: refined.lichTrinh || prev.lichTrinh,
              tinhThanhBoQua: refined.tinhThanhBoQua !== undefined ? refined.tinhThanhBoQua : [],
              loTrinhTinhThanh: refined.loTrinhTinhThanh ?? prev.loTrinhTinhThanh,
            }))
            if (refined.soNgay) {
              setRequest((prev) => (prev ? { ...prev, soNgay: refined.soNgay } : prev))
              form.setFieldValue('soNgay', refined.soNgay)
            }
          }}
        />
      )}
    </>
  )
}
