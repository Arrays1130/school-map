/// <reference types="vite/client" />

declare module '*.css'

declare module './legacy/graph-data.js'
declare module './legacy/ar-scene.js'
declare module './legacy/liveview-app.js' {
  export function bootLiveView(): { destroy?: () => void }
}
