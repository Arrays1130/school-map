import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const graph = JSON.parse(readFileSync(new URL('../src/campus-graph.json', import.meta.url), 'utf8'))
globalThis.window = { CAMPUS_NODES: graph.nodes }
await import('../src/legacy/liveview-app.js')

test('only complete checkpoint codes change the selected location', () => {
  const scans = []
  const messages = []
  const scanner = {
    relocalizeToNode: id => scans.push(id),
    showToast: text => messages.push(text),
  }
  const scan = raw => window.CampusNavigationApp.prototype.handleQrPayload.call(scanner, raw)
  const checkpoints = graph.nodes.filter(node => node.qrCode)
  for (const node of checkpoints) scan(node.qrCode)
  assert.deepEqual(scans, checkpoints.map(node => node.id))
  for (const value of ['Campus guide: ILINK_GUARD', 'ILINK_GUARD annex', '', null]) scan(value)
  assert.equal(scans.length, checkpoints.length)
  assert.equal(messages.length, 4)
  scan('  ilink_guard  ')
  assert.equal(scans.at(-1), 'guard_house')
})
