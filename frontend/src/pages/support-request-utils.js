import { withIdempotencyKey } from '../lib/idempotency.js'

export const SUPPORT_TITLE_MIN_LENGTH = 5
export const SUPPORT_TITLE_MAX_LENGTH = 200
export const SUPPORT_CONTENT_MIN_LENGTH = 10
export const SUPPORT_CONTENT_MAX_LENGTH = 1000
export const MAX_SUPPORT_ATTACHMENTS = 3
export const MAX_SUPPORT_ATTACHMENT_SIZE = 5 * 1024 * 1024

export function getSupportStatusLabel(status) {
  const labels = {
    CHO_XU_LY: 'Chờ xử lý',
    DANG_XU_LY: 'Đang xử lý',
    DA_XU_LY: 'Đã xử lý',
    TU_CHOI: 'Từ chối',
  }
  return labels[String(status ?? '').toUpperCase()] || 'Không xác định'
}

const attachmentTypes = {
  jpg: {
    extensions: ['jpg', 'jpeg'],
    mimeTypes: ['image/jpeg', 'image/jpg'],
    signature: [0xff, 0xd8, 0xff],
  },
  png: {
    extensions: ['png'],
    mimeTypes: ['image/png'],
    signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  pdf: {
    extensions: ['pdf'],
    mimeTypes: ['application/pdf'],
    signature: [0x25, 0x50, 0x44, 0x46, 0x2d],
  },
}

const safeRetryCodes = new Set([
  'ATTACHMENT_UPLOAD_INVALID',
  'VALIDATION_ERROR',
])

const trimText = (value) => String(value ?? '').trim()

export function getSupportRoleRedirect(role) {
  const normalizedRole = String(role ?? '').toUpperCase()
  if (normalizedRole === 'USER') return null
  if (normalizedRole === 'ADMIN') return '/admin/support'
  return '/'
}

export function validateSupportText(value, { field, min, max }) {
  const normalized = trimText(value)
  if (!normalized) return `${field} là bắt buộc.`
  if (normalized.length < min) return `${field} phải có ít nhất ${min} ký tự.`
  if (normalized.length > max) return `${field} không được vượt quá ${max} ký tự.`
  return null
}

export function validateSupportFields(values = {}) {
  const normalized = {
    tieuDe: trimText(values.tieuDe),
    noiDung: trimText(values.noiDung),
  }
  const errors = {}
  const titleError = validateSupportText(normalized.tieuDe, {
    field: 'Tiêu đề',
    min: SUPPORT_TITLE_MIN_LENGTH,
    max: SUPPORT_TITLE_MAX_LENGTH,
  })
  const contentError = validateSupportText(normalized.noiDung, {
    field: 'Nội dung',
    min: SUPPORT_CONTENT_MIN_LENGTH,
    max: SUPPORT_CONTENT_MAX_LENGTH,
  })
  if (titleError) errors.tieuDe = titleError
  if (contentError) errors.noiDung = contentError
  return { normalized, errors, isValid: Object.keys(errors).length === 0 }
}

export function getAttachmentExtension(fileName) {
  const match = String(fileName ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)
  return match?.[1] || ''
}

export function detectAttachmentKind(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : new Uint8Array(input || new ArrayBuffer(0))
  return Object.entries(attachmentTypes).find(([, type]) => (
    type.signature.every((value, index) => bytes[index] === value)
  ))?.[0] || null
}

export function validateAttachmentMetadata(file) {
  if (!file) return 'Tệp không hợp lệ.'
  const extension = getAttachmentExtension(file.name)
  const type = Object.values(attachmentTypes).find((candidate) => (
    candidate.extensions.includes(extension)
  ))
  if (!type) return 'Chỉ chấp nhận tệp JPG, PNG hoặc PDF.'
  if (file.type && !type.mimeTypes.includes(file.type.toLowerCase())) {
    return 'Định dạng tệp không khớp với phần mở rộng.'
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return 'Tệp không được để trống.'
  if (file.size > MAX_SUPPORT_ATTACHMENT_SIZE) return 'Mỗi tệp không được vượt quá 5 MiB.'
  return null
}

export async function validateAttachmentFile(file) {
  const metadataError = validateAttachmentMetadata(file)
  if (metadataError) return metadataError
  if (typeof file.slice !== 'function') return 'Không thể đọc nội dung tệp.'

  try {
    const signatureBuffer = await file.slice(0, 8).arrayBuffer()
    const detectedKind = detectAttachmentKind(signatureBuffer)
    const extension = getAttachmentExtension(file.name)
    const expectedKind = extension === 'jpeg' ? 'jpg' : extension
    if (!detectedKind || detectedKind !== expectedKind) {
      return 'Nội dung tệp không đúng định dạng JPG, PNG hoặc PDF.'
    }
    return null
  } catch {
    return 'Không thể đọc nội dung tệp.'
  }
}

export async function validateAttachmentSelection(files = []) {
  if (files.length > MAX_SUPPORT_ATTACHMENTS) {
    return { isValid: false, error: 'Mỗi yêu cầu chỉ được chọn tối đa 3 tệp.' }
  }
  for (const file of files) {
    const error = await validateAttachmentFile(file)
    if (error) return { isValid: false, error, file }
  }
  return { isValid: true, error: null }
}

export function formatAttachmentSize(size) {
  const bytes = Math.max(0, Number(size) || 0)
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

export function createSubmissionLock() {
  let locked = false
  return {
    acquire() {
      if (locked) return false
      locked = true
      return true
    },
    release() {
      locked = false
    },
    isLocked() {
      return locked
    },
  }
}

export function isUncertainRequestError(error) {
  return error?.kind === 'network'
    || error?.kind === 'timeout'
    || error?.kind === 'server'
    || Number(error?.status) >= 500
}

export function classifyAttachmentError(error) {
  if (isUncertainRequestError(error)) {
    return { outcome: 'uncertain', canRetry: false }
  }
  return {
    outcome: 'failed',
    canRetry: safeRetryCodes.has(error?.code),
  }
}

export async function createSupportRequest(client, values, { idempotencyKey } = {}) {
  const { normalized, errors, isValid } = validateSupportFields(values)
  if (!isValid) {
    const error = new Error('Dữ liệu yêu cầu hỗ trợ không hợp lệ.')
    error.code = 'CLIENT_VALIDATION_ERROR'
    error.details = Object.entries(errors).map(([field, message]) => ({ field, message }))
    throw error
  }

  const { data } = await client.post('/support', normalized, withIdempotencyKey(idempotencyKey))
  const supportRequest = data?.supportRequest
  if (!supportRequest?.YCHT_MA) {
    const error = new Error('Máy chủ trả về yêu cầu hỗ trợ không hợp lệ.')
    error.code = 'INVALID_SUPPORT_RESPONSE'
    error.status = 502
    error.kind = 'server'
    throw error
  }
  return supportRequest
}

export async function uploadSupportAttachment(client, supportRequestId, file) {
  if (!supportRequestId) throw new Error('Mã yêu cầu hỗ trợ không hợp lệ.')
  const formData = new FormData()
  formData.append('file', file, file.name)
  const { data } = await client.postForm(
    `/support/${encodeURIComponent(supportRequestId)}/attachments`,
    formData,
  )
  if (!data?.attachment?.TEP_MA) {
    const error = new Error('Máy chủ trả về tệp đính kèm không hợp lệ.')
    error.code = 'INVALID_ATTACHMENT_RESPONSE'
    error.status = 502
    error.kind = 'server'
    throw error
  }
  return data.attachment
}

export async function uploadAttachmentsSequentially(
  client,
  supportRequestId,
  files,
  { onProgress } = {},
) {
  const results = []
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index]
    onProgress?.({ phase: 'uploading', index, total: files.length, file, results: [...results] })
    try {
      const attachment = await uploadSupportAttachment(client, supportRequestId, file)
      results.push({ file, outcome: 'success', canRetry: false, attachment })
    } catch (error) {
      results.push({ file, error, ...classifyAttachmentError(error) })
    }
    onProgress?.({ phase: 'processed', index, total: files.length, file, results: [...results] })
  }
  return results
}

export async function submitSupportRequest(
  client,
  values,
  files = [],
  { onCreated, onProgress, idempotencyKey } = {},
) {
  const supportRequest = await createSupportRequest(client, values, { idempotencyKey })
  onCreated?.(supportRequest)
  const attachmentResults = await uploadAttachmentsSequentially(
    client,
    supportRequest.YCHT_MA,
    files,
    { onProgress },
  )
  return { supportRequest, attachmentResults }
}

export async function retryFailedAttachments(
  client,
  supportRequestId,
  previousResults,
  { onProgress } = {},
) {
  const retryable = previousResults.filter((result) => (
    result.outcome === 'failed' && result.canRetry
  ))
  const retried = await uploadAttachmentsSequentially(
    client,
    supportRequestId,
    retryable.map((result) => result.file),
    { onProgress },
  )
  let retryIndex = 0
  return previousResults.map((result) => {
    if (result.outcome !== 'failed' || !result.canRetry) return result
    const replacement = retried[retryIndex]
    retryIndex += 1
    return replacement
  })
}

export function summarizeAttachmentResults(results = []) {
  return results.reduce((summary, result) => {
    summary[result.outcome] = (summary[result.outcome] || 0) + 1
    return summary
  }, { success: 0, failed: 0, uncertain: 0 })
}
