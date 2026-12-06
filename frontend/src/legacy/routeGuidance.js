const cachedManeuvers = new WeakMap()

function length(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function turnAt(previous, corner, next) {
  const ax = corner.x - previous.x, ay = corner.y - previous.y
  const bx = next.x - corner.x, by = next.y - corner.y
  const angle = Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180 / Math.PI
  if (Math.abs(angle) > 150) return 'back'
  if (angle > 35) return 'left'
  if (angle < -35) return 'right'
  return null
}

function describeLandmark(preposition, place) {
  const zone = place.zone && place.zone !== 'PATH' ? place.zone : null
  const area = zone ? (zone === 'JPDD' ? zone : `Zone ${zone}`) : `Floor ${place.floor || 1}`
  return { detail: `${preposition} ${place.name}`, area }
}

function landmarkAt(nodes, index, graph) {
  const vertex = nodes[index]
  if (vertex.type !== 'hallway' || vertex.name !== 'Pathway') return describeLandmark('At', vertex)
  // Room doors are connected to their hallway waypoint in the campus graph.
  let nearby = null
  let shortest = 50
  for (const edge of graph?.adjacency.get(vertex.id) || []) {
    const place = graph.getNode(edge.to)
    if (!place || place.floor !== vertex.floor || place.type === 'hallway') continue
    const distance = length(vertex, place)
    if (distance < shortest) {
      nearby = place
      shortest = distance
    }
  }
  if (nearby) return describeLandmark('By', nearby)
  const ahead = nodes.slice(index + 1).find(node => node.name !== 'Pathway') || nodes.at(-1)
  return describeLandmark('Toward', ahead)
}

// A maneuver belongs to the junction where the walker changes direction.
export function buildManeuvers(nodes, graph) {
  const steps = []
  const titles = { left: 'Turn left', right: 'Turn right', back: 'Make a U-turn' }
  for (let i = 0; i < nodes.length; i++) {
    const previous = nodes[i - 1], here = nodes[i], next = nodes[i + 1]
    if (!next) {
      steps.push({ index: i, type: 'arrive', title: here.type === 'room' ? 'Enter the room' : 'Arrive at destination', detail: here.name })
    } else if (here.floor !== next.floor) {
      const stair = here.type === 'stairs' ? here : next.type === 'stairs' ? next : null
      const direction = next.floor > here.floor ? 'up' : 'down'
      steps.push({ index: i, type: 'stairs', title: `Stairs ${direction} to floor ${next.floor}`, detail: stair?.name || `Floor ${here.floor} landing` })
    } else if (previous && previous.floor === here.floor) {
      const type = turnAt(previous, here, next)
      if (type) steps.push({ index: i, type, title: titles[type], ...landmarkAt(nodes, i, graph) })
    }
  }
  return steps
}

export function nextManeuver(steps, nodes, index, [y, x], scale) {
  const here = nodes[index]
  const offsetX = x - here.x, offsetY = y - here.y
  const offset = Math.hypot(offsetX, offsetY)
  // The GPS controller advances its index at 78% of a leg. The fix may still
  // point down the inbound corridor, especially after its position is smoothed.
  const projection = neighbor => neighbor
    ? (offsetX * (neighbor.x - here.x) + offsetY * (neighbor.y - here.y)) / (length(here, neighbor) || 1)
    : 0
  const approaching = projection(nodes[index - 1]) > Math.max(0, projection(nodes[index + 1]))
  const currentIndex = steps.findIndex(step => step.index > index ||
    (step.index === index && (step.type === 'stairs' || step.type === 'arrive' || approaching || offset * scale < 1)))
  const current = steps[currentIndex]
  if (!current) return null
  let gridDistance = approaching ? offset : 0
  if (current.index > index) {
    const next = nodes[index + 1]
    gridDistance = approaching ? offset + length(here, next) : Math.hypot(next.x - x, next.y - y)
    for (let i = index + 1; i < current.index; i++) gridDistance += length(nodes[i], nodes[i + 1])
  }
  return { current, following: steps[currentIndex + 1], distance: gridDistance * scale }
}

function setText(id, value) {
  const element = document.getElementById(id)
  if (element && element.textContent !== value) element.textContent = value
}

export function updateRouteGuidance(app, remainingMeters) {
  const route = app.activeRoute
  const banner = document.getElementById('transit-banner')
  if (!route?.nodes.length || !banner) return
  let steps = cachedManeuvers.get(route)
  if (!steps) {
    steps = buildManeuvers(route.nodes, app.graph)
    cachedManeuvers.set(route, steps)
  }
  const config = window.CAMPUS_CONFIG
  const guidance = nextManeuver(steps, route.nodes, app.currentStepIndex, app.currentUserLatLng, config.pixelsToMeters)
  if (!guidance) return
  const { current, following, distance } = guidance
  const destination = route.nodes.at(-1)
  const key = `${route.nodes[current.index].id}|${current.type}|${current.title}|${current.detail}|${following?.title}|${following?.detail}|${following?.area}`
  if (banner.dataset.step !== key) {
    banner.dataset.step = key
    document.getElementById('transit-current-icon')?.setAttribute('href', `#transit-symbol-${current.type}`)
    setText('transit-instruction', current.title)
    setText('transit-landmark', current.detail)
    setText('transit-announcement', `${current.title}. ${current.detail}`)
    const content = document.getElementById('transit-step')
    if (content?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      content.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' })
    }
    const then = document.getElementById('transit-then')
    if (then) then.hidden = !following
    if (following) {
      let hint = following.title
      if (following.type === 'arrive') hint = `Arrive at ${following.detail}`
      else if (following.area) hint += ` · ${following.area}`
      setText('transit-following', hint)
      document.getElementById('transit-following-icon')?.setAttribute('href', `#transit-symbol-${following.type}`)
    }
  }
  setText('transit-distance', distance < 1 ? 'Now' : app.formatMeters(distance))
  const badge = document.getElementById('transit-floor-badge')
  const floor = String(destination.floor || 1)
  if (badge && badge.dataset.floor !== floor) {
    badge.dataset.floor = floor
    badge.textContent = `${floor}F`
    badge.setAttribute('aria-label', `Destination on floor ${floor}`)
    badge.title = `Destination on floor ${floor}`
  }
  const eta = Math.ceil(remainingMeters / config.walkMetersPerMinute)
  const left = Math.max(0, Math.round(remainingMeters)) + ' m'
  const origin = app.graph.getNode(app.currentStartNodeId)
  const fromName = origin ? app.shortPlaceName(origin) : 'here'
  setText('bottom-card-dest-sub', `${app.isAutoWalking ? 'Preview · ' : ''}From ${fromName} · ${eta} min · ${left}`)
}
