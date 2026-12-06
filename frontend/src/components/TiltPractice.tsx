import { ArrowUp, Layers, Map as MapIcon, Video } from 'lucide-react'
import { useEffect, useState } from 'react'

/** A local illustration of the two phone positions, usable without sensors or camera permission. */
export function TiltPractice({ autoPlay, onPractice }: { autoPlay: boolean, onPractice: () => void }) {
  const [raised, setRaised] = useState(false)
  useEffect(() => {
    if (!autoPlay) return
    const raise = window.setTimeout(() => setRaised(true), 1200)
    const lower = window.setTimeout(() => setRaised(false), 5700)
    return () => {
      window.clearTimeout(raise)
      window.clearTimeout(lower)
    }
  }, [autoPlay])
  return (
    <div className="tilt-practice">
      <div className="tilt-stage" aria-hidden="true">
        <div className={'practice-phone' + (raised ? ' raised' : '')}>
          <div className="practice-screen">
            <div className="practice-hall">
              <div className="practice-door">E107</div>
              <ArrowUp size={32} strokeWidth={3} />
            </div>
            <div className="practice-map">
              <svg viewBox="0 0 140 100" preserveAspectRatio="xMidYMid slice">
                <rect width="140" height="100" fill="#0f1726" />
                <path d="M0 24h140M0 70h140M30 0v100M94 0v100" stroke="#1f2d44" strokeWidth="12" />
                <path d="M27 78v-8h67V25h20" fill="none" stroke="#38bdf8" strokeWidth="8" strokeLinejoin="round" opacity=".28" />
                <path d="M27 78v-8h67V25h20" fill="none" stroke="#3b82f6" strokeWidth="4.5" strokeLinejoin="round" />
                <circle cx="27" cy="78" r="5" fill="#38bdf8" stroke="#0f1726" strokeWidth="2" />
                <circle cx="114" cy="25" r="5" fill="#f5c469" stroke="#0f1726" strokeWidth="2" />
              </svg>
            </div>
            <strong className="practice-guidance">↑ Building E · E107</strong>
            <div className="practice-mode">{raised ? <Video size={12} /> : <MapIcon size={12} />} {raised ? 'Camera + map' : 'Full map'}</div>
          </div>
        </div>
      </div>
      <div className="tilt-options" role="group" aria-label="Try a phone position">
        <button aria-pressed={!raised} onClick={() => { onPractice(); setRaised(false) }}><Layers size={15} />Lower phone</button>
        <button aria-pressed={raised} onClick={() => { onPractice(); setRaised(true) }}><Video size={15} />Raise phone</button>
      </div>
    </div>
  )
}
