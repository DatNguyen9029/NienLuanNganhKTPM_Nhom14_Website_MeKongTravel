import { useEffect, useRef, useState } from 'react'
import { Avatar, Button, Drawer, Dropdown, Layout, Menu } from 'antd'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { DownOutlined, MenuOutlined, UserOutlined } from '@ant-design/icons'
import { useAuth } from '../auth/useAuth'
import useLogout from '../auth/useLogout'
import NotificationBell from '../components/NotificationBell'
import ScrollProgress from '../components/ScrollProgress'
import BackToTop from '../components/BackToTop'

const baseItems = [
  { key: '/destinations', label: <Link to="/destinations">Địa điểm</Link> },
  { key: '/itineraries/new', label: <Link to="/itineraries/new">Tạo lịch trình AI</Link> },
  { key: '/itineraries', label: <Link to="/itineraries">Lịch trình của tôi</Link> },
  { key: '/support', label: <Link to="/support">Hỗ trợ</Link> },
]

export default function UserLayout() {
  const { user, role } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const pageContentRef = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()
  const confirmLogout = useLogout()
  const isAdmin = role?.toUpperCase() === 'ADMIN'
  const canSendSupport = role?.toUpperCase() === 'USER'
  const selectedMenuKey = location.pathname.startsWith('/support') ? '/support' : location.pathname

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const node = pageContentRef.current
    if (!node) return undefined
    // Gỡ class, đọc layout để reset animation rồi gắn lại: chạy lại hiệu ứng
    // chuyển trang mà không cần setState đồng bộ trong effect.
    node.classList.remove('page-enter')
    node.getBoundingClientRect()
    node.classList.add('page-enter')
    return undefined
  }, [location.pathname])
  const items = user
    ? baseItems.filter(({ key }) => (
      (key !== '/support' || canSendSupport)
      && (!isAdmin || !key.startsWith('/itineraries'))
    ))
    : baseItems.filter(({ key }) => key === '/destinations')
  const accountItems = [
    ...(isAdmin ? [{ key: 'admin', label: 'Khu vực quản trị' }] : []),
    ...(user ? [{ key: 'account', label: 'Tài khoản' }, { key: 'logout', label: 'Đăng xuất' }] : []),
    ...(!user ? [{ key: 'login', label: 'Đăng nhập' }, { key: 'register', label: 'Tạo tài khoản' }] : []),
  ]

  const handleAccountAction = ({ key }) => {
    if (key === 'logout') {
      confirmLogout()
      return
    }
    navigate(key === 'admin' ? '/admin' : `/${key}`)
  }

  const menu = (
    <Menu
      className="mobile-drawer-menu"
      mode="inline"
      selectedKeys={[selectedMenuKey]}
      items={items}
      onClick={() => setDrawerOpen(false)}
    />
  )

  return (
    <Layout className="app-shell">
      <ScrollProgress />
      <header className={`public-header ${scrolled ? 'is-scrolled' : ''}`}>
        <Link className="brand" to="/" aria-label="Mekong Travel - Trang chủ">
          <img className="brand-logo" src="/images/logo/mekong-travel-mark.png" alt="" />
          <span>Mekong Travel</span>
        </Link>
        <Menu
          className="user-nav"
          mode="horizontal"
          selectedKeys={[selectedMenuKey]}
          items={items}
        />
        {user && <NotificationBell key={user.ND_MA} />}
        <div className="account-menu">
          {user ? (
            <Dropdown menu={{ items: accountItems, onClick: handleAccountAction }}>
              <Button type="text">
                <Avatar size="small" icon={<UserOutlined />} />
                {user.ND_HO_TEN || user.name || 'Tài khoản'}
                <DownOutlined />
              </Button>
            </Dropdown>
          ) : (
            <Button type="primary" onClick={() => navigate('/login')}>Đăng nhập</Button>
          )}
        </div>
        <Button
          className="mobile-menu-trigger"
          aria-label="Mở menu điều hướng"
          icon={<MenuOutlined />}
          onClick={() => setDrawerOpen(true)}
        />
      </header>
      <Drawer
        title={
          <Link className="brand" to="/" onClick={() => setDrawerOpen(false)}>
            <img className="brand-logo" src="/images/logo/mekong-travel-mark.png" alt="" />
            <span>Mekong Travel</span>
          </Link>
        }
        placement="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size="default"
      >
        {menu}
        <div style={{ padding: '16px' }}>
          {user ? (
            <Dropdown menu={{ items: accountItems, onClick: handleAccountAction }}>
              <Button block icon={<UserOutlined />}>{user.ND_HO_TEN || 'Tài khoản'}</Button>
            </Dropdown>
          ) : (
            <Button block type="primary" onClick={() => { setDrawerOpen(false); navigate('/login') }}>
              Đăng nhập
            </Button>
          )}
        </div>
      </Drawer>
      <main className="public-content">
        <div ref={pageContentRef} className="page-enter">
          <Outlet />
        </div>
      </main>
      <BackToTop />
      <footer className="site-footer">Mekong Travel · Khám phá vẻ đẹp miền Tây</footer>
    </Layout>
  )
}
