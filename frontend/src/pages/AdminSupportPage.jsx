import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  App as AntdApp,
  Avatar,
  Button,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Form,
  Input,
  List,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
  Tooltip,
  Typography,
} from 'antd'
import {
  CalendarOutlined,
  ClockCircleOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FilterOutlined,
  HistoryOutlined,
  MailOutlined,
  MessageOutlined,
  ReloadOutlined,
  RobotOutlined,
  SearchOutlined,
  SendOutlined,
  TagsOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState'
import api from '../lib/api'
import { getVersionConflictMessage, isVersionConflict } from '../lib/version.js'
import {
  ADMIN_SUPPORT_STATUSES,
  MAX_ADMIN_SUPPORT_CONTENT_LENGTH,
  MAX_ADMIN_SUPPORT_SEARCH_LENGTH,
  adminSupportQueryReducer,
  buildAdminSupportUpdatePayload,
  classifyAdminSupportRequest,
  createAdminSupportMutationLock,
  createAdminSupportRequestTracker,
  downloadAdminSupportAttachment,
  draftAdminSupportReply,
  fetchAdminSupportDetail,
  fetchAdminSupportList,
  formatAdminSupportDate,
  formatAdminSupportFileSize,
  getAdminSupportActionLabel,
  getAdminSupportDownloadError,
  getAdminSupportStatusLabel,
  getAllowedSupportTransitions,
  getLastAdminSupportPage,
  initialAdminSupportQuery,
  updateAdminSupportRequest,
} from './admin-support-utils'
import './AdminSupportPage.css'

const { Text, Paragraph } = Typography
const { TextArea } = Input

const emptyPagination = {
  page: 1,
  pageSize: initialAdminSupportQuery.pageSize,
  total: 0,
  totalPages: 0,
}

const statusOptions = [
  { value: '', label: 'Tất cả trạng thái' },
  ...ADMIN_SUPPORT_STATUSES.map((status) => ({
    value: status,
    label: getAdminSupportStatusLabel(status),
  })),
]

const getInitials = (name) => {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return words.slice(-2).map((word) => word[0]).join('').toUpperCase()
}

const renderStatusTag = (status) => (
  <Tag className={`admin-support-status-tag status-${String(status || '').toLowerCase()}`}>
    <span className="admin-support-status-dot" aria-hidden="true" />
    {getAdminSupportStatusLabel(status)}
  </Tag>
)

const getFileIcon = (mimeType, name) => (
  mimeType === 'application/pdf' || String(name).toLowerCase().endsWith('.pdf')
    ? <FilePdfOutlined />
    : <FileImageOutlined />
)

export default function AdminSupportPage() {
  const { message, modal } = AntdApp.useApp()
  const [form] = Form.useForm()
  const [query, dispatchQuery] = useReducer(adminSupportQueryReducer, initialAdminSupportQuery)
  const [searchInput, setSearchInput] = useState('')
  const [supportRequests, setSupportRequests] = useState([])
  const [pagination, setPagination] = useState(emptyPagination)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [reloadVersion, setReloadVersion] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [detailReloadVersion, setDetailReloadVersion] = useState(0)
  const [updating, setUpdating] = useState(false)
  const [draftingReply, setDraftingReply] = useState(false)
  const [classifying, setClassifying] = useState(false)
  const [aiCategory, setAiCategory] = useState(null)
  const [downloadingIds, setDownloadingIds] = useState([])
  const listRequestTracker = useRef(createAdminSupportRequestTracker())
  const detailRequestTracker = useRef(createAdminSupportRequestTracker())
  const mutationLock = useRef(createAdminSupportMutationLock())

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const nextSearch = searchInput.trim().slice(0, MAX_ADMIN_SUPPORT_SEARCH_LENGTH)
      if (nextSearch === query.search) return
      setLoading(true)
      setLoadError(null)
      dispatchQuery({ type: 'search', value: nextSearch })
    }, 350)
    return () => window.clearTimeout(timeoutId)
  }, [query.search, searchInput])

  useEffect(() => {
    const controller = new AbortController()
    const requestId = listRequestTracker.current.next()
    let redirectingPage = false

    fetchAdminSupportList(api, query, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted || !listRequestTracker.current.isLatest(requestId)) return
        const lastPage = getLastAdminSupportPage(
          result.pagination.total,
          result.pagination.pageSize,
        )
        if (query.page > lastPage) {
          redirectingPage = true
          setLoading(true)
          setLoadError(null)
          dispatchQuery({ type: 'ensure-page', page: lastPage })
          return
        }
        setSupportRequests(result.supportRequests)
        setPagination(result.pagination)
        setHasLoaded(true)
      })
      .catch((error) => {
        if (controller.signal.aborted || !listRequestTracker.current.isLatest(requestId)) return
        setLoadError(error)
      })
      .finally(() => {
        if (
          !redirectingPage
          && !controller.signal.aborted
          && listRequestTracker.current.isLatest(requestId)
        ) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [query, reloadVersion])

  useEffect(() => {
    if (!selectedId) return undefined
    const controller = new AbortController()
    const requestId = detailRequestTracker.current.next()

    fetchAdminSupportDetail(api, selectedId, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted || !detailRequestTracker.current.isLatest(requestId)) return
        setDetail(result)
        form.setFieldsValue({ trangThai: '', noiDung: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || !detailRequestTracker.current.isLatest(requestId)) return
        setDetailError(error)
        if (error?.status === 404) {
          message.warning('Yêu cầu hỗ trợ không còn tồn tại. Danh sách đang được làm mới.')
          setReloadVersion((version) => version + 1)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && detailRequestTracker.current.isLatest(requestId)) {
          setDetailLoading(false)
        }
      })

    return () => controller.abort()
  }, [detailReloadVersion, form, message, selectedId])

  const reloadList = () => {
    setLoading(true)
    setLoadError(null)
    setReloadVersion((version) => version + 1)
  }

  const reloadDetail = () => {
    if (!selectedId) return
    setDetailLoading(true)
    setDetailError(null)
    setDetailReloadVersion((version) => version + 1)
  }

  const openDetail = (request) => {
    detailRequestTracker.current.invalidate()
    setDetail(null)
    setDetailError(null)
    setDetailLoading(true)
    setAiCategory(null)
    form.resetFields()
    setSelectedId(request.YCHT_MA)
  }

  const closeDetail = () => {
    detailRequestTracker.current.invalidate()
    setSelectedId('')
    setDetail(null)
    setDetailError(null)
    setDetailLoading(false)
    setDownloadingIds([])
    setAiCategory(null)
    form.resetFields()
  }

  const applyBackendFieldErrors = (error) => {
    const fields = (error?.details || [])
      .filter((entry) => ['trangThai', 'noiDung'].includes(entry.field))
      .map((entry) => ({ name: entry.field, errors: [entry.message] }))
    if (fields.length) form.setFields(fields)
  }

  const performUpdate = async (values) => {
    if (!detail || !mutationLock.current.acquire()) return
    const supportRequestId = detail.YCHT_MA
    setUpdating(true)
    try {
      const result = await updateAdminSupportRequest(api, supportRequestId, {
        ...values,
        version: detail.YCHT_PHIEN_BAN,
      })
      setDetail((current) => current && current.YCHT_MA === supportRequestId
        ? {
          ...current,
          ...result.supportRequest,
          history: [...current.history, result.historyEntry],
        }
        : current)
      form.resetFields()
      message.success('Đã lưu thao tác xử lý yêu cầu hỗ trợ.')
      reloadList()

      try {
        const refreshedDetail = await fetchAdminSupportDetail(api, supportRequestId)
        if (selectedId === supportRequestId) setDetail(refreshedDetail)
      } catch (refreshError) {
        if (refreshError?.status === 404) {
          setDetail(null)
          setDetailError(refreshError)
          message.warning('Yêu cầu hỗ trợ không còn tồn tại. Danh sách đang được làm mới.')
          reloadList()
        } else {
          message.warning('Đã cập nhật thành công nhưng chưa thể làm mới chi tiết. Vui lòng thử lại.')
        }
      }
    } catch (error) {
      if (error?.status === 401) return
      if (isVersionConflict(error)) {
        message.warning(`${getVersionConflictMessage(error)} Chi tiết và danh sách đang được làm mới.`)
        reloadDetail()
        reloadList()
        return
      }
      if (error?.status === 404) {
        message.error('Yêu cầu hỗ trợ không còn tồn tại.')
        closeDetail()
        reloadList()
        return
      }
      applyBackendFieldErrors(error)
      message.error(error?.message || 'Không thể cập nhật yêu cầu hỗ trợ.')
    } finally {
      mutationLock.current.release()
      setUpdating(false)
    }
  }

  const confirmUpdate = (formValues) => {
    if (!detail) return
    const values = {
      currentStatus: detail.YCHT_TRANG_THAI,
      nextStatus: formValues.trangThai,
      content: formValues.noiDung,
    }
    let payload
    try {
      payload = buildAdminSupportUpdatePayload(values)
    } catch (error) {
      form.setFields([{ name: error.field || 'noiDung', errors: [error.message] }])
      return
    }

    const statusDescription = payload.trangThai
      ? `${getAdminSupportStatusLabel(detail.YCHT_TRANG_THAI)} → ${getAdminSupportStatusLabel(payload.trangThai)}`
      : 'Giữ nguyên trạng thái hiện tại'
    modal.confirm({
      centered: true,
      title: 'Xác nhận xử lý yêu cầu hỗ trợ',
      content: (
        <div className="admin-support-confirm-copy">
          <p>{statusDescription}</p>
          {payload.noiDung && <blockquote>{payload.noiDung}</blockquote>}
          <span>Thao tác sẽ được lưu vào lịch sử xử lý.</span>
        </div>
      ),
      okText: 'Xác nhận lưu',
      cancelText: 'Hủy',
      okButtonProps: { danger: payload.trangThai === 'TU_CHOI' },
      onOk: () => performUpdate(values),
    })
  }

  const handleDraftReply = async () => {
    if (!detail || draftingReply) return
    setDraftingReply(true)
    try {
      const reply = await draftAdminSupportReply(api, {
        tieuDe: detail.YCHT_TIEU_DE,
        noiDung: detail.YCHT_NOI_DUNG,
      })
      form.setFieldValue('noiDung', reply.slice(0, MAX_ADMIN_SUPPORT_CONTENT_LENGTH))
      message.success('Đã tạo gợi ý phản hồi bằng AI.')
    } catch (error) {
      if (error?.status !== 401) {
        message.error(error?.message || 'Không thể tạo gợi ý phản hồi bằng AI.')
      }
    } finally {
      setDraftingReply(false)
    }
  }

  const handleClassify = async () => {
    if (!detail || classifying) return
    setClassifying(true)
    try {
      const result = await classifyAdminSupportRequest(api, {
        tieuDe: detail.YCHT_TIEU_DE,
        noiDung: detail.YCHT_NOI_DUNG,
      })
      setAiCategory(result)
      message.success(`AI phân loại yêu cầu vào nhóm ${result.label}.`)
    } catch (error) {
      if (error?.status !== 401) {
        message.error(error?.message || 'Không thể phân loại yêu cầu bằng AI.')
      }
    } finally {
      setClassifying(false)
    }
  }

  const handleDownload = async (attachment) => {
    const attachmentId = String(attachment.TEP_MA || '')
    if (!attachmentId || downloadingIds.includes(attachmentId)) return
    setDownloadingIds((current) => [...current, attachmentId])
    try {
      await downloadAdminSupportAttachment(api, attachment)
      message.success(`Đã bắt đầu tải ${attachment.TEP_TEN}.`)
    } catch (error) {
      const feedback = await getAdminSupportDownloadError(error)
      if (feedback.status !== 401) {
        message.error(feedback.message || 'Không thể tải tệp đính kèm.')
      }
      if (feedback.status === 404) reloadDetail()
    } finally {
      setDownloadingIds((current) => current.filter((id) => id !== attachmentId))
    }
  }

  const detailItems = detail ? [
    { key: 'id', label: 'Mã yêu cầu', children: detail.YCHT_MA },
    { key: 'status', label: 'Trạng thái', children: renderStatusTag(detail.YCHT_TRANG_THAI) },
    { key: 'created', label: 'Ngày gửi', children: formatAdminSupportDate(detail.YCHT_NGAY_TAO) },
    { key: 'updated', label: 'Ngày cập nhật', children: formatAdminSupportDate(detail.YCHT_NGAY_CAP_NHAT) },
  ] : []

  const senderItems = detail ? [
    { key: 'name', label: 'Họ tên', children: detail.sender.ND_HO_TEN || 'Chưa cập nhật' },
    { key: 'email', label: 'Email', children: detail.sender.ND_EMAIL || 'Chưa cập nhật' },
    { key: 'id', label: 'Mã người dùng', children: detail.sender.ND_MA || 'Chưa cập nhật' },
  ] : []

  const timelineItems = useMemo(() => (detail?.history || []).map((entry) => ({
    color: entry.LSHT_LOAI_THAO_TAC === 'CAP_NHAT_TRANG_THAI' ? 'blue' : 'green',
    children: (
      <div className="admin-support-history-entry">
        <div className="admin-support-history-heading">
          <strong>{getAdminSupportActionLabel(entry.LSHT_LOAI_THAO_TAC)}</strong>
          <time>{formatAdminSupportDate(entry.LSHT_NGAY_TAO)}</time>
        </div>
        {entry.LSHT_TRANG_THAI_MOI && (
          <div className="admin-support-history-transition">
            {renderStatusTag(entry.LSHT_TRANG_THAI_CU)}
            <span aria-hidden="true">→</span>
            {renderStatusTag(entry.LSHT_TRANG_THAI_MOI)}
          </div>
        )}
        {entry.LSHT_NOI_DUNG && <Paragraph>{entry.LSHT_NOI_DUNG}</Paragraph>}
        <span className="admin-support-history-admin">
          {entry.admin.ND_HO_TEN || entry.admin.ND_EMAIL || 'Quản trị viên'}
        </span>
      </div>
    ),
  })), [detail?.history])

  const columns = [
    {
      title: 'Tiêu đề yêu cầu',
      dataIndex: 'YCHT_TIEU_DE',
      key: 'title',
      width: 300,
      render: (title) => (
        <Tooltip title={title} placement="topLeft">
          <span className="admin-support-request-title">{title}</span>
        </Tooltip>
      ),
    },
    {
      title: 'Người gửi',
      dataIndex: 'sender',
      key: 'sender',
      width: 255,
      render: (sender) => (
        <div className="admin-support-sender-cell">
          <Avatar size={38}>{getInitials(sender.ND_HO_TEN)}</Avatar>
          <div>
            <Tooltip title={sender.ND_HO_TEN || 'Chưa cập nhật'}>
              <strong>{sender.ND_HO_TEN || 'Chưa cập nhật'}</strong>
            </Tooltip>
            <Tooltip title={sender.ND_EMAIL}>
              <span><MailOutlined /> {sender.ND_EMAIL}</span>
            </Tooltip>
          </div>
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'YCHT_TRANG_THAI',
      key: 'status',
      width: 150,
      render: renderStatusTag,
    },
    {
      title: 'Ngày gửi',
      dataIndex: 'YCHT_NGAY_TAO',
      key: 'createdAt',
      width: 175,
      render: (value) => <span className="admin-support-date"><CalendarOutlined /> {formatAdminSupportDate(value)}</span>,
    },
    {
      title: 'Cập nhật',
      dataIndex: 'YCHT_NGAY_CAP_NHAT',
      key: 'updatedAt',
      width: 175,
      render: (value) => <span className="admin-support-date"><ClockCircleOutlined /> {formatAdminSupportDate(value)}</span>,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      fixed: 'right',
      width: 130,
      render: (_, request) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => openDetail(request)}>
          Chi tiết
        </Button>
      ),
    },
  ]

  return (
    <section className="admin-support-page" aria-labelledby="admin-support-title">
      <div className="admin-support-page-heading">
        <div className="admin-support-heading-icon" aria-hidden="true"><MessageOutlined /></div>
        <div>
          <h1 id="admin-support-title">Quản lý yêu cầu hỗ trợ</h1>
          <p>Theo dõi, phản hồi và xử lý các yêu cầu hỗ trợ từ người dùng.</p>
        </div>
      </div>

      <Card className="admin-support-surface admin-support-filter-card">
        <div className="admin-support-filters">
          <div className="admin-support-field admin-support-search-field">
            <label htmlFor="admin-support-search"><SearchOutlined /> Tìm kiếm</label>
            <Input.Search
              id="admin-support-search"
              aria-label="Tìm kiếm yêu cầu hỗ trợ"
              allowClear
              size="large"
              value={searchInput}
              maxLength={MAX_ADMIN_SUPPORT_SEARCH_LENGTH}
              placeholder="Tiêu đề, họ tên hoặc email người gửi..."
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <div className="admin-support-field admin-support-status-field">
            <label htmlFor="admin-support-status"><FilterOutlined /> Trạng thái</label>
            <Select
              id="admin-support-status"
              aria-label="Lọc theo trạng thái yêu cầu hỗ trợ"
              size="large"
              value={query.status}
              options={statusOptions}
              onChange={(status) => {
                if (status === query.status && query.page === 1) return
                setLoading(true)
                setLoadError(null)
                dispatchQuery({ type: 'status', value: status })
              }}
            />
          </div>
        </div>
      </Card>

      <Card className="admin-support-surface admin-support-list-card">
        <div className="admin-support-list-heading">
          <div className="admin-support-list-title">
            <span className="admin-support-list-icon"><UnorderedListOutlined /></span>
            <div>
              <h2>Danh sách yêu cầu</h2>
              <p>Kết quả theo điều kiện tìm kiếm và bộ lọc hiện tại</p>
            </div>
          </div>
          {hasLoaded && !loading && !loadError && (
            <span className="admin-support-result-count" aria-live="polite">
              {pagination.total} yêu cầu
            </span>
          )}
        </div>

        {loadError && (
          <div className="admin-support-list-error">
            <ErrorState
              title="Không thể tải danh sách yêu cầu hỗ trợ"
              description={loadError.message}
              onRetry={reloadList}
            />
          </div>
        )}

        {!hasLoaded && loadError ? null : !hasLoaded && loading ? (
          <div className="admin-support-loading"><LoadingState label="Đang tải yêu cầu hỗ trợ..." /></div>
        ) : (
          <Table
            className="admin-support-table"
            rowKey="YCHT_MA"
            columns={columns}
            dataSource={supportRequests}
            loading={loading}
            scroll={{ x: 1185 }}
            locale={{ emptyText: <EmptyState description="Không tìm thấy yêu cầu hỗ trợ phù hợp." /> }}
            pagination={{
              current: pagination.page,
              pageSize: pagination.pageSize,
              total: pagination.total,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: (total) => `Tổng ${total} yêu cầu`,
              showLessItems: true,
              responsive: true,
              locale: { items_per_page: 'dòng / trang' },
            }}
            onChange={(nextPagination) => {
              if (
                nextPagination.current === query.page
                && nextPagination.pageSize === query.pageSize
              ) return
              setLoading(true)
              setLoadError(null)
              dispatchQuery({
                type: 'pagination',
                page: nextPagination.current,
                pageSize: nextPagination.pageSize,
              })
            }}
          />
        )}
      </Card>

      <Drawer
        className="admin-support-drawer"
        title={detail ? (
          <div className="admin-support-drawer-title">
            <span>Chi tiết yêu cầu hỗ trợ</span>
            <Text type="secondary" ellipsis={{ tooltip: detail.YCHT_TIEU_DE }}>
              {detail.YCHT_TIEU_DE}
            </Text>
          </div>
        ) : 'Chi tiết yêu cầu hỗ trợ'}
        placement="right"
        size="min(820px, 100vw)"
        open={Boolean(selectedId)}
        onClose={closeDetail}
      >
        {detailLoading && !detail && <LoadingState label="Đang tải chi tiết yêu cầu..." />}
        {detailError && !detail && (
          <ErrorState
            title={detailError.status === 404 ? 'Yêu cầu không còn tồn tại' : 'Không thể tải chi tiết yêu cầu'}
            description={detailError.message}
            onRetry={detailError.status === 404 ? undefined : reloadDetail}
          />
        )}
        {detail && (
          <div className="admin-support-drawer-content">
            <section className="admin-support-detail-section">
              <h2>Thông tin yêu cầu</h2>
              <Descriptions bordered column={1} size="small" items={detailItems} />
              <div className="admin-support-request-content">
                <span>Nội dung yêu cầu</span>
                <Paragraph>{detail.YCHT_NOI_DUNG || 'Không có nội dung.'}</Paragraph>
              </div>
            </section>

            <section className="admin-support-detail-section">
              <h2><UserOutlined /> Người gửi</h2>
              <Descriptions bordered column={1} size="small" items={senderItems} />
            </section>

            <section className="admin-support-detail-section">
              <h2>Tệp đính kèm <Tag>{detail.attachments.length}</Tag></h2>
              {detail.attachments.length ? (
                <List
                  className="admin-support-attachment-list"
                  dataSource={detail.attachments}
                  renderItem={(attachment) => (
                    <List.Item
                      actions={[
                        <Button
                          key="download"
                          type="link"
                          icon={<DownloadOutlined />}
                          loading={downloadingIds.includes(String(attachment.TEP_MA))}
                          onClick={() => handleDownload(attachment)}
                        >
                          Tải xuống
                        </Button>,
                      ]}
                    >
                      <List.Item.Meta
                        avatar={<span className="admin-support-file-icon">{getFileIcon(attachment.TEP_LOAI_MIME, attachment.TEP_TEN)}</span>}
                        title={<Tooltip title={attachment.TEP_TEN}>{attachment.TEP_TEN}</Tooltip>}
                        description={`${attachment.TEP_LOAI_MIME || 'Không rõ định dạng'} · ${formatAdminSupportFileSize(attachment.TEP_DUNG_LUONG)} · ${formatAdminSupportDate(attachment.TEP_NGAY_TAI_LEN)}`}
                      />
                    </List.Item>
                  )}
                />
              ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có tệp đính kèm" />}
            </section>

            <section className="admin-support-detail-section admin-support-history-section">
              <h2><HistoryOutlined /> Lịch sử xử lý</h2>
              {timelineItems.length
                ? <Timeline items={timelineItems} />
                : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lịch sử xử lý" />}
            </section>

            <Divider />

            <section className="admin-support-action-section">
              <div className="admin-support-action-heading">
                <div>
                  <h2>Xử lý yêu cầu</h2>
                  <p>Thay đổi trạng thái và/hoặc lưu nội dung phản hồi, ghi chú xử lý.</p>
                </div>
                <Space wrap>
                  <Button
                    icon={<TagsOutlined />}
                    loading={classifying}
                    disabled={updating || draftingReply}
                    onClick={handleClassify}
                  >
                    Phân loại AI
                  </Button>
                  <Button
                    icon={<RobotOutlined />}
                    loading={draftingReply}
                    disabled={updating || classifying}
                    onClick={handleDraftReply}
                  >
                    Gợi ý phản hồi AI
                  </Button>
                  <Button
                    icon={<ReloadOutlined />}
                    disabled={updating || draftingReply || classifying}
                    onClick={reloadDetail}
                  >
                    Làm mới
                  </Button>
                  {aiCategory && (
                    <Tag color="geekblue" className="admin-support-ai-category">
                      AI: {aiCategory.label}
                    </Tag>
                  )}
                </Space>
              </div>
              <Form
                form={form}
                layout="vertical"
                disabled={updating}
                onFinish={confirmUpdate}
              >
                <Form.Item
                  label="Trạng thái mới"
                  name="trangThai"
                  extra={getAllowedSupportTransitions(detail.YCHT_TRANG_THAI).length === 0
                    ? 'Yêu cầu đã kết thúc. Chỉ có thể thêm phản hồi, không thể đổi trạng thái.'
                    : `Chỉ chuyển được sang: ${getAllowedSupportTransitions(detail.YCHT_TRANG_THAI).map(getAdminSupportStatusLabel).join(', ')}.`}
                >
                  <Select
                    allowClear
                    placeholder="Không đổi trạng thái"
                    options={ADMIN_SUPPORT_STATUSES.map((status) => ({
                      value: status,
                      label: getAdminSupportStatusLabel(status),
                      disabled: status === detail.YCHT_TRANG_THAI
                        || !getAllowedSupportTransitions(detail.YCHT_TRANG_THAI).includes(status),
                    }))}
                  />
                </Form.Item>
                <Form.Item
                  label="Nội dung phản hồi / ghi chú"
                  name="noiDung"
                  dependencies={['trangThai']}
                  rules={[
                    {
                      validator: (_, value) => {
                        const status = form.getFieldValue('trangThai')
                        if (status === 'TU_CHOI' && !String(value || '').trim()) {
                          return Promise.reject(new Error('Vui lòng nhập lý do từ chối.'))
                        }
                        return Promise.resolve()
                      },
                    },
                  ]}
                  extra="Nội dung được lưu trong lịch sử xử lý; tối đa 1000 ký tự."
                >
                  <TextArea
                    rows={5}
                    showCount
                    maxLength={MAX_ADMIN_SUPPORT_CONTENT_LENGTH}
                    placeholder="Nhập nội dung phản hồi hoặc ghi chú xử lý..."
                  />
                </Form.Item>
                <Space wrap className="admin-support-action-buttons">
                  <Button
                    type="primary"
                    htmlType="submit"
                    icon={<SendOutlined />}
                    loading={updating}
                  >
                    Xác nhận thao tác
                  </Button>
                  <Button disabled={updating} onClick={() => form.resetFields()}>
                    Xóa nội dung nhập
                  </Button>
                </Space>
              </Form>
            </section>
          </div>
        )}
      </Drawer>
    </section>
  )
}
