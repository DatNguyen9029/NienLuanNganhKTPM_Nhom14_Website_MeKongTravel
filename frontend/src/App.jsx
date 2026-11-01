import { ConfigProvider } from 'antd'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/useAuth'
import AdminLayout from './layouts/AdminLayout'
import UserLayout from './layouts/UserLayout'
import NotFoundPage from './pages/NotFoundPage'
import PagePlaceholder from './pages/PagePlaceholder'
import HomePage from './pages/HomePage'

const pages = [
  { path: '/destinations', title: 'Địa điểm', description: 'Tìm kiếm và khám phá các địa điểm du lịch.', isPublic: true },
  { path: '/itineraries/new', title: 'Tạo lịch trình AI', description: 'Tạo lịch trình du lịch phù hợp với nhu cầu của bạn.' },
  { path: '/itineraries', title: 'Lịch trình của tôi', description: 'Xem và quản lý các lịch trình đã lưu.' },
  { path: '/support', title: 'Hỗ trợ', description: 'Gửi yêu cầu và theo dõi hỗ trợ từ đội ngũ.' },
  { path: '/account', title: 'Tài khoản', description: 'Quản lý thông tin tài khoản của bạn.' },
  { path: '/login', title: 'Đăng nhập', description: 'Đăng nhập để lưu lịch trình và sử dụng các chức năng cá nhân.', isPublic: true },
  { path: '/register', title: 'Tạo tài khoản', description: 'Đăng ký tài khoản để bắt đầu lên kế hoạch.', isPublic: true },
]

const adminPages = [
  { path: '/admin', title: 'Tổng quan quản trị', description: 'Tổng quan hoạt động hệ thống.' },
  { path: '/admin/destinations', title: 'Quản lý địa điểm', description: 'Quản lý địa điểm và trạng thái hiển thị.' },
  { path: '/admin/users', title: 'Quản lý người dùng', description: 'Tra cứu và quản lý tài khoản người dùng.' },
  { path: '/admin/support', title: 'Yêu cầu hỗ trợ', description: 'Tiếp nhận và xử lý yêu cầu hỗ trợ.' },
]

function RequireUser({ children }) {
  const { user } = useAuth()
  return user ? children : <Navigate to="/login" replace />
}

function AdminRoute() {
  const { role } = useAuth()
  if (!role) return <Navigate to="/login" replace />
  if (role.toUpperCase() !== 'ADMIN') return <Navigate to="/" replace />
  return <AdminLayout />
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<UserLayout />}>
        <Route index element={<HomePage />} />
        {pages.map(({ path, title, description, isPublic }) => (
          <Route
            key={path}
            path={path}
            element={isPublic
              ? <PagePlaceholder title={title} description={description} />
              : <RequireUser><PagePlaceholder title={title} description={description} /></RequireUser>}
          />
        ))}
      </Route>
      <Route path="/admin" element={<AdminRoute />}>
        {adminPages.map(({ path, title, description }) => (
          <Route
            key={path}
            index={path === '/admin'}
            path={path === '/admin' ? undefined : path.replace('/admin/', '')}
            element={<PagePlaceholder title={title} description={description} />}
          />
        ))}
      </Route>
      <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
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
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ConfigProvider>
  )
}

export default App
