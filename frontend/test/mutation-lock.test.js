import test from 'node:test'
import assert from 'node:assert/strict'
import { createMutationLock } from '../src/lib/mutation-lock.js'

test('khóa mutation chặn key đang xử lý và mở lại sau khi release', () => {
  const lock = createMutationLock()

  assert.equal(lock.acquire('itinerary:create'), true)
  assert.equal(lock.acquire('itinerary:create'), false)
  assert.equal(lock.has('itinerary:create'), true)

  lock.release('itinerary:create')
  assert.equal(lock.has('itinerary:create'), false)
  assert.equal(lock.acquire('itinerary:create'), true)
})

test('khóa mutation cho phép thao tác song song trên bản ghi khác nhau', () => {
  const lock = createMutationLock()

  assert.equal(lock.acquire('destination:1'), true)
  assert.equal(lock.acquire('destination:2'), true)
  assert.equal(lock.acquire(''), false)
  assert.equal(lock.acquire(null), false)

  lock.release('destination:1')
  assert.equal(lock.has('destination:1'), false)
  assert.equal(lock.has('destination:2'), true)
})
