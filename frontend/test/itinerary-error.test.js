import test from 'node:test'
import assert from 'node:assert/strict'
import { getItineraryErrorMessage } from '../src/pages/itineraries/itinerary-error.js'

test('itinerary AI failures show actionable localized messages', () => {
  const cases = [
    [{ code: 'AI_TIMEOUT', status: 504 }, /quá thời gian chờ/],
    [{ code: 'AI_RATE_LIMIT', status: 429 }, /giới hạn yêu cầu/],
    [{ code: 'AI_QUOTA_EXCEEDED', status: 429 }, /hạn mức/],
    [{ code: 'AI_PARSE_ERROR', status: 502 }, /dữ liệu lịch trình không hợp lệ/],
    [{ code: 'AI_PROVIDER_ERROR', status: 502 }, /đang gặp sự cố/],
  ]

  for (const [error, expectedMessage] of cases) {
    assert.match(getItineraryErrorMessage(error), expectedMessage)
  }
})

test('unknown provider errors do not expose arbitrary provider messages', () => {
  assert.equal(
    getItineraryErrorMessage({ code: 'AI_PROVIDER_ERROR', message: 'secret=provider-detail' }),
    'Dịch vụ AI đang gặp sự cố. Vui lòng thử lại sau.',
  )
})
