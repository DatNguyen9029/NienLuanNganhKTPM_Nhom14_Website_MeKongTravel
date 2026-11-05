import { Button } from 'antd'
import { useLinkClickHandler } from 'react-router-dom'

export default function LinkButton({ to, state, children, target, onClick, ...buttonProps }) {
  const handleNavigation = useLinkClickHandler(to, { state, target })

  const handleClick = (event) => {
    onClick?.(event)
    if (!event.defaultPrevented) handleNavigation(event)
  }

  return (
    <Button
      {...buttonProps}
      href={typeof to === 'string' ? to : undefined}
      target={target}
      onClick={handleClick}
    >
      {children}
    </Button>
  )
}
