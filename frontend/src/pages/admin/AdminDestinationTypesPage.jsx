import { useCallback, useState } from 'react'
import { App, Button, Card, Form, Input, Modal, Space, Table, Tooltip } from 'antd'
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons'
import { ErrorState } from '../../components/AsyncState'
import {
  createDestinationType,
  deleteDestinationType,
  fetchDestinationTypes,
  updateDestinationType,
} from '../../lib/destination-api'
import { applyApiFieldErrors } from '../auth-form-utils'
import { formatDateTime, getDestinationErrorMessage, isDuplicateTypeName } from '../destinations/destination-utils'
import useAsyncData from '../destinations/useAsyncData'
import '../destinations/Destinations.css'

function DestinationTypeFormModal({ open, editing, types, onClose, onSaved }) {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState(null)
  const { message } = App.useApp()

  const submit = async ({ ten, moTa }) => {
    const payload = { ten: ten.trim(), moTa: moTa?.trim() ?? '' }
    if (editing) {
      if (payload.ten === editing.LDD_TEN) delete payload.ten
      if (payload.moTa === (editing.LDD_MO_TA ?? '')) delete payload.moTa
      if (Object.keys(payload).length === 0) {
        message.info('Chưa có thay đổi nào để lưu.')
        return
      }
    }

    setSaving(true)
    setFormError(null)
    try {
      if (editing) await updateDestinationType(editing.LDD_MA, payload)
      else await createDestinationType(payload)
      message.success(editing ? 'Đã cập nhật loại địa điểm.' : 'Đã thêm loại địa điểm.')
      onSaved()
    } catch (error) {
      applyApiFieldErrors(form, error.details)
      if (error.code === 'DESTINATION_TYPE_EXISTS') {
        form.setFields([{ name: 'ten', errors: ['Tên loại địa điểm đã tồn tại'] }])
      }
      setFormError(getDestinationErrorMessage(error, 'Không thể lưu loại địa điểm.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={editing ? 'Cập nhật loại địa điểm' : 'Thêm loại địa điểm'}
      okText={editing ? 'Lưu thay đổi' : 'Thêm loại'}
      cancelText="Hủy"
      confirmLoading={saving}
      onOk={() => form.submit()}
      onCancel={saving ? undefined : onClose}
      mask={{ closable: !saving }}
      destroyOnHidden
    >
      {formError && <p className="ant-form-item-explain-error" role="alert">{formError}</p>}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ ten: editing?.LDD_TEN ?? '', moTa: editing?.LDD_MO_TA ?? '' }}
        onFinish={submit}
        disabled={saving}
      >
        <Form.Item
          label="Tên loại"
          name="ten"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập tên loại địa điểm' },
            { min: 2, max: 100, message: 'Tên loại từ 2 đến 100 ký tự' },
            {
              validator: (_, value) => (isDuplicateTypeName(value, types, editing?.LDD_MA ?? null)
                ? Promise.reject(new Error('Tên loại địa điểm đã tồn tại'))
                : Promise.resolve()),
            },
          ]}
        >
          <Input maxLength={100} showCount />
        </Form.Item>
        <Form.Item label="Mô tả" name="moTa" rules={[{ max: 254, message: 'Mô tả tối đa 254 ký tự' }]}>
          <Input.TextArea rows={3} maxLength={254} showCount />
        </Form.Item>
      </Form>
    </Modal>
  )
}

// UC-14: Admin quản lý loại địa điểm.
export default function AdminDestinationTypesPage() {
  const [formState, setFormState] = useState({ open: false, editing: null, session: 0 })
  const { modal, message } = App.useApp()
  const fetcher = useCallback(() => fetchDestinationTypes(), [])
  const { data, loading, error, reload: load } = useAsyncData(fetcher)
  const types = data ?? []

  const openForm = (editing) => setFormState(({ session }) => ({ open: true, editing, session: session + 1 }))
  const closeForm = () => setFormState((state) => ({ ...state, open: false }))

  const confirmDelete = (record) => {
    modal.confirm({
      title: `Xóa loại "${record.LDD_TEN}"?`,
      content: 'Loại địa điểm sẽ bị xóa vĩnh viễn. Thao tác này không thể hoàn tác.',
      okText: 'Xóa',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await deleteDestinationType(record.LDD_MA)
          message.success('Đã xóa loại địa điểm.')
          load()
        } catch (deleteError) {
          message.error(getDestinationErrorMessage(deleteError))
          if (deleteError.code === 'DESTINATION_TYPE_IN_USE') load()
        }
      },
    })
  }

  const columns = [
    { title: 'Tên loại', dataIndex: 'LDD_TEN' },
    {
      title: 'Mô tả',
      dataIndex: 'LDD_MO_TA',
      responsive: ['md'],
      render: (value) => value || <span className="text-muted">Chưa có mô tả</span>,
    },
    {
      title: 'Số địa điểm',
      dataIndex: 'SO_DIA_DIEM',
      align: 'right',
      render: (count) => (
        <Tooltip title="Tính cả địa điểm đã ngừng sử dụng">{count}</Tooltip>
      ),
    },
    {
      title: 'Cập nhật',
      key: 'updated',
      responsive: ['lg'],
      render: (_, record) => formatDateTime(record.LDD_NGAY_CAP_NHAT || record.LDD_NGAY_TAO),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_, record) => (
        <Space wrap size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openForm(record)}>
            Sửa
          </Button>
          <Tooltip
            title={record.SO_DIA_DIEM > 0
              ? `Đang có ${record.SO_DIA_DIEM} địa điểm thuộc loại này (kể cả địa điểm ngừng sử dụng). Hãy chuyển chúng sang loại khác trước khi xóa.`
              : undefined}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={record.SO_DIA_DIEM > 0}
              onClick={() => confirmDelete(record)}
            >
              Xóa
            </Button>
          </Tooltip>
        </Space>
      ),
    },
  ]

  return (
    <>
      <div className="page-heading admin-page-heading">
        <div>
          <h1>Loại địa điểm</h1>
          <p>Quản lý danh mục loại địa điểm du lịch.</p>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm(null)}>
          Thêm loại
        </Button>
      </div>

      <Card className="page-card">
        {error ? (
          <ErrorState
            title="Không thể tải loại địa điểm"
            description={getDestinationErrorMessage(error)}
            onRetry={load}
          />
        ) : (
          <Table
            rowKey="LDD_MA"
            size="middle"
            loading={loading}
            columns={columns}
            dataSource={types}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: 'Chưa có loại địa điểm' }}
          />
        )}
      </Card>

      <DestinationTypeFormModal
        key={formState.session}
        open={formState.open}
        editing={formState.editing}
        types={types}
        onClose={closeForm}
        onSaved={() => {
          closeForm()
          load()
        }}
      />
    </>
  )
}
