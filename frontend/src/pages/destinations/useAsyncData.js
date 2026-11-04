import { useCallback, useEffect, useState } from 'react'

// Tải dữ liệu theo hàm fetcher (đã useCallback ở nơi gọi). Mỗi lần fetcher đổi hoặc gọi reload()
// thì tải lại; request cũ bị hủy để kết quả chậm không ghi đè kết quả mới.
// Dữ liệu lần trước được giữ trong lúc tải để danh sách không bị nháy trống.
export default function useAsyncData(fetcher) {
  const [reloadToken, setReloadToken] = useState(0)
  const [state, setState] = useState({ source: null, token: -1, data: null, error: null })

  useEffect(() => {
    const controller = new AbortController()
    fetcher(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ source: fetcher, token: reloadToken, data, error: null })
      },
      (error) => {
        if (controller.signal.aborted || error?.code === 'ERR_CANCELED') return
        setState((previous) => ({ source: fetcher, token: reloadToken, data: previous.data, error }))
      },
    )
    return () => controller.abort()
  }, [fetcher, reloadToken])

  const reload = useCallback(() => setReloadToken((token) => token + 1), [])
  const loading = state.source !== fetcher || state.token !== reloadToken

  return { data: state.data, error: loading ? null : state.error, loading, reload }
}
