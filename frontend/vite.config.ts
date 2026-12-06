import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Built into ../app and opened as /school%20map/app/ on XAMPP Apache.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    outDir: '../app',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
})
