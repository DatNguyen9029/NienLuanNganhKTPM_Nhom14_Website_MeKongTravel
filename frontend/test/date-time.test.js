import test from 'node:test'
import assert from 'node:assert/strict'
import { formatVietnamDate } from '../src/lib/date-time.js'

test('formatVietnamDate always formats API timestamps in Vietnam time', () => {
  const timestamp = '2026-11-04T15:00:00.000Z'
  assert.equal(formatVietnamDate(timestamp, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }), '22:00')
  assert.equal(formatVietnamDate(timestamp, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }), '04/11/2026')
})

test('formatVietnamDate returns null for missing or invalid values', () => {
  assert.equal(formatVietnamDate(null, { dateStyle: 'short' }), null)
  assert.equal(formatVietnamDate('not-a-date', { dateStyle: 'short' }), null)
})
