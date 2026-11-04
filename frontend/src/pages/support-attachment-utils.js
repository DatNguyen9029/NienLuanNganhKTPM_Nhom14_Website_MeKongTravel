export async function downloadSupportAttachment(
  client,
  attachment,
  {
    documentRef = globalThis.document,
    urlApi = globalThis.URL,
    schedule = globalThis.setTimeout,
  } = {},
) {
  const attachmentId = String(attachment?.TEP_MA ?? '').trim()
  const fileName = String(attachment?.TEP_TEN || 'tep-dinh-kem').trim() || 'tep-dinh-kem'
  if (!attachmentId) throw new Error('Mã tệp đính kèm không hợp lệ.')

  const { data } = await client.get(
    `/support/attachments/${encodeURIComponent(attachmentId)}/download`,
    { responseType: 'blob' },
  )
  const blob = data instanceof Blob
    ? data
    : new Blob([data], { type: attachment?.TEP_LOAI_MIME || 'application/octet-stream' })
  const objectUrl = urlApi.createObjectURL(blob)
  const anchor = documentRef.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName
  anchor.style.display = 'none'
  documentRef.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  schedule(() => urlApi.revokeObjectURL(objectUrl), 0)
  return { fileName, size: blob.size }
}
