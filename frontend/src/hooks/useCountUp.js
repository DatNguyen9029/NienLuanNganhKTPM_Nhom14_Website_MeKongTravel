import { useEffect, useState } from 'react'
import usePrefersReducedMotion from './usePrefersReducedMotion'

const easeOutCubic = (progress) => 1 - Math.pow(1 - progress, 3)

export default function useCountUp(target, duration = 700) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const [animatedValue, setAnimatedValue] = useState(0)

  const numericTarget = Number(target)
  // Giá trị giảm chuyển động được trả trực tiếp khi render thay vì setState
  // đồng bộ trong effect.
  const shouldAnimate = !prefersReducedMotion
    && Number.isFinite(numericTarget)
    && duration > 0

  useEffect(() => {
    if (!shouldAnimate) return undefined

    let frame = 0
    const start = performance.now()
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      setAnimatedValue(Math.round(numericTarget * easeOutCubic(progress)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [numericTarget, duration, shouldAnimate])

  return shouldAnimate ? animatedValue : target
}