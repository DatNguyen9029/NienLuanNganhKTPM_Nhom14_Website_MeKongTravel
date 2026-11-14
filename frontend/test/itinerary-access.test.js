import test from 'node:test'
import assert from 'node:assert/strict'
import { getItineraryRoleRedirect } from '../src/pages/itineraries/itinerary-utils.js'

test('chỉ USER được dùng tính năng lịch trình', () => {
  assert.equal(getItineraryRoleRedirect('USER'), null)
  assert.equal(getItineraryRoleRedirect('user'), null)
  assert.equal(getItineraryRoleRedirect('ADMIN'), '/admin')
  assert.equal(getItineraryRoleRedirect('admin'), '/admin')
  assert.equal(getItineraryRoleRedirect(null), '/')
  assert.equal(getItineraryRoleRedirect(''), '/')
})