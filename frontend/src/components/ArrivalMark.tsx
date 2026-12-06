import './RouteMotion.css'

export function ArrivalMark() {
  return <svg className="arrival-mark" viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor">
    <circle className="arrival-ring" cx="20" cy="20" r="15" strokeWidth="1"/>
    <path className="arrival-tick" d="m10 20 6.8 6.8L30 13.5" pathLength="1" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}
