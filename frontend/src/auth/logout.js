export async function performLogout({
  requestLogout,
  clearSession,
  navigate,
  onRequestError,
  onSuccess,
}) {
  try {
    await requestLogout()
    onSuccess?.()
  } catch (error) {
    onRequestError?.(error)
  } finally {
    clearSession({ redirectHome: true })
    navigate('/', { replace: true })
  }
}
