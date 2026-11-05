import { useState } from 'react'
import { Avatar, Button, Drawer, Layout, Menu } from 'antd'
import { Link, Outlet, useLocation } from 'react-router-dom'
import {
  AppstoreOutlined,
  EnvironmentOutlined,
  LogoutOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { useAuth } from '../auth/useAuth'
import useLogout from '../auth/useLogout'
import NotificationBell from '../components/NotificationBell'

const adminItems = [
  { key: '/admin', icon: <MenuUnfoldOutlined />, label: <Link to="/admin">Tổng quan</Link> },
  { key: '/admin/destinations', icon: <EnvironmentOutlined />, label: <Link to="/admin/destinations">Địa điểm</Link> },
  { key: '/admin/destination-types', icon: <AppstoreOutlined />, label: <Link to="/admin/destination-types">Loại địa điểm</Link> },
  { key: '/admin/users', icon: <TeamOutlined />, label: <Link to="/admin/users">Người dùng</Link> },
  { key: '/admin/support', icon: <MessageOutlined />, label: <Link to="/admin/support">Hỗ trợ</Link> },
]

export default function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const { user } = useAuth()
  const confirmLogout = useLogout()
  const selectedKey = location.pathname === '/admin'
    ? '/admin'
    : adminItems.find(({ key }) => key !== '/admin' && location.pathname.startsWith(key))?.key

  const sidebar = (
    <div className="admin-sider-content">
      <Link className="admin-brand" to="/admin">
        <img className="brand-logo" src="/images/logo/mekong-travel-mark.png" alt="" />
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
      <div className="admin-sidebar-footer">
        <Button
          block
          type="text"
          danger
          icon={<LogoutOutlined />}
          onClick={() => {
            setDrawerOpen(false)
            confirmLogout()
          }}
        >
          Đăng xuất
        </Button>
      </div>
    </div>
  )

  return (
    <Layout className="admin-layout">
      <Layout.Sider
        className="admin-sider"
        width={248}
      >
        {sidebar}
      </Layout.Sider>
      <Drawer
        title={
          <Link className="brand" to="/admin">
            <img className="brand-logo" src="/images/logo/mekong-travel-mark.png" alt="" />
            <span>Mekong Admin</span>
          </Link>
        }
        placement="left"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size="default"
        styles={{ body: { padding: 0 } }}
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
          <NotificationBell key={user?.ND_MA} />
          <Avatar icon={<UserOutlined />} />
          <span>{user?.ND_HO_TEN || 'Quản trị viên'}</span>
        </header>
        <main className="admin-content"><Outlet /></main>
      </Layout>
    </Layout>
  )
}
