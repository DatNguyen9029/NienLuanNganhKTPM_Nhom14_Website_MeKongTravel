import { Alert, Button, Empty, Result, Skeleton, Spin } from 'antd'

export function LoadingState({ label = 'Đang tải dữ liệu...', block = false }) {
  return block ? (
    <div className="async-state">
      <Spin description={label} />
    </div>
  ) : (
    <Skeleton active aria-label={label} />
  )
}

export function EmptyState({ description = 'Chưa có dữ liệu', ...props }) {
  return <Empty description={description} {...props} />
}

export function ErrorState({ title = 'Không thể tải dữ liệu', description, onRetry }) {
  return (
    <Alert
      type="error"
      showIcon
      title={title}
      description={description}
      action={onRetry ? <Button type="link" size="small" onClick={onRetry}>Thử lại</Button> : undefined}
    />
  )
}

export function FormErrorState({ description = 'Vui lòng kiểm tra lại thông tin đã nhập.' }) {
  return <Result status="error" title="Thông tin chưa hợp lệ" subTitle={description} />
}
