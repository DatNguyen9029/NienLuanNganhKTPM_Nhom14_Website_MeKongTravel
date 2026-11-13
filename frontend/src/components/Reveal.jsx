import useRevealOnScroll from '../hooks/useRevealOnScroll'

export default function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...props }) {
  const { ref, visible } = useRevealOnScroll()
  const cls = `reveal ${visible ? 'is-visible' : ''} ${className}`.trim()
  return (
    <Tag
      ref={ref}
      className={cls}
      style={{ '--reveal-delay': `${delay}ms` }}
      {...props}
    >
      {children}
    </Tag>
  )
}