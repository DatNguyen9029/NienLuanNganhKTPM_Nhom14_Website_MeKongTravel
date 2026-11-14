import { useEffect, useRef, useState } from 'react'
import usePrefersReducedMotion from './usePrefersReducedMotion'

const supportsIntersectionObserver = typeof IntersectionObserver !== 'undefined'

export default function useRevealOnScroll(options = {}) {
  const ref = useRef(null)
  const prefersReducedMotion = usePrefersReducedMotion()
  const [visible, setVisible] = useState(() => (
    prefersReducedMotion || !supportsIntersectionObserver
  ))

  const shouldReveal = visible || prefersReducedMotion
  const rootMargin = options.rootMargin || '0px 0px -10% 0px'
  const threshold = options.threshold || 0.1

  useEffect(() => {
    const node = ref.current
    if (!node || shouldReveal) return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.unobserve(entry.target)
          }
        })
      },
      { rootMargin, threshold },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [rootMargin, threshold, shouldReveal])

  return { ref, visible: shouldReveal }
}