import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Card, Form, Input, Space } from 'antd'
import api from '../lib/api'
import { getVersionConflictMessage, isVersionConflict, withIfMatch } from '../lib/version.js'
import { useAuth } from '../auth/useAuth'
import FormField from '../components/FormField'
import { ErrorState, LoadingState } from '../components/AsyncState'
import { applyApiFieldErrors } from './auth-form-utils'
import { validateName } from './auth-validation'
import {
  formatProfileRole,
  formatRegistrationDate,
  hasProfileNameChanged,
} from './profile-utils'

export default function AccountPage() {
  const [form] = Form.useForm()
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { setSession } = useAuth()
  const currentName = Form.useWatch('hoTen', form)
  const isChanged = profile && hasProfileNameChanged(currentName, profile.ND_HO_TEN)

  const fetchProfile = useCallback(async () => {
    const { data } = await api.get('/users/me')
    if (!data?.user?.ND_MA || typeof data.user.ND_HO_TEN !== 'string') {
      throw new Error('Máy chủ trả về hồ sơ không hợp lệ.')
    }
    return data.user
  }, [])

  useEffect(() => {
    let active = true
    fetchProfile()
      .then((loadedProfile) => {
        if (!active) return
        setProfile(loadedProfile)
        form.setFieldsValue({ hoTen: loadedProfile.ND_HO_TEN })
      })
      .catch((error) => {
        if (active) setLoadError(error)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [fetchProfile, form])

  const retryProfileLoad = async () => {
    setLoadError(null)
    setLoading(true)
    try {
      const loadedProfile = await fetchProfile()
      setProfile(loadedProfile)
      form.setFieldsValue({ hoTen: loadedProfile.ND_HO_TEN })
    } catch (error) {
      setLoadError(error)
    } finally {
      setLoading(false)
    }
  }

  const cancelChanges = () => {
    form.setFieldsValue({ hoTen: profile.ND_HO_TEN })
    form.setFields([{ name: 'hoTen', errors: [] }])
    setFeedback(null)
  }

  const saveProfile = async ({ hoTen }) => {
    setSaving(true)
    setFeedback(null)
    form.setFields([{ name: 'hoTen', errors: [] }])

    try {
      const { data } = await api.patch(
        '/users/me',
        { hoTen: hoTen.trim() },
        withIfMatch(profile.ND_PHIEN_BAN),
      )
      const updatedProfile = data?.user
      if (!updatedProfile?.ND_MA || typeof updatedProfile.ND_HO_TEN !== 'string') {
        throw new Error('Máy chủ trả về hồ sơ đã cập nhật không hợp lệ.')
      }

      setProfile(updatedProfile)
      form.setFieldsValue({ hoTen: updatedProfile.ND_HO_TEN })
      const accessToken = localStorage.getItem('accessToken')
      if (accessToken) setSession(accessToken, updatedProfile)
      setFeedback({ type: 'success', message: 'Thông tin cá nhân đã được cập nhật.' })
    } catch (error) {
      if (isVersionConflict(error)) {
        setFeedback({ type: 'error', message: getVersionConflictMessage(error) })
        try {
          const loadedProfile = await fetchProfile()
          setProfile(loadedProfile)
          form.setFieldsValue({ hoTen: loadedProfile.ND_HO_TEN })
        } catch {
          // Giữ thông báo xung đột; lần tải lại kế tiếp sẽ đồng bộ hồ sơ.
        }
        return
      }
      applyApiFieldErrors(form, error.details)
      setFeedback({
        type: 'error',
        message: error.message || 'Không thể cập nhật thông tin cá nhân.',
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingState label="Đang tải hồ sơ..." />
  if (loadError) {
    return (
      <>
        <div className="page-heading">
          <h1>Tài khoản của tôi</h1>
          <p>Xem và cập nhật thông tin cá nhân.</p>
        </div>
        <ErrorState
          title="Không thể tải hồ sơ"
          description={loadError.message}
          onRetry={retryProfileLoad}
        />
      </>
    )
  }

  return (
    <>
      <div className="page-heading">
        <h1>Tài khoản của tôi</h1>
        <p>Xem và cập nhật thông tin cá nhân.</p>
      </div>
      <Card className="page-card account-card">
        {feedback && (
          <Alert
            type={feedback.type}
            showIcon
            title={feedback.message}
            closable
            onClose={() => setFeedback(null)}
            style={{ marginBottom: 20 }}
          />
        )}
        <Form
          form={form}
          layout="vertical"
          onFinish={saveProfile}
          onValuesChange={() => setFeedback(null)}
          disabled={saving}
        >
          <Form.Item label="Email">
            <Input value={profile.ND_EMAIL || ''} readOnly />
          </Form.Item>
          <FormField
            name="hoTen"
            label="Họ và tên"
            required
            maxLength={120}
            autoComplete="name"
            rules={[{ validator: validateName }]}
          />
          <Form.Item label="Ngày đăng ký">
            <Input value={formatRegistrationDate(profile.ND_NGAY_TAO)} readOnly />
          </Form.Item>
          <Form.Item label="Vai trò">
            <Input value={formatProfileRole(profile.ND_VAI_TRO)} readOnly />
          </Form.Item>
          <Space wrap>
            <Button type="primary" htmlType="submit" disabled={!isChanged || saving} loading={saving}>
              Cập nhật
            </Button>
            <Button onClick={cancelChanges} disabled={!isChanged || saving}>
              Hủy
            </Button>
          </Space>
        </Form>
      </Card>
    </>
  )
}
