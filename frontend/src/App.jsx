import { lazy, Suspense, useEffect } from 'react'
import { App as AntdApp, ConfigProvider } from 'antd'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/useAuth'
import AdminLayout from './layouts/AdminLayout'
import UserLayout from './layouts/UserLayout'
import PagePlaceholder from './pages/PagePlaceholder'
import { getSupportRoleRedirect } from './pages/support-request-utils'
import { getItineraryRoleRedirect } from './pages/itineraries/itinerary-utils'

const HomePage = lazy(() => import('./pages/HomePage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const AdminSupportPage = lazy(() => import('./pages/AdminSupportPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const SupportRequestPage = lazy(() => import('./pages/SupportRequestPage'))
const SupportHistoryPage = lazy(() => import('./pages/SupportHistoryPage'))
const DestinationListPage = lazy(() => import('./pages/destinations/DestinationListPage'))
const DestinationDetailPage = lazy(() => import('./pages/destinations/DestinationDetailPage'))
const ItineraryCreatePage = lazy(() => import('./pages/itineraries/ItineraryCreatePage'))
const ItinerariesPage = lazy(() => import('./pages/itineraries/ItinerariesPage'))
const ItineraryDetailPage = lazy(() => import('./pages/itineraries/ItineraryDetailPage'))
const AdminDestinationsPage = lazy(() => import('./pages/admin/AdminDestinationsPage'))
const AdminDestinationTypesPage = lazy(() => import('./pages/admin/AdminDestinationTypesPage'))
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

const pages = [
  { path: '/destinations', title: 'Địa điểm', description: 'Tìm kiếm và khám phá các địa điểm du lịch.', isPublic: true, element: <DestinationListPage /> },
  { path: '/destinations/:id', title: 'Chi tiết địa điểm', description: 'Thông tin chi tiết địa điểm du lịch.', isPublic: true, element: <DestinationDetailPage /> },
  { path: '/itineraries/new', title: 'Tạo lịch trình AI', description: 'Tạo lịch trình du lịch phù hợp với nhu cầu của bạn.', element: <RequireItineraryUser><ItineraryCreatePage /></RequireItineraryUser> },
  { path: '/itineraries', title: 'Lịch trình của tôi', description: 'Xem và quản lý các lịch trình đã lưu.', element: <RequireItineraryUser><ItinerariesPage /></RequireItineraryUser> },
  { path: '/itineraries/:id', title: 'Chi tiết lịch trình', description: 'Xem và chỉnh sửa lịch trình đã lưu.', element: <RequireItineraryUser><ItineraryDetailPage /></RequireItineraryUser> },
  { path: '/support', title: 'Hỗ trợ', description: 'Gửi yêu cầu và theo dõi hỗ trợ từ đội ngũ.' },
  {
    path: '/support/requests',
    title: 'Yêu cầu hỗ trợ của tôi',
    description: 'Theo dõi trạng thái và phản hồi cho các yêu cầu hỗ trợ.',
    element: <RequireSupportUser><SupportHistoryPage /></RequireSupportUser>,
  },
  { path: '/account', title: 'Tài khoản', description: 'Quản lý thông tin tài khoản của bạn.' },
]

const adminPages = [
  { path: '/admin', title: 'Tổng quan quản trị', description: 'Tổng quan hoạt động hệ thống.', element: <AdminDashboardPage /> },
  { path: '/admin/destinations', title: 'Quản lý địa điểm', description: 'Quản lý địa điểm và trạng thái hiển thị.', element: <AdminDestinationsPage /> },
  { path: '/admin/destination-types', title: 'Loại địa điểm', description: 'Quản lý loại địa điểm du lịch.', element: <AdminDestinationTypesPage /> },
  { path: '/admin/users', title: 'Quản lý người dùng', description: 'Tra cứu và quản lý tài khoản người dùng.' },
  { path: '/admin/support', title: 'Yêu cầu hỗ trợ', description: 'Tiếp nhận và xử lý yêu cầu hỗ trợ.' },
]

function RequireUser({ children }) {
  const { user, logoutRedirectPending } = useAuth()
  const location = useLocation()
  if (user) return children
  return <Navigate to={logoutRedirectPending ? '/' : '/login'} replace state={{ from: location }} />
}

function RequireSupportUser({ children }) {
  const { role } = useAuth()
  const redirectTo = getSupportRoleRedirect(role)
  return redirectTo ? <Navigate to={redirectTo} replace /> : children
}

function RequireItineraryUser({ children }) {
  const { role, logoutRedirectPending } = useAuth()
  if (!role) return <Navigate to={logoutRedirectPending ? '/' : '/login'} replace />
  const redirectTo = getItineraryRoleRedirect(role)
  return redirectTo ? <Navigate to={redirectTo} replace /> : children
}

function AdminRoute() {
  const { role, logoutRedirectPending } = useAuth()
  if (!role) return <Navigate to={logoutRedirectPending ? '/' : '/login'} replace />
  if (role.toUpperCase() !== 'ADMIN') return <Navigate to="/" replace />
  return <AdminLayout />
}

function AppRoutes() {
  const location = useLocation()
  const { logoutRedirectPending, resetLogoutRedirect } = useAuth()

  useEffect(() => {
    if (logoutRedirectPending && location.pathname === '/') {
      resetLogoutRedirect()
    }
  }, [location.pathname, logoutRedirectPending, resetLogoutRedirect])

  return (
    <Suspense fallback={<div className="async-state" role="status">Đang tải trang...</div>}>
      <Routes>
        <Route element={<UserLayout />}>
          <Route index element={<HomePage />} />
          {pages.map(({ path, title, description, isPublic, element }) => (
            <Route
              key={path}
              path={path}
              element={isPublic
                ? element ?? <PagePlaceholder title={title} description={description} />
                : <RequireUser>
                  {element ?? (path === '/account'
                    ? <AccountPage />
                    : path === '/support'
                      ? <RequireSupportUser><SupportRequestPage /></RequireSupportUser>
                      : <PagePlaceholder title={title} description={description} />)}
                </RequireUser>}
            />
          ))}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route path="/admin" element={<AdminRoute />}>
          {adminPages.map(({ path, title, description, element }) => (
            <Route
              key={path}
              index={path === '/admin'}
              path={path === '/admin' ? undefined : path.replace('/admin/', '')}
              element={element ?? (path === '/admin/users'
                ? <AdminUsersPage />
                : path === '/admin/support'
                  ? <AdminSupportPage />
                  : <PagePlaceholder title={title} description={description} />)}
            />
          ))}
        </Route>
        <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}

function App() {
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#1677d2',
          colorInfo: '#1677d2',
          borderRadius: 8,
          fontFamily: '"Segoe UI", Roboto, Arial, sans-serif',
        },
      }}
    >
      <AntdApp>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </AntdApp>
    </ConfigProvider>
  )
}

export default App
