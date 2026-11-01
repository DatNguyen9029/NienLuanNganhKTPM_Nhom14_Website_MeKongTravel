export const AUTH_EXPIRED_EVENT = 'mekong:auth-expired'

export function notifyAuthExpired(error) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: error }))
  }
}
