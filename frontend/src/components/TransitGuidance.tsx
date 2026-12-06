import { CornerUpLeft, CornerUpRight, Flag, Undo2 } from 'lucide-react'
import './TransitGuidance.css'

export function TransitBanner() {
  return (
    <section id="transit-banner" aria-label="Route guidance">
      <svg className="transit-symbols" aria-hidden="true" width="0" height="0">
        <defs>
          <symbol id="transit-symbol-left" viewBox="0 0 24 24"><CornerUpLeft /></symbol>
          <symbol id="transit-symbol-right" viewBox="0 0 24 24"><CornerUpRight /></symbol>
          <symbol id="transit-symbol-back" viewBox="0 0 24 24"><Undo2 /></symbol>
          <symbol id="transit-symbol-arrive" viewBox="0 0 24 24"><Flag /></symbol>
          <symbol id="transit-symbol-stairs" viewBox="0 0 24 24">
            <path d="M2 20h6v-6h6V8h7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </symbol>
        </defs>
      </svg>
      <div id="transit-step">
        <svg className="transit-direction" aria-hidden="true" viewBox="0 0 24 24"><use id="transit-current-icon" /></svg>
        <div className="transit-copy">
          <div className="transit-headline"><strong id="transit-distance" /><span id="transit-instruction" /></div>
          <div id="transit-landmark" />
        </div>
      </div>
      <div id="transit-then" hidden>
        <span className="transit-then-label">Then</span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><use id="transit-following-icon" /></svg>
        <span id="transit-following" />
      </div>
      <span id="transit-announcement" className="transit-sr-only" role="status" aria-atomic="true" />
    </section>
  )
}

export function TransitFloorBadge() {
  return <span id="transit-floor-badge" role="img" />
}
