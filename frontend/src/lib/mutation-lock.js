// Khóa submit dùng chung cho các mutation có thể bị bấm lặp hoặc gửi song song.
// Khóa theo key (mã bản ghi/hành động) để hai bản ghi khác nhau vẫn thao tác được.
const normalizeKey = (value) => (value == null ? '' : String(value).trim())

export function createMutationLock() {
  const activeKeys = new Set()
  return {
    acquire(key) {
      const normalizedKey = normalizeKey(key)
      if (!normalizedKey || activeKeys.has(normalizedKey)) return false
      activeKeys.add(normalizedKey)
      return true
    },
    release(key) {
      activeKeys.delete(normalizeKey(key))
    },
    has(key) {
      return activeKeys.has(normalizeKey(key))
    },
  }
}
