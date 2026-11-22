import { useState, useRef, useEffect } from 'react'
import { Alert, App, Button, Drawer, Input, Space, Spin, Tag, Typography } from 'antd'
import {
  CheckOutlined,
  RobotOutlined,
  SendOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { refineItinerarySuggestion } from '../../lib/itinerary-api'
import './ItineraryAIChatDrawer.css'

const QUICK_CHIPS = [
  'Thêm trải nghiệm ẩm thực đặc sản',
  'Bớt 1 điểm tham quan để nghỉ ngơi',
  'Dời giờ khởi hành sang 08:00 sáng',
  'Ưu tiên điểm du lịch sinh thái / miệt vườn',
  'Giảm chi phí các điểm tham quan',
]

export default function ItineraryAIChatDrawer({
  open,
  onClose,
  itinerary,
  onApplyRefinement,
}) {
  const { message } = App.useApp()
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [messages, setMessages] = useState(() => [
    {
      role: 'assistant',
      content:
        'Chào bạn! Tôi là trợ lý AI Mekong Travel. Bạn muốn điều chỉnh lịch trình hiện tại như thế nào? (Ví dụ: đổi điểm tham quan, giảm tải hoạt động, thêm quán ăn đặc sản...)',
    },
  ])
  const messagesEndRef = useRef(null)

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [open, messages, loading])

  const handleSend = async (userPrompt) => {
    const text = (userPrompt || inputText).trim()
    if (!text || loading || !itinerary) return

    const newHistory = [...messages, { role: 'user', content: text }]
    setMessages(newHistory)
    setInputText('')
    setLoading(true)
    setError(null)

    try {
      const response = await refineItinerarySuggestion({
        userMessage: text,
        currentItinerary: itinerary,
        conversationHistory: newHistory.slice(-6).map((msg) => ({
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: msg.content,
        })),
      })

      const data = response?.data || response
      const assistantMessage = {
        role: 'assistant',
        content: data.replyMessage || 'Tôi đã điều chỉnh lịch trình theo yêu cầu của bạn.',
        changes: data.changes || [],
        refinedItinerary: data.refinedItinerary,
      }

      setMessages((prev) => [...prev, assistantMessage])
    } catch (err) {
      const errorMsg = err?.message || 'Không thể tinh chỉnh lịch trình lúc này. Vui lòng thử lại.'
      setError(errorMsg)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Rất tiếc, đã có lỗi xảy ra: ${errorMsg}. Bạn có thể thử lại với yêu cầu cụ thể hơn.`,
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const handleApply = (refinedItinerary) => {
    if (!refinedItinerary) return
    onApplyRefinement(refinedItinerary)
    message.success('Đã áp dụng thay đổi từ trợ lý AI vào lịch trình!')
    onClose()
  }

  return (
    <Drawer
      title={
        <Space>
          <RobotOutlined style={{ color: '#08979c', fontSize: 18 }} />
          <span>Trợ Lý AI Tinh Chỉnh Lịch Trình</span>
        </Space>
      }
      placement="right"
      width={460}
      open={open}
      onClose={onClose}
      destroyOnClose={false}
      className="no-print"
    >
      <div className="ai-chat-drawer-body">
        {/* Quick prompt chips */}
        <div className="ai-chat-chips">
          <Typography.Text type="secondary" style={{ fontSize: 12, width: '100%' }}>
            Gợi ý yêu cầu nhanh:
          </Typography.Text>
          {QUICK_CHIPS.map((chip) => (
            <Tag
              key={chip}
              className="ai-quick-chip"
              onClick={() => handleSend(chip)}
            >
              ✨ {chip}
            </Tag>
          ))}
        </div>

        {/* Chat message stream */}
        <div className="ai-chat-messages">
          {messages.map((msg, index) => (
            <div key={`msg-${index}`} className={`ai-chat-message-row ${msg.role}`}>
              <div className={`ai-chat-avatar ${msg.role}`}>
                {msg.role === 'assistant' ? <RobotOutlined /> : <UserOutlined />}
              </div>
              <div className={`ai-chat-bubble ${msg.role}`}>
                <div>{msg.content}</div>

                {/* If AI proposed changes and a refined itinerary */}
                {msg.refinedItinerary && (
                  <div className="ai-refinement-card">
                    <Typography.Text strong style={{ color: '#389e0d' }}>
                      📋 Các điều chỉnh được đề xuất:
                    </Typography.Text>
                    {msg.changes && msg.changes.length > 0 ? (
                      <ul className="ai-changes-list">
                        {msg.changes.map((change, cIdx) => (
                          <li key={`chg-${cIdx}`}>{change}</li>
                        ))}
                      </ul>
                    ) : (
                      <p style={{ margin: '6px 0', fontSize: 13 }}>
                        Lịch trình đã được tối ưu lại thời gian và điểm tham quan.
                      </p>
                    )}
                    <Button
                      type="primary"
                      icon={<CheckOutlined />}
                      size="small"
                      style={{ marginTop: 6, background: '#52c41a', borderColor: '#52c41a' }}
                      onClick={() => handleApply(msg.refinedItinerary, msg.content)}
                    >
                      Áp dụng vào lịch trình
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="ai-chat-message-row assistant">
              <div className="ai-chat-avatar assistant">
                <RobotOutlined />
              </div>
              <div className="ai-chat-bubble assistant">
                <Space>
                  <Spin size="small" />
                  <Typography.Text type="secondary">
                    Trợ lý AI đang phân tích dữ liệu và điều chỉnh...
                  </Typography.Text>
                </Space>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {error && (
          <Alert
            type="error"
            message={error}
            showIcon
            closable
            onClose={() => setError(null)}
            style={{ margin: '8px 0' }}
          />
        )}

        {/* Input box */}
        <div className="ai-chat-input-area">
          <Input.TextArea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Nhập yêu cầu tinh chỉnh (Enter để gửi)..."
            rows={2}
            disabled={loading}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={loading}
              disabled={!inputText.trim()}
              onClick={() => handleSend()}
            >
              Gửi yêu cầu
            </Button>
          </div>
        </div>
      </div>
    </Drawer>
  )
}
