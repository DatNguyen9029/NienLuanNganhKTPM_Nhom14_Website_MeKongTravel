import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  App as AntdApp,
  Badge,
  Button,
  Empty,
  List,
  Popconfirm,
  Popover,
  Spin,
  Tag,
  Typography,
} from 'antd'
import { BellOutlined, CheckOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import { formatVietnamDate } from '../lib/date-time'
import { useAuth } from '../auth/useAuth'
import './NotificationBell.css'

const PAGE_SIZE = 8
const REFRESH_INTERVAL_MS = 30_000

const typeLabels = {
  SUPPORT: 'Hỗ trợ',
  DESTINATION: 'Địa điểm',
  ITINERARY: 'Lịch trình',
}

const formatCreatedAt = (value) => {
  return formatVietnamDate(value, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }) || String(value || '')
}

const getSafeInternalUrl = (url) => (
  typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')
    ? url
    : '/'
)

const mergeNotifications = (current, incoming) => {
  const byId = new Map(current.map((item) => [item.id, item]))
  incoming.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item }))
  return [...byId.values()].sort((left, right) => (
    new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  ))
}

export default function NotificationBell() {
  const { message } = AntdApp.useApp()
  const { user } = useAuth()
  const userId = user?.ND_MA
  const navigate = useNavigate()
  const pageRef = useRef(1)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState(false)

  const requestPage = useCallback(async (nextPage, { append = false, refresh = false } = {}) => {
    if (!userId) return

    try {
      const response = await api.get('/notifications', {
        params: { page: nextPage, pageSize: PAGE_SIZE },
      })
      const result = response.data
      setNotifications((current) => (
        append || refresh
          ? mergeNotifications(current, result.notifications)
          : result.notifications
      ))
      setUnreadCount(result.unreadCount)
      setLoadError('')
      if (!refresh) {
        pageRef.current = nextPage
        setPage(nextPage)
      }
      setHasMore((refresh ? pageRef.current : nextPage) < result.pagination.totalPages)
      if (append) setLoadingMore(false)
      else setLoading(false)
    } catch (error) {
      setLoadError(error?.message || 'Không thể tải thông báo.')
      if (append) setLoadingMore(false)
      else setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    if (!userId) return undefined

    Promise.resolve().then(() => requestPage(1))
    // Không gọi API khi tab đang ẩn; khi người dùng quay lại thì làm mới ngay.
    const refresh = () => {
      if (document.visibilityState === 'visible') requestPage(1, { refresh: true })
    }
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [requestPage, userId])

  const markAsReadAndOpen = async (item) => {
    setOpen(false)
    if (!item.isRead) {
      try {
        await api.patch(`/notifications/${item.id}/read`)
        setNotifications((current) => current.map((notification) => (
          notification.id === item.id ? { ...notification, isRead: true } : notification
        )))
        setUnreadCount((count) => Math.max(0, count - 1))
      } catch (error) {
        message.error(error?.message || 'Không thể đánh dấu thông báo đã đọc.')
      }
    }
    navigate(getSafeInternalUrl(item.url))
  }

  const markAllAsRead = async () => {
    if (unreadCount === 0 || markingAll) return
    setMarkingAll(true)
    try {
      await api.patch('/notifications/read-all')
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })))
      setUnreadCount(0)
    } catch (error) {
      message.error(error?.message || 'Không thể đánh dấu tất cả thông báo đã đọc.')
    } finally {
      setMarkingAll(false)
    }
  }

  const deleteNotification = async (item) => {
    setDeletingId(item.id)
    try {
      await api.delete(`/notifications/${item.id}`)
      setNotifications((current) => current.filter(({ id }) => id !== item.id))
      if (!item.isRead) setUnreadCount((count) => Math.max(0, count - 1))
      requestPage(page, { append: true })
      message.success('Đã xóa thông báo.')
    } catch (error) {
      message.error(error?.message || 'Không thể xóa thông báo.')
    } finally {
      setDeletingId('')
    }
  }

  const reloadNotifications = () => {
    setLoading(true)
    requestPage(1)
  }

  const loadMoreNotifications = () => {
    setLoadingMore(true)
    requestPage(page + 1, { append: true })
  }

  if (!userId) return null

  const content = (
    <div className="notification-content">
      <div className="notification-heading">
        <Typography.Text strong>Thông báo</Typography.Text>
        <Button
          type="text"
          size="small"
          icon={<ReloadOutlined />}
          loading={loading}
          aria-label="Tải lại thông báo"
          onClick={reloadNotifications}
        />
      </div>
      {loadError && (
        <Alert
          className="notification-error"
          type="error"
          showIcon
          message={loadError}
          action={<Button size="small" onClick={reloadNotifications}>Thử lại</Button>}
        />
      )}
      {loading && notifications.length === 0 ? (
        <div className="notification-loading"><Spin /></div>
      ) : notifications.length === 0 ? (
        <Empty
          className="notification-empty"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Bạn chưa có thông báo nào"
        />
      ) : (
        <List
          className="notification-list"
          dataSource={notifications}
          renderItem={(item) => (
            <List.Item className={`notification-row${item.isRead ? '' : ' is-unread'}`}>
              <button
                type="button"
                className="notification-item"
                onClick={() => markAsReadAndOpen(item)}
              >
                <span className="notification-item-heading">
                  <span className="notification-title">{item.title}</span>
                  {!item.isRead && <span className="notification-unread-dot" aria-label="Chưa đọc" />}
                </span>
                <Typography.Text className="notification-message" type="secondary">
                  {item.message}
                </Typography.Text>
                <span className="notification-item-meta">
                  <Tag>{typeLabels[item.type] || 'Thông báo'}</Tag>
                  <time>{formatCreatedAt(item.createdAt)}</time>
                </span>
              </button>
              <Popconfirm
                title="Xóa thông báo này?"
                description="Thông báo sẽ được xóa khỏi tài khoản của bạn."
                okText="Xóa"
                cancelText="Hủy"
                okButtonProps={{ danger: true }}
                onConfirm={() => deleteNotification(item)}
              >
                <Button
                  className="notification-delete"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  loading={deletingId === item.id}
                  aria-label={`Xóa thông báo: ${item.title}`}
                />
              </Popconfirm>
            </List.Item>
          )}
        />
      )}
      {hasMore && (
        <Button
          className="notification-load-more"
          type="link"
          loading={loadingMore}
          onClick={loadMoreNotifications}
        >
          Tải thêm thông báo
        </Button>
      )}
      <Button
        className="notification-mark-all"
        type="text"
        icon={<CheckOutlined />}
        disabled={unreadCount === 0}
        loading={markingAll}
        onClick={markAllAsRead}
      >
        Đánh dấu tất cả đã đọc
      </Button>
    </div>
  )

  return (
    <Popover
      placement="bottomRight"
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      content={content}
      styles={{ body: { padding: 0 } }}
    >
      <Badge count={unreadCount} overflowCount={99} size="small">
        <Button
          className="notification-bell"
          shape="circle"
          icon={<BellOutlined />}
          aria-label={`Thông báo, ${unreadCount} chưa đọc`}
        />
      </Badge>
    </Popover>
  )
}
