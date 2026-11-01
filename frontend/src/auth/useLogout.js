import { App as AntdApp } from 'antd'
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import { performLogout } from './logout'
import api from '../lib/api'

export default function useLogout() {
  const { clearSession } = useAuth()
  const navigate = useNavigate()
  const { message, modal } = AntdApp.useApp()

  return useCallback(() => {
    modal.confirm({
      title: 'Xác nhận đăng xuất',
      content: 'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản này?',
      okText: 'Đăng xuất',
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: () => performLogout({
        requestLogout: () => api.post('/auth/logout'),
        clearSession,
        navigate,
        onSuccess: () => message.success('Bạn đã đăng xuất.'),
        onRequestError: () => {
          message.warning('Đã đăng xuất trên thiết bị này nhưng không thể xác nhận với máy chủ.')
        },
      }),
    })
  }, [clearSession, message, modal, navigate])
}
