import { useEffect, useState } from 'react'
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  List,
  Pagination,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from 'antd'
import { ArrowLeftOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/AsyncState'
import {
  DEFAULT_SUPPORT_HISTORY_PAGE_SIZE,
  fetchUserSupportDetail,
  fetchUserSupportList,
  formatSupportHistoryDate,
  formatSupportHistoryFileSize,
  getSupportHistoryActionLabel,
  getSupportHistoryStatusLabel,
} from './support-history-utils'
import { downloadSupportAttachment } from './support-attachment-utils'
import './SupportRequestPage.css'

const statusColors = {
  CHO_XU_LY: 'blue',
  DANG_XU_LY: 'processing',
  DA_XU_LY: 'success',
  TU_CHOI: 'error',
}

const renderStatus = (status) => (
  <Tag color={statusColors[status] || 'default'}>{getSupportHistoryStatusLabel(status)}</Tag>
)

export default function SupportHistoryPage() {
  const { message } = AntdApp.useApp()
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [reloadVersion, setReloadVersion] = useState(0)
  const [requests, setRequests] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: DEFAULT_SUPPORT_HISTORY_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [detailReloadVersion, setDetailReloadVersion] = useState(0)
  const [downloadingIds, setDownloadingIds] = useState([])

  useEffect(() => {
    const controller = new AbortController()

    fetchUserSupportList(api, { page, pageSize: DEFAULT_SUPPORT_HISTORY_PAGE_SIZE }, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return
        setRequests(result.supportRequests)
        setPagination(result.pagination)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(error)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [page, reloadVersion])

  useEffect(() => {
    if (!selectedId) return undefined
    const controller = new AbortController()

    fetchUserSupportDetail(api, selectedId, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setDetail(result)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDetailError(error)
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })

    return () => controller.abort()
  }, [detailReloadVersion, selectedId])

  const handleDownload = async (attachment) => {
    if (!attachment.TEP_MA || downloadingIds.includes(attachment.TEP_MA)) return
    setDownloadingIds((current) => [...current, attachment.TEP_MA])
    try {
      await downloadSupportAttachment(api, attachment)
      message.success(`Đã tải ${attachment.TEP_TEN}.`)
    } catch (error) {
      message.error(error?.message || 'Không thể tải tệp đính kèm.')
    } finally {
      setDownloadingIds((current) => current.filter((id) => id !== attachment.TEP_MA))
    }
  }

  const closeDetail = () => {
    setSelectedId('')
    setDetail(null)
    setDetailError(null)
  }

  const reloadList = () => {
    setLoading(true)
    setLoadError(null)
    setReloadVersion((version) => version + 1)
  }

  return (
    <div className="support-request-page">
      <div className="page-heading support-page-heading">
        <div className="support-heading-icon"><ReloadOutlined /></div>
        <div>
          <h1>Yêu cầu hỗ trợ của tôi</h1>
          <p>Xem trạng thái xử lý, phản hồi và tệp của các yêu cầu bạn đã gửi.</p>
        </div>
      </div>

      <Card className="page-card support-form-card">
        <Space wrap style={{ marginBottom: 20 }}>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/support')}>
            Gửi yêu cầu mới
          </Button>
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={reloadList}
          >
            Tải lại
          </Button>
        </Space>

        {loadError ? (
          <ErrorState
            title="Không thể tải yêu cầu hỗ trợ"
            description={loadError.message}
            onRetry={reloadList}
          />
        ) : loading ? (
          <LoadingState label="Đang tải yêu cầu hỗ trợ..." block />
        ) : requests.length === 0 ? (
          <EmptyState
            description="Các yêu cầu bạn gửi sẽ xuất hiện tại đây để tiện theo dõi."
          />
        ) : (
          <>
            <List
              itemLayout="horizontal"
              dataSource={requests}
              renderItem={(request) => (
                <List.Item
                  actions={[
                    <Button
                      key="detail"
                      type="link"
                      onClick={() => {
                        setDetail(null)
                        setDetailLoading(true)
                        setDetailError(null)
                        setSelectedId(request.YCHT_MA)
                      }}
                    >
                      Xem chi tiết
                    </Button>,
                  ]}
                >
                  <List.Item.Meta
                    title={(
                      <Space wrap>
                        <Typography.Text strong>{request.YCHT_TIEU_DE}</Typography.Text>
                        {renderStatus(request.YCHT_TRANG_THAI)}
                      </Space>
                    )}
                    description={(
                      <span>
                        Gửi {formatSupportHistoryDate(request.YCHT_NGAY_TAO)}
                        {request.YCHT_NGAY_CAP_NHAT
                          ? ` · Cập nhật ${formatSupportHistoryDate(request.YCHT_NGAY_CAP_NHAT)}`
                          : ''}
                      </span>
                    )}
                  />
                </List.Item>
              )}
            />
            {pagination.totalPages > 1 && (
              <Pagination
                current={pagination.page}
                pageSize={pagination.pageSize}
                total={pagination.total}
                showSizeChanger={false}
                onChange={(nextPage) => {
                  setLoading(true)
                  setLoadError(null)
                  setPage(nextPage)
                }}
                style={{ marginTop: 20, textAlign: 'right' }}
              />
            )}
          </>
        )}
      </Card>

      <Drawer
        title="Chi tiết yêu cầu hỗ trợ"
        placement="right"
        size="large"
        open={Boolean(selectedId)}
        onClose={closeDetail}
        destroyOnClose
      >
        {detailError ? (
          <Alert
            type="error"
            showIcon
            title="Không thể tải chi tiết yêu cầu"
            description={detailError.message}
            action={(
              <Button onClick={() => {
                setDetailLoading(true)
                setDetailError(null)
                setDetailReloadVersion((version) => version + 1)
              }}>
                Thử lại
              </Button>
            )}
          />
        ) : detailLoading || !detail ? (
          <Spin description="Đang tải chi tiết..." />
        ) : (
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Tiêu đề">{detail.YCHT_TIEU_DE}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái">{renderStatus(detail.YCHT_TRANG_THAI)}</Descriptions.Item>
              <Descriptions.Item label="Ngày gửi">{formatSupportHistoryDate(detail.YCHT_NGAY_TAO)}</Descriptions.Item>
              <Descriptions.Item label="Cập nhật gần nhất">{formatSupportHistoryDate(detail.YCHT_NGAY_CAP_NHAT)}</Descriptions.Item>
            </Descriptions>

            <section>
              <Typography.Title level={5}>Nội dung gửi</Typography.Title>
              <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                {detail.YCHT_NOI_DUNG}
              </Typography.Paragraph>
            </section>

            {detail.attachments.length > 0 && (
              <section>
                <Typography.Title level={5}>Tệp đính kèm</Typography.Title>
                <List
                  dataSource={detail.attachments}
                  renderItem={(attachment) => (
                    <List.Item
                      actions={[
                        <Button
                          key="download"
                          icon={<DownloadOutlined />}
                          loading={downloadingIds.includes(attachment.TEP_MA)}
                          onClick={() => handleDownload(attachment)}
                        >
                          Tải xuống
                        </Button>,
                      ]}
                    >
                      <List.Item.Meta
                        title={attachment.TEP_TEN}
                        description={formatSupportHistoryFileSize(attachment.TEP_DUNG_LUONG)}
                      />
                    </List.Item>
                  )}
                />
              </section>
            )}

            <section>
              <Typography.Title level={5}>Diễn biến xử lý</Typography.Title>
              {detail.history.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Đội ngũ hỗ trợ chưa cập nhật phản hồi." />
              ) : (
                <Timeline
                  items={detail.history.map((entry) => ({
                    key: entry.LSHT_MA,
                    children: (
                      <Space direction="vertical" size={4}>
                        <Typography.Text strong>
                          {getSupportHistoryActionLabel(entry.LSHT_LOAI_THAO_TAC)}
                        </Typography.Text>
                        {entry.LSHT_TRANG_THAI_MOI && (
                          <Typography.Text>
                            {entry.LSHT_TRANG_THAI_CU
                              ? `${getSupportHistoryStatusLabel(entry.LSHT_TRANG_THAI_CU)} → `
                              : ''}
                            {getSupportHistoryStatusLabel(entry.LSHT_TRANG_THAI_MOI)}
                          </Typography.Text>
                        )}
                        {entry.LSHT_NOI_DUNG && (
                          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>
                            {entry.LSHT_NOI_DUNG}
                          </Typography.Paragraph>
                        )}
                        <Typography.Text type="secondary">
                          {entry.admin.ND_HO_TEN || 'Đội ngũ hỗ trợ'} · {formatSupportHistoryDate(entry.LSHT_NGAY_TAO)}
                        </Typography.Text>
                      </Space>
                    ),
                  }))}
                />
              )}
            </section>
          </Space>
        )}
      </Drawer>
    </div>
  )
}
