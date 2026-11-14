import { useSyncExternalStore } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const getMediaQuery = () => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION_QUERY)
    : null
)

const subscribe = (onChange) => {
  const mediaQuery = getMediaQuery()
  if (!mediaQuery) return () => {}

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onChange)
    return () => mediaQuery.removeEventListener('change', onChange)
  }

  // Safari < 14 chỉ có API addListener/removeListener.
  mediaQuery.addListener(onChange)
  return () => mediaQuery.removeListener(onChange)
}

const getSnapshot = () => Boolean(getMediaQuery()?.matches)
const getServerSnapshot = () => false

// Đọc trực tiếp media query bằng useSyncExternalStore: không setState trong
// effect nên không gây thêm một vòng render khi mount.
export default function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}