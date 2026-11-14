import { useCallback, useEffect, useState } from 'react'
import {
  App as AntdApp,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Space,
  Tooltip,
} from 'antd'
import {
  CalendarOutlined,
  EnvironmentOutlined,
  MessageOutlined,
  ReloadOutlined,
  TeamOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons'
import { Link } from 'react-router-dom'
import { ErrorState } from '../../components/AsyncState'
import Reveal from '../../components/Reveal'
import api from '../../lib/api'
import {
  fetchAdminStats,
  formatAdminStatsUpdatedAt,
  hasAdminStatsData,
  normalizeAdminStats,
} from './admin-dashboard-utils'
import './AdminDashboardPage.css'

const EMPTY_STATS = normalizeAdminStats(null)

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0)

function StatCard({ icon, title, value, suffix, description, children, delay = 0 }) {
  return (
    <Reveal delay={delay}>
      <Card className="page-card admin-stat-card">
        <div className="admin-stat-head">
          <span className="admin-stat-icon">{icon}</span>
          <span className="admin-stat-title">{title}</span>
        </div>
        <div className="admin-stat-value">
          {value}
          {suffix ? <span className="admin-stat-suffix">{suffix}</span> : null}
        </div>
        {description ? <p className="admin-stat-description">{description}</p> : null}
        {children}
      </Card>
    </Reveal>
  )
}

function DashboardSkeleton() {
  return (
    <div aria-label="Đang tải thống kê quản trị">
      <Row gutter={[16, 16]}>
        {[0, 1, 2, 3].map((item) => (
          <Col key={item} xs={24} sm={12} xl={6}>
            <Card className="page-card">
              <div className="skeleton" style={{ height: 16, width: '45%', marginBottom: 16 }} />
              <div className="skeleton" style={{ height: 36, width: '55%', marginBottom: 12 }} />
              <div className="skeleton" style={{ height: 12, width: '70%' }} />
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  )
}

export default function AdminDashboardPage() {
  const { message } = AntdApp.useApp()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [stats, setStats] = useState(null)

  const loadStats = useCallback(async ({ signal, isRefresh = false } = {}) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const nextStats = await fetchAdminStats(api, { signal })
      setStats(nextStats)
      if (isRefresh) message.success('Đã cập nhật số liệu mới nhất.')
    } catch (requestError) {
      if (requestError?.name === 'CanceledError' || requestError?.code === 'ERR_CANCELED') return
      setError(requestError)
    } finally {
      if (isRefresh) setRefreshing(false)
      else setLoading(false)
    }
  }, [message])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    // Lần tải đầu tiên chờ qua await rồi mới setState, tránh setState đồng bộ
    // trong effect; loading đã khởi tạo true nên skeleton vẫn hiển thị ngay.
    const loadInitialStats = async () => {
      try {
        const nextStats = await fetchAdminStats(api, { signal: controller.signal })
        if (!active) return
        setStats(nextStats)
        setError(null)
      } catch (requestError) {
        if (!active) return
        if (requestError?.name === 'CanceledError' || requestError?.code === 'ERR_CANCELED') return
        setError(requestError)
      } finally {
        if (active) setLoading(false)
      }
    }

    loadInitialStats()
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const data = stats || EMPTY_STATS
  const hasData = hasAdminStatsData(data)

  const usersPercentActive = percent(data.users.active, data.users.total)
  const destinationsPercentActive = percent(data.destinations.active, data.destinations.total)
  const supportResolved = data.supportRequests.resolved + data.supportRequests.rejected
  const supportPercentResolved = percent(supportResolved, data.supportRequests.total)

  return (
    <div className="admin-dashboard">
      <div className="admin-dashboard-header">
        <div>
          <h1>Tổng quan quản trị</h1>
          <p>
            Số liệu thật từ hệ thống
            {stats ? ` · Cập nhật ${formatAdminStatsUpdatedAt(data.generatedAt)}` : ''}
          </p>
        </div>
        <Tooltip title="Tải lại số liệu">
          <Button
            icon={<ReloadOutlined />}
            loading={refreshing}
            disabled={loading}
            onClick={() => loadStats({ isRefresh: true })}
          >
            Làm mới
          </Button>
        </Tooltip>
      </div>

      {error ? (
        <ErrorState
          title="Không thể tải thống kê quản trị"
          description={error.message || 'Vui lòng kiểm tra kết nối và thử lại.'}
          onRetry={() => loadStats()}
        />
      ) : loading ? (
        <DashboardSkeleton />
      ) : !hasData ? (
        <Card className="page-card">
          <Empty description="Hệ thống chưa có dữ liệu để thống kê." />
          <Space wrap className="admin-dashboard-empty-actions">
            <Link to="/admin/destinations">Quản lý địa điểm</Link>
            <Link to="/admin/users">Quản lý người dùng</Link>
          </Space>
        </Card>
      ) : (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                icon={<TeamOutlined />}
                title="Người dùng"
                value={data.users.total}
                description={`${data.users.active} đang hoạt động · ${data.users.locked} đã khóa`}
              >
                <div className="admin-stat-tags">
                  <span>{data.users.admins} quản trị viên</span>
                  <span>+{data.users.newLast30Days} trong 30 ngày</span>
                </div>
              </StatCard>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                icon={<EnvironmentOutlined />}
                title="Địa điểm"
                value={data.destinations.total}
                description={`${data.destinations.active} đang hiển thị · ${data.destinations.suspended} ngừng sử dụng`}
                delay={70}
              >
                <Progress
                  percent={destinationsPercentActive}
                  size="small"
                  strokeColor="#14b8a6"
                  aria-label="Tỉ lệ địa điểm đang hoạt động"
                />
              </StatCard>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                icon={<CalendarOutlined />}
                title="Lịch trình"
                value={data.itineraries.total}
                description={`${data.itineraries.createdLast30Days} lịch trình tạo trong 30 ngày`}
                delay={140}
              >
                <div className="admin-stat-tags">
                  <span>Tổng lịch trình đã lưu của người dùng</span>
                </div>
              </StatCard>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                icon={<MessageOutlined />}
                title="Yêu cầu hỗ trợ"
                value={data.supportRequests.total}
                description={`${data.supportRequests.pending} chờ xử lý · ${data.supportRequests.inProgress} đang xử lý`}
                delay={210}
              >
                <Progress
                  percent={supportPercentResolved}
                  size="small"
                  strokeColor="#1677d2"
                  aria-label="Tỉ lệ yêu cầu hỗ trợ đã đóng"
                />
              </StatCard>
            </Col>
          </Row>

          <Row gutter={[16, 16]} className="admin-dashboard-detail-row">
            <Col xs={24} lg={12}>
              <Card className="page-card" title="Sức khỏe tài khoản">
                <div className="admin-dashboard-metric">
                  <span>Đang hoạt động</span>
                  <strong>{data.users.active}</strong>
                </div>
                <Progress
                  percent={usersPercentActive}
                  strokeColor="#14b8a6"
                  aria-label="Tỉ lệ tài khoản đang hoạt động"
                />
                <div className="admin-dashboard-metric">
                  <span>Đã khóa</span>
                  <strong>{data.users.locked}</strong>
                </div>
                <div className="admin-dashboard-metric">
                  <span>Quản trị viên</span>
                  <strong>{data.users.admins}</strong>
                </div>
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card className="page-card" title="Tiến độ xử lý hỗ trợ">
                <div className="admin-dashboard-metric">
                  <span>Chờ xử lý</span>
                  <strong className={data.supportRequests.pending > 0 ? 'admin-dashboard-warning' : ''}>
                    {data.supportRequests.pending}
                  </strong>
                </div>
                <div className="admin-dashboard-metric">
                  <span>Đang xử lý</span>
                  <strong>{data.supportRequests.inProgress}</strong>
                </div>
                <div className="admin-dashboard-metric">
                  <span>Đã xử lý / từ chối</span>
                  <strong>{data.supportRequests.resolved} / {data.supportRequests.rejected}</strong>
                </div>
                <Link to="/admin/support">Đi đến trang hỗ trợ →</Link>
              </Card>
            </Col>
          </Row>

          <Card className="page-card admin-dashboard-links" title="Lối tắt quản trị">
            <Space wrap size="middle">
              <Link to="/admin/destinations"><EnvironmentOutlined /> Quản lý địa điểm</Link>
              <Link to="/admin/users"><UnorderedListOutlined /> Quản lý người dùng</Link>
              <Link to="/admin/support"><MessageOutlined /> Xử lý hỗ trợ</Link>
            </Space>
          </Card>
        </>
      )}
    </div>
  )
}