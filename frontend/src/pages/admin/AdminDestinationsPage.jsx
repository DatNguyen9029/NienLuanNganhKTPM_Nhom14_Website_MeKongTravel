import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Spin, Table, Tag, Upload } from 'antd'
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, PictureOutlined, PlusOutlined, StarOutlined, StopOutlined, UndoOutlined, UploadOutlined } from '@ant-design/icons'
import { Link, useSearchParams } from 'react-router-dom'
import { ErrorState } from '../../components/AsyncState'
import {
  createDestination,
  deleteDestinationImage,
  fetchDestination,
  fetchDestinations,
  hideDestination,
  reorderDestinationImages,
  replaceDestinationImage,
  setPrimaryDestinationImage,
  updateDestination,
  uploadDestinationImage,
  uploadDestinationImages,
} from '../../lib/destination-api'
import { getVersionConflictMessage, isVersionConflict } from '../../lib/version.js'
import { applyApiFieldErrors } from '../auth-form-utils'
import DestinationImage from '../destinations/DestinationImage'
import {
  getDestinationImageSummary,
  getDestinationImages,
  isManageableDestinationImage,
} from '../destinations/destination-images.js'
import useAsyncData from '../destinations/useAsyncData'
import useDestinationLookups from '../destinations/useDestinationLookups'
import {
  ADMIN_PAGE_SIZE,
  AREA_LABEL,
  DESTINATION_STATUS,
  IMAGE_ACCEPT,
  KEYWORD_MAX_LENGTH,
  STATUS_LABELS,
  TIME_PATTERN,
  formatAreaLabel,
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

const getGalleryImageName = (image, index) => {
  if (image?.DDHA_TEN) return image.DDHA_TEN
  const segment = String(image?.DDHA_URL ?? '').split('/').pop() || `Ảnh ${index + 1}`
  try { return decodeURIComponent(segment) } catch { return segment }
}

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
  const [baseline, setBaseline] = useState(editing)
  const [editingVersion, setEditingVersion] = useState(editing?.DD_PHIEN_BAN)
  const [conflict, setConflict] = useState(false)
  const [reloading, setReloading] = useState(false)
  const { message } = App.useApp()
  const imageUrl = Form.useWatch('hinhAnhUrl', form)
  const initialValues = useMemo(() => toDestinationFormValues(baseline), [baseline])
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

  const reloadAfterConflict = async () => {
    if (!editing) return
    setReloading(true)
    try {
      const detail = await fetchDestination(editing.DD_MA)
      const fresh = detail?.destination
      if (!fresh) throw new Error('Không tìm thấy địa điểm')
      setBaseline(fresh)
      setEditingVersion(fresh.DD_PHIEN_BAN)
      setGalleryImages(fresh.DD_HINH_ANH_LIST ?? [])
      form.setFieldsValue(toDestinationFormValues(fresh))
      setFormError(null)
      setConflict(false)
      message.info('Đã tải dữ liệu mới nhất. Vui lòng nhập lại thay đổi rồi lưu.')
    } catch (error) {
      message.error(`Không tải được dữ liệu mới nhất: ${getDestinationErrorMessage(error)}`)
    } finally {
      setReloading(false)
    }
  }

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
    setConflict(false)
    try {
      let saved = editing
        ? (hasChanges ? await updateDestination(editing.DD_MA, payload, { version: editingVersion }) : editing)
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
      if (isVersionConflict(error)) {
        setConflict(true)
        setFormError(getVersionConflictMessage(error))
        return
      }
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
      {formError && (
        <Alert
          type={conflict ? 'warning' : 'error'}
          showIcon
          title={formError}
          action={conflict ? (
            <Button size="small" onClick={reloadAfterConflict} loading={reloading}>
              Tải dữ liệu mới
            </Button>
          ) : null}
          style={{ marginBottom: 16 }}
        />
      )}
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
          <Form.Item label={AREA_LABEL} name="tinhThanhMa" rules={[{ required: true, message: 'Vui lòng chọn khu vực' }]}>
            <Select
              options={lookups.provinceOptions}
              loading={lookups.loading}
              placeholder="Chọn khu vực"
              showSearch={{ optionFilterProp: 'label' }}
            />
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Địa chỉ cũ (trước 1/7/2025)"
            name="diaChi"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập địa chỉ' },
              { min: 5, max: 254, message: 'Địa chỉ từ 5 đến 254 ký tự' },
            ]}
          >
            <Input maxLength={254} placeholder="VD: Xã Phương Bình, huyện Phụng Hiệp, tỉnh Hậu Giang" />
          </Form.Item>
          <Form.Item
            className="admin-form-full"
            label="Địa chỉ mới (từ 1/7/2025)"
            name="diaChiMoi"
            extra="Không còn cấp huyện; ghi xã/phường mới và tỉnh/thành sau sắp xếp. Có thể để trống."
            rules={[{ min: 5, max: 254, message: 'Địa chỉ mới từ 5 đến 254 ký tự' }]}
          >
            <Input maxLength={254} placeholder="VD: Xã Phương Bình, TP. Cần Thơ" />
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

function DestinationGalleryModal({ open, destination, onClose, onChanged }) {
  const [detail, setDetail] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)
  const [removingImageId, setRemovingImageId] = useState(null)
  const [updatingImageId, setUpdatingImageId] = useState(null)
  const { message } = App.useApp()
  const destinationId = destination?.DD_MA

  const loadDetail = useCallback(async (signal) => {
    if (!destinationId) return null
    try {
      const result = await fetchDestination(destinationId, { signal })
      const next = result?.destination ?? null
      if (next) {
        setDetail(next)
        onChanged?.(next)
      }
      return next
    } catch (error) {
      if (error?.name !== 'CanceledError' && error?.code !== 'ERR_CANCELED') {
        message.error(`Không tải được thư viện ảnh: ${getDestinationErrorMessage(error)}`)
      }
      return null
    }
  }, [destinationId, message, onChanged])

  useEffect(() => {
    if (!open || !destinationId) return undefined
    const controller = new AbortController()
    fetchDestination(destinationId, { signal: controller.signal }).then((result) => {
      const next = result?.destination ?? null
      if (next) {
        setDetail(next)
      }
    }).catch((error) => {
      if (error?.name !== 'CanceledError' && error?.code !== 'ERR_CANCELED') {
        message.error(`Không tải được thư viện ảnh: ${getDestinationErrorMessage(error)}`)
      }
    })
    return () => controller.abort()
  }, [destinationId, message, open])

  const images = getDestinationImages(detail ?? destination)
  const imageMutationBusy = uploading || Boolean(removingImageId) || Boolean(updatingImageId)

  const uploadImages = async (file) => {
    const error = validateImageFile(file)
    if (error) {
      setUploadError(error)
      return Upload.LIST_IGNORE
    }
    setUploading(true)
    setUploadError(null)
    try {
      const saved = await uploadDestinationImages(destinationId, [file])
      setDetail(saved)
      onChanged?.(saved)
      message.success('Đã tải ảnh lên thư viện Admin.')
    } catch (uploadError) {
      message.error(`Không thể tải ảnh lên: ${getDestinationErrorMessage(uploadError)}`)
    } finally {
      setUploading(false)
    }
    return Upload.LIST_IGNORE
  }

  const removeImage = async (image) => {
    if (!isManageableDestinationImage(image)) return
    setRemovingImageId(image.DDHA_MA)
    try {
      await deleteDestinationImage(destinationId, image.DDHA_MA)
      await loadDetail()
      message.success('Đã xóa ảnh Admin khỏi thư viện.')
    } catch (error) {
      message.error(`Không thể xóa ảnh: ${getDestinationErrorMessage(error)}`)
    } finally {
      setRemovingImageId(null)
    }
  }

  const replaceImage = async (image, file) => {
    const error = validateImageFile(file)
    if (error) {
      message.error(error)
      return Upload.LIST_IGNORE
    }
    setUpdatingImageId(image.DDHA_MA)
    try {
      const saved = image.DDHA_MA === 'cover'
        ? await uploadDestinationImage(destinationId, file)
        : await replaceDestinationImage(destinationId, image.DDHA_MA, file)
      setDetail(saved)
      onChanged?.(saved)
      message.success('Đã thay ảnh và giữ nguyên vị trí trong thư viện.')
    } catch (uploadError) {
      message.error(`Không thể thay ảnh: ${getDestinationErrorMessage(uploadError)}`)
    } finally {
      setUpdatingImageId(null)
    }
    return Upload.LIST_IGNORE
  }

  const setPrimary = async (image) => {
    setUpdatingImageId(image.DDHA_MA)
    try {
      const saved = await setPrimaryDestinationImage(destinationId, image.DDHA_MA)
      setDetail(saved)
      onChanged?.(saved)
      message.success('Đã cập nhật ảnh chính.')
    } catch (error) {
      message.error(`Không thể đặt ảnh chính: ${getDestinationErrorMessage(error)}`)
    } finally {
      setUpdatingImageId(null)
    }
  }

  const moveImage = async (image, direction) => {
    const managed = images.filter((item) => isManageableDestinationImage(item) && item.DDHA_MA !== 'cover')
    const currentIndex = managed.findIndex(({ DDHA_MA }) => DDHA_MA === image.DDHA_MA)
    const nextIndex = currentIndex + direction
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= managed.length) return
    const next = [...managed]
    ;[next[currentIndex], next[nextIndex]] = [next[nextIndex], next[currentIndex]]
    setUpdatingImageId(image.DDHA_MA)
    try {
      const saved = await reorderDestinationImages(destinationId, next.map(({ DDHA_MA }) => DDHA_MA))
      setDetail(saved)
      onChanged?.(saved)
      message.success('Đã lưu thứ tự ảnh.')
    } catch (error) {
      message.error(`Không thể sắp xếp ảnh: ${getDestinationErrorMessage(error)}`)
    } finally {
      setUpdatingImageId(null)
    }
  }

  return (
    <Modal
      open={open}
      title={`Thư viện ảnh${destination?.DD_TEN ? ` · ${destination.DD_TEN}` : ''}`}
      width={900}
      footer={<Button onClick={onClose}>Đóng</Button>}
      onCancel={onClose}
      destroyOnHidden
    >
      <p className="admin-gallery-help">
        {images.length} ảnh hiện có. Ảnh API được ưu tiên; catalog bundled chỉ hiện khi chưa có ảnh API.
        Ảnh bundled chỉ đọc; thao tác chỉ áp dụng lên ảnh được API quản lý. Thứ tự và ảnh chính tuân theo API hiện có.
        Trang công khai nhận thay đổi khi tải lại hoặc mở lại trang; tab đang mở không tự cập nhật.
      </p>
      <div className="admin-gallery-upload">
        <Upload accept={IMAGE_ACCEPT} beforeUpload={uploadImages} showUploadList={false} disabled={!detail || imageMutationBusy}>
          <Button icon={<UploadOutlined />} loading={uploading} disabled={!detail || imageMutationBusy}>Tải ảnh lên</Button>
        </Upload>
        <span>JPG, PNG hoặc WebP, tối đa 2 MB mỗi ảnh.</span>
        {uploadError && <span className="ant-form-item-explain-error" role="alert">{uploadError}</span>}
      </div>
      {!detail ? (
        <div className="admin-gallery-loading"><Spin /> Đang tải thư viện…</div>
      ) : (
        <div className="admin-gallery-manager" aria-label={`Tất cả ảnh của ${destination?.DD_TEN ?? 'destination'}`}>
          {images.map((image, index) => (
            <Card
              className="admin-gallery-card"
              key={image.DDHA_MA || image.DDHA_URL}
              cover={<DestinationImage src={image.DDHA_URL} alt={`${destination?.DD_TEN ?? 'Địa điểm'} - ảnh ${index + 1}`} />}
              size="small"
            >
              <Space wrap size={[4, 4]}>
                {image.DDHA_PRIMARY && <Tag color="gold">Ảnh chính</Tag>}
                {image.DDHA_SOURCE === 'uploaded' && <Tag color="blue">Admin upload</Tag>}
                {image.DDHA_SOURCE === 'imported' && <Tag color="purple">Catalog đã nhập · API quản lý</Tag>}
                {image.DDHA_SOURCE === 'api' && <Tag color="cyan">Ảnh API</Tag>}
                {image.DDHA_SOURCE === 'bundled' && <Tag>Bundled · chỉ đọc</Tag>}
              </Space>
              <p className="admin-gallery-metadata">{getGalleryImageName(image, index)} · thứ tự {index + 1}</p>
              {isManageableDestinationImage(image) && (
                <div className="admin-gallery-actions">
                  <Upload accept={IMAGE_ACCEPT} beforeUpload={(file) => replaceImage(image, file)} showUploadList={false} disabled={imageMutationBusy}>
                    <Button size="small" icon={<UploadOutlined />} loading={updatingImageId === image.DDHA_MA} disabled={imageMutationBusy}>Thay</Button>
                  </Upload>
                  {!image.DDHA_PRIMARY && (
                    <Button size="small" icon={<StarOutlined />} loading={updatingImageId === image.DDHA_MA} disabled={imageMutationBusy} onClick={() => setPrimary(image)}>Đặt chính</Button>
                  )}
                  {image.DDHA_MA !== 'cover' && (
                    <>
                      <Button size="small" icon={<ArrowUpOutlined />} aria-label="Di chuyển ảnh lên" disabled={imageMutationBusy || images.filter((item) => isManageableDestinationImage(item) && item.DDHA_MA !== 'cover')[0]?.DDHA_MA === image.DDHA_MA} onClick={() => moveImage(image, -1)} />
                      <Button size="small" icon={<ArrowDownOutlined />} aria-label="Di chuyển ảnh xuống" disabled={imageMutationBusy || images.filter((item) => isManageableDestinationImage(item) && item.DDHA_MA !== 'cover').at(-1)?.DDHA_MA === image.DDHA_MA} onClick={() => moveImage(image, 1)} />
                    </>
                  )}
                </div>
              )}
              {isManageableDestinationImage(image) && (
                <Popconfirm
                  title="Xóa ảnh Admin này khỏi thư viện?"
                  okText="Xóa"
                  cancelText="Hủy"
                  onConfirm={() => removeImage(image)}
                >
                  <Button
                    className="admin-gallery-delete"
                    danger
                    size="small"
                    icon={<DeleteOutlined />}
                    loading={removingImageId === image.DDHA_MA}
                    disabled={imageMutationBusy}
                  >
                    Xóa ảnh
                  </Button>
                </Popconfirm>
              )}
            </Card>
          ))}
        </div>
      )}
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
  const [galleryState, setGalleryState] = useState({ open: false, destination: null })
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
  const openGallery = (destination) => setGalleryState({ open: true, destination })
  const closeGallery = () => setGalleryState((state) => ({ ...state, open: false }))
  const reloadAfterImageChange = useCallback(() => reload(), [reload])

  const confirmHide = async (record) => {
    setPendingId(record.DD_MA)
    let itineraryCount = null
    let latestVersion = record.DD_PHIEN_BAN
    try {
      const detail = await fetchDestination(record.DD_MA)
      itineraryCount = detail?.itineraryCount ?? null
      latestVersion = detail?.destination?.DD_PHIEN_BAN ?? latestVersion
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
          await hideDestination(record.DD_MA, { version: latestVersion })
          message.success('Đã chuyển địa điểm sang ngừng sử dụng.')
          reload()
        } catch (hideError) {
          if (isVersionConflict(hideError)) {
            message.warning(getVersionConflictMessage(hideError))
            reload()
            return
          }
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
          await updateDestination(
            record.DD_MA,
            { trangThai: DESTINATION_STATUS.ACTIVE },
            { version: record.DD_PHIEN_BAN },
          )
          message.success('Đã kích hoạt lại địa điểm.')
          reload()
        } catch (activateError) {
          if (isVersionConflict(activateError)) {
            message.warning(getVersionConflictMessage(activateError))
            reload()
            return
          }
          message.error(getDestinationErrorMessage(activateError))
        }
      },
    })
  }

  const columns = [
    {
      title: 'Ảnh',
      key: 'images',
      width: 118,
      responsive: ['md'],
      render: (_, record) => {
        const summary = getDestinationImageSummary(record)
        return (
          <button
            className="admin-table-image-summary"
            type="button"
            aria-label={`Mở ${summary.total} ảnh của ${record.DD_TEN}`}
            onClick={() => openGallery(record)}
          >
            <DestinationImage className="admin-table-thumb" src={summary.primary?.DDHA_URL} alt={record.DD_TEN} />
            <span>{summary.total} ảnh</span>
          </button>
        )
      },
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
    { title: 'Khu vực', dataIndex: 'TT_TEN', responsive: ['sm'], render: formatAreaLabel },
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
            icon={<PictureOutlined />}
            onClick={() => openGallery(record)}
          >
            Ảnh
          </Button>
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
            aria-label="Khu vực"
            placeholder="Tất cả khu vực"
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
      <DestinationGalleryModal
        key={galleryState.destination?.DD_MA ?? 'closed'}
        open={galleryState.open}
        destination={galleryState.destination}
        onClose={closeGallery}
        onChanged={reloadAfterImageChange}
      />
    </>
  )
}
