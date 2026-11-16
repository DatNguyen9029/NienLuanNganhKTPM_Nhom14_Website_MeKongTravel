// Idempotency-Key do client sinh (UUID) để thao tác tạo không bị lặp khi phản
// hồi bị mất trên đường truyền. Khóa gắn với từng "hành trình tạo" của người dùng:
// cùng cặp người dùng + khóa + endpoint luôn trả lại đúng kết quả lần tạo đầu.
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,79}$/

export function createIdempotencyKey() {
  const uuid = globalThis.crypto?.randomUUID?.()
  return uuid ?? fallbackKey()
}

// Khi crypto.randomUUID không sẵn có (môi trường cũ), ghép ngẫu nhiên + thời gian.
function fallbackKey() {
  const random = () => Math.random().toString(36).slice(2, 10)
  return `mekong-${Date.now().toString(36)}-${random()}${random()}`
}

export function normalizeIdempotencyKey(value) {
  const key = String(value ?? '').trim()
  return IDEMPOTENCY_KEY_PATTERN.test(key) ? key : null
}

export function withIdempotencyKey(value, config = {}) {
  const key = normalizeIdempotencyKey(value)
  if (!key) return config
  return {
    ...config,
    headers: {
      ...(config.headers ?? {}),
      'Idempotency-Key': key,
    },
  }
}
