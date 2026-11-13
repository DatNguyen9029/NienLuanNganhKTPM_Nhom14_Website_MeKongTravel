import { Card, Col, Row, Typography } from 'antd'
import { EnvironmentOutlined, MessageOutlined, OrderedListOutlined } from '@ant-design/icons'
import { Link } from 'react-router-dom'
import LinkButton from '../components/LinkButton'
import Reveal from '../components/Reveal'

const shortcuts = [
  {
    title: 'Khám phá địa điểm',
    description: 'Tìm điểm đến thú vị ở Đồng bằng sông Cửu Long.',
    href: '/destinations',
    icon: <EnvironmentOutlined />,
  },
  {
    title: 'Tạo lịch trình AI',
    description: 'Lên kế hoạch chuyến đi theo nhu cầu của bạn.',
    href: '/itineraries/new',
    icon: <OrderedListOutlined />,
  },
  {
    title: 'Trung tâm hỗ trợ',
    description: 'Gửi câu hỏi và theo dõi yêu cầu hỗ trợ.',
    href: '/support',
    icon: <MessageOutlined />,
  },
]

export default function HomePage() {
  return (
    <>
      <Card className="welcome-panel">
        <Typography.Text className="eyebrow">Mekong Travel</Typography.Text>
        <h2>Chạm miền Tây, mở hành trình mới</h2>
        <p>Khám phá điểm đến đặc sắc và chuẩn bị chuyến đi của bạn qua một trải nghiệm đơn giản, thuận tiện.</p>
        <LinkButton to="/destinations" type="primary" size="large">Khám phá ngay</LinkButton>
      </Card>
      <Row gutter={[16, 16]} style={{ marginTop: 24 }}>
        {shortcuts.map(({ title, description, href, icon }, index) => (
          <Col key={href} xs={24} md={8}>
            <Reveal delay={index * 90}>
              <Card className="page-card shortcut-card" hoverable>
                <span className="shortcut-icon">{icon}</span>
                <h3>{title}</h3>
                <p>{description}</p>
                <Link to={href}>Đi đến trang <span aria-hidden="true">→</span></Link>
              </Card>
            </Reveal>
          </Col>
        ))}
      </Row>
    </>
  )
}
