import { useState } from 'react'
import { Avatar, Button, Drawer, Layout, Menu } from 'antd'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  EnvironmentOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/useAuth'

const adminItems = [
  { key: '/admin', icon: <MenuUnfoldOutlined />, label: <Link to="/admin">Tổng quan</Link> },
  { key: '/admin/destinations', icon: <EnvironmentOutlined />, label: <Link to="/admin/destinations">Địa điểm</Link> },
  { key: '/admin/users', icon: <TeamOutlined />, label: <Link to="/admin/users">Người dùng</Link> },
  { key: '/admin/support', icon: <MessageOutlined />, label: <Link to="/admin/support">Hỗ trợ</Link> },
]

export default function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, clearSession } = useAuth()
  const selectedKey = location.pathname === '/admin'
    ? '/admin'
    : adminItems.find(({ key }) => key !== '/admin' && location.pathname.startsWith(key))?.key

  const handleLogout = () => {
    clearSession()
    navigate('/')
  }

  const sidebar = (
    <>
      <Link className="admin-brand" to="/admin">
        <span className="brand-mark"><EnvironmentOutlined /></span>
        <span>Mekong Admin</span>
      </Link>
      <Menu
        className="admin-menu"
        theme="dark"
        mode="inline"
        selectedKeys={selectedKey ? [selectedKey] : []}
        items={adminItems}
        onClick={() => setDrawerOpen(false)}
      />
    </>
  )

  return (
    <Layout className="admin-layout">
      <Layout.Sider
        className="admin-sider"
        width={248}
      >
        <div className="admin-sider-content">{sidebar}</div>
      </Layout.Sider>
      <Drawer
        title={<Link className="brand" to="/admin">Mekong Admin</Link>}
        placement="left"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size="default"
      >
        {sidebar}
      </Drawer>
      <Layout className="admin-main">
        <header className="admin-header">
          <Button
            className="admin-mobile-trigger"
            aria-label="Mở menu quản trị"
            icon={<MenuUnfoldOutlined />}
            onClick={() => setDrawerOpen(true)}
          />
          <Avatar icon={<UserOutlined />} />
          <span>{user?.ND_HO_TEN || 'Quản trị viên'}</span>
          <Button type="link" onClick={handleLogout}>Đăng xuất</Button>
        </header>
        <main className="admin-content"><Outlet /></main>
      </Layout>
    </Layout>
  )
}
