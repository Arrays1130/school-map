import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LiveViewShell } from './components/LiveViewShell'
import seal from './assets/ilink-seal.png'

import CampusDemo from './components/CampusDemo'

const demoKey = 'ilink-campus-demo-v5'

export default function App() {
  const [tour, setTour] = useState(() => {
    try { return localStorage.getItem(demoKey) ? -1 : 0 } catch { return 0 }
  })
  const [started, setStarted] = useState(tour < 0)
  function closeTour() {
    try { localStorage.setItem(demoKey, 'seen') } catch { /* Storage is optional. */ }
    setStarted(true)
    setTour(-1)
  }
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!started) return
    let alive = true
    const splashCap = window.setTimeout(() => {
      if (alive) setReady(true)
    }, 8000)

    async function boot() {
      try {
        await import('./legacy/graph-data.js')
        await import('./legacy/ar-scene.js')
        const { bootLiveView } = await import('./legacy/liveview-app.js')
        if (!alive) return
        try {
          bootLiveView()
        } catch (bootErr) {
          console.error(bootErr)
          if (alive) {
            setError(bootErr instanceof Error ? bootErr.message : 'Live View failed to start')
          }
          return
        }
        if (alive) setReady(true)
      } catch (err) {
        console.error(err)
        if (alive) setError(err instanceof Error ? err.message : 'Failed to boot Live View')
      }
    }

    boot()
    return () => {
      alive = false
      window.clearTimeout(splashCap)
    }
  }, [started])

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050b14]">
      <div className="h-full" hidden={tour >= 0}>
        <LiveViewShell onDemo={() => setTour(0)} />
      </div>
      {tour >= 0 && <CampusDemo step={tour} change={setTour} close={closeTour} />}

      <AnimatePresence>
        {tour < 0 && !ready && !error && (
          <motion.div
            className="pointer-events-none absolute inset-0 z-[2000] flex items-center justify-center bg-[#050b14]/80 backdrop-blur-sm"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="text-center">
              <img src={seal} alt="" width="48" height="48" className="mx-auto mb-3 h-12 w-12 rounded-full" />
              <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-white">
                Starting i-Link Live
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div className="absolute inset-0 z-[2000] flex items-center justify-center bg-[#050b14] p-6 text-center text-white">
          <div>
            <p className="font-[family-name:var(--font-display)] text-lg font-bold">Could not start</p>
            <p className="mt-2 text-sm text-white/70">{error}</p>
          </div>
        </div>
      )}
    </div>
  )
}
