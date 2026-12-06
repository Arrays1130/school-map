import { ArrivalMark } from './ArrivalMark'
import { type CSSProperties, useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Layers, RotateCcw, Search } from 'lucide-react'
import { CampusDiorama } from './CampusDiorama'
import seal from '../assets/ilink-seal.png'
import { ArrivalScene } from './ArrivalScene'
import { TiltPractice } from './TiltPractice'
import './CampusDemo.css'

const scenes = [
  {
    name: 'Start',
    lead: 'From the gate to your classroom',
    detail: 'Begin at the Sub Lobby. On campus, allow location or scan a checkpoint to set your own start.',
    ms: 6500,
    autoplay: true,
  },
  {
    name: 'Search',
    lead: 'Find your classroom',
    detail: 'Search E107, then Preview walk. On campus, choose Start navigation when you are ready.',
    ms: 0,
    autoplay: false,
  },
  {
    name: 'Route',
    lead: 'Follow the blue route',
    detail: 'Pass the Entrance Stairs, then Field Safety. ComLab 1 sits in Building E on the ground floor.',
    ms: 10500,
    autoplay: true,
  },
  {
    name: 'Camera',
    lead: 'Try the two phone positions',
    detail: 'Raise the phone for camera arrows. Lower it for the full map. Allow camera when prompted on campus.',
    ms: 0,
    autoplay: false,
  },
  {
    name: 'Arrival',
    lead: 'Check the sign at the door',
    detail: 'E107 sits between the HRMT Lab and ComLab 2. Tap Confirm door when you arrive.',
    ms: 0,
    autoplay: false,
  },
] as const

function RoomPractice({ onSelect, onStart }: { onSelect: () => void, onStart: () => void }) {
  const [selected, setSelected] = useState(false)
  return (
    <div className="demo-room-practice">
      <div className="demo-query" aria-label="Search query">
        <Search size={16} aria-hidden="true" />
        <span>E107</span>
      </div>
      {selected ? (
        <button className="gl-cta-pill is-accent" onClick={onStart}>
          <span>Preview walk</span>
          <span className="gl-cta-orb" aria-hidden="true"><ArrowRight size={14} /></span>
        </button>
      ) : (
        <button className="gl-cta-pill" onClick={() => { setSelected(true); onSelect() }}>
          <span>ComLab 1 · E107</span>
          <span className="gl-cta-orb" aria-hidden="true"><ArrowRight size={14} /></span>
        </button>
      )}
    </div>
  )
}

function DoorPractice({ arrived, onConfirm }: { arrived: boolean, onConfirm: () => void }) {
  return (
    <div className="demo-door-check">
      {arrived ? (
        <strong role="status" className="demo-door-verified">
          <ArrivalMark />
          <span>Preview complete · E107</span>
        </strong>
      ) : (
        <button className="gl-cta-pill is-confirm" onClick={onConfirm}>
          <span>Confirm door</span>
          <span className="gl-cta-orb" aria-hidden="true"><CheckCircle2 size={14} /></span>
        </button>
      )}
    </div>
  )
}

export default function CampusDemo({ step, change, close }: { step: number, change: (step: number) => void, close: () => void }) {
  const reduced = useReducedMotion()
  const [manual, setManual] = useState(false)
  const [direction, setDirection] = useState(1)
  const [doorConfirmed, setDoorConfirmed] = useState(false)

  function goTo(next: number) {
    setDirection(next < step ? -1 : 1)
    if (next !== scenes.length - 1) setDoorConfirmed(false)
    change(next)
  }

  const scene = scenes[step]
  const finished = step === scenes.length - 1
  const autoPlaying = scene.autoplay && !manual && !reduced && !finished
  const stageTitle = finished
    ? (doorConfirmed ? 'Building E · Verified' : 'Building E')
    : scene.name === 'Camera'
      ? 'Camera practice'
      : 'Sub Lobby → ComLab 1'

  useEffect(() => {
    if (!autoPlaying || !scene.ms) return
    const timer = window.setTimeout(() => { setDirection(1); change(step + 1) }, scene.ms)
    return () => window.clearTimeout(timer)
  }, [step, change, autoPlaying, scene.ms])

  return (
    <main className="campus-demo">
      <article style={{ '--chapter-duration': `${scene.ms}ms` } as CSSProperties}>
        <header>
          <strong className="demo-brand">
            <span className="demo-seal-ring">
              <img src={seal} alt="" width="40" height="40" />
            </span>
            <span className="demo-wordmark">
              i-Link College
              <small>Campus walkthrough</small>
            </span>
          </strong>
          <button className="demo-skip-pill" onClick={close}>Skip demo</button>
        </header>

        <nav className="demo-chapters" aria-label="Walkthrough chapters">
          {scenes.map(({ name }, index) => (
            <button
              key={name}
              type="button"
              aria-current={index === step ? 'step' : undefined}
              onClick={() => { setManual(true); goTo(index) }}
            >
              <span>{name}</span>
              <span className="chapter-track" aria-hidden="true">
                {index === step && <i className={autoPlaying ? 'playing' : ''} />}
              </span>
            </button>
          ))}
        </nav>

        <section className="demo-hero" aria-live="polite">
          <h1 key={scene.name} className="chapter-copy">{scene.lead}</h1>
        </section>

        <div className={'demo-stage scene-' + step + (doorConfirmed ? ' is-confirmed' : '')}>
          <div className="demo-caption">
            <div className="demo-caption-route">
              <span className={'demo-live-beacon' + (doorConfirmed ? ' is-emerald' : '')} aria-hidden="true" />
              <div>
                <strong>{stageTitle}</strong>
                <p>{scene.detail}</p>
              </div>
            </div>
            <span className="demo-floor-pill">
              {scene.name === 'Camera' ? 'Simulation' : <><Layers size={13} aria-hidden="true" /> Ground floor</>}
            </span>
          </div>

          <div className="demo-shot">
            {scene.name === 'Camera' ? (
              <TiltPractice autoPlay={!manual && !reduced} onPractice={() => setManual(true)} />
            ) : finished ? (
              <ArrivalScene confirmed={doorConfirmed} />
            ) : (
              <CampusDiorama step={step} />
            )}
            <div key={step} className="chapter-cut" aria-hidden="true" />
          </div>

          {scene.name === 'Search' && <RoomPractice onSelect={() => setManual(true)} onStart={() => goTo(2)} />}
          {finished && <DoorPractice arrived={doorConfirmed} onConfirm={() => setDoorConfirmed(true)} />}
        </div>

        <footer>
          {finished && (
            <button
              className="demo-ghost-pill"
              aria-label="Replay demo"
              onClick={() => { setDoorConfirmed(false); setManual(false); goTo(0) }}
            >
              <RotateCcw size={17} />
            </button>
          )}
          {!finished && (
            <button className="demo-ghost-pill" onClick={() => { setManual(true); goTo(step + 1) }}>
              Next
            </button>
          )}
          <button className="route-primary gl-launch-cta" onClick={close}>
            <span>Open campus map</span>
            <span className="gl-cta-orb" aria-hidden="true"><ArrowRight size={15} /></span>
          </button>
        </footer>
      </article>
    </main>
  )
}
