import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import floorPlan from '../assets/building-e-plan.jpg'
import campus from '../campus-graph.json' with { type: 'json' }

const ORIGIN_X = 511
const ORIGIN_Z = 222
const WORLD_SCALE = 0.1
const HEIGHT_SCALE = 0.148

const stops = ['jpdd_sublobby', 'h_sub', 'field_safety', 'h_fin', 'h_e110', 'h_e109', 'h_e108', 'h_e107', 'comlab_1']
const groundNodes = new Map(campus.nodes.filter(n => n.floor === 1).map(n => [n.id, n]))
const routeWorldPoints = stops.map(id => {
  const n = groundNodes.get(id)!
  return new THREE.Vector3((n.x - ORIGIN_X) * WORLD_SCALE, 0.055, (500 - n.y - ORIGIN_Z) * WORLD_SCALE)
})
// End the visible route cleanly on the doorway threshold in front of E107.
routeWorldPoints[routeWorldPoints.length - 1] = new THREE.Vector3(0, 0.055, 0.88)

const campusTrees = [
  [435, 187, 7], [481, 260, 6], [510, 264, 8], [636, 289, 6], [719, 204, 7],
  [745, 206, 5], [793, 207, 7], [835, 248, 7], [835, 272, 6], [840, 327, 7],
  [752, 354, 7], [866, 413, 7], [912, 431, 6], [682, 367, 6],
] as const

function toWorldX(cx: number) { return (cx - ORIGIN_X) * WORLD_SCALE }
function toWorldZ(cz: number) { return (cz - ORIGIN_Z) * WORLD_SCALE }

function smoothstep(t: number) {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function mixVec(a: THREE.Vector3, b: THREE.Vector3, t: number, out = new THREE.Vector3()) {
  return out.copy(a).lerp(b, smoothstep(t))
}

function ArrivalApproach() {
  return (
    <div className="arrival-approach" aria-hidden="true">
      <div className="arrival-approach-pill">
        <span className="arrival-approach-dot" />
        <span>Tracing 3D route · Sub Lobby → E107</span>
      </div>
    </div>
  )
}

function paintPlaqueCanvas(canvas: HTMLCanvasElement, verified: boolean) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width, H = canvas.height
  ctx.clearRect(0, 0, W, H)

  const plate = ctx.createLinearGradient(0, 0, W, H)
  plate.addColorStop(0, '#101b2d')
  plate.addColorStop(0.55, '#0b1322')
  plate.addColorStop(1, '#142238')
  ctx.fillStyle = plate
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
  ctx.fillRect(0, 0, W, 3)

  ctx.fillStyle = verified ? '#34d399' : '#f5c469'
  ctx.fillRect(0, 0, 14, H)

  ctx.fillStyle = '#f8fafc'
  ctx.textBaseline = 'middle'
  ctx.font = '700 84px Sora, Figtree, system-ui, sans-serif'
  ctx.fillText('E107', 44, H * 0.48)

  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
  ctx.fillRect(306, 44, 2, H - 88)

  ctx.fillStyle = '#e2e8f0'
  ctx.font = '700 40px Sora, Figtree, system-ui, sans-serif'
  ctx.fillText('COMPUTER LAB 1', 336, H * 0.37)

  ctx.fillStyle = verified ? '#6ee7b7' : '#93c5fd'
  ctx.font = '600 24px Figtree, system-ui, sans-serif'
  ctx.fillText(verified ? 'BUILDING E · DOOR VERIFIED' : 'BUILDING E · GROUND FLOOR', 336, H * 0.67)

  ctx.beginPath()
  ctx.arc(W - 46, H * 0.37, 10, 0, Math.PI * 2)
  ctx.fillStyle = verified ? '#34d399' : '#60a5fa'
  ctx.fill()
}

/** Builds a unified 3D East Campus diorama with the glowing route, walking student, and Building E E107 doorway. */
function buildUnifiedCampusArrival(scene: THREE.Scene) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const basicMaterials = new Set<THREE.Material>()
  const textures: THREE.Texture[] = []

  function mesh(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    opts?: { roughness?: number, metalness?: number, emissive?: string, emissiveIntensity?: number },
  ) {
    geometries.add(geometry)
    const key = `${color}|${opts?.roughness ?? .72}|${opts?.metalness ?? .08}|${opts?.emissive ?? ''}|${opts?.emissiveIntensity ?? 0}`
    let material = materials.get(key)
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color,
        roughness: opts?.roughness ?? .72,
        metalness: opts?.metalness ?? .08,
        emissive: opts?.emissive ?? '#000000',
        emissiveIntensity: opts?.emissiveIntensity ?? 0,
      })
      materials.set(key, material)
    }
    const object = new THREE.Mesh(geometry, material)
    object.position.set(x, y, z)
    parent.add(object)
    return object
  }

  function box(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    radius = .018,
    opts?: { roughness?: number, metalness?: number, emissive?: string, emissiveIntensity?: number },
  ) {
    const r = radius > 0 ? Math.min(radius, w / 2, h / 2, d / 2) : 0
    const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)
    return mesh(parent, geo, color, x, y, z, opts)
  }

  function oval(parent: THREE.Object3D, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string) {
    const object = mesh(parent, new THREE.SphereGeometry(1, 20, 14), color, x, y, z)
    object.scale.set(rx, ry, rz)
    return object
  }

  function limb(parent: THREE.Object3D, start: THREE.Vector3, end: THREE.Vector3, radius: number, color: string) {
    const direction = end.clone().sub(start)
    const part = mesh(parent, new THREE.CapsuleGeometry(radius, direction.length(), 4, 12), color, 0, 0, 0)
    part.position.copy(start).lerp(end, .5)
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
  }

  const texture = (canvas: HTMLCanvasElement) => {
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    textures.push(map)
    return map
  }

  // 1. Campus Ground Plinth (matches East Campus coordinates in campus-graph / dioramaModel)
  const slabCenterX = toWorldX(420 + 527 / 2)
  const slabCenterZ = toWorldZ(119 + 352 / 2)
  box(scene, slabCenterX, -0.32, slabCenterZ, 53.2, 0.54, 35.6, '#1a2330', 0.08, { roughness: 0.65, metalness: 0.18 })
  box(scene, slabCenterX, -0.025, slabCenterZ, 52.6, 0.05, 35.0, '#8d9991', 0.02, { roughness: 0.88 })

  // Field Safety Area (green athletic field + turf bands)
  const fieldX = toWorldX(714 + 126 / 2)
  const fieldZ = toWorldZ(211 + 140 / 2)
  box(scene, fieldX, 0.008, fieldZ, 12.6, 0.016, 14.0, '#6a876c', 0.01, { roughness: 0.9 })
  for (let i = 0; i < 5; i++) {
    box(scene, toWorldX(718 + i * 24 + 6), 0.014, fieldZ, 1.2, 0.008, 12.9, '#759376', 0, { roughness: 0.9 })
  }

  // Building E / Courtyard plaza & walkways
  box(scene, toWorldX(443 + 214 / 2), 0.008, toWorldZ(260 + 75 / 2), 21.4, 0.016, 7.5, '#a3aca3', 0.01, { roughness: 0.85 })
  // Subtle sidewalk strip along Building E front (z = 222..252)
  box(scene, toWorldX(550), 0.012, toWorldZ(237), 22.8, 0.022, 3.2, '#adb5ac', 0.01, { roughness: 0.82 })

  // Campus edge walkways from campus-graph.json
  for (const [a, b] of campus.edges) {
    const na = groundNodes.get(a), nb = groundNodes.get(b)
    if (!na || !nb) continue
    const az = 500 - na.y, bz = 500 - nb.y
    if ([na, nb].every(n => n.x > 425 && n.x < 944) && az > 124 && az < 465 && bz > 124 && bz < 465) {
      const p1 = new THREE.Vector3(toWorldX(na.x), 0.02, toWorldZ(az))
      const p2 = new THREE.Vector3(toWorldX(nb.x), 0.02, toWorldZ(bz))
      const len = p1.distanceTo(p2)
      if (len < 0.05) continue
      const bar = box(scene, (p1.x + p2.x) / 2, 0.02, (p1.z + p2.z) / 2, 0.34, 0.014, len + 0.18, '#b8bfb4', 0, { roughness: 0.86 })
      bar.rotation.y = Math.atan2(p2.x - p1.x, p2.z - p1.z)
    }
  }

  // 2. Surrounding 3D Campus Wings (same footprint as dioramaModel.ts)
  function addCampusWing(cx: number, cz: number, cw: number, cd: number, ch: number, pitched = false) {
    const w = cw * WORLD_SCALE
    const d = cd * WORLD_SCALE
    const h = ch * HEIGHT_SCALE
    const x = toWorldX(cx + cw / 2)
    const z = toWorldZ(cz + cd / 2)
    // Plinth & main architectural mass
    box(scene, x, 0.1, z, w + 0.35, 0.2, d + 0.35, '#687379', 0.02, { roughness: 0.8 })
    box(scene, x, 0.2 + h / 2, z, w, h, d, '#9ca7a9', 0.02, { roughness: 0.78 })
    // Window band(s)
    const levels = ch === 32 ? 3 : ch > 23 ? 2 : 1
    for (let lvl = 0; lvl < levels; lvl++) {
      const wy = 0.2 + (lvl + 0.5) * h / levels
      box(scene, x, wy, z, w + 0.06, 0.56, d + 0.06, '#273848', 0.01, { roughness: 0.35, metalness: 0.28 })
      const bays = Math.max(2, Math.round(cw / 22))
      const step = (w - 0.5) / bays
      for (let i = 0; i < bays; i++) {
        const bx = x - w / 2 + 0.25 + step * (i + 0.5)
        box(scene, bx, wy, z, step * 0.55, 0.42, d + 0.09, '#5e8aa6', 0.004, { emissive: '#1b3e57', emissiveIntensity: 0.4, roughness: 0.25 })
      }
    }
    if (levels === 3) {
      const front = z + d / 2
      for (let floor = 0; floor < levels; floor++) {
        const base = 0.2 + floor * h / levels
        box(scene, x, base, front + 0.36, w, 0.12, 0.8, '#d8d5cb')
        if (floor > 0) {
          for (const rise of [0.25, 0.52]) {
            box(scene, x, base + rise, front + 0.7, w, 0.065, 0.07, '#f0eee6')
          }
        }
      }
      for (let bay = 0; bay <= 6; bay++) {
        box(scene, x + (bay / 6 - 0.5) * (w - 0.24), 0.2 + h / 2, front + 0.7, 0.2, h, 0.2, '#eee9dc')
      }
    }
    // Roof cornice & parapet
    box(scene, x, 0.2 + h + 0.12, z, w + 0.35, 0.24, d + 0.35, '#465864', 0.02, { roughness: 0.6, metalness: 0.2 })
    if (pitched) {
      box(scene, x, 0.2 + h + 0.38, z, w + 0.12, 0.32, d * 0.55, '#596b75', 0.02, { roughness: 0.55 })
    }
  }

  addCampusWing(430, 142, 156, 22, 16) // North-west wing
  addCampusWing(667, 145, 155, 34, 32) // JPDD three-floor wing
  addCampusWing(850, 134, 39, 31, 19)  // North-east wing
  addCampusWing(567, 199, 92, 23, 18)  // Lobby / Building E East wing (adjacent to ComLab 1!)
  addCampusWing(675, 226, 25, 20, 17)  // Central pavilion
  addCampusWing(448, 363, 135, 20, 18) // South-mid west
  addCampusWing(593, 362, 63, 20, 18)  // South-mid east
  addCampusWing(451, 397, 195, 24, 17) // South wing
  addCampusWing(695, 397, 127, 30, 28, true) // College Library
  addCampusWing(878, 445, 23, 16, 13, true)  // Sub Lobby

  // 3. Detailed Building E (ComLab 1 / E107 Wing: x = 443..559, z = 200..222)
  // Front wall aligns cleanly at z = 0 (worldZ(222) = 0), extending west to -6.8 and east to +4.8
  const beX = toWorldX(443 + 116 / 2) // -1.0
  const beZ = toWorldZ(200 + 22 / 2)  // -1.1
  const wall = '#334154', panel = '#283446', stone = '#435366', trim = '#151e2b', doorTone = '#263447', brass = '#d9b56c', steel = '#7d8fa3'

  // Building E structural mass (leaves open doorway bay around x = 0)
  box(scene, beX, 1.46, beZ - 0.18, 11.6, 2.92, 1.84, '#24303e', 0.02, { roughness: 0.78 })
  // Architectural south facade wall facing walkway (z = 0)
  box(scene, beX, 1.46, -0.08, 11.6, 2.92, 0.16, wall, 0.01, { roughness: 0.75 })
  // Roof parapet & overhanging soffit cornice
  box(scene, beX, 2.96, beZ, 11.96, 0.24, 2.55, stone, 0.02, { roughness: 0.55, metalness: 0.22 })
  box(scene, beX, 0.08, 0.04, 11.6, 0.16, 0.1, trim, 0.008, { roughness: 0.45, metalness: 0.3 })

  // Architectural pilasters & wall panels on Building E facade
  box(scene, -1.65, 1.46, 0.01, 1.35, 2.55, 0.02, panel, 0.008, { roughness: 0.82 })
  box(scene, 1.95, 1.46, 0.01, 1.65, 2.55, 0.02, panel, 0.008, { roughness: 0.82 })
  for (const mx of [-5.8, -3.55, -0.82, 0.82, 3.1, 4.65]) {
    box(scene, mx, 1.46, 0.02, 0.06, 2.76, 0.05, trim, 0.006, { roughness: 0.45, metalness: 0.35 })
  }

  // Soffit LED accent strip above E107 doorway
  box(scene, 0, 2.79, 0.22, 1.72, 0.03, 0.08, '#e0f2fe', 0.008, { emissive: '#93c5fd', emissiveIntensity: 1.45, roughness: 0.2 })

  // Side corridor window on Building E (x = -2.4, z = 0)
  box(scene, -2.42, 1.66, 0.05, 1.06, 0.79, 0.12, trim, 0.01, { roughness: 0.42, metalness: 0.32 })
  box(scene, -2.42, 1.66, 0.12, 0.95, 0.67, 0.022, '#7cb8d8', 0.004, { emissive: '#1e4e6e', emissiveIntensity: 0.55, roughness: 0.2 })
  box(scene, -2.42, 1.66, 0.145, 0.036, 0.67, 0.028, trim, 0.004, { roughness: 0.42, metalness: 0.32 })
  box(scene, -2.42, 1.35, 0.18, 1.16, 0.055, 0.17, stone, 0.01, { roughness: 0.52, metalness: 0.2 })

  // E107 Doorway outer frame & interior glow reveal
  box(scene, 0, 1.12, 0.05, 1.34, 2.24, 0.16, trim, 0.012, { roughness: 0.4, metalness: 0.35 })
  const innerLightMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.2 })
  basicMaterials.add(innerLightMat)
  const innerPlaneGeo = new THREE.PlaneGeometry(1.12, 2.12)
  geometries.add(innerPlaneGeo)
  const innerGlow = new THREE.Mesh(innerPlaneGeo, innerLightMat)
  innerGlow.position.set(0, 1.08, 0.02)
  scene.add(innerGlow)

  // Hinged E107 Door leaf pivot
  const doorPivot = new THREE.Group()
  doorPivot.position.set(-0.56, 0, 0.145)
  scene.add(doorPivot)
  const leafOffset = 0.56
  box(doorPivot, leafOffset, 1.08, 0, 1.12, 2.12, 0.058, doorTone, 0.01, { roughness: 0.55, metalness: 0.18 })
  box(doorPivot, leafOffset - 0.22, 1.64, 0.035, 0.42, 0.66, 0.028, trim, 0.008, { roughness: 0.4, metalness: 0.35 })
  box(doorPivot, leafOffset - 0.22, 1.64, 0.052, 0.34, 0.58, 0.016, '#8cd3f5', 0.004, { emissive: '#38bdf8', emissiveIntensity: 0.68, roughness: 0.15 })
  box(doorPivot, leafOffset + 0.40, 1.02, 0.048, 0.075, 0.22, 0.03, brass, 0.008, { roughness: 0.26, metalness: 0.72 })
  box(doorPivot, leafOffset + 0.34, 1.04, 0.084, 0.15, 0.028, 0.055, '#ead8ae', 0.006, { roughness: 0.25, metalness: 0.75 })
  box(doorPivot, leafOffset, 0.19, 0.034, 0.98, 0.24, 0.014, steel, 0.004, { roughness: 0.32, metalness: 0.62 })
  box(doorPivot, leafOffset + 0.25, 2.04, 0.04, 0.28, 0.07, 0.045, trim, 0.006, { roughness: 0.4, metalness: 0.35 })

  // High-resolution illuminated E107 plaque sign above doorway
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 1024; signCanvas.height = 256
  paintPlaqueCanvas(signCanvas, false)
  const signTexture = texture(signCanvas)
  const plaque = box(scene, 0, 2.43, 0.11, 1.66, 0.41, 0.07, trim, 0.014, { roughness: 0.38, metalness: 0.4 })
  const face = new THREE.MeshBasicMaterial({ map: signTexture })
  basicMaterials.add(face)
  const plane = new THREE.PlaneGeometry(1.62, 0.395)
  geometries.add(plane)
  const lettering = new THREE.Mesh(plane, face)
  lettering.position.z = 0.037
  plaque.add(lettering)

  // 4. Stylized 3D Campus Trees
  for (const [tx, tz, tr] of campusTrees) {
    const wx = toWorldX(tx), wz = toWorldZ(tz)
    const s = tr * 0.09
    mesh(scene, new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 0.8 * s, 7), '#5c5244', wx, 0.4 * s, wz, { roughness: 0.9 })
    mesh(scene, new THREE.ConeGeometry(0.68 * s, 1.45 * s, 6), '#527862', wx, 1.25 * s, wz, { roughness: 0.85 })
  }

  // 5. Luminous 3D Blue Route Ribbon across the Campus Map -> Doorway
  const routeCurve = new THREE.CatmullRomCurve3(routeWorldPoints, false, 'catmullrom', 0.18)
  const haloTubeGeo = new THREE.TubeGeometry(routeCurve, 96, 0.19, 8, false)
  const coreTubeGeo = new THREE.TubeGeometry(routeCurve, 96, 0.085, 8, false)
  geometries.add(haloTubeGeo)
  geometries.add(coreTubeGeo)

  const routeHaloMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.32, depthWrite: false })
  const routeCoreMat = new THREE.MeshStandardMaterial({
    color: '#2563eb',
    emissive: '#3b82f6',
    emissiveIntensity: 1.15,
    roughness: 0.25,
  })
  basicMaterials.add(routeHaloMat)
  materials.set('__routeCore__', routeCoreMat)
  scene.add(new THREE.Mesh(haloTubeGeo, routeHaloMat))
  scene.add(new THREE.Mesh(coreTubeGeo, routeCoreMat))

  // Route origin marker at Sub Lobby + traveling pulse orb
  const gatePos = routeWorldPoints[0]
  const gateRingGeo = new THREE.RingGeometry(0.28, 0.44, 32)
  geometries.add(gateRingGeo)
  const gateRingMat = new THREE.MeshBasicMaterial({ color: '#60a5fa', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  basicMaterials.add(gateRingMat)
  const gateRing = new THREE.Mesh(gateRingGeo, gateRingMat)
  gateRing.rotation.x = -Math.PI / 2
  gateRing.position.set(gatePos.x, 0.07, gatePos.z)
  scene.add(gateRing)

  const routePulse = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12),
    new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.95 }),
  )
  geometries.add(routePulse.geometry)
  basicMaterials.add(routePulse.material)
  scene.add(routePulse)

  // Soft contact shadows & expanding emerald arrival ring
  const disc = document.createElement('canvas')
  disc.width = disc.height = 64
  const shade = disc.getContext('2d')!
  const radial = shade.createRadialGradient(32, 32, 2, 32, 32, 32)
  radial.addColorStop(0, 'rgba(6, 10, 18, .65)'); radial.addColorStop(1, 'rgba(6, 10, 18, 0)')
  shade.fillStyle = radial; shade.fillRect(0, 0, 64, 64)
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: texture(disc), transparent: true, depthWrite: false })
  basicMaterials.add(shadowMaterial)

  function shadow(x: number, z: number, w: number, d: number) {
    const geo = new THREE.PlaneGeometry(w, d)
    geometries.add(geo)
    const patch = new THREE.Mesh(geo, shadowMaterial)
    patch.rotation.x = -Math.PI / 2; patch.position.set(x, 0.032, z); scene.add(patch)
    return patch
  }
  shadow(0, 0.24, 2.0, 0.68)

  const ringGeo = new THREE.RingGeometry(0.36, 0.43, 48)
  geometries.add(ringGeo)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  basicMaterials.add(ringMat)
  const arrivalRing = new THREE.Mesh(ringGeo, ringMat)
  arrivalRing.rotation.x = -Math.PI / 2
  arrivalRing.position.set(-0.22, 0.065, 0.92)
  scene.add(arrivalRing)

  // 6. Student Figure walking along the 3D campus route -> E107 door
  const student = new THREE.Group()
  student.position.set(9.2, 0, 1.8)
  student.rotation.y = Math.PI / 2
  scene.add(student)
  const contact = shadow(student.position.x, student.position.z, 1.15, 0.72)
  const legs: THREE.Group[] = []
  const arms: THREE.Group[] = []
  const navy = '#1e2c40', shirt = '#e8ecf2', skin = '#c28862', hair = '#302926'
  for (const side of [-1, 1]) {
    const x = side * .112
    const ankle = new THREE.Vector3(x, .14, side * .06)
    const leg = new THREE.Group()
    leg.position.y = .86; student.add(leg); legs.push(leg)
    ankle.y -= .86
    limb(leg, new THREE.Vector3(x, 0, 0), ankle, .084, navy)
    oval(leg, x, .083 - .86, ankle.z - .048, .10, .078, .158, '#202936')
    oval(leg, x, .048 - .86, ankle.z - .061, .103, .037, .159, '#768697')
  }
  oval(student, 0, 1.09, 0, .238, .322, .149, shirt)
  oval(student, 0, 1.31, 0, .255, .135, .14, shirt)
  for (const side of [-1, 1]) {
    const arm = new THREE.Group()
    arm.position.y = 1.33; student.add(arm); arms.push(arm)
    const elbow = new THREE.Vector3(side * .271, -.225, -.012)
    limb(arm, new THREE.Vector3(side * .202, 0, 0), elbow, .076, shirt)
    limb(arm, elbow, new THREE.Vector3(side * .245, -.385, -.086), .052, skin)
  }
  oval(student, 0, 1.46, 0, .083, .094, .085, skin)
  oval(student, 0, 1.63, -.019, .155, .199, .147, skin)
  oval(student, 0, 1.715, .002, .166, .151, .155, hair)
  oval(student, 0, 1.665, .074, .151, .134, .098, hair)
  oval(student, -.046, 1.797, .016, .117, .076, .12, '#3d322b').rotation.z = -.28
  oval(student, -.116, 1.60, -.005, .049, .064, .038, skin)
  for (const x of [-.125, .125]) {
    box(student, x, 1.246, .133, .048, .35, .056, navy, .022)
    box(student, x, 1.32, -.082, .046, .12, .12, navy, .015)
  }
  box(student, 0, 1.11, .204, .335, .453, .173, '#2d5278', .068, { roughness: .62 })
  box(student, 0, 1.034, .302, .246, .152, .058, '#406b94', .032, { roughness: .58 })
  box(student, 0, 1.107, .337, .189, .011, .009, brass, .003, { roughness: .28, metalness: .72 })

  // Studio obsidian lighting + subtle atmospheric depth
  scene.fog = new THREE.FogExp2('#070b12', 0.012)
  scene.add(new THREE.HemisphereLight('#d6e7fc', '#2b3646', 1.45))
  const key = new THREE.DirectionalLight('#fff2db', 2.35)
  key.position.set(-10, 18, 14); scene.add(key)
  const rim = new THREE.DirectionalLight('#60a5fa', 1.35)
  rim.position.set(14, 9, 8); scene.add(rim)
  const soffitPool = new THREE.PointLight('#bfdbfe', 2.4, 7.5, 1.5)
  soffitPool.position.set(0, 2.55, 0.9); scene.add(soffitPool)

  return {
    student, legs, arms, contact, doorPivot, innerLightMat, arrivalRing, ringMat,
    routeCurve, routePulse, routeHaloMat, routeCoreMat,
    setVerified(verified: boolean) {
      paintPlaqueCanvas(signCanvas, verified)
      signTexture.needsUpdate = true
      routeCoreMat.color.set(verified ? '#10b981' : '#2563eb')
      routeCoreMat.emissive.set(verified ? '#34d399' : '#3b82f6')
      routeHaloMat.color.set(verified ? '#6ee7b7' : '#38bdf8')
    },
    dispose() {
      geometries.forEach(g => g.dispose())
      materials.forEach(m => m.dispose())
      basicMaterials.forEach(m => m.dispose())
      textures.forEach(t => t.dispose())
    },
  }
}

export function ArrivalScene({ confirmed = false }: { confirmed?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState(false)
  const confirmedRef = useRef(confirmed)
  const confirmStartRef = useRef(0)
  const modelRef = useRef<ReturnType<typeof buildUnifiedCampusArrival> | null>(null)
  const wakeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    confirmedRef.current = confirmed
    if (confirmed) confirmStartRef.current = performance.now()
    modelRef.current?.setVerified(confirmed)
    wakeRef.current?.()
  }, [confirmed])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || fallback) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    } catch {
      queueMicrotask(() => setFallback(true))
      return
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    const scene = new THREE.Scene()
    const model = buildUnifiedCampusArrival(scene)
    modelRef.current = model
    model.setVerified(confirmedRef.current)

    const camera = new THREE.PerspectiveCamera(42, 1.33, 0.2, 160)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, start = 0, progress = 0

    // Camera choreography keyframes:
    // Phase 1 (0.00 -> 0.34): Elevated 3D campus map + glowing blue route overview
    // Phase 2 (0.34 -> 0.68): Swoop & zoom onto walking 3D student along the corridor route
    // Phase 3 (0.68 -> 1.00): Frame E107 doorway + student while keeping 3D route & campus map visible
    const camMapStart = new THREE.Vector3(24.5, 19.5, 29.0)
    const lookMapStart = new THREE.Vector3(14.5, 0.4, 8.2)
    const camMapApproach = new THREE.Vector3(13.2, 8.2, 15.6)
    const lookMapApproach = new THREE.Vector3(6.8, 0.8, 2.5)
    const camFollow = new THREE.Vector3(3.8, 3.1, 7.6)
    const camFinal = new THREE.Vector3(-2.65, 2.48, 5.15)
    const lookFinal = new THREE.Vector3(1.25, 1.02, 0.52)

    const camPos = new THREE.Vector3()
    const camLook = new THREE.Vector3()
    const pulsePos = new THREE.Vector3()

    function draw(now = performance.now()) {
      // Student walks along Building E route (x: 9.2 -> 0.0 at z=1.8), then turns into E107 (-0.22, 0.92).
      const walkTotal = Math.min(1, progress / 0.96)
      let sx = 0, sz = 0, sRot = 0
      if (walkTotal < 0.72) {
        const corridorT = walkTotal / 0.72
        sx = 8.4 - corridorT * 8.4
        sz = 1.8
        sRot = Math.PI / 2 // Facing west along Building E walkway (backpack visible behind)
      } else {
        const turnT = smoothstep((walkTotal - 0.72) / 0.28)
        sx = -0.30 * turnT
        sz = 1.8 - turnT * 0.80
        sRot = Math.PI / 2 - turnT * (Math.PI / 2 + 0.42)
      }

      const strideFade = Math.min(1, walkTotal * 12, (1 - walkTotal) * 10)
      const stride = Math.sin(walkTotal * Math.PI * 12) * Math.max(0, strideFade)
      model.student.position.set(sx, 0.03 + 0.025 * Math.abs(stride), sz)
      model.student.rotation.y = sRot
      model.contact.position.x = sx
      model.contact.position.z = sz
      model.legs.forEach((leg, i) => { leg.rotation.x = (i ? 1 : -1) * stride * 0.3 })
      model.arms.forEach((arm, i) => { arm.rotation.x = (i ? -1 : 1) * stride * 0.23 })

      // Glowing route pulse traveling from Sub Lobby -> E107 during the overview & approach
      const pulseT = Math.min(1, progress / 0.76)
      model.routeCurve.getPointAt(pulseT, pulsePos)
      model.routePulse.position.copy(pulsePos)
      model.routePulse.visible = progress < 0.82 && !motion.matches

      // Camera flight across the 3 phases
      if (progress < 0.34) {
        const t = progress / 0.34
        mixVec(camMapStart, camMapApproach, t, camPos)
        mixVec(lookMapStart, lookMapApproach, t, camLook)
      } else if (progress < 0.68) {
        const t = (progress - 0.34) / 0.34
        const studentFocus = new THREE.Vector3(sx + 0.4, 1.08, sz - 0.35)
        mixVec(camMapApproach, camFollow, t, camPos)
        mixVec(lookMapApproach, studentFocus, t, camLook)
      } else {
        const t = (progress - 0.68) / 0.32
        const studentFocus = new THREE.Vector3(sx + 0.4, 1.08, sz - 0.35)
        mixVec(camFollow, camFinal, t, camPos)
        mixVec(studentFocus, lookFinal, t, camLook)
      }

      const aspect = canvas!.clientWidth / Math.max(1, canvas!.clientHeight)
      camera.aspect = aspect
      camera.fov = aspect < 1.45 ? 45 : 38
      camera.updateProjectionMatrix()
      camera.position.copy(camPos)
      camera.lookAt(camLook)

      // Confirmation door swing + emerald floor halo
      let confirmProgress = 0
      if (confirmedRef.current) {
        confirmProgress = motion.matches ? 1 : Math.min(1, Math.max(0, (now - confirmStartRef.current) / 900))
      }
      const openEase = smoothstep(confirmProgress)
      model.doorPivot.rotation.y = -openEase * 0.3
      model.innerLightMat.opacity = 0.2 + openEase * 0.65
      model.arrivalRing.position.set(sx, 0.065, sz)
      model.arrivalRing.scale.setScalar(0.85 + openEase * 0.55)
      model.ringMat.opacity = openEase * 0.78

      renderer.render(scene, camera)
      return confirmProgress
    }

    function animate(now: number) {
      progress = Math.max(0, Math.min(1, (now - start) / 8600))
      const confirmProgress = draw(now)
      const needsConfirmAnim = confirmedRef.current && confirmProgress < 1
      if ((progress < 1 || needsConfirmAnim) && !motion.matches) {
        frame = requestAnimationFrame(animate)
      } else {
        frame = 0
      }
    }

    function play() {
      cancelAnimationFrame(frame)
      start = performance.now(); progress = motion.matches ? 1 : 0
      draw(start)
      if (!motion.matches) frame = requestAnimationFrame(animate)
    }

    wakeRef.current = () => {
      if (motion.matches) {
        draw(performance.now())
      } else if (!frame) {
        frame = requestAnimationFrame(animate)
      }
    }

    function resize() {
      renderer.setSize(canvas!.clientWidth, canvas!.clientHeight, false); draw()
    }
    const lost = (event: Event) => { event.preventDefault(); cancelAnimationFrame(frame); setFallback(true) }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas); resize(); play()
    let alive = true
    document.fonts?.ready.then(() => {
      if (!alive) return
      model.setVerified(confirmedRef.current)
      draw(performance.now())
    })
    canvas.addEventListener('webglcontextlost', lost)
    motion.addEventListener('change', play)
    return () => {
      alive = false
      wakeRef.current = null
      modelRef.current = null
      cancelAnimationFrame(frame); observer.disconnect()
      motion.removeEventListener('change', play); canvas.removeEventListener('webglcontextlost', lost)
      model.dispose(); renderer.dispose(); renderer.forceContextLoss()
    }
  }, [fallback])

  return fallback ? (
    <figure className="arrival-plan">
      <img src={floorPlan} alt="Building E floor plan showing E107 between the HRMT Lab and ComLab 2" />
    </figure>
  ) : (
    <>
      <canvas
        className="arrival-scene"
        ref={canvasRef}
        role="img"
        aria-label="3D campus map showing the blue route leading a student past Building E to the E107 Computer Lab 1 door."
      />
      <ArrivalApproach />
    </>
  )
}
