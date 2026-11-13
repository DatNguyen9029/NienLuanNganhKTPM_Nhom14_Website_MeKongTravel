import { useEffect, useState } from 'react'
import { Typography } from 'antd'

const STEPS = [
  'Đang phân tích yêu cầu chuyến đi…',
  'Đang chọn điểm đến phù hợp sở thích…',
  'Đang tính thời gian di chuyển giữa các tỉnh…',
  'Đang cân bằng giờ mở cửa và thời gian tham quan…',
  'Đang kiểm tra ngân sách và điều chỉnh lịch…',
  'Đang hoàn thiện nhận xét và ghi chú AI…',
]

export default function AiThinkingPanel() {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setIndex((i) => (i + 1) % STEPS.length), 1400)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="ai-thinking-panel" role="status" aria-live="polite">
      <div className="ai-thinking-orbit" aria-hidden="true">
        <div className="ai-thinking-ring ai-thinking-ring--1" />
        <div className="ai-thinking-ring ai-thinking-ring--2" />
        <div className="ai-thinking-ring ai-thinking-ring--3" />
        <div className="ai-thinking-core" />
      </div>
      <div className="ai-thinking-body">
        <Typography.Text strong className="ai-thinking-step">{STEPS[index]}</Typography.Text>
        <Typography.Text type="secondary" className="ai-thinking-hint">
          Các bước minh hoạ quá trình AI xử lý; thời gian thực tế phụ thuộc độ dài lịch trình.
        </Typography.Text>
        <div className="ai-thinking-skeletons">
          <div className="skeleton" style={{ height: 14, width: '88%' }} />
          <div className="skeleton" style={{ height: 14, width: '72%' }} />
          <div className="skeleton" style={{ height: 14, width: '94%' }} />
        </div>
      </div>
    </div>
  )
}