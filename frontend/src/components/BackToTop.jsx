import { useEffect, useState } from 'react'
import { Button } from 'antd'
import { ArrowUpOutlined } from '@ant-design/icons'

export default function BackToTop() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  if (!visible) return null
  return (
    <Button
      className={`back-to-top is-visible`}
      shape="circle"
      size="large"
      icon={<ArrowUpOutlined />}
      aria-label="Về đầu trang"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    />
  )
}