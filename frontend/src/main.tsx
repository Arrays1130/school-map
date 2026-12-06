import { createRoot } from 'react-dom/client'
import L from 'leaflet'
import * as THREE from 'three'
import App from './App'
import './index.css'
import './styles/liveview.css'
import './styles/mapPerspective.css'
import './styles/routePresentation.css'

declare global {
  interface Window {
    L: typeof L
    THREE: typeof THREE
    DJANGO_STATIC_URL?: string
    Html5Qrcode?: unknown
    app?: unknown
    CampusNavigationApp?: new () => unknown
    CampusARScene?: unknown
    CAMPUS_CONFIG?: unknown
    CAMPUS_NODES?: unknown
    CAMPUS_EDGES?: unknown
    CampusGraphEngine?: unknown
  }
}

window.DJANGO_STATIC_URL = location.pathname.includes('/school%20map/') ? '/school%20map/static/' : new URL('static/', location.href).pathname
window.L = L
window.THREE = THREE

createRoot(document.getElementById('root')!).render(<App />)
