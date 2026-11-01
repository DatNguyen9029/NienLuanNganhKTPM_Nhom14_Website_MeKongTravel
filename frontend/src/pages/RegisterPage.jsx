import { useState } from 'react'
import { Alert, Button, Card, Form } from 'antd'
import { Link, useNavigate } from 'react-router-dom'
import api from '../lib/api'
import FormField from '../components/FormField'
import { applyApiFieldErrors, getRegisterErrorMessage } from './auth-form-utils'
import { validateName, validatePassword } from './auth-validation'
import './AuthPage.css'

export default function RegisterPage() {
  const [form] = Form.useForm()
  const [submitting, setSubmitting] = useState(false)
  const [requestError, setRequestError] = useState(null)
  const navigate = useNavigate()

  const onFinish = async (values) => {
    setSubmitting(true)
    setRequestError(null)
    form.setFields(
      ['hoTen', 'email', 'matKhau', 'xacNhanMatKhau'].map((name) => ({ name, errors: [] })),
    )

    try {
      await api.post('/auth/register', {
        hoTen: values.hoTen.trim(),
        email: values.email.trim().toLowerCase(),
        matKhau: values.matKhau,
        xacNhanMatKhau: values.xacNhanMatKhau,
      })
      navigate('/login', {
        replace: true,
        state: { registered: true, email: values.email.trim().toLowerCase() },
      })
    } catch (error) {
      setRequestError(getRegisterErrorMessage(error))
      applyApiFieldErrors(form, error.details)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <Card className="auth-card">
        <h1 className="auth-title">Tạo tài khoản</h1>
        <p className="auth-subtitle">Đăng ký để lưu lịch trình và quản lý chuyến đi của bạn.</p>
        {requestError && (
          <Alert type="error" showIcon title={requestError} style={{ marginBottom: 20 }} />
        )}
        <Form
          form={form}
          layout="vertical"
          requiredMark
          onFinish={onFinish}
          disabled={submitting}
        >
          <FormField
            name="hoTen"
            label="Họ và tên"
            required
            maxLength={120}
            autoComplete="name"
            placeholder="Nguyễn Văn A"
            rules={[{ validator: validateName }]}
          />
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
            autoComplete="new-password"
            placeholder="Ít nhất 8 ký tự, gồm chữ và số"
            rules={[{ validator: validatePassword }]}
          />
          <FormField
            name="xacNhanMatKhau"
            label="Xác nhận mật khẩu"
            required
            type="password"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu"
            dependencies={['matKhau']}
            rules={[
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('matKhau') === value) return Promise.resolve()
                  return Promise.reject(new Error('Mật khẩu xác nhận không khớp'))
                },
              }),
            ]}
          />
          <Button className="auth-submit" type="primary" htmlType="submit" loading={submitting}>
            Tạo tài khoản
          </Button>
        </Form>
        <p className="auth-switch">
          Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
        </p>
      </Card>
    </div>
  )
}
