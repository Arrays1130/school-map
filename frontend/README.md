# i-Link Live (React)

Modern web stack for the campus Live View:

- **React 19** + **TypeScript**
- **Vite 8** (build tooling)
- **Tailwind CSS 4**
- **Framer Motion**
- **Leaflet** (floor plan)
- **Three.js** (AR arrows)

## Develop

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL (usually http://localhost:5173). Campus map images still load from `/school%20map/static/`.

## Ship to XAMPP

```bash
cd frontend
npm run build
```

Output goes to `../app/` → open:

`http://localhost/school%20map/app/`

`liveview.html` redirects there.
