import assert from 'node:assert/strict'
import test from 'node:test'
import { buildManeuvers, nextManeuver } from '../src/legacy/routeGuidance.js'

const hall = (id, x, y, floor = 1) => ({ id, x, y, floor, name: 'Pathway', type: 'hallway' })
const room = (id, x, y, floor = 1) => ({ id, x, y, floor, name: id, type: 'room' })

test('distance counts the remaining corridor to the actual turn, using the active scale', () => {
  const nodes = [hall('start', 0, 0), hall('doorway', 10, 0), hall('corner', 30, 0), room('Library', 30, 10)]
  const maneuvers = buildManeuvers(nodes)
  const guidance = nextManeuver(maneuvers, nodes, 0, [0, 4], 0.5)
  assert.equal(guidance.current.type, 'left')
  assert.equal(guidance.current.index, 2)
  assert.equal(guidance.distance, 13)
  assert.equal(guidance.following.type, 'arrive')
  assert.match(guidance.current.detail, /Library/)
  assert.equal(nextManeuver(maneuvers, nodes, 0, [0, 4], 1).distance, 26)
  assert.equal(nextManeuver(maneuvers, nodes, 2, [0, 30], 1).distance, 0)
  assert.equal(nextManeuver(maneuvers, nodes, 2, [3, 30], 1).current.type, 'arrive')
})

test('the stair instruction stays active on the connecting leg and identifies the landing', () => {
  const stairs = { ...hall('stairs', 10, 0), type: 'stairs', name: 'Entrance Stairs', zone: 'F' }
  const nodes = [hall('start', 0, 0), stairs, hall('landing', 12, 2, 2), room('Classroom F204', 20, 2, 2)]
  const maneuvers = buildManeuvers(nodes)
  const approaching = nextManeuver(maneuvers, nodes, 0, [0, 1], 1)
  assert.equal(approaching.distance, 9)
  assert.match(approaching.current.title, /up.*floor 2/i)
  assert.match(approaching.current.detail, /Entrance Stairs/)
  assert.equal(nextManeuver(maneuvers, nodes, 1, [1, 11], 1).current.type, 'stairs')
  assert.equal(nextManeuver(maneuvers, nodes, 2, [2, 12], 1).current.type, 'arrive')
  const descending = buildManeuvers([...nodes].reverse())
  assert.match(descending.find(step => step.type === 'stairs').title, /down.*floor 1/i)
})

test('a single-node route has a named arrival with no following instruction', () => {
  const nodes = [room('Office', 2, 3)]
  const guidance = nextManeuver(buildManeuvers(nodes), nodes, 0, [3, 2], 1)
  assert.equal(guidance.current.type, 'arrive')
  assert.match(guidance.current.detail, /Office/)
  assert.equal(guidance.distance, 0)
  assert.equal(guidance.following, undefined)
})

test('GPS can select the outbound leg while the walker is still approaching its corner', () => {
  const nodes = [hall('start', 0, 0), hall('corner', 10, 0), room('Canteen', 10, -10)]
  const steps = buildManeuvers(nodes)
  const inbound = nextManeuver(steps, nodes, 1, [0, 7], 1)
  assert.equal(inbound.current.type, 'right')
  assert.equal(inbound.distance, 3)
  const outbound = nextManeuver(steps, nodes, 1, [-3, 10], 1)
  assert.equal(outbound.current.type, 'arrive')
  assert.equal(outbound.distance, 7)
})

test('upcoming turns identify the zone of the named campus landmark', () => {
  const nodes = [hall('start', 0, 0), hall('corner', 10, 0), { ...room('Clinic', 10, -10), zone: 'C' }]
  const steps = buildManeuvers(nodes)
  assert.equal(steps[0].area, 'Zone C')
})
