import { TransitBanner, TransitFloorBadge } from './TransitGuidance'
import { ArrivalMark } from './ArrivalMark'
import { useEffect, useRef } from 'react'
import { ArrowRight, BriefcaseBusiness, Camera, DoorOpen, FlaskConical, Layers, LocateFixed, Map as MapIcon, MapPin, Mic, Minus, Play, Plus, QrCode, Ruler, Search, ShieldCheck, Toilet, X } from 'lucide-react'
import { PlaceSymbols } from './PlaceSymbols'
import seal from '../assets/ilink-seal.png'
const QR_CHIPS = [
  ['ILINK_GUARD', 'Gate', 'Guard House'],
  ['ILINK_STAIRS', 'Stairs', 'Entrance'],
  ['ILINK_LOBBY', 'Lobby', 'School center'],
  ['ILINK_STAGE', 'Stage', 'Beside lobby'],
  ['ILINK_COMLAB', 'ComLab', 'Hall outside E107'],
  ['ILINK_FINANCE', 'Cashier', 'Outside E111'],
  ['ILINK_LIBRARY', 'Library', 'Outside the door'],
  ['ILINK_CLINIC', 'Clinic', 'Outside C106'],
  ['ILINK_FIELD', 'Field', 'Safety area'],
  ['ILINK_JPDD', 'JPDD stairs', 'Building stairs'],
  ['ILINK_WEST', 'West safety', 'Near Zone B'],
  ['ILINK_SOUTH', 'South safety', 'Bottom pathway'],
  ['ILINK_HALL_B', 'Hall B', 'Outside B101'],
  ['ILINK_HALL_A', 'Hall A', 'Outside A105'],
  ['ILINK_HALL_D', 'Hall D', 'Outside D102'],
  ['ILINK_HALL_E', 'Hall E', 'Outside E103'],
  ['ILINK_HALL_C', 'Hall C', 'West end of C'],
  ['ILINK_HALL_F2', 'F 2nd floor', 'Outside F203'],
  ['ILINK_HALL_J2', 'JPDD 2F', 'Outside 207'],
  ['ILINK_HALL_J3', 'JPDD 3F', 'Outside 307'],
] as const

/** DOM shell with the same ids as the classic liveview.html so CampusNavigationApp can mount. */
export function LiveViewShell({ onDemo }: { onDemo: () => void }) {
  const picker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const sync = () => {
      picker.current?.style.setProperty('--picker-height', viewport.height + 'px')
      picker.current?.style.setProperty('--picker-top', viewport.offsetTop + 'px')
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
    }
  }, [])
  return (
    <div id="app-container" className="map-expanded">
      <PlaceSymbols />
      <div id="top-ar-container">
        <div className="app-brand-chip" aria-hidden="true">
          <span className="app-brand-mark">i</span>
          <span className="app-brand-name">i-Link Live</span>
        </div>

        <video id="camera-feed" autoPlay playsInline muted />
        <div className="camera-fallback-bg" id="camera-fallback-bg">
          <div className="aisle-photo" aria-hidden="true" />
          <div className="aisle-scene" aria-hidden="true">
            <div className="aisle-ceiling" />
            <div className="aisle-wall aisle-wall-left" />
            <div className="aisle-wall aisle-wall-right" />
            <div className="aisle-floor" />
            <div className="aisle-vignette" />
          </div>
        </div>

        <div id="camera-prompt-overlay" className="camera-prompt-overlay">
          <p className="camera-privacy-note">Camera is optional. Search and map navigation work without it.</p>
          <button id="btn-enable-camera" className="btn-enable-camera" type="button">
            <i className="fa-solid fa-camera" />
            <span>Open AR view</span>
          </button>
          <div id="camera-insecure-hint" className="camera-insecure-hint" style={{ display: 'none' }}>
            <i className="fa-solid fa-triangle-exclamation" />
            <div>
              <div>On phone, open the HTTPS link, accept the certificate once, then allow camera.</div>
              <a href="/" className="link-https-switch">
                Open HTTPS
              </a>
            </div>
          </div>
        </div>

        <div id="ar-floating-badge">
          <div className="yt-ar-disc">
            <i id="ar-waypoint-icon" className="fa-solid fa-arrow-left" />
          </div>
          <div className="yt-ar-pill">
            <span className="badge-title" id="ar-badge-dest-name">
              ComLab 1
            </span>
          </div>
          <div className="yt-ar-stem" />
        </div>

        <div className="yt-live-turn-card" id="yt-live-turn-card">
          <div className="turn-card-icon" id="turn-card-icon">
            <i className="fa-solid fa-arrow-up" />
          </div>
          <div className="turn-card-text">
            <div className="turn-main-instruction" id="turn-main-instruction">
              Walk straight along hallway
            </div>
            <div className="turn-sub-instruction" id="turn-sub-instruction">
              <span className="turn-dist-pill" id="turn-dist-pill">
                104 m
              </span>
              <span id="turn-sub-detail">• 1 min walk</span>
            </div>
          </div>
          <div className="turn-card-status">
            <span className="live-dot-pulse" />
            <span className="live-status-text">LIVE</span>
          </div>
        </div>

        <button id="btn-open-qr" className="yt-qr-pill" title="Scan checkpoint QR" type="button" aria-label="Scan checkpoint QR">
          <QrCode size={18} aria-hidden="true" />
        </button>
        <button id="btn-toggle-camera" className="yt-cam-pill" title="Toggle Camera Feed" type="button">
          <i id="cam-status-icon" className="fa-solid fa-video" />
        </button>

        <input type="range" id="desktop-heading-slider" min={0} max={360} defaultValue={0} style={{ display: 'none' }} />
        <span id="compass-heading-text" style={{ display: 'none' }}>
          0° N
        </span>
      </div>

      <div id="bottom-map-container">
        <div id="map-guidance-row"><TransitBanner /></div>
        <div className="map-surface">
        <div id="start-location-panel" className="start-location-panel" hidden>
          <strong className="location-heading"><MapPin size={18} aria-hidden="true" /> Where are you?</strong>
          <span id="start-location-message" role="status">Use GPS, tap the map, or pick your room.</span>
          <div className="start-actions">
            <button type="button" id="btn-start-gps">Use GPS</button>
            <button type="button" id="btn-start-map">Tap the map</button>
          </div>
          <label className="start-room-label" htmlFor="start-location-choice">
            Or choose your room
            <select id="start-location-choice">
              <option value="">Choose my current room…</option>
            </select>
          </label>
        </div>
        <header className="campus-heading">
          <img src={seal} alt="" width="32" height="32" /><strong>i-Link Campus</strong>
          <button type="button" className="replay-tour" onClick={onDemo}><Play size={14} />Demo</button>
        </header>
        <button id="btn-view-mode" className="view-mode-button" type="button" aria-pressed="false">
          <Camera className="mode-camera" size={18} /><MapIcon className="mode-map" size={18} />
          <span id="view-mode-label">Camera view</span>
        </button>
        <div className="yt-top-tilt-banner" id="gmap-top-tilt-banner">
          <div className="tilt-icon-box">
            <i id="gmap-tilt-icon" className="fa-solid fa-arrow-left" />
          </div>
          <span id="gmap-tilt-dest-text">Campus map</span>
        </div>

        <div className="yt-student-search-bar" id="student-search-bar">
          <div className="yt-search-pill">
            <button type="button" id="btn-open-search" aria-label="Where are you going?"><Search size={20} /><span id="search-pill-label">Where to?</span></button>
            <button type="button" className="search-mic-icon" id="btn-voice-search" aria-label="Voice search"><Mic size={18} /></button>
          </div>
          <div className="yt-category-scroll" id="category-filter-scroll">
            <button className="yt-cat-chip active" data-category="all" type="button">
              <Layers size={18} aria-hidden="true" /> All
            </button>
            <button className="yt-cat-chip" data-category="classrooms" type="button">
              <DoorOpen size={18} aria-hidden="true" /> Classrooms
            </button>
            <button className="yt-cat-chip" data-category="labs" type="button">
              <FlaskConical size={18} aria-hidden="true" /> Labs
            </button>
            <button className="yt-cat-chip" data-category="offices" type="button">
              <BriefcaseBusiness size={18} aria-hidden="true" /> Offices
            </button>
            <button className="yt-cat-chip" data-category="restrooms" type="button">
              <Toilet size={18} aria-hidden="true" /> Restrooms
            </button>
            <button className="yt-cat-chip" data-category="safety" type="button">
              <ShieldCheck size={18} aria-hidden="true" /> Safety Areas
            </button>
          </div>
        </div>

        <div id="leaflet-map" />
        <div className="map-presentation-controls" role="group" aria-label="Map perspective and overview">
          <button id="btn-map-pitch" type="button" aria-label="Tilt map in 3D" aria-pressed="false" title="Switch to tilted map">2D</button>
          <button id="btn-route-overview" type="button" title="Fit the full route on the map">Overview</button>
        </div>

        <div className="yt-map-zoom" id="map-zoom-controls">
          <button id="btn-map-zoom-in" type="button" title="Zoom in" aria-label="Zoom in">
            <Plus size={18} aria-hidden="true" />
          </button>
          <button id="btn-map-zoom-out" type="button" title="Zoom out" aria-label="Zoom out">
            <Minus size={18} aria-hidden="true" />
          </button>
          <button id="btn-open-scale" type="button" title="Lock map scale" aria-label="Lock map scale">
            <Ruler size={18} aria-hidden="true" />
          </button>
        </div>

        <button
          id="btn-place-me"
          className="yt-place-me"
          type="button"
          title="Tap: GPS · Long-press: tap map to place yourself"
        >
          <LocateFixed size={18} aria-hidden="true" /><span id="place-me-label">I&apos;m here</span>
        </button>
        <div id="gps-live-pill" className="gps-live-pill" hidden>
          <span className="gps-live-dot" /> GPS live
        </div>
        <div id="floor-banner" className="floor-banner" hidden />
        <div className="yt-floor-selector-bar" id="floor-selector-bar">
          <button className="yt-floor-btn" data-floor="3" title="3F · JPDD classrooms" aria-label="Third floor, JPDD" type="button">
            3F
          </button>
          <button className="yt-floor-btn" data-floor="2" title="2F · Building F and JPDD" aria-label="Second floor, Building F and JPDD" type="button">
            2F
          </button>
          <button className="yt-floor-btn active" data-floor="1" title="1F · Full campus" aria-label="Ground floor, full campus" type="button">
            1F
          </button>
        </div>

        <select id="select-dest-room" style={{ display: 'none' }} />
        <select id="select-start-room" style={{ display: 'none' }} />

        <div className="yt-bottom-dest-card" id="bottom-dest-card">
          <div className="sheet-drag-handle" />
          <div className="dest-card-avatar" id="bottom-card-avatar">
            <svg width="22" height="22" aria-hidden="true"><use id="dest-card-symbol" href="#place-search" /></svg>
          </div>
          <div className="dest-card-info">
            <div className="dest-card-title" id="bottom-card-dest-title">
              Where are you?
            </div>
            <div className="route-card-metadata"><TransitFloorBadge /><div className="dest-card-sub" id="bottom-card-dest-sub">
              Then choose the room
            </div>
              <button type="button" id="btn-change-start" className="change-start">Change where I am</button>
            </div>
          </div>
          <div className="dest-card-actions">
            <button className="yt-btn-got-it route-primary" id="btn-card-got-it" data-mode="place" type="button">
              I&apos;m here
            </button>
            <button id="btn-auto-walk" className="preview-walk" type="button" aria-pressed="false">
              <i className="fa-solid fa-play" aria-hidden="true" /> Preview walk
            </button>
            <button className="yt-btn-end-route" id="btn-card-end-route" aria-label="End route" title="End Route" type="button">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="yt-nav-floating-controls">
          <button id="btn-step-forward" className="yt-nav-btn" title="Take One Step Forward" type="button">
            <i className="fa-solid fa-person-walking" /> Step
          </button>
          <button id="btn-toggle-voice" className="yt-nav-btn yt-btn-voice" title="Toggle Voice Guidance" type="button">
            <i id="voice-icon" className="fa-solid fa-volume-high" /> Voice
          </button>
          <button id="btn-path-blocked" className="yt-nav-btn yt-btn-blocked" title="This way is blocked — find another route" type="button">
            <i className="fa-solid fa-ban" /> Blocked
          </button>
        </div>
        </div>
      </div>

      <div ref={picker} id="modal-destination-picker" className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="destination-heading">
        <div className="modal-sheet modal-card">
          <div className="modal-header">
            <div className="picker-brand"><img src={seal} alt="" width="38" height="38" /><div><span>i-Link Campus</span><h2 id="destination-heading">Where to?</h2></div></div>
            <button id="btn-close-picker" className="btn-close-modal" aria-label="Close destination search" type="button">×</button>
          </div>
          <div className="modal-search-wrapper">
            <Search className="modal-search-icon" size={18} aria-hidden="true" />
            <input id="dest-search-input" className="modal-search-input" type="search" aria-label="Search destinations" placeholder="Search by room code or name" autoComplete="off" />
          </div>
          <div className="picker-scroll">
            <details className="picker-shortcuts">
              <summary>Quick destinations</summary>
              <div className="dest-quick-picks" aria-label="Quick destinations">
                <button className="quick-pick-chip" data-id="comlab_1" type="button">ComLab 1</button>
                <button className="quick-pick-chip" data-id="school_clinic_c106" type="button">Clinic</button>
                <button className="quick-pick-chip" data-id="college_library" type="button">Library</button>
                <button className="quick-pick-chip" data-id="school_canteen" type="button">Canteen</button>
                <button className="quick-pick-chip" data-id="school_lobby" type="button">Lobby</button>
                <button className="quick-pick-chip" data-id="field_safety" type="button">Field</button>
              </div>
              <a className="picker-poster" href="./campus-plan.jpg" target="_blank" rel="noreferrer">Campus floor plan ↗</a>
            </details>
            <div id="destination-list-container" className="dest-picker-list" />
          </div>
        </div>
      </div>

      <div id="modal-scale-lock" className="modal-overlay">
        <div className="modal-sheet scale-lock-sheet">
          <div className="modal-sheet-header">
            <h2>Lock map scale</h2>
            <button id="btn-close-scale" className="btn-close-modal" type="button">
              &times;
            </button>
          </div>
          <p className="scale-lock-help">
            Walk <strong>Gate → ComLab 1 (E107)</strong> once. Enter the real distance in meters, or walk
            time in minutes (× 72 m/min). This locks distances for the whole campus map.
          </p>
          <label className="scale-lock-label" htmlFor="scale-meters-input">
            Real meters (Gate → ComLab 1)
          </label>
          <input
            id="scale-meters-input"
            type="number"
            min={10}
            max={500}
            step={1}
            placeholder="e.g. 85"
            inputMode="decimal"
          />
          <label className="scale-lock-label" htmlFor="scale-minutes-input">
            Or walk minutes
          </label>
          <input
            id="scale-minutes-input"
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            placeholder="e.g. 1.5"
            inputMode="decimal"
          />
          <button id="btn-lock-scale" className="yt-btn-got-it scale-lock-primary" type="button">
            Lock scale
          </button>
          <button id="btn-clear-scale" className="scale-lock-secondary" type="button">
            Clear lock (bay default)
          </button>
          <div id="scale-lock-status" className="scale-lock-status" />
        </div>
      </div>

      <div id="modal-qr-scanner" className="modal-overlay">
        <div className="modal-sheet">
          <div className="modal-sheet-header">
            <h2>
              <i className="fa-solid fa-qrcode" style={{ color: '#1a73e8' }} /> Where are you?
            </h2>
            <button id="btn-close-qr" className="btn-close-modal" type="button">
              &times;
            </button>
          </div>
          <div id="qr-reader" className="qr-scanner-box" />
          <div className="qr-presets-grid">
            {QR_CHIPS.map(([code, title, sub]) => (
              <button key={code} className="btn-qr-chip" data-qr={code} type="button">
                <span>{title}</span>
                <small>{sub}</small>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div id="modal-camera-permission" className="modal-cam-perm-overlay hidden">
        <div className="cam-perm-dialog">
          <div className="cam-perm-icon-box">
            <div className="cam-perm-sonar" />
            <div className="cam-perm-icon">
              <i className="fa-solid fa-camera" />
            </div>
          </div>
          <h2 className="cam-perm-title">Turn on Camera for AR Live View</h2>
          <p className="cam-perm-desc">
            Camera permission is needed to show live floating arrows, turn badges, and floor direction while you walk the
            campus.
          </p>
          <div id="perm-insecure-box" className="cam-perm-insecure-alert" style={{ display: 'none' }}>
            <i className="fa-solid fa-triangle-exclamation" />
            <div>
              <strong>Camera needs HTTPS.</strong>
              <div>On phone, open the HTTPS link, accept the certificate once, then allow camera.</div>
              <a href="/" className="btn-open-secure-https">
                <i className="fa-solid fa-lock" /> Open HTTPS
              </a>
            </div>
          </div>
          <button id="btn-request-camera-perm" className="btn-cam-primary" type="button">
            <i className="fa-solid fa-camera" />
            <span>Allow Camera</span>
          </button>
          <button id="btn-skip-camera-fallback" className="btn-cam-secondary" type="button">
            <span>Use 2D floor plan only</span>
          </button>
        </div>
      </div>

      <div id="modal-arrival-screen" className="arrival-modal-overlay">
        <div className="arrival-modal-backdrop" aria-hidden="true" />
        <div className="arrival-card-container">
          <div className="arrival-eyebrow-pill">
            <span className="arrival-eyebrow-dot" aria-hidden="true" />
            <span>Navigation complete</span>
          </div>
          <div className="arrival-badge-stage">
            <div className="arrival-sonar-ring" aria-hidden="true" />
            <div className="arrival-icon-badge">
              <ArrivalMark />
            </div>
          </div>
          <div className="arrival-status-text">You&apos;ve arrived!</div>
          <div className="arrival-destination-title" id="arrival-dest-name">
            ComLab 1
          </div>
          <div className="arrival-verified-chip">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Route verified at destination</span>
          </div>
          <button className="btn-arrival-finish" id="btn-finish-arrival" type="button">
            <span>Done</span>
            <span className="arrival-done-orb" aria-hidden="true"><ArrowRight size={15} /></span>
          </button>
        </div>
      </div>

      <div id="nav-toast" className="nav-toast">
        <i className="fa-solid fa-circle-check" style={{ color: '#1a73e8' }} />
        <span id="toast-message">Notification</span>
      </div>

      <script id="django-campus-data" type="application/json">
        {}
      </script>
    </div>
  )
}
