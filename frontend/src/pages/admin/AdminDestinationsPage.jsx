import { useCallback, useEffect, useMemo, useState } from 'react'
import { App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, Upload } from 'antd'
import { DeleteOutlined, EditOutlined, PlusOutlined, StopOutlined, UndoOutlined, UploadOutlined } from '@ant-design/icons'
import { Link, useSearchParams } from 'react-router-dom'
import { ErrorState } from '../../components/AsyncState'
import {
  createDestination,
  deleteDestinationImage,
  fetchDestination,
  fetchDestinations,
  hideDestination,
  updateDestination,
  uploadDestinationImage,
  uploadDestinationImages,
} from '../../lib/destination-api'
import { applyApiFieldErrors } from '../auth-form-utils'
import DestinationImage from '../destinations/DestinationImage'
import useAsyncData from '../destinations/useAsyncData'
import useDestinationLookups from '../destinations/useDestinationLookups'
import {
  ADMIN_PAGE_SIZE,
  DESTINATION_STATUS,
  IMAGE_ACCEPT,
  KEYWORD_MAX_LENGTH,
  STATUS_LABELS,
  TIME_PATTERN,
  formatCost,
  formatDateTime,
  getDestinationErrorMessage,
  isHttpUrl,
  readDestinationFilters,
  toDestinationFormValues,
  toDestinationPayload,
  toListQuery,
  toSearchParams,
  validateImageFile,
  validateTimeRange,
} from '../destinations/destination-utils'
import '../destinations/Destinations.css'

const statusOptions = [
  { value: DESTINATION_STATUS.ACTIVE, label: STATUS_LABELS[DESTINATION_STATUS.ACTIVE] },
  { value: DESTINATION_STATUS.HIDDEN, label: STATUS_LABELS[DESTINATION_STATUS.HIDDEN] },
]

function DestinationFormModal({ open, editing, lookups, onClose, onSaved }) {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [imageError, setImageError] = useState(null)
  const [galleryImages, setGalleryImages] = useState([])
  const [galleryFiles, setGalleryFiles] = useState([])
  const [galleryError, setGalleryError] = useState(null)
  const [removingImageId, setRemovingImageId] = useState(null)
  const { message } = App.useApp()
  const imageUrl = Form.useWatch('hinhAnhUrl', form)
  const initialValues = useMemo(() => toDestinationFormValues(editing), [editing])
  const filePreview = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile])
  useEffect(() => () => {
    if (filePreview) URL.revokeObjectURL(filePreview)
  }, [filePreview])
  const galleryPreviews = useMemo(
    () => galleryFiles.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [galleryFiles],
  )
  useEffect(() => () => {
    galleryPreviews.forEach(({ url }) => URL.revokeObjectURL(url))
  }, [galleryPreviews])

  useEffect(() => {
    let active = true
    if (!open || !editing) return () => { active = false }

    fetchDestination(editing.DD_MA).then((detail) => {
      if (active) setGalleryImages(detail?.destination?.DD_HINH_ANH_LIST ?? [])
    }).catch((error) => {
      if (active) message.error(`Không tải được thư viện ảnh: ${getDestinationErrorMessage(error)}`)
    })

    return () => { active = false }
  }, [editing, message, open])

  // Chỉ giữ tệp trong state, việc upload thực hiện sau khi lưu thông tin địa điểm.
  const pickImage = (file) => {
    const error = validateImageFile(file)
    setImageError(error)
    if (!error) setImageFile(file)
    return Upload.LIST_IGNORE
  }

  const pickGalleryImage = (file) => {
    const error = validateImageFile(file)
    if (error) {
      setGalleryError(error)
      return Upload.LIST_IGNORE
    }

    setGalleryFiles((current) => {
      if (current.length >= 10) {
        setGalleryError('Mỗi lần chỉ có thể tải lên tối đa 10 ảnh.')
        return current
      }
      setGalleryError(null)
      return [...current, file]
    })
    return Upload.LIST_IGNORE
  }

  const removeGalleryImage = async (image) => {
    setRemovingImageId(image.DDHA_MA)
    try {
      await deleteDestinationImage(editing.DD_MA, image.DDHA_MA)
      setGalleryImages((current) => current.filter((item) => item.DDHA_MA !== image.DDHA_MA))
      message.success('Đã xóa ảnh khỏi thư viện.')
    } catch (error) {
      message.error(`Không thể xóa ảnh: ${getDestinationErrorMessage(error)}`)
    } finally {
      setRemovingImageId(null)
    }
  }

  const submit = async (values) => {
    const payload = toDestinationPayload(values, editing ? initialValues : null)
    // Có tệp ảnh thì URL ảnh do backend gán sau khi upload.
    if (imageFile) delete payload.hinhAnhUrl
    const hasChanges = Object.keys(payload).length > 0
    if (editing && !hasChanges && !imageFile && galleryFiles.length === 0) {
      message.info('Chưa có thay đổi nào để lưu.')
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      let saved = editing
        ? (hasChanges ? await updateDestination(editing.DD_MA, payload) : editing)
        : await createDestination(payload)
      const successText = editing ? 'Đã cập nhật địa điểm.' : 'Đã thêm địa điểm mới.'
      const uploadWarnings = []
      if (imageFile) {
        try {
          saved = await uploadDestinationImage(saved.DD_MA, imageFile)
        } catch (uploadError) {
          uploadWarnings.push(`ảnh bìa: ${getDestinationErrorMessage(uploadError, 'lỗi không xác định.')}`)
        }
      }
      if (galleryFiles.length > 0) {
        try {
          saved = await uploadDestinationImages(saved.DD_MA, galleryFiles)
        } catch (uploadError) {
          uploadWarnings.push(`ảnh bổ sung: ${getDestinationErrorMessage(uploadError, 'lỗi không xác định.')}`)
        }
      }
      if (uploadWarnings.length > 0) message.warning(`${successText} Chưa tải được ${uploadWarnings.join('; ')}.`)
      else message.success(successText)
      onSaved(saved)
    } catch (error) {
      applyApiFieldErrors(form, error.details)
      if (error.code === 'DESTINATION_EXISTS') {
        form.setFields([{ name: 'ten', errors: [getDestinationErrorMessage(error)] }])
      }
      setFormError(getDestinationErrorMessage(error, 'Không thể lưu địa điểm.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={editing ? 'Cập nhật địa điểm' : 'Thêm địa điểm'}
      okText={editing ? 'Lưu thay đổi' : 'Thêm địa điểm'}
      cancelText="Hủy"
      width={760}
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={saving ? undefined : onClose}
      mask={{ closable: !saving }}
      destroyOnHidden
    >
      {formError && <p className="ant-form-item-explain-error" role="alert">{formError}</p>}
      <Form form={form} layout="vertical" initialValues={initialValues} onFinish={submit} disabled={saving} requiredMark>
        <div className="admin-form-grid">
          <Form.Item
            className="admin-form-full"
            label="Tên địa điểm"
            name="ten"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tên địa điểm' },
              { min: 2, max: 150, message: 'Tên địa điểm từ 2 đến 150 ký tự' },
            ]}
          >
            <Input maxLength={150} showCount />
          </Form.Item>
          <Form.Item label="Loại địa điểm" name="loaiMa" rules={[{ required: true, message: 'Vui lòng chọn loại địa điểm' }]}>
            <Select options={lookups.typeOptions} loading={lookups.loading} placeholder="Chọn loại" />
          </Form.Item>
          <Form.Item label="Tỉnh/thành" name="tinhThanhMa" rules={[{ required: true, message: 'Vui lòng chọn tỉnh/thành' }]}>
            <Select
              options={lookups.provinceOptions}
              loading={lookups.loading}
              placeholder="Chọn tỉnh/thành"
              showSearch={{ optionFilterProp: 'label' }}
            />
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Địa chỉ"
            name="diaChi"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập địa chỉ' },
              { min: 5, max: 254, message: 'Địa chỉ từ 5 đến 254 ký tự' },
            ]}
          >
            <Input maxLength={254} />
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Mô tả"
            name="moTa"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập mô tả' },
              { min: 10, max: 5000, message: 'Mô tả từ 10 đến 5000 ký tự' },
            ]}
          >
            <Input.TextArea rows={4} maxLength={5000} showCount />
          </Form.Item>
          <Form.Item
            label="Chi phí tham khảo/người (đ)"
            name="chiPhiThamKhao"
            rules={[{ type: 'number', min: 0, message: 'Chi phí phải lớn hơn hoặc bằng 0' }]}
          >
            <InputNumber
              min={0}
              max={9999999999}
              step={10000}
              placeholder="Để trống nếu chưa rõ"
              formatter={(value) => (value === undefined || value === null || value === '' ? '' : Number(value).toLocaleString('vi-VN'))}
              parser={(value) => value?.replace(/\D/g, '')}
            />
          </Form.Item>
          <Form.Item
            label="Thời gian tham quan (giờ)"
            name="thoiGianThamQuan"
            rules={[{
              validator: (_, value) => (
                value === null || value === undefined || (value > 0 && value <= 24)
                  ? Promise.resolve()
                  : Promise.reject(new Error('Thời gian tham quan phải lớn hơn 0 và tối đa 24 giờ'))
              ),
            }]}
          >
            <InputNumber min={0.1} max={24} step={0.5} placeholder="Ví dụ: 2" />
          </Form.Item>
          <Form.Item
            label="Giờ mở cửa"
            name="gioMo"
            rules={[{ pattern: TIME_PATTERN, message: 'Định dạng HH:mm, ví dụ 07:30' }]}
          >
            <Input placeholder="HH:mm" maxLength={5} />
          </Form.Item>
          <Form.Item
            label="Giờ đóng cửa"
            name="gioDong"
            dependencies={['gioMo']}
            rules={[
              { pattern: TIME_PATTERN, message: 'Định dạng HH:mm, ví dụ 17:00' },
              ({ getFieldValue }) => ({
                validator: (_, value) => (validateTimeRange(getFieldValue('gioMo'), value)
                  ? Promise.resolve()
                  : Promise.reject(new Error('Giờ đóng cửa phải sau giờ mở cửa'))),
              }),
            ]}
          >
            <Input placeholder="HH:mm" maxLength={5} />
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Ảnh địa điểm"
            validateStatus={imageError ? 'error' : undefined}
            help={imageError || undefined}
            extra="Tải ảnh JPG, PNG hoặc WebP tối đa 2 MB, hoặc dán đường dẫn ảnh bên dưới. Để trống sẽ dùng ảnh mặc định."
          >
            <Space wrap>
              <Upload accept={IMAGE_ACCEPT} beforeUpload={pickImage} showUploadList={false} maxCount={1}>
                <Button icon={<UploadOutlined />}>{imageFile ? 'Chọn ảnh khác' : 'Chọn ảnh từ máy'}</Button>
              </Upload>
              {imageFile && (
                <>
                  <span className="admin-image-file">{imageFile.name}</span>
                  <Button size="small" type="text" icon={<DeleteOutlined />} onClick={() => setImageFile(null)}>
                    Bỏ chọn
                  </Button>
                </>
              )}
            </Space>
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Hoặc đường dẫn ảnh"
            name="hinhAnhUrl"
            extra={imageFile ? 'Đang dùng ảnh tải lên, đường dẫn này sẽ được thay sau khi lưu.' : undefined}
            rules={[
              { max: 500, message: 'Đường dẫn ảnh tối đa 500 ký tự' },
              { validator: (_, value) => (imageFile || isHttpUrl(value?.trim()) ? Promise.resolve() : Promise.reject(new Error('Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://'))) },
            ]}
          >
            <Input placeholder="https://..." maxLength={500} allowClear disabled={Boolean(imageFile)} />
          </Form.Item>
          {(filePreview || (imageUrl && isHttpUrl(imageUrl.trim()))) && (
            <div className="admin-form-full">
              <DestinationImage className="admin-image-preview" src={filePreview || imageUrl.trim()} alt="Xem trước ảnh" />
            </div>
          )}
          <Form.Item
            className="admin-form-full"
            label="Ảnh bổ sung cho thư viện"
            validateStatus={galleryError ? 'error' : undefined}
            help={galleryError || 'Chọn tối đa 10 ảnh mỗi lần; mỗi ảnh JPG, PNG hoặc WebP không quá 2 MB.'}
          >
            <Space wrap>
              <Upload
                accept={IMAGE_ACCEPT}
                beforeUpload={pickGalleryImage}
                showUploadList={false}
                multiple
                disabled={saving}
              >
                <Button icon={<UploadOutlined />}>Chọn ảnh bổ sung</Button>
              </Upload>
              {galleryFiles.length > 0 && (
                <Button size="small" type="link" onClick={() => setGalleryFiles([])}>
                  Bỏ {galleryFiles.length} ảnh đang chọn
                </Button>
              )}
            </Space>
            {(galleryImages.some((image) => image.DDHA_MA) || galleryPreviews.length > 0) && (
              <div className="admin-gallery-items" aria-label="Ảnh bổ sung hiện có">
                {galleryImages.filter((image) => image.DDHA_MA).map((image) => (
                  <div className="admin-gallery-item" key={image.DDHA_MA}>
                    <DestinationImage src={image.DDHA_URL} alt="Ảnh bổ sung" />
                    <Popconfirm
                      title="Xóa ảnh này khỏi thư viện?"
                      okText="Xóa"
                      cancelText="Hủy"
                      onConfirm={() => removeGalleryImage(image)}
                    >
                      <Button
                        danger
                        size="small"
                        shape="circle"
                        icon={<DeleteOutlined />}
                        aria-label="Xóa ảnh bổ sung"
                        loading={removingImageId === image.DDHA_MA}
                        disabled={saving}
                      />
                    </Popconfirm>
                  </div>
                ))}
                {galleryPreviews.map(({ file, url }) => (
                  <div className="admin-gallery-item" key={`${file.name}-${file.lastModified}`}>
                    <DestinationImage src={url} alt={file.name} />
                    <Button
                      danger
                      size="small"
                      shape="circle"
                      icon={<DeleteOutlined />}
                      aria-label={`Bỏ chọn ${file.name}`}
                      onClick={() => setGalleryFiles((current) => current.filter((item) => item !== file))}
                    />
                  </div>
                ))}
              </div>
            )}
          </Form.Item>
          {editing && (
            <Form.Item label="Trạng thái" name="trangThai">
              <Select options={statusOptions} />
            </Form.Item>
          )}
        </div>
      </Form>
    </Modal>
  )
}

// UC-13: Admin quản lý địa điểm du lịch.
export default function AdminDestinationsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchKey = searchParams.toString()
  const filters = useMemo(
    () => readDestinationFilters(new URLSearchParams(searchKey), { allowStatus: true }),
    [searchKey],
  )
  const [formState, setFormState] = useState({ open: false, editing: null, session: 0 })
  const [pendingId, setPendingId] = useState(null)
  const lookups = useDestinationLookups()
  const { modal, message } = App.useApp()
  const fetcher = useCallback(
    (signal) => fetchDestinations(toListQuery(filters, ADMIN_PAGE_SIZE), { signal }),
    [filters],
  )
  const { data: result, loading, error, reload } = useAsyncData(fetcher)

  const applyFilters = (changes) => {
    setSearchParams(toSearchParams({ ...filters, ...changes, page: changes.page ?? 1 }))
  }

  const openForm = (editing) => setFormState(({ session }) => ({ open: true, editing, session: session + 1 }))
  const closeForm = () => setFormState((state) => ({ ...state, open: false }))

  const confirmHide = async (record) => {
    setPendingId(record.DD_MA)
    let itineraryCount = null
    try {
      const detail = await fetchDestination(record.DD_MA)
      itineraryCount = detail?.itineraryCount ?? null
    } catch {
      // Không lấy được số lịch trình vẫn cho Admin quyết định, chỉ không hiện con số.
    } finally {
      setPendingId(null)
    }

    const usage = itineraryCount === null
      ? 'Chưa xác định được số lịch trình đang dùng địa điểm này.'
      : itineraryCount > 0
        ? `Địa điểm đang có trong ${itineraryCount} lịch trình đã lưu. Các lịch trình này vẫn giữ địa điểm nhưng sẽ hiển thị là "Ngừng sử dụng".`
        : 'Chưa có lịch trình nào sử dụng địa điểm này.'

    modal.confirm({
      title: `Ngừng sử dụng "${record.DD_TEN}"?`,
      content: (
        <>
          <p>{usage}</p>
          <p>Địa điểm sẽ bị ẩn với người dùng và không thể thêm vào lịch trình mới. Dữ liệu không bị xóa, có thể kích hoạt lại sau.</p>
        </>
      ),
      okText: 'Ngừng sử dụng',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await hideDestination(record.DD_MA)
          message.success('Đã chuyển địa điểm sang ngừng sử dụng.')
          reload()
        } catch (hideError) {
          message.error(getDestinationErrorMessage(hideError))
        }
      },
    })
  }

  const confirmActivate = (record) => {
    modal.confirm({
      title: `Kích hoạt lại "${record.DD_TEN}"?`,
      content: 'Địa điểm sẽ hiển thị lại với người dùng và có thể thêm vào lịch trình.',
      okText: 'Kích hoạt',
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await updateDestination(record.DD_MA, { trangThai: DESTINATION_STATUS.ACTIVE })
          message.success('Đã kích hoạt lại địa điểm.')
          reload()
        } catch (activateError) {
          message.error(getDestinationErrorMessage(activateError))
        }
      },
    })
  }

  const columns = [
    {
      title: 'Ảnh',
      dataIndex: 'DD_HINH_ANH_URL',
      width: 88,
      responsive: ['md'],
      render: (src, record) => <DestinationImage className="admin-table-thumb" src={src} alt={record.DD_TEN} />,
    },
    {
      title: 'Tên địa điểm',
      dataIndex: 'DD_TEN',
      render: (name, record) => (
        record.DD_TRANG_THAI === DESTINATION_STATUS.ACTIVE
          ? <Link to={`/destinations/${encodeURIComponent(record.DD_MA)}`} target="_blank">{name}</Link>
          : name
      ),
    },
    { title: 'Tỉnh/thành', dataIndex: 'TT_TEN', responsive: ['sm'] },
    { title: 'Loại', dataIndex: 'LDD_TEN', responsive: ['lg'] },
    {
      title: 'Chi phí',
      dataIndex: 'DD_CHI_PHI_THAM_KHAO',
      responsive: ['lg'],
      render: formatCost,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'DD_TRANG_THAI',
      render: (status) => (
        <Tag color={status === DESTINATION_STATUS.ACTIVE ? 'green' : 'red'}>{STATUS_LABELS[status] || status}</Tag>
      ),
    },
    {
      title: 'Cập nhật',
      key: 'updated',
      responsive: ['xl'],
      render: (_, record) => formatDateTime(record.DD_NGAY_CAP_NHAT || record.DD_NGAY_TAO),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_, record) => (
        <Space wrap size={4}>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openForm(record)}
          >
            Sửa
          </Button>
          {record.DD_TRANG_THAI === DESTINATION_STATUS.ACTIVE ? (
            <Button
              size="small"
              danger
              icon={<StopOutlined />}
              loading={pendingId === record.DD_MA}
              onClick={() => confirmHide(record)}
            >
              Ngừng
            </Button>
          ) : (
            <Button size="small" icon={<UndoOutlined />} onClick={() => confirmActivate(record)}>
              Kích hoạt
            </Button>
          )}
        </Space>
      ),
    },
  ]

  return (
    <>
      <div className="page-heading admin-page-heading">
        <div>
          <h1>Quản lý địa điểm</h1>
          <p>Thêm, cập nhật và ngừng sử dụng địa điểm du lịch.</p>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm(null)}>
          Thêm địa điểm
        </Button>
      </div>

      <Card className="page-card">
        <div className="admin-filter-grid">
          <Input.Search
            aria-label="Tìm theo tên"
            placeholder="Tìm theo tên hoặc địa chỉ"
            allowClear
            maxLength={KEYWORD_MAX_LENGTH}
            key={filters.keyword}
            defaultValue={filters.keyword}
            onSearch={(value) => applyFilters({ keyword: value.trim() })}
          />
          <Select
            aria-label="Tỉnh/thành"
            placeholder="Tất cả tỉnh/thành"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            options={lookups.provinceOptions}
            value={filters.provinceId || undefined}
            onChange={(value) => applyFilters({ provinceId: value || '' })}
          />
          <Select
            aria-label="Loại địa điểm"
            placeholder="Tất cả loại"
            allowClear
            options={lookups.typeOptions}
            value={filters.typeId || undefined}
            onChange={(value) => applyFilters({ typeId: value || '' })}
          />
          <Select
            aria-label="Trạng thái"
            placeholder="Tất cả trạng thái"
            allowClear
            options={statusOptions}
            value={filters.status || undefined}
            onChange={(value) => applyFilters({ status: value || '' })}
          />
        </div>

        {error ? (
          <ErrorState
            title="Không thể tải danh sách địa điểm"
            description={getDestinationErrorMessage(error)}
            onRetry={reload}
          />
        ) : (
          <Table
            rowKey="DD_MA"
            size="middle"
            loading={loading}
            columns={columns}
            dataSource={result?.destinations ?? []}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: filters.keyword || filters.provinceId || filters.typeId || filters.status
              ? 'Không tìm thấy địa điểm phù hợp'
              : 'Chưa có địa điểm du lịch' }}
            pagination={{
              current: filters.page,
              pageSize: ADMIN_PAGE_SIZE,
              total: result?.pagination?.totalItems ?? 0,
              showSizeChanger: false,
              showTotal: (total) => `${total} địa điểm`,
              onChange: (page) => applyFilters({ page }),
            }}
          />
        )}
      </Card>

      <DestinationFormModal
        key={formState.session}
        open={formState.open}
        editing={formState.editing}
        lookups={lookups}
        onClose={closeForm}
        onSaved={() => {
          closeForm()
          reload()
        }}
      />
    </>
  )
}
