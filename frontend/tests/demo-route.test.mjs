import assert from 'node:assert/strict'
import test from 'node:test'
import * as model from '../src/components/dioramaModel.ts'

test('the gate preview uses ground-plan distance for the first landmark and the full walk', () => {
  assert.equal(typeof model.demoRouteEstimate, 'function')
  const estimate = model.demoRouteEstimate(.161, 72)
  assert.equal(estimate.firstLandmark, 'Field Safety Area')
  assert.equal(estimate.nextLandmark, 'Computer Laboratory 1 (E107)')
  assert.equal(estimate.firstMeters, 33)
  assert.equal(estimate.remainingMeters, 82)
  assert.equal(estimate.minutes, 2)
  const calibrated = model.demoRouteEstimate(.322, 60)
  assert.equal(calibrated.firstMeters, 66)
  assert.equal(calibrated.remainingMeters, 164)
  assert.equal(calibrated.minutes, 3)
})

test('map marker, route reveal, and directions reach the same destination', () => {
  assert.equal(typeof model.sampleWalk, 'function')
  const start = model.sampleWalk(0)
  const end = model.sampleWalk(1)
  assert.deepEqual([start.x, start.y], model.routePoints[0])
  assert.deepEqual([end.x, end.y], model.routePoints.at(-1))
  assert.equal(start.revealed, 0)
  assert.equal(end.revealed, 1)
  const fieldLeg = model.demoRouteEstimate(.161, 72, .25)
  assert.equal(fieldLeg.firstLandmark, 'Field Safety Area')
  assert.equal(fieldLeg.remainingMeters, 61)
  const arrival = model.demoRouteEstimate(.161, 72, 1)
  assert.equal(arrival.remainingMeters, 0)
  assert.equal(arrival.arrived, true)
})
