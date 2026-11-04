export function getItineraryErrorMessage(error) {
  if (error?.kind === 'timeout' || error?.code === 'ECONNABORTED' || error?.code === 'AI_TIMEOUT') {
    return 'Yêu cầu đã quá thời gian chờ. Vui lòng thử lại.'
  }
  if (error?.code === 'AI_RATE_LIMIT' || error?.code === 'AI_QUOTA_EXCEEDED' || error?.status === 429) {
    return 'Dịch vụ AI đang giới hạn yêu cầu hoặc đã đạt hạn mức. Vui lòng chờ một chút rồi thử lại.'
  }
  if (error?.code === 'AI_PARSE_ERROR' || error?.kind === 'invalid_response') {
    return 'AI trả về dữ liệu lịch trình không hợp lệ. Vui lòng thử lại.'
  }
  if (error?.code === 'AI_PROVIDER_ERROR') {
    return 'Dịch vụ AI đang gặp sự cố. Vui lòng thử lại sau.'
  }
  return error?.message || 'Chưa thể tạo lịch trình. Vui lòng thử lại.'
}
