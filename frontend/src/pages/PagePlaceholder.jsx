import { Card } from 'antd'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/AsyncState'

export default function PagePlaceholder({ title, description }) {
  return (
    <>
      <div className="page-heading">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <Card className="page-card">
        <EmptyState
          description="Nội dung chức năng sẽ được bổ sung theo task tương ứng."
        />
        <Link to="/destinations">Khám phá địa điểm</Link>
      </Card>
    </>
  )
}
