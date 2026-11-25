import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import {
  CalendarOutlined,
  PrinterOutlined,
  RobotOutlined,
} from '@ant-design/icons'
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/AsyncState'
import Reveal from '../../components/Reveal'
import { fetchDestinationsForProvinces } from '../../lib/itinerary-api'
import { fetchItinerary, updateItinerary } from '../../lib/itinerary-api'
import { getVersionConflictMessage, isVersionConflict } from '../../lib/version.js'
import { downloadIcsFile, triggerItineraryPrint } from '../../lib/itinerary-export'
import ItineraryPrintView from '../../components/itinerary/ItineraryPrintView'
import ItineraryAIChatDrawer from '../../components/itinerary/ItineraryAIChatDrawer'
import {
  buildUpdateItineraryPayload,
  formatItineraryBudget,
  formatItineraryDate,
  moveItinerarySpot,
  toItineraryFormValues,
} from './itinerary-utils'
import DestinationAddress from '../destinations/DestinationAddress'
import './Itineraries.css'

const newSpot = () => ({
  key: `spot-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`,
  diaDiemMa: '',
  gioBatDau: '08:00',
  gioKetThuc: '09:00',
  lyDo: '',
})

function SortableSpot({ spot, index, destinations, dayNumber, totalDays, daySpotCount, onChange, onRemove, onMove }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: spot.key })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : undefined,
  }

  return (
    <div className="itinerary-editor-spot" ref={setNodeRef} style={style}>
      <Button
        className="itinerary-drag-handle"
        type="text"
        aria-label={`Kéo điểm tham quan ${index + 1}`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </Button>
      <div className="itinerary-editor-fields">
        <Select
          aria-label={`Địa điểm ngày ${dayNumber}`}
          value={spot.diaDiemMa || undefined}
          placeholder="Chọn địa điểm đang hoạt động"
          showSearch
          optionFilterProp="label"
          options={destinations.map((destination) => ({
            value: destination.DD_MA,
            label: `${destination.DD_TEN}${destination.DD_TRANG_THAI === 'NGUNG_SU_DUNG' ? ' · Ngừng sử dụng' : ` · ${destination.TT_TEN}`}`,
            disabled: destination.DD_TRANG_THAI === 'NGUNG_SU_DUNG',
          }))}
          onChange={(value) => onChange({ ...spot, diaDiemMa: value })}
        />
        <Input
          aria-label="Giờ bắt đầu"
          type="time"
          value={spot.gioBatDau}
          onChange={(event) => onChange({ ...spot, gioBatDau: event.target.value })}
        />
        <Input
          aria-label="Giờ kết thúc"
          type="time"
          value={spot.gioKetThuc}
          onChange={(event) => onChange({ ...spot, gioKetThuc: event.target.value })}
        />
        <Input
          aria-label="Lý do chọn địa điểm"
          value={spot.lyDo}
          maxLength={254}
          placeholder="Lý do chọn (không bắt buộc)"
          onChange={(event) => onChange({ ...spot, lyDo: event.target.value })}
        />
        <Select
          aria-label="Chuyển sang ngày"
          value={dayNumber}
          disabled={daySpotCount <= 1}
          options={Array.from({ length: totalDays }, (_, dayIndex) => ({
            value: dayIndex + 1,
            label: `Ngày ${dayIndex + 1}`,
          }))}
          onChange={(targetDay) => onMove(targetDay)}
        />
        <Tooltip title="Mỗi ngày phải còn ít nhất một địa điểm.">
          <Button danger disabled={daySpotCount <= 1} onClick={onRemove}>Xóa</Button>
        </Tooltip>
      </div>
    </div>
  )
}

function DroppableItineraryDay({ dayKey, children }) {
  const { isOver, setNodeRef } = useDroppable({ id: dayKey })
  return (
    <div ref={setNodeRef} className={`itinerary-day-drop-zone${isOver ? ' itinerary-day-drop-zone-over' : ''}`}>
      {children}
    </div>
  )
}

function ItineraryEditor({ itinerary, onCancel, onSaved, onReload }) {
  const [form] = Form.useForm()
  const initialValues = useMemo(() => toItineraryFormValues(itinerary), [itinerary])
  const [days, setDays] = useState(() => initialValues.ngayLichTrinh.map((day, dayIndex) => ({
    key: `day-${dayIndex}-${itinerary.LT_MA}`,
    spots: day.diemThamQuan.map((spot, spotIndex) => ({
      ...spot,
      key: `spot-${dayIndex}-${spotIndex}-${itinerary.LT_MA}`,
    })),
  })))
  const [destinations, setDestinations] = useState([])
  const [destinationsError, setDestinationsError] = useState(null)
  const [loadingDestinations, setLoadingDestinations] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(false)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const destinationById = useMemo(
    () => new Map(destinations.map((destination) => [destination.DD_MA, destination])),
    [destinations],
  )
  const editorDestinations = useMemo(() => {
    const availableIds = new Set(destinations.map((destination) => destination.DD_MA))
    const retainedUnavailable = (itinerary.ngayLichTrinh ?? [])
      .flatMap((day) => day.diemThamQuan ?? [])
      .map((spot) => spot.diaDiem)
      .filter((destination) => (
        destination?.DD_TRANG_THAI === 'NGUNG_SU_DUNG' && !availableIds.has(destination.DD_MA)
      ))
      .map((destination) => ({ ...destination, TT_TEN: 'Hiện không khả dụng' }))
    return [...destinations, ...retainedUnavailable]
  }, [destinations, itinerary])

  useEffect(() => {
    form.setFieldsValue(initialValues)
  }, [form, initialValues])

  useEffect(() => {
    let active = true
    fetchDestinationsForProvinces(initialValues.tinhThanhIds)
      .then((items) => { if (active) setDestinations(items) })
      .catch((loadError) => { if (active) setDestinationsError(loadError) })
      .finally(() => { if (active) setLoadingDestinations(false) })
    return () => { active = false }
  }, [initialValues.tinhThanhIds])

  const updateDay = (dayIndex, spotIndex, nextSpot) => {
    setDays((current) => current.map((day, index) => (
      index === dayIndex
        ? { ...day, spots: day.spots.map((spot, itemIndex) => itemIndex === spotIndex ? nextSpot : spot) }
        : day
    )))
  }

  const removeSpot = (dayIndex, spotIndex) => {
    setDays((current) => current.map((day, index) => (
      index === dayIndex ? { ...day, spots: day.spots.filter((_, itemIndex) => itemIndex !== spotIndex) } : day
    )))
  }

  const moveSpot = (dayIndex, spotIndex, targetDay) => {
    if (targetDay === dayIndex + 1 || days[dayIndex].spots.length <= 1) return
    setDays((current) => {
      const next = current.map((day) => ({ ...day, spots: [...day.spots] }))
      const [spot] = next[dayIndex].spots.splice(spotIndex, 1)
      next[targetDay - 1].spots.push(spot)
      return next
    })
  }

  const reorderDaySpots = (event) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setDays((current) => moveItinerarySpot(current, active.id, over.id))
  }

  const addDay = () => {
    if (days.length >= 7) return
    setDays((current) => [...current, { key: `day-new-${Date.now()}`, spots: [] }])
    form.setFieldValue('soNgay', days.length + 1)
  }

  const removeDay = (dayIndex) => {
    if (days.length <= 1) return
    setDays((current) => current.filter((_, index) => index !== dayIndex))
    form.setFieldValue('soNgay', days.length - 1)
  }

  const save = async (values) => {
    setSaving(true)
    setError(null)
    setConflict(false)
    try {
      const formValues = {
        ...values,
        tinhThanhIds: initialValues.tinhThanhIds,
        ngayLichTrinh: days.map((day) => ({
          diemThamQuan: day.spots.map((spot) => ({
            diaDiemMa: spot.diaDiemMa,
            gioBatDau: spot.gioBatDau,
            gioKetThuc: spot.gioKetThuc,
            lyDo: spot.lyDo,
          })),
        })),
      }
      const payload = buildUpdateItineraryPayload(formValues, destinationById)
      const saved = await updateItinerary(itinerary.LT_MA, payload, {
        version: itinerary.LT_PHIEN_BAN,
      })
      await onSaved(saved)
    } catch (saveError) {
      if (isVersionConflict(saveError)) {
        setConflict(true)
        setError(getVersionConflictMessage(saveError))
        return
      }
      setError(saveError?.message || 'Không thể cập nhật lịch trình. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="page-card itinerary-editor-card" title="Chỉnh sửa lịch trình">
      <Alert
        className="itinerary-saved-route"
        type={itinerary.route?.diemXuatPhat && itinerary.route?.diemKetThuc ? 'info' : 'warning'}
        showIcon
        message="Tuyến đường"
        description={itinerary.route?.diemXuatPhat && itinerary.route?.diemKetThuc
          ? `${itinerary.route.diemXuatPhat.TT_TEN} lúc ${String(itinerary.route.diemXuatPhat.gio ?? '').slice(0, 5)} → ${itinerary.route.diemKetThuc.TT_TEN} trước ${String(itinerary.route.diemKetThuc.gio ?? '').slice(0, 5)}`
          : 'Lịch trình cũ chưa khai báo nơi xuất phát, nơi kết thúc và thời gian tuyến.'}
      />
      {destinationsError && (
        <ErrorState title="Không tải được địa điểm" description={destinationsError.message} />
      )}
      {!loadingDestinations && destinations.length === 0 && (
        <Alert type="warning" showIcon title="Chưa có địa điểm đang hoạt động trong các tỉnh/thành đã chọn." />
      )}
      <Form form={form} layout="vertical" initialValues={initialValues} onFinish={save}>
        <Form.Item label="Tên lịch trình" name="ten" rules={[{ required: true, whitespace: true, message: 'Nhập tên lịch trình.' }, { max: 150, message: 'Tên tối đa 150 ký tự.' }]}>
          <Input maxLength={150} />
        </Form.Item>
        <div className="itinerary-form-grid">
          <Form.Item label="Số ngày" name="soNgay">
            <InputNumber min={1} max={7} precision={0} disabled style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            label="Ngân sách tổng cho cả nhóm (VNĐ)"
            name="nganSach"
            extra="Chỉnh sửa ngân sách chỉ cập nhật thông tin đã lưu, không tự thay đổi các địa điểm trong lịch trình."
          >
            <InputNumber min={0} max={9999999999} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="Tỉnh/thành">
            <Space wrap>{(itinerary.tinhThanh ?? []).map((province) => <Tag key={province.TT_MA}>{province.TT_TEN}</Tag>)}</Space>
          </Form.Item>
        </div>
        <Space className="itinerary-editor-actions" wrap>
          <Button onClick={addDay} disabled={days.length >= 7}>Thêm ngày</Button>
        </Space>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorderDaySpots}>
          {days.map((day, dayIndex) => (
            <DroppableItineraryDay key={day.key} dayKey={day.key}>
              <Card
                className="itinerary-editor-day"
                title={`Ngày ${dayIndex + 1}`}
                extra={<Button danger disabled={days.length <= 1} onClick={() => removeDay(dayIndex)}>Xóa ngày</Button>}
              >
                <SortableContext items={day.spots.map((spot) => spot.key)} strategy={verticalListSortingStrategy}>
                  {day.spots.map((spot, spotIndex) => (
                    <SortableSpot
                      key={spot.key}
                      spot={spot}
                      index={spotIndex}
                      dayNumber={dayIndex + 1}
                      totalDays={days.length}
                      daySpotCount={day.spots.length}
                      destinations={editorDestinations}
                      onChange={(updatedSpot) => updateDay(dayIndex, spotIndex, updatedSpot)}
                      onRemove={() => removeSpot(dayIndex, spotIndex)}
                      onMove={(targetDay) => moveSpot(dayIndex, spotIndex, targetDay)}
                    />
                  ))}
                </SortableContext>
                <Button className="itinerary-add-spot" onClick={() => setDays((current) => current.map((entry, index) => (
                  index === dayIndex ? { ...entry, spots: [...entry.spots, newSpot()] } : entry
                )))}>Thêm địa điểm</Button>
              </Card>
            </DroppableItineraryDay>
          ))}
        </DndContext>
        {error && (
          <Alert
            className="itinerary-form-alert"
            type={conflict ? 'warning' : 'error'}
            showIcon
            title={conflict ? 'Dữ liệu đã thay đổi' : 'Không thể lưu thay đổi'}
            description={error}
            action={conflict ? (
              <Button size="small" onClick={onReload}>Tải dữ liệu mới</Button>
            ) : null}
          />
        )}
        <Space wrap className="itinerary-editor-footer">
          <Button onClick={onCancel}>Hủy</Button>
          <Button type="primary" htmlType="submit" loading={saving} disabled={loadingDestinations}>Lưu thay đổi</Button>
        </Space>
      </Form>
    </Card>
  )
}

export default function ItineraryDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [itinerary, setItinerary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [loadedId, setLoadedId] = useState(null)
  const [editing, setEditing] = useState(false)
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false)

  const handleApplyAiRefinement = async (refined) => {
    try {
      const newDays = refined.lichTrinh.map((day, idx) => ({
        soThuTu: day.thuTu || (idx + 1),
        diemThamQuan: (day.diaDiem || []).map((spot) => ({
          diaDiemMa: spot.maDiaDiem,
          gioBatDau: spot.gioBatDau,
          gioKetThuc: spot.gioKetThuc,
          lyDo: spot.lyDo || '',
        })),
      }))

      const provinceIdSet = new Set((itinerary.tinhThanh ?? []).map((t) => t.TT_MA))
      refined.lichTrinh.forEach((day) => {
        (day.diaDiem || []).forEach((spot) => {
          const dest = destinations.find((d) => d.DD_MA === spot.maDiaDiem)
          if (dest?.TT_MA) provinceIdSet.add(dest.TT_MA)
        })
      })

      const payload = {
        ten: itinerary.LT_TEN,
        soNgay: refined.soNgay || itinerary.LT_SO_NGAY,
        nganSach: itinerary.LT_NGAN_SACH,
        tinhThanhIds: Array.from(provinceIdSet),
        ...(itinerary.route?.diemXuatPhat && itinerary.route?.diemKetThuc
          ? {
              diemXuatPhatTinhThanhId: itinerary.route.diemXuatPhat.TT_MA,
              diemKetThucTinhThanhId: itinerary.route.diemKetThuc.TT_MA,
              gioKhoiHanh: itinerary.route.diemXuatPhat.gio,
              gioVeMuonNhat: itinerary.route.diemKetThuc.gio,
            }
          : {}),
        ngayLichTrinh: newDays,
      }

      const saved = await updateItinerary(itinerary.LT_MA, payload, {
        version: itinerary.LT_PHIEN_BAN,
      })
      setItinerary(saved)
      message.success('Đã áp dụng các thay đổi từ AI vào lịch trình thành công!')
    } catch (err) {
      message.error(err?.message || 'Không thể cập nhật lịch trình từ AI.')
    }
  }

  useEffect(() => {
    let active = true
    fetchItinerary(id)
      .then((result) => {
        if (active) {
          setItinerary(result)
          setError(null)
          setLoadedId(id)
        }
      })
      .catch((loadError) => {
        if (active) {
          setError(loadError)
          setLoadedId(id)
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setItinerary(await fetchItinerary(id))
      setLoadedId(id)
    } catch (loadError) {
      setError(loadError)
      setLoadedId(id)
    } finally {
      setLoading(false)
    }
  }

  // Tải lại dữ liệu mới nhất mà không rời trang; dùng khi phát hiện xung đột phiên bản.
  const refresh = async () => {
    try {
      setItinerary(await fetchItinerary(id))
      setLoadedId(id)
      message.info('Đã tải dữ liệu mới nhất. Vui lòng nhập lại thay đổi rồi lưu.')
    } catch (loadError) {
      message.error(loadError?.message || 'Không tải được dữ liệu mới nhất.')
    }
  }

  if (loading || loadedId !== id) return <Card className="page-card"><Typography.Text>Đang tải lịch trình...</Typography.Text></Card>
  if (error) return <ErrorState title="Không tải được lịch trình" description={error.message} onRetry={load} />
  if (!itinerary) return <ErrorState title="Không tìm thấy lịch trình" description="Lịch trình có thể đã bị xóa hoặc không thuộc tài khoản hiện tại." />

  const route = itinerary.route

  return (
    <>
      <div className="page-heading itinerary-heading">
        <div>
          <Typography.Title level={1}>{itinerary.LT_TEN}</Typography.Title>
          <Space wrap>
            <Tag color="blue">{itinerary.LT_SO_NGAY} ngày</Tag>
            {(itinerary.tinhThanh ?? []).map((province) => <Tag key={province.TT_MA}>{province.TT_TEN}</Tag>)}
          </Space>
          <Typography.Paragraph>Ngân sách toàn chuyến: {formatItineraryBudget(itinerary.LT_NGAN_SACH)} · Tạo ngày {formatItineraryDate(itinerary.LT_NGAY_TAO)}</Typography.Paragraph>
          <Alert
            className="itinerary-saved-route"
            type={route?.diemXuatPhat && route?.diemKetThuc ? 'info' : 'warning'}
            showIcon
            message="Tuyến đường"
            description={route?.diemXuatPhat && route?.diemKetThuc
              ? `${route.diemXuatPhat.TT_TEN} lúc ${String(route.diemXuatPhat.gio ?? '').slice(0, 5)} → ${route.diemKetThuc.TT_TEN} trước ${String(route.diemKetThuc.gio ?? '').slice(0, 5)}`
              : 'Chưa khai báo nơi xuất phát, nơi kết thúc và thời gian tuyến.'}
          />
        </div>
        <Space wrap className="no-print">
          <Button icon={<RobotOutlined />} onClick={() => setAiDrawerOpen(true)}>
            Trợ lý AI tinh chỉnh
          </Button>
          <Button icon={<CalendarOutlined />} onClick={() => downloadIcsFile(itinerary)}>
            Xuất file Lịch (.ics)
          </Button>
          <Button icon={<PrinterOutlined />} onClick={() => triggerItineraryPrint()}>
            In / Xuất PDF
          </Button>
          <Button onClick={() => navigate('/itineraries')}>Danh sách</Button>
          <Button type="primary" onClick={() => setEditing((current) => !current)}>{editing ? 'Đóng chỉnh sửa' : 'Chỉnh sửa'}</Button>
        </Space>
      </div>
      {editing ? (
        <ItineraryEditor
          key={`${itinerary.LT_MA}-${itinerary.LT_NGAY_CAP_NHAT ?? itinerary.LT_NGAY_TAO}-${itinerary.LT_PHIEN_BAN ?? 0}`}
          itinerary={itinerary}
          onReload={refresh}
          onCancel={() => setEditing(false)}
          onSaved={async (saved) => {
            setItinerary(saved)
            setEditing(false)
          }}
        />
      ) : (
        <section className="itinerary-suggestion">
          {(itinerary.ngayLichTrinh ?? []).map((day, index) => (
            <Reveal key={day.NLT_MA} delay={index * 80}>
              <Card className="page-card itinerary-day-card" title={`Ngày ${day.NLT_SO_THU_TU ?? index + 1}`}>
              {day.diemThamQuan.map((spot) => (
                <div
                  className={`itinerary-spot${spot.diaDiem.DD_TRANG_THAI === 'NGUNG_SU_DUNG' ? ' itinerary-spot-suspended' : ''}`}
                  key={spot.DTQ_MA}
                >
                  <div className="itinerary-spot-time">
                    {String(spot.DTQ_GIO_BAT_DAU).slice(0, 5)} – {String(spot.DTQ_GIO_KET_THUC).slice(0, 5)}
                  </div>
                  <div>
                    <Typography.Title level={4}>
                      {spot.diaDiem.DD_TRANG_THAI === 'NGUNG_SU_DUNG' ? (
                        spot.diaDiem.DD_TEN
                      ) : (
                        <Link
                          to={`/destinations/${encodeURIComponent(spot.diaDiem.DD_MA)}`}
                          state={{ from: `/itineraries/${encodeURIComponent(id)}` }}
                        >
                          {spot.diaDiem.DD_TEN}
                        </Link>
                      )}
                    </Typography.Title>
                    <DestinationAddress oldAddress={spot.diaDiem.DD_DIA_CHI} newAddress={spot.diaDiem.DD_DIA_CHI_MOI} />
                    {spot.DTQ_LY_DO && <Typography.Paragraph>{spot.DTQ_LY_DO}</Typography.Paragraph>}
                    {spot.diaDiem.DD_TRANG_THAI === 'NGUNG_SU_DUNG' && (
                      <Tag color="red">Địa điểm hiện đã ngừng sử dụng</Tag>
                    )}
                  </div>
                </div>
              ))}
            </Card>
            </Reveal>
          ))}
        </section>
      )}

      <ItineraryAIChatDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        itinerary={{
          ...itinerary,
          soNgay: itinerary.LT_SO_NGAY,
          nganSach: itinerary.LT_NGAN_SACH,
          tinhThanhIds: (itinerary.tinhThanh ?? []).map((t) => t.TT_MA),
        }}
        onApplyRefinement={handleApplyAiRefinement}
      />

      <ItineraryPrintView itinerary={itinerary} />
    </>
  )
}
