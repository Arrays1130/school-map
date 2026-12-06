# 🧭 Campus AR Navigation System
### Augmented Reality + GPS Geolocation + Dijkstra's Algorithm
> **"No QR codes. No scanning needed. Real-time AR 3D guidance arrows pointing to any campus building."**
> Inspired by university computer science capstone & thesis projects.

---

## 🌟 Key Features

1. **Dijkstra's Shortest Path Algorithm**
   - High-performance client-side path calculation across campus walkways, intersections, and building gates.
   - Computes total distance in meters, estimated walking time (in minutes/seconds), and turn-by-turn guidance.
   - Calculates relative turn angles (Continue Straight, Turn Right, Sharp Right, Turn Left, Sharp Left, Slight Left/Right, Arrived).

2. **Real-Time AR (Augmented Reality) View**
   - Live camera viewfinder using HTML5 Camera API (`navigator.mediaDevices.getUserMedia`).
   - Phone compass orientation & gyroscope tracking (`DeviceOrientationEvent` & `webkitCompassHeading`).
   - 3D-styled animated chevron guidance arrows projected onto the camera viewport pointing directly along the path.
   - Floating 3D holographic destination beacon pin hovering over the target building with real-time distance badge.
   - Dynamic 360° Compass Ribbon HUD with cardinal points (N, E, S, W) and target beacon pin.
   - Off-screen turn alerts (`Turn Right 74°` / `Turn Left 52°`) when the user is looking away from the path.

3. **Interactive 2D Campus Map**
   - Powered by Leaflet.js with custom styled campus grounds, buildings, and pathways.
   - Category filters (Academic, Administration, Canteen/Food, Library, Sports, Clinic, Gates).
   - Fast autocomplete search for buildings, room names, and floor offices.
   - Pulsing GPS user position with rotating heading indicator cone.
   - Glowing gradient polyline route rendering with start marker and checkered destination flag.

4. **Multi-Floor Building Directory**
   - Building detail drawer with cover photos, operating hours, and contact details.
   - Multi-floor room tabs (e.g. Ground Floor, 2nd Floor, 3rd Floor) displaying room directories.

5. **Voice Guidance Synthesizer (Text-to-Speech)**
   - Turn-by-turn voice directions using Web Speech API.
   - Dual-language support: **English** and **Filipino / Tagalog**.

6. **Built-in Sensor & GPS Simulator (Defense / Desktop Testing Mode)**
   - Click the 🎮 Gamepad icon to open the Simulator.
   - **Auto-Walk Route**: Automatically steps through the Dijkstra route so you can demonstrate the AR arrows rotating and updating in real-time on any laptop without walking.
   - **Compass Heading Slider**: Drag from 0° to 359° to test how AR 3D arrows react when turning the phone.
   - **Click-to-Move**: Click anywhere on the map to instantly teleport the user.

7. **Admin Portal & Walkway Graph Editor (`admin.php`)**
   - Add, edit, or delete buildings and offices.
   - Add new pathway intersection nodes directly on the interactive map.
   - Connect two nodes to create new Dijkstra walkway edges.
   - Works immediately with zero configuration (auto JSON fallback, or import `database/school_map.sql` into MySQL).

---

## 🚀 How to Run

### Method 1: Using XAMPP
1. Make sure Apache and MySQL are started in the **XAMPP Control Panel**.
2. Open your web browser and navigate to:
   ```
   http://localhost/school%20map/
   ```
3. (Optional) To use MySQL database instead of JSON storage, open **phpMyAdmin** (`http://localhost/phpmyadmin`) and import `database/school_map.sql`.

### Method 2: Using PHP Built-in Server
Open your terminal in `c:\xampp\htdocs\school map\` and run:
```bash
php -S 0.0.0.0:8000
```
Then visit:
- **Desktop/Laptop**: `http://localhost:8000`
- **Mobile Device on same Wi-Fi**: `http://<your-computer-ip>:8000` (e.g., `http://192.168.1.100:8000`) to test the real phone camera and compass sensor!

---

## 📱 Navigation Views

- **2D Map**: Fullscreen interactive map with building search and route planner.
- **AR View**: Fullscreen camera mode with 3D directional arrows and floating beacon.
- **Split View**: Dual mode (AR camera feed on top, 2D map on bottom) — great for live demonstrations and testing.
