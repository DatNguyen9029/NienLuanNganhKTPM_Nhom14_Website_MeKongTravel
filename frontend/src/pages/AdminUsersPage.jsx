import { useEffect, useReducer, useRef, useState } from 'react'
import {
  App as AntdApp,
  Avatar,
  Button,
  Card,
  Descriptions,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
} from 'antd'
import {
  CalendarOutlined,
  EyeOutlined,
  FilterOutlined,
  LockOutlined,
  MailOutlined,
  SearchOutlined,
  TeamOutlined,
  UnlockOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/useAuth'
import { EmptyState, ErrorState, LoadingState } from '../components/AsyncState'
import api from '../lib/api'
import {
  ADMIN_USERS_SEARCH_DEBOUNCE_MS,
  adminUsersQueryReducer,
  createLatestRequestTracker,
  createMutationLock,
  fetchAdminUsers,
  formatAdminUserDate,
  getAdminUserMutationErrorFeedback,
  getAdminUserRoleLabel,
  getAdminUserStatusLabel,
  getLastAvailablePage,
  initialAdminUsersQuery,
  isCurrentAdmin,
  normalizeUserId,
  updateAdminUserStatus,
} from './admin-users-utils'
import './AdminUsersPage.css'

const emptyPagination = {
  page: 1,
  pageSize: initialAdminUsersQuery.pageSize,
  total: 0,
  totalPages: 0,
}

const statusOptions = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'HOAT_DONG', label: 'Hoạt động' },
  { value: 'DA_KHOA', label: 'Đã khóa' },
]

const getUserInitials = (name) => {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  return words.slice(-2).map((word) => word[0]).join('').toUpperCase()
}

const renderRoleTag = (role) => (
  <Tag className={`admin-users-tag admin-users-role-${String(role || '').toLowerCase()}`}>
    {getAdminUserRoleLabel(role)}
  </Tag>
)

const renderStatusTag = (status) => (
  <Tag className={`admin-users-tag admin-users-status-${String(status || '').toLowerCase()}`}>
    <span className="admin-users-status-dot" aria-hidden="true" />
    {getAdminUserStatusLabel(status)}
  </Tag>
)

export default function AdminUsersPage() {
  const { user: currentAdmin } = useAuth()
  const { message, modal } = AntdApp.useApp()
  const [query, dispatchQuery] = useReducer(adminUsersQueryReducer, initialAdminUsersQuery)
  const [searchInput, setSearchInput] = useState('')
  const [users, setUsers] = useState([])
  const [pagination, setPagination] = useState(emptyPagination)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [reloadVersion, setReloadVersion] = useState(0)
  const [selectedUser, setSelectedUser] = useState(null)
  const [updatingUserId, setUpdatingUserId] = useState('')
  const requestTracker = useRef(createLatestRequestTracker())
  const mutationLock = useRef(createMutationLock())

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const nextSearch = searchInput.trim().slice(0, 254)
      if (nextSearch === query.search) return
      setLoading(true)
      setLoadError(null)
      dispatchQuery({ type: 'search', value: nextSearch })
    }, ADMIN_USERS_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timeoutId)
  }, [query.search, searchInput])

  useEffect(() => {
    const controller = new AbortController()
    const requestId = requestTracker.current.next()
    let isRedirectingToValidPage = false

    fetchAdminUsers(api, query, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted || !requestTracker.current.isLatest(requestId)) return

        const lastPage = getLastAvailablePage(
          result.pagination.total,
          result.pagination.pageSize,
        )
        if (query.page > lastPage) {
          isRedirectingToValidPage = true
          setLoading(true)
          setLoadError(null)
          dispatchQuery({ type: 'ensure-page', page: lastPage })
          return
        }

        setUsers(result.users)
        setPagination(result.pagination)
        setHasLoaded(true)
      })
      .catch((error) => {
        if (controller.signal.aborted || !requestTracker.current.isLatest(requestId)) return
        setLoadError(error)
      })
      .finally(() => {
        if (
          !isRedirectingToValidPage
          && !controller.signal.aborted
          && requestTracker.current.isLatest(requestId)
        ) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [query, reloadVersion])

  const reloadUsers = () => {
    setLoading(true)
    setLoadError(null)
    setReloadVersion((version) => version + 1)
  }

  const handleStatusUpdate = async (targetUser, nextStatus) => {
    const userId = normalizeUserId(targetUser.ND_MA)
    if (!mutationLock.current.acquire(userId)) return

    setUpdatingUserId(userId)
    try {
      const updatedUser = await updateAdminUserStatus(api, userId, nextStatus, {
        version: targetUser.ND_PHIEN_BAN,
      })
      if (normalizeUserId(selectedUser?.ND_MA) === userId) setSelectedUser(updatedUser)
      message.success(nextStatus === 'DA_KHOA'
        ? `Đã khóa tài khoản ${targetUser.ND_EMAIL}.`
        : `Đã mở khóa tài khoản ${targetUser.ND_EMAIL}.`)
      reloadUsers()
    } catch (error) {
      const feedback = getAdminUserMutationErrorFeedback(error)
      if (feedback.message) message.error(feedback.message)
      if (feedback.shouldReload) {
        if (normalizeUserId(selectedUser?.ND_MA) === userId) setSelectedUser(null)
        reloadUsers()
      }
    } finally {
      mutationLock.current.release(userId)
      setUpdatingUserId('')
    }
  }

  const confirmStatusUpdate = (targetUser, nextStatus) => {
    const shouldLock = nextStatus === 'DA_KHOA'
    modal.confirm({
      centered: true,
      icon: shouldLock ? <LockOutlined /> : <UnlockOutlined />,
      title: shouldLock ? 'Xác nhận khóa tài khoản' : 'Xác nhận mở khóa tài khoản',
      content: (
        <div className="admin-users-confirm-copy">
          <p>
            {shouldLock
              ? 'Tài khoản này sẽ không thể đăng nhập cho đến khi được mở khóa.'
              : 'Tài khoản này sẽ có thể đăng nhập và sử dụng hệ thống trở lại.'}
          </p>
          <strong>{targetUser.ND_HO_TEN || 'Chưa cập nhật'}</strong>
          <span>{targetUser.ND_EMAIL}</span>
        </div>
      ),
      okText: shouldLock ? 'Xác nhận khóa' : 'Xác nhận mở khóa',
      cancelText: 'Hủy',
      okButtonProps: { danger: shouldLock },
      onOk: () => handleStatusUpdate(targetUser, nextStatus),
    })
  }

  const columns = [
    {
      title: 'Họ tên',
      dataIndex: 'ND_HO_TEN',
      key: 'name',
      width: 220,
      render: (value) => {
        const displayName = value || 'Chưa cập nhật'
        return (
          <div className="admin-users-name-cell">
            <Avatar className="admin-users-avatar" size={38}>
              {getUserInitials(value)}
            </Avatar>
            <Tooltip title={displayName} placement="topLeft">
              <span className="admin-users-primary-text">{displayName}</span>
            </Tooltip>
          </div>
        )
      },
    },
    {
      title: 'Email',
      dataIndex: 'ND_EMAIL',
      key: 'email',
      width: 260,
      render: (email) => (
        <Tooltip title={email} placement="topLeft">
          <span className="admin-users-email-cell">
            <MailOutlined aria-hidden="true" />
            <span>{email}</span>
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Vai trò',
      dataIndex: 'ND_VAI_TRO',
      key: 'role',
      width: 150,
      render: renderRoleTag,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'ND_TRANG_THAI',
      key: 'status',
      width: 140,
      render: renderStatusTag,
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'ND_NGAY_TAO',
      key: 'createdAt',
      width: 175,
      render: (date) => (
        <span className="admin-users-date-cell">
          <CalendarOutlined aria-hidden="true" />
          {formatAdminUserDate(date)}
        </span>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      fixed: 'right',
      width: 225,
      render: (_, targetUser) => {
        const targetId = normalizeUserId(targetUser.ND_MA)
        const shouldLock = targetUser.ND_TRANG_THAI === 'HOAT_DONG'
        const isSelfLock = shouldLock && isCurrentAdmin(currentAdmin?.ND_MA, targetUser.ND_MA)
        const isUpdating = updatingUserId === targetId
        const actionButton = (
          <Button
            size="small"
            danger={shouldLock}
            disabled={isSelfLock || Boolean(updatingUserId)}
            loading={isUpdating}
            icon={shouldLock ? <LockOutlined /> : <UnlockOutlined />}
            onClick={() => confirmStatusUpdate(
              targetUser,
              shouldLock ? 'DA_KHOA' : 'HOAT_DONG',
            )}
          >
            {shouldLock ? 'Khóa' : 'Mở khóa'}
          </Button>
        )

        return (
          <Space className="admin-users-actions" size={8}>
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setSelectedUser(targetUser)}
            >
              Chi tiết
            </Button>
            {isSelfLock ? (
              <Tooltip
                title="Không thể tự khóa tài khoản đang đăng nhập."
                trigger={['hover', 'focus', 'click']}
              >
                <span
                  className="admin-users-disabled-action"
                  tabIndex={0}
                  role="note"
                  aria-label="Không thể tự khóa tài khoản đang đăng nhập."
                >
                  {actionButton}
                </span>
              </Tooltip>
            ) : actionButton}
          </Space>
        )
      },
    },
  ]

  const detailItems = selectedUser ? [
    { key: 'id', label: 'Mã người dùng', children: selectedUser.ND_MA },
    { key: 'name', label: 'Họ tên', children: selectedUser.ND_HO_TEN || 'Chưa cập nhật' },
    { key: 'email', label: 'Email', children: selectedUser.ND_EMAIL },
    { key: 'role', label: 'Vai trò', children: renderRoleTag(selectedUser.ND_VAI_TRO) },
    { key: 'status', label: 'Trạng thái', children: renderStatusTag(selectedUser.ND_TRANG_THAI) },
    { key: 'createdAt', label: 'Ngày tạo', children: formatAdminUserDate(selectedUser.ND_NGAY_TAO) },
    { key: 'updatedAt', label: 'Ngày cập nhật', children: formatAdminUserDate(selectedUser.ND_NGAY_CAP_NHAT) },
  ] : []

  return (
    <section className="admin-users-page" aria-labelledby="admin-users-title">
      <div className="admin-users-page-heading">
        <div className="admin-users-heading-icon" aria-hidden="true">
          <TeamOutlined />
        </div>
        <div>
          <h1 id="admin-users-title">Quản lý người dùng</h1>
          <p>Tra cứu tài khoản, xem thông tin và quản lý trạng thái hoạt động của người dùng.</p>
        </div>
      </div>

      <Card className="admin-users-surface admin-users-filter-card">
        <div className="admin-users-filters">
          <div className="admin-users-field admin-users-search-field">
            <label htmlFor="admin-users-search">
              <SearchOutlined aria-hidden="true" />
              Tìm kiếm
            </label>
            <Input.Search
              id="admin-users-search"
              allowClear
              size="large"
              value={searchInput}
              maxLength={254}
              placeholder="Tìm theo họ tên hoặc email..."
              aria-label="Tìm người dùng theo họ tên hoặc email"
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <div className="admin-users-field admin-users-status-field">
            <label htmlFor="admin-users-status-filter">
              <FilterOutlined aria-hidden="true" />
              Trạng thái
            </label>
            <Select
              id="admin-users-status-filter"
              size="large"
              value={query.status}
              options={statusOptions}
              aria-label="Lọc trạng thái tài khoản"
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

      <Card className="admin-users-surface admin-users-list-card">
        <div className="admin-users-list-heading">
          <div className="admin-users-list-title">
            <span className="admin-users-list-icon" aria-hidden="true">
              <UnorderedListOutlined />
            </span>
            <div>
              <h2>Danh sách người dùng</h2>
              <p>Kết quả theo điều kiện tìm kiếm và bộ lọc hiện tại</p>
            </div>
          </div>
          {hasLoaded && !loading && !loadError && (
            <span className="admin-users-result-count" aria-live="polite">
              {pagination.total} người dùng
            </span>
          )}
        </div>

        {loadError && (
          <div className="admin-users-error">
            <ErrorState
              title="Không thể tải danh sách người dùng"
              description={loadError.message}
              onRetry={reloadUsers}
            />
          </div>
        )}

        {!hasLoaded && loading ? (
          <div className="admin-users-loading-state">
            <LoadingState label="Đang tải danh sách người dùng..." />
          </div>
        ) : (
          <Table
            className="admin-users-table"
            rowKey={(record) => normalizeUserId(record.ND_MA)}
            columns={columns}
            dataSource={users}
            loading={loading}
            scroll={{ x: 1170 }}
            locale={{
              emptyText: (
                <EmptyState description="Không tìm thấy người dùng phù hợp." />
              ),
            }}
            pagination={{
              current: pagination.page,
              pageSize: pagination.pageSize,
              total: pagination.total,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: (total) => `Tổng ${total} người dùng`,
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

      <Modal
        className="admin-users-detail-modal"
        title={selectedUser ? (
          <div className="admin-users-modal-title">
            <Avatar className="admin-users-avatar" size={42}>
              {getUserInitials(selectedUser.ND_HO_TEN)}
            </Avatar>
            <div>
              <strong>Chi tiết người dùng</strong>
              <span>{selectedUser.ND_HO_TEN || selectedUser.ND_EMAIL}</span>
            </div>
          </div>
        ) : 'Chi tiết người dùng'}
        open={Boolean(selectedUser)}
        centered
        footer={(
          <Button type="primary" onClick={() => setSelectedUser(null)}>
            Đóng
          </Button>
        )}
        width={640}
        onCancel={() => setSelectedUser(null)}
      >
        <p className="admin-users-modal-section-title">Thông tin tài khoản</p>
        <Descriptions
          className="admin-users-descriptions"
          bordered
          column={1}
          size="small"
          items={detailItems}
        />
      </Modal>
    </section>
  )
}
