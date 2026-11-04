import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Form, Input, InputNumber, Result, Row, Select, Space, Tag, Typography, message } from 'antd'
import { BulbOutlined, LoadingOutlined, SaveOutlined } from '@ant-design/icons'
import { Link } from 'react-router-dom'
import { createItinerarySuggestion, fetchProvinces, saveItinerary } from '../../lib/destination-api'
import './ItineraryRequestPage.css'

const interests = ['Văn hóa', 'Ẩm thực', 'Sinh thái', 'Vui chơi', 'Nghỉ dưỡng', 'Lịch sử', 'Mua sắm']
const formatMoney = (value) => new Intl.NumberFormat('vi-VN').format(value)
const isValidSuggestion = (value, expectedDays) => (
  value && Number.isInteger(value.soNgay) && value.soNgay === expectedDays
  && Array.isArray(value.lichTrinh) && value.lichTrinh.length === expectedDays
  && value.lichTrinh.every((day, index) => (
    day?.thuTu === index + 1 && Array.isArray(day.diaDiem)
    && day.diaDiem.every((spot) => (
      spot?.maDiaDiem && typeof spot.tenDiaDiem === 'string'
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(spot.gioBatDau)
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(spot.gioKetThuc)
      && spot.gioBatDau < spot.gioKetThuc
    ))
  ))
)

export default function ItineraryRequestPage() {
  const [form] = Form.useForm()
  const [provinces, setProvinces] = useState([])
  const [provinceError, setProvinceError] = useState('')
  const [loadingProvinces, setLoadingProvinces] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [suggestion, setSuggestion] = useState(null)
  const [request, setRequest] = useState(null)
  const [lastRequest, setLastRequest] = useState(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(null)
  const [messageApi, contextHolder] = message.useMessage()

  useEffect(() => {
    let active = true
    fetchProvinces().then((items) => {
      if (active) setProvinces(items)
    }).catch(() => {
      if (active) setProvinceError('Không tải được danh mục tỉnh/thành. Vui lòng thử tải lại trang.')
    }).finally(() => {
      if (active) setLoadingProvinces(false)
    })
    return () => { active = false }
  }, [])

  const provinceOptions = useMemo(() => provinces.map((province) => ({ value: province.TT_MA, label: province.TT_TEN })), [provinces])

  const requestSuggestion = async (payload) => {
    setSubmitting(true)
    setError(null)
    setSuggestion(null)
    setRequest(null)
    setSaved(false)
    setLastRequest(payload)
    try {
      const result = await createItinerarySuggestion(payload)
      if (!isValidSuggestion(result, payload.soNgay)) {
        const invalid = new Error('Máy chủ trả về dữ liệu lịch trình không hợp lệ. Vui lòng thử lại.')
        invalid.kind = 'invalid_response'
        throw invalid
      }
      setSuggestion(result)
      setRequest(payload)
    } catch (cause) {
      setSuggestion(null)
      let detail = cause?.message || 'Chưa thể tạo lịch trình. Vui lòng thử lại.'
      if (cause?.kind === 'timeout' || cause?.code === 'ECONNABORTED') detail = 'Yêu cầu đã quá thời gian chờ 30 giây. Vui lòng thử lại.'
      else if (cause?.status === 429) detail = 'Dịch vụ AI đang nhận quá nhiều yêu cầu. Vui lòng chờ một chút rồi thử lại.'
      else if (cause?.kind === 'invalid_response') detail = cause.message
      setError(detail)
    } finally {
      setSubmitting(false)
    }
  }

  const submit = (values) => requestSuggestion({
    tinhThanhIds: values.tinhThanhIds,
    soNgay: values.soNgay,
    soNguoi: values.soNguoi,
    ...(values.nganSach ? { nganSach: values.nganSach } : {}),
    soThich: values.soThich ?? [],
    moTaThem: values.moTaThem?.trim() ?? '',
  })

  const totalCost = suggestion?.lichTrinh.flatMap((day) => day.diaDiem)
    .reduce((sum, spot) => sum + (Number.isFinite(Number(spot.chiPhiThamKhao)) ? Number(spot.chiPhiThamKhao) : 0), 0)
  const hasUnknownCost = suggestion?.lichTrinh.flatMap((day) => day.diaDiem).some((spot) => spot.chiPhiThamKhao == null)
  const exceedsBudget = request?.nganSach && !hasUnknownCost && totalCost * request.soNguoi > request.nganSach

  const save = async () => {
    if (!suggestion || !request || !isValidSuggestion(suggestion, request.soNgay)) return
    const provinceNames = request.tinhThanhIds.map((id) => provinces.find((province) => province.TT_MA === id)?.TT_TEN).filter(Boolean)
    const payload = {
      ten: `Lịch trình ${provinceNames.join(', ')} (${suggestion.soNgay} ngày)`.slice(0, 150),
      soNgay: suggestion.soNgay,
      ...(request.nganSach ? { nganSach: request.nganSach } : {}),
      tinhThanhIds: request.tinhThanhIds,
      ngayLichTrinh: suggestion.lichTrinh.map((day) => ({
        soThuTu: day.thuTu,
        diemThamQuan: day.diaDiem.map((spot) => ({
          diaDiemMa: spot.maDiaDiem,
          gioBatDau: spot.gioBatDau,
          gioKetThuc: spot.gioKetThuc,
          lyDo: (spot.lyDo ?? '').slice(0, 254),
        })),
      })),
    }
    setSaving(true)
    try {
      await saveItinerary(payload)
      setSaved(true)
      messageApi.success('Đã lưu lịch trình của bạn.')
    } catch (cause) {
      messageApi.error(cause?.message || 'Không thể lưu lịch trình. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="itinerary-page">
      {contextHolder}
      <header className="itinerary-heading">
        <h1>Tạo lịch trình AI</h1>
        <p>Chia sẻ kế hoạch chuyến đi, AI sẽ gợi ý lịch trình phù hợp với bạn.</p>
      </header>
      <Row gutter={[20, 20]} align="top">
        <Col xs={24} lg={8}>
          <Card className="itinerary-form-card" title="Yêu cầu chuyến đi">
            {provinceError && <Alert type="error" showIcon message={provinceError} action={<Button size="small" onClick={() => window.location.reload()}>Thử lại</Button>} />}
            <Form form={form} layout="vertical" initialValues={{ soNgay: 3, soNguoi: 2, soThich: [] }} onFinish={submit} requiredMark>
              <Form.Item label="Tỉnh/thành" name="tinhThanhIds" rules={[{ required: true, message: 'Chọn ít nhất một tỉnh/thành.' }, { type: 'array', min: 1, max: 3, message: 'Chọn từ 1 đến 3 tỉnh/thành.' }]}>
                <Select mode="multiple" showSearch optionFilterProp="label" maxCount={3} loading={loadingProvinces} disabled={loadingProvinces || Boolean(provinceError)} options={provinceOptions} placeholder="Chọn tối đa 3 tỉnh/thành" />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}><Form.Item label="Số ngày" name="soNgay" rules={[{ required: true }, { type: 'number', min: 1, max: 7, message: 'Số ngày từ 1 đến 7.' }]}><InputNumber min={1} max={7} precision={0} className="full-width" /></Form.Item></Col>
                <Col span={12}><Form.Item label="Số người" name="soNguoi" rules={[{ required: true }, { type: 'number', min: 1, max: 50, message: 'Số người từ 1 đến 50.' }]}><InputNumber min={1} max={50} precision={0} className="full-width" /></Form.Item></Col>
              </Row>
              <Form.Item label="Ngân sách (VNĐ)" name="nganSach" rules={[{ type: 'number', min: 100000, message: 'Ngân sách tối thiểu là 100.000đ.' }]}><InputNumber min={100000} precision={0} step={100000} className="full-width" placeholder="Để trống nếu chưa xác định" formatter={(value) => value ? formatMoney(value) : ''} parser={(value) => value?.replace(/\./g, '')} /></Form.Item>
              <Form.Item label="Sở thích" name="soThich"><Select mode="multiple" maxCount={10} placeholder="Chọn sở thích" options={interests.map((value) => ({ value, label: value }))} /></Form.Item>
              <Form.Item label="Mô tả thêm" name="moTaThem" rules={[{ max: 300, message: 'Mô tả tối đa 300 ký tự.' }]}><Input.TextArea rows={3} maxLength={300} showCount placeholder="Ví dụ: Muốn đi chợ nổi buổi sáng..." /></Form.Item>
              <Button type="primary" htmlType="submit" icon={<BulbOutlined />} loading={submitting} block size="large" disabled={loadingProvinces || Boolean(provinceError)}>Tạo lịch trình</Button>
            </Form>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card className="itinerary-result-card" title="Lịch trình gợi ý" extra={submitting ? <Typography.Text type="secondary"><LoadingOutlined /> Đang xây dựng...</Typography.Text> : null}>
            {submitting && <Alert showIcon type="info" message="AI đang xây dựng lịch trình…" description="Quá trình có thể mất tối đa 30 giây." className="itinerary-result-alert" />}
            {error && <Alert showIcon type="error" message="Không tạo được lịch trình" description={error} className="itinerary-result-alert" action={<Button size="small" onClick={() => lastRequest && requestSuggestion(lastRequest)}>Thử lại</Button>} />}
            {!suggestion && !submitting && !error && <Result status="info" title="Bắt đầu với yêu cầu chuyến đi" subTitle="Lịch trình gợi ý sẽ xuất hiện tại đây sau khi bạn gửi form." />}
            {suggestion && request && <>
              {request.nganSach && <Alert className="itinerary-result-alert" type="info" showIcon message={`Ngân sách bạn đặt: ${formatMoney(request.nganSach)} đ`} />}
              {exceedsBudget && <Alert className="itinerary-result-alert" type="warning" showIcon message="Chi phí tham khảo có thể vượt ngân sách" description={`Ước tính ${formatMoney(totalCost * request.soNguoi)} đ cho ${request.soNguoi} người, cao hơn ngân sách ${formatMoney(request.nganSach)} đ.`} />}
              {request.nganSach && hasUnknownCost && <Alert className="itinerary-result-alert" type="info" showIcon message="Chưa đủ dữ liệu chi phí để đối chiếu ngân sách cho tất cả địa điểm." />}
              <div className="itinerary-days">
                {suggestion.lichTrinh.map((day) => <section className="itinerary-day" key={day.thuTu}>
                  <h3>Ngày {day.thuTu}</h3>
                  {day.diaDiem.map((spot) => <div className="itinerary-spot" key={`${spot.maDiaDiem}-${spot.gioBatDau}`}>
                    <span className="itinerary-time">{spot.gioBatDau}–{spot.gioKetThuc}</span>
                    <span><Link to={`/destinations/${encodeURIComponent(spot.maDiaDiem)}`}><strong>{spot.tenDiaDiem}</strong></Link>{spot.lyDo && <Typography.Text type="secondary"> — {spot.lyDo}</Typography.Text>}</span>
                  </div>)}
                </section>)}
              </div>
              <div className="itinerary-result-actions">
                {saved && <Tag color="green">Đã lưu</Tag>}
                <Space>
                  <Button onClick={() => form.submit()} loading={submitting}>Tạo lại</Button>
                  <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={saving} disabled={saved || !isValidSuggestion(suggestion, request.soNgay)}>Lưu lịch trình</Button>
                </Space>
              </div>
            </>}
          </Card>
        </Col>
      </Row>
    </div>
  )
}
