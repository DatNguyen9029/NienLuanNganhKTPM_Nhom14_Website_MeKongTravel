import { useEffect, useRef, useState } from 'react'

export default function useRevealOnScroll(options = {}) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const reduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true)
            observer.unobserve(entry.target)
          }
        })
      },
      { rootMargin: options.rootMargin || '0px 0px -10% 0px', threshold: options.threshold || 0.1 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [options.rootMargin, options.threshold])

  return { ref, visible }
}