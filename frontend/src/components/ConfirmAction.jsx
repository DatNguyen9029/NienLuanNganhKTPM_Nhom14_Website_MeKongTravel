import { Button, Modal } from 'antd'

export default function ConfirmAction({
  children = 'Xác nhận',
  title = 'Xác nhận thao tác',
  description = 'Bạn có chắc chắn muốn tiếp tục?',
  onConfirm,
  danger = false,
  ...buttonProps
}) {
  return (
    <Button
      danger={danger}
      {...buttonProps}
      onClick={() => {
        Modal.confirm({
          title,
          content: description,
          okText: 'Đồng ý',
          cancelText: 'Hủy',
          okButtonProps: { danger },
          onOk: onConfirm,
        })
      }}
    >
      {children}
    </Button>
  )
}
