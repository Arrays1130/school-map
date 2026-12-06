import { ArrowUp, MapPin } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { demoRouteEstimate, demoScale, height, paintCampus, planPoints, routeArrows, routePath, routePoints, sampleWalk, trees, width } from './dioramaModel'

function ArchitectureLayer({ layer }: { layer: 'campus' | 'lab' | 'plan' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    function draw() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(canvas.clientWidth * ratio)
      const h = Math.round(canvas.clientHeight * ratio)
      if (!w || !h || (canvas.width === w && canvas.height === h)) return
      canvas.width = w
      canvas.height = h
      ctx!.setTransform(w / width, 0, 0, h / height, 0, 0)
      paintCampus(ctx!, layer)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [layer])
  return <canvas ref={ref} className={'model-' + layer} aria-hidden="true" width="0" height="0" />
}

type WalkRefs = {
  marker: RefObject<SVGGElement | null>
  reveal: RefObject<SVGPathElement | null>
}

function RouteGuidance({ marker, reveal }: WalkRefs) {
  const reduced = useReducedMotion()
  const [scale] = useState(demoScale)
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    if (reduced) return
    const start = performance.now() + 950
    let frame = 0
    let lastTick = -1
    function draw(now: number) {
      const fraction = Math.max(0, Math.min(1, (now - start) / 8100))
      const point = sampleWalk(fraction)
      marker.current?.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')')
      reveal.current?.setAttribute('stroke-dashoffset', String(1 - point.revealed))
      // Update the text only a few times a second. The map marker stays smooth.
      const tick = Math.floor(fraction * 40)
      if (tick !== lastTick) {
        setProgress(fraction)
        lastTick = tick
      }
      if (fraction < 1) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [reduced, marker, reveal])

  const estimate = demoRouteEstimate(scale, undefined, reduced ? 0 : progress)
  const target = estimate.firstLandmark.startsWith('Computer Laboratory') ? 'E107' : estimate.firstLandmark
  const next = estimate.nextLandmark?.startsWith('Computer Laboratory') ? 'Follow the path to E107' : estimate.nextLandmark
  return (
    <div className="demo-guidance">
      <div className="demo-instruction">
        {estimate.arrived ? <MapPin size={26} aria-hidden="true" /> : <ArrowUp size={27} strokeWidth={2.7} aria-hidden="true" />}
        <strong>{estimate.arrived ? 'At E107' : estimate.firstMeters + ' m'}</strong>
        <span>{estimate.arrived ? 'Check the room sign' : 'Walk to ' + target}</span>
      </div>
      <div className="demo-then"><b>Then</b><span>{next || 'Confirm the door'}</span></div>
      <div className="demo-remaining"><b>1F</b>ComLab 1<span>·</span>{estimate.arrived ? 'At destination' : estimate.minutes + ' min · ' + estimate.remainingMeters + ' m'}</div>
    </div>
  )
}

function MapLabel({ index, destination = false }: { index: number, destination?: boolean }) {
  const flat = planPoints[index], raised = routePoints[index]
  const style = {
    '--flat-x': 100 * flat[0] / width + '%', '--flat-y': 100 * flat[1] / height + '%',
    '--raised-x': 100 * raised[0] / width + '%', '--raised-y': 100 * raised[1] / height + '%',
  } as CSSProperties
  return (
    <div className={'demo-map-anchor ' + (destination ? 'is-destination' : 'is-origin')} style={style}>
      <i /><span>{destination ? <><MapPin size={13} fill="#2b8cff" color="white" aria-hidden="true" />ComLab 1 · E107</> : 'Sub Lobby'}</span>
    </div>
  )
}

export function CampusDiorama({ step }: { step: number }) {
  const marker = useRef<SVGGElement>(null)
  const reveal = useRef<SVGPathElement>(null)
  const [gx, gy] = routePoints[0]
  const [turnX, turnY] = routePoints[2]
  const focusStyle = {
    '--turn-pan-x': (50 - turnX / width * 100) * .80 + '%',
    '--turn-pan-y': (54 - turnY / height * 100) * .80 + '%',
  } as CSSProperties
  return (
    <div className="demo-model-shot">
      {step === 2 && <RouteGuidance marker={marker} reveal={reveal} />}
      <div className="campus-model" role="img" aria-label="East campus map showing the Sub Lobby, open field and ComLab 1 in Building E">
        <div className="model-grid" />
        <div className="model-framing"><div className="model-camera" style={focusStyle}>
          <ArchitectureLayer layer="plan" />
          <svg className="model-plan demo-plan-route" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            {step === 2 && <polyline points={planPoints.map(p => p.join(',')).join(' ')} fill="none" stroke="#1767d8" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
          <div className="model-raised-view">
            <ArchitectureLayer layer="campus" />
            <ArchitectureLayer layer="lab" />
            <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
              <defs>
                <mask id="walk-reveal"><path ref={reveal} className="walk-reveal" d={routePath} fill="none" stroke="white" strokeWidth="24" strokeLinejoin="round" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={step === 2 ? 1 : 0} /></mask>
                <g id="model-foliage">
                  <path d="M-1 -1 -.6 -2 .1 -2.6 .75 -2 1 -1 0 -.55Z" fill="#789877" />
                  <path d="M-1 -1 -.6 -2 .1 -2.6 .1 -1.3Z" fill="#a4b697" />
                  <path d="m.1 -1.3 .65 -.7 .25 1 -1 .45Z" fill="#547d70" />
                </g>
              </defs>
              {trees.map(({ position: [x, y], radius }) => (
                <g key={x} transform={`translate(${x} ${y}) scale(${radius})`}>
                  <ellipse cx="-.45" cy=".18" rx="1" ry=".32" fill="#627668" opacity=".22" />
                  <path d="M0 0v-1.5" stroke="#786f5d" strokeWidth=".25" />
                  <use href="#model-foliage" />
                </g>
              ))}
              {step === 2 && (
                <>
                  <circle className="demo-turn-ring" cx={turnX} cy={turnY} r="16" fill="none" stroke="#38bdf8" strokeWidth="3" />
                  <g className="demo-route-base" fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path d={routePath} stroke="#38bdf8" strokeWidth="18" opacity=".28" />
                    <path d={routePath} stroke="#54adff" strokeWidth="13" opacity=".46" />
                    <path d={routePath} stroke="#1767d8" strokeWidth="6" />
                  </g>
                  <g mask="url(#walk-reveal)" strokeLinejoin="round" strokeLinecap="round" fill="none">
                    <path d={routePath} stroke="#7dd3fc" strokeWidth="17" opacity=".42" />
                    <path d={routePath} stroke="#2b8cff" strokeWidth="8" />
                    {routeArrows.map(({ x, y, angle }) => (
                      <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
                        <path className="walk-chevron" d="m-3 -3 4 3-4 3" stroke="white" strokeWidth="2.4" />
                      </g>
                    ))}
                  </g>
                  <g ref={marker} className="walk-marker" transform={`translate(${gx} ${gy})`}>
                    <circle r="15" fill="#38bdf8" opacity=".28" />
                    <circle r="7.5" fill="#2b8cff" stroke="white" strokeWidth="3" />
                  </g>
                </>
              )}
            </svg>
          </div>
          <MapLabel index={0} /><MapLabel index={routePoints.length - 1} destination />
        </div></div>
      </div>
    </div>
  )
}
