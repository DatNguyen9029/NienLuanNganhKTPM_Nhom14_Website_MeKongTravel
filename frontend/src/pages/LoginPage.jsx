import { useEffect, useState } from 'react'
import { Alert, Button, Card, Form } from 'antd'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import api from '../lib/api'
import { useAuth } from '../auth/useAuth'
import FormField from '../components/FormField'
import { applyApiFieldErrors, getLoginErrorMessage } from './auth-form-utils'
import './AuthPage.css'

export default function LoginPage() {
  const [form] = Form.useForm()
  const [submitting, setSubmitting] = useState(false)
  const [requestError, setRequestError] = useState(null)
  const { setSession, user, role } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [hadSessionOnEntry] = useState(Boolean(user))

  useEffect(() => {
    if (!user || !hadSessionOnEntry) return
    const destination = role?.toUpperCase() === 'ADMIN' ? '/admin' : '/'
    navigate(destination, { replace: true })
  }, [hadSessionOnEntry, navigate, role, user])

  const onFinish = async (values) => {
    setSubmitting(true)
    setRequestError(null)
    form.setFields([{ name: 'email', errors: [] }, { name: 'matKhau', errors: [] }])

    try {
      const { data } = await api.post('/auth/login', {
        email: values.email.trim().toLowerCase(),
        matKhau: values.matKhau,
      })
      setSession(data.accessToken, data.user)
      const nextPath = location.state?.from?.pathname
      navigate(nextPath || (data.user.ND_VAI_TRO === 'ADMIN' ? '/admin' : '/'), { replace: true })
    } catch (error) {
      setRequestError(getLoginErrorMessage(error))
      applyApiFieldErrors(form, error.details)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <Card className="auth-card">
        <h1 className="auth-title">Đăng nhập</h1>
        <p className="auth-subtitle">Đăng nhập để tiếp tục hành trình khám phá miền Tây.</p>
        {location.state?.registered && (
          <Alert
            type="success"
            showIcon
            title="Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục."
            style={{ marginBottom: 20 }}
          />
        )}
        {requestError && (
          <Alert
            type="error"
            showIcon
            title={requestError}
            style={{ marginBottom: 20 }}
          />
        )}
        <Form
          form={form}
          layout="vertical"
          requiredMark
          onFinish={onFinish}
          initialValues={{ email: location.state?.email || '' }}
          disabled={submitting}
        >
          <FormField
            name="email"
            label="Email"
            required
            type="email"
            maxLength={254}
            normalize={(value) => value?.trim().toLowerCase()}
            autoComplete="email"
            placeholder="ban@example.com"
            rules={[
              { type: 'email', message: 'Vui lòng nhập email hợp lệ' },
              { max: 254, message: 'Email tối đa 254 ký tự' },
            ]}
          />
          <FormField
            name="matKhau"
            label="Mật khẩu"
            required
            type="password"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
          />
          <Button className="auth-submit" type="primary" htmlType="submit" loading={submitting}>
            Đăng nhập
          </Button>
        </Form>
        <p className="auth-switch">
          Chưa có tài khoản? <Link to="/register">Tạo tài khoản</Link>
        </p>
      </Card>
    </div>
  )
}
