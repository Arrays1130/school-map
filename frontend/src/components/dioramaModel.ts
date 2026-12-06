import campus from '../campus-graph.json' with { type: 'json' }

// Plan coordinates follow the same east campus slice used by the student map.
export const width = 700
export const height = 354
type Point = [number, number]
function isometric(x: number, z: number, elevation = 0): Point {
  return [344 + (x - 685) * .97 + (z - 285) * .32,
    174 - (x - 685) * .17 + (z - 285) * .53 - elevation * .92]
}
function plan(x: number, z: number): Point {
  return [344 + (x - 685) * .78, 174 + (z - 285) * .78]
}
const ground = campus.nodes.filter(n => n.floor === 1)
const byId = new Map(ground.map(n => [n.id, n]))
const stops = ['jpdd_sublobby', 'h_sub', 'field_safety', 'h_fin', 'h_e110', 'h_e109', 'h_e108', 'h_e107', 'comlab_1']
const pathNodes = stops.map(id => byId.get(id)!)
export const routePoints = pathNodes.map(n => isometric(n.x, 500 - n.y))
export const planPoints = pathNodes.map(n => plan(n.x, 500 - n.y))
export const routePath = routePoints.map(([x,y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join(' ')

const groundDistances = [0]
const screenDistances = [0]
for (let i = 1; i < pathNodes.length; i++) {
  const from = pathNodes[i - 1], to = pathNodes[i]
  groundDistances.push(groundDistances[i - 1] + Math.hypot(to.x - from.x, to.y - from.y))
  const [x, y] = routePoints[i], [lastX, lastY] = routePoints[i - 1]
  screenDistances.push(screenDistances[i - 1] + Math.hypot(x - lastX, y - lastY))
}
const totalUnits = groundDistances.at(-1)!
const totalScreen = screenDistances.at(-1)!

export function demoScale() {
  // The preview follows the same Sub Lobby → ComLab 1 path used for calibration.
  try {
    const measured = Number(localStorage.getItem(campus.walking.calibrationStorageKey))
    if (Number.isFinite(measured) && measured > 0) return measured / totalUnits
  } catch { /* Local storage is optional for the walkthrough. */ }
  return campus.walking.pixelsToMeters
}

export function sampleWalk(progress: number) {
  const units = Math.max(0, Math.min(1, progress)) * totalUnits
  const end = groundDistances.findIndex((distance, index) => index > 0 && distance >= units)
  const start = end - 1
  const ratio = (units - groundDistances[start]) / (groundDistances[end] - groundDistances[start])
  const [x, y] = routePoints[start], [toX, toY] = routePoints[end]
  return {
    x: x + (toX - x) * ratio, y: y + (toY - y) * ratio,
    revealed: (screenDistances[start] + (screenDistances[end] - screenDistances[start]) * ratio) / totalScreen,
  }
}

export function demoRouteEstimate(scale: number, pace = campus.walking.metersPerMinute, progress = 0) {
  const units = Math.min(1, Math.max(0, progress)) * totalUnits
  // Skip hallway “Pathway” nodes; only name checkpoints and the destination.
  const landmarks = pathNodes
    .map((node, index) => index)
    .filter(index => index > 0 && pathNodes[index].type !== 'hallway')
  const leg = landmarks.findIndex(index => groundDistances[index] > units)
  const target = landmarks[leg] ?? pathNodes.length - 1
  const following = leg >= 0 ? landmarks[leg + 1] : undefined
  const remaining = (totalUnits - units) * scale
  return {
    firstLandmark: pathNodes[target].name,
    nextLandmark: following === undefined ? null : pathNodes[following].name,
    firstMeters: Math.round((groundDistances[target] - units) * scale),
    remainingMeters: Math.round(remaining),
    minutes: Math.ceil(remaining / pace),
    arrived: leg === -1,
  }
}

// Both layers use the same projection. Only the selected wing moves on focus.
export function paintCampus(ctx: CanvasRenderingContext2D, layer: 'campus' | 'lab' | 'plan') {
  const project = layer === 'plan' ? plan : isometric
  function polygon(points: Point[], fill: string) {
    ctx.beginPath()
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }
  function slab(x: number, z: number, w: number, d: number, h: number, top: string, front: string, side: string, base = 0) {
    const a = project(x,z,h+base), b = project(x+w,z,h+base)
    const c = project(x+w,z+d,h+base), e = project(x,z+d,h+base)
    polygon([a,e,project(x,z+d,base),project(x,z,base)],side)
    polygon([e,c,project(x+w,z+d,base),project(x,z+d,base)],front)
    polygon([a,b,c,e],top)
  }
  function groundPatch(x: number,z: number,w: number,d: number,color: string) {
    polygon([project(x,z),project(x+w,z),project(x+w,z+d),project(x,z+d)],color)
  }
  function line(a: Point,b: Point,color: string,size: number) {
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b)
    ctx.strokeStyle=color; ctx.lineWidth=size; ctx.lineCap='round'; ctx.stroke()
  }
  function building(x:number,z:number,w:number,d:number,h:number,lab=false) {
    // A short offset shadow and a dark plinth ground each wing on the site model.
    if (!lab) groundPatch(x-4,z+4,w+4,d+5,'rgba(46,66,73,.14)')
    slab(x-2,z-2,w+4,d+4,2,'#d0cabc','#aeaca3','#b5b3aa')
    slab(x,z,w,d,h,'#e7e0ce','#e0d6bf','#acb6b5',2)
    const bays = Math.max(2,Math.round(w/15))
    const pitch = (w-6)/bays
    const levels = h === 32 ? 3 : h > 23 ? 2 : 1
    for (let level=0; level<levels; level++) {
      const sill=4+level*h/levels
      slab(x+2,z+d,w-4,.6,7,'#3f5260','#486777','#405561',sill)
      for (let i=0;i<bays;i++) {
        const bx=x+3+i*pitch
        polygon([project(bx,z+d+1,sill+6),project(bx+pitch*.65,z+d+1,sill+6),project(bx+pitch*.3,z+d+1,sill+1),project(bx,z+d+1,sill+1)],'#87a6af')
        line(project(bx,z+d+1,sill),project(bx,z+d+1,sill+7),'#ded9c9',1.5)
      }
      slab(x+1,z+d,w-2,2,1,'#f2ebd8','#c8beaa','#9ca6a5',sill-1)
    }
    if (levels === 3) {
      for (let floor = 0; floor < levels; floor++) {
        const base = 2 + floor*h/levels
        slab(x,z+d,w,4,1,'#dedbd1','#bfc6c3','#acb5b3',base)
        if (floor > 0) {
          for (const rise of [2,4]) line(project(x,z+d+4,base+rise),project(x+w,z+d+4,base+rise),'#f4f1e7',1)
        }
      }
      for (let bay=0; bay<=6; bay++) {
        slab(x+bay*(w-2)/6,z+d+3,2,2,h,'#eeeadd','#e3ddcf','#bac4c3',2)
      }
    }
    slab(x-2,z-2,w+4,d+4,3,'#657981','#53666c','#435961',h+1)
    groundPatchRoof(x+1,z+1,w-2,d-2,h+4,'#8a9a9b')
    if(w>70) {
      slab(x+9,z+5,w*.35,4,2,'#bac4bf','#7e9195','#728b8e',h+4)
      slab(x+w*.67,z+5,9,6,3,'#b8c3c0','#859797','#829394',h+4)
    }
    // Pitched zinc roofs distinguish the college library and gatehouse from the flat lab wings.
    if ((z===397 && x===695) || x===878) {
      const roofY=h+4
      const ridge=z+d*.5
      polygon([project(x-2,z-2,roofY),project(x+w+2,z-2,roofY),project(x+w+2,ridge,roofY+7),project(x-2,ridge,roofY+7)],'#a0aba8')
      polygon([project(x-2,ridge,roofY+7),project(x+w+2,ridge,roofY+7),project(x+w+2,z+d+2,roofY),project(x-2,z+d+2,roofY)],'#72888a')
      for(let seam=x+4;seam<x+w;seam+=9) line(project(seam,ridge,roofY+7),project(seam,z+d+2,roofY),'#a9b7b2',.8)
    }
    const entry=lab?511:x+w*.48
    slab(entry-5,z+d,10,1,11,'#6d7a7c','#304d5a','#425767')
    slab(entry-8,z+d,16,7,2,lab?'#e7bf55':'#c7c0a8',lab?'#be923c':'#948f82','#849092',12)
    for(const px of [entry-7,entry+7]) line(project(px,z+d+6),project(px,z+d+6,12),'#8e9996',1.3)
  }
  function groundPatchRoof(x:number,z:number,w:number,d:number,h:number,color:string) {
    polygon([project(x,z,h),project(x+w,z,h),project(x+w,z+d,h),project(x,z+d,h)],color)
  }
  ctx.clearRect(0,0,width,height)
  if (layer === 'lab') {
    building(443,200,116,22,18,true)
    return
  }
  ctx.save()
  ctx.shadowColor='#62757a55';ctx.shadowBlur=10;ctx.shadowOffsetY=5
  slab(420,119,527,352,5,'#dedfce','#b1ac99','#bcc0b3',-6)
  ctx.restore()
  groundPatch(714,211,126,140,'#b6c8a1')
  for (let i=0;i<5;i++) groundPatch(718+i*24,216,12,129,'#c0ceac')
  groundPatch(443,260,214,75,'#d4dcc9')
  const walk=(a:typeof ground[number],b:typeof ground[number],size:number,color:string)=>
    line(project(a.x,500-a.y),project(b.x,500-b.y),color,size)
  for (const [a,b] of campus.edges) {
    const na=byId.get(a),nb=byId.get(b)
    if (na && nb && [na,nb].every(n=>n.x>425 && n.x<944 && 500-n.y>124 && 500-n.y<465)) walk(na,nb,4,'#eeeadd')
  }
  for(const [size,color] of [[11,'#bdbbaa'],[8,'#f3eddb']] as const)
    pathNodes.slice(1).forEach((n,i)=>walk(pathNodes[i],n,size,color))
  const objects: { depth:number; draw:()=>void }[]=[]
  const wing=(x:number,z:number,w:number,d:number,h:number,lab=false)=>
    objects.push({depth:project(x,z+d)[1],draw:()=>building(x,z,w,d,h,lab)})
  wing(430,142,156,22,16);wing(667,145,155,34,32);wing(850,134,39,31,19)
  groundPatch(439,204,120,27,'rgba(46,66,73,.18)')
  wing(567,199,92,23,18);wing(675,226,25,20,17)
  wing(448,363,135,20,18);wing(593,362,63,20,18);wing(451,397,195,24,17)
  wing(695,397,127,30,28);wing(878,445,23,16,13)
  if (layer === 'plan') wing(443,200,116,22,18,true)
  objects.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw())
}

export const trees = [
  [435,187,7], [481,260,6], [510,264,8], [636,289,6], [719,204,7],
  [745,206,5], [793,207,7], [835,248,7], [835,272,6], [840,327,7],
  [752,354,7], [866,413,7], [912,431,6], [682,367,6],
].map(([x,z,r]) => ({ position: isometric(x,z), radius: r }))

// Skip short segments so arrows stay clear of junctions and room markers.
export const routeArrows = routePoints.slice(1).flatMap(([x,y], i) => {
  const [fromX,fromY] = routePoints[i]
  const dx = x - fromX, dy = y - fromY
  if (Math.hypot(dx,dy) < 32) return []
  return [{ x: fromX + dx / 2, y: fromY + dy / 2, angle: Math.atan2(dy,dx) * 180 / Math.PI }]
})
