import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Form, Input, InputNumber, Result, Row, Select, Space, Tag, Typography, message } from 'antd'
import { BulbOutlined, LoadingOutlined, SaveOutlined } from '@ant-design/icons'
import { createItinerarySuggestion, fetchProvinces, saveItinerary } from '../../lib/destination-api'
import './ItineraryRequestPage.css'

const interests = ['Văn hóa', 'Ẩm thực', 'Sinh thái', 'Vui chơi', 'Nghỉ dưỡng', 'Lịch sử', 'Mua sắm']
const formatMoney = (value) => new Intl.NumberFormat('vi-VN').format(value)

export default function ItineraryRequestPage() {
  const [form] = Form.useForm()
  const [provinces, setProvinces] = useState([])
  const [provinceError, setProvinceError] = useState('')
  const [loadingProvinces, setLoadingProvinces] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [suggestion, setSuggestion] = useState(null)
  const [request, setRequest] = useState(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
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

  const submit = async (values) => {
    const payload = {
      tinhThanhIds: values.tinhThanhIds,
      soNgay: values.soNgay,
      soNguoi: values.soNguoi,
      ...(values.nganSach ? { nganSach: values.nganSach } : {}),
      soThich: values.soThich ?? [],
      moTaThem: values.moTaThem?.trim() ?? '',
    }
    setSubmitting(true)
    setError('')
    setSaved(false)
    try {
      const result = await createItinerarySuggestion(payload)
      setSuggestion(result)
      setRequest(payload)
    } catch (cause) {
      setSuggestion(null)
      setError(cause?.message || 'Chưa thể tạo lịch trình. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  const save = async () => {
    if (!suggestion || !request) return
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
              <Form.Item label="Mô tả thêm" name="moTaThem" rules={[{ max: 300, message: 'Mô tả tối đa 300 ký tự.' }]}>
                <Input.TextArea rows={3} maxLength={300} showCount placeholder="Ví dụ: Muốn đi chợ nổi buổi sáng..." />
              </Form.Item>
              <Button type="primary" htmlType="submit" icon={<BulbOutlined />} loading={submitting} block size="large" disabled={loadingProvinces || Boolean(provinceError)}>
                Tạo lịch trình
              </Button>
            </Form>
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card className="itinerary-result-card" title="Lịch trình gợi ý" extra={submitting ? <Typography.Text type="secondary"><LoadingOutlined /> Đang xây dựng...</Typography.Text> : null}>
            {submitting && <Alert showIcon type="info" message="AI đang xây dựng lịch trình…" description="Quá trình có thể mất tối đa 30 giây." className="itinerary-result-alert" />}
            {error && <Alert showIcon type="error" message="Không tạo được lịch trình" description={error} className="itinerary-result-alert" />}
            {!suggestion && !submitting && !error && <Result status="info" title="Bắt đầu với yêu cầu chuyến đi" subTitle="Lịch trình gợi ý sẽ xuất hiện tại đây sau khi bạn gửi form." />}
            {suggestion && <>
              {request?.nganSach && <Alert className="itinerary-result-alert" type="info" showIcon message={`Ngân sách bạn đặt: ${formatMoney(request.nganSach)} đ`} />}
              <div className="itinerary-days">
                {suggestion.lichTrinh.map((day) => <section className="itinerary-day" key={day.thuTu}>
                  <h3>Ngày {day.thuTu}</h3>
                  {day.diaDiem.map((spot) => <div className="itinerary-spot" key={`${spot.maDiaDiem}-${spot.gioBatDau}`}>
                    <span className="itinerary-time">{spot.gioBatDau}–{spot.gioKetThuc}</span>
                    <span><strong>{spot.tenDiaDiem || spot.maDiaDiem}</strong>{spot.lyDo && <Typography.Text type="secondary"> — {spot.lyDo}</Typography.Text>}</span>
                  </div>)}
                </section>)}
              </div>
              <div className="itinerary-result-actions">
                {saved && <Tag color="green">Đã lưu</Tag>}
                <Space>
                  <Button onClick={() => form.submit()} loading={submitting}>Tạo lại</Button>
                  <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={saving} disabled={saved}>Lưu lịch trình</Button>
                </Space>
              </div>
            </>}
          </Card>
        </Col>
      </Row>
    </div>
  )
}
