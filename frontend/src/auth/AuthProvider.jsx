import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './auth-context'
import { AUTH_EXPIRED_EVENT } from '../lib/auth-events.js'

const getStoredUser = () => {
  if (!localStorage.getItem('accessToken')) {
    localStorage.removeItem('authUser')
    return null
  }

  const rawUser = localStorage.getItem('authUser')
  if (!rawUser) return null

  try {
    return JSON.parse(rawUser)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    localStorage.removeItem('authUser')
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser)
  const [logoutRedirectPending, setLogoutRedirectPending] = useState(false)

  useEffect(() => {
    const handleAuthExpired = () => {
      localStorage.removeItem('accessToken')
      localStorage.removeItem('authUser')
      setUser(null)
      setLogoutRedirectPending(false)
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
  }, [])

  const setSession = useCallback((accessToken, nextUser) => {
    localStorage.setItem('accessToken', accessToken)
    localStorage.setItem('authUser', JSON.stringify(nextUser))
    setLogoutRedirectPending(false)
    setUser(nextUser)
  }, [])

  const clearSession = useCallback(({ redirectHome = false } = {}) => {
    localStorage.removeItem('accessToken')
    localStorage.removeItem('authUser')
    setLogoutRedirectPending(redirectHome)
    setUser(null)
  }, [])

  const resetLogoutRedirect = useCallback(() => setLogoutRedirectPending(false), [])

  const value = useMemo(
    () => ({
      user,
      role: user?.ND_VAI_TRO ?? user?.role ?? null,
      logoutRedirectPending,
      setSession,
      clearSession,
      resetLogoutRedirect,
    }),
    [clearSession, logoutRedirectPending, resetLogoutRedirect, setSession, user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
