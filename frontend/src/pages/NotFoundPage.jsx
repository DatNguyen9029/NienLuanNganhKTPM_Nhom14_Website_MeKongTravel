import { Result } from 'antd'
import LinkButton from '../components/LinkButton'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <Result
        status="404"
        title="Không tìm thấy trang"
        subTitle="Đường dẫn có thể đã thay đổi hoặc không tồn tại."
        extra={<LinkButton to="/" type="primary">Về trang chủ</LinkButton>}
      />
    </div>
  )
}
