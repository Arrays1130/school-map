# i-LINK College Indoor AR Campus Navigation & Wayfinding System
## Senior Full-Stack & Augmented Reality (AR) Engineering Specification & Capstone Architecture

---

### 1. Executive Summary & Project Goal
The **i-LINK College Indoor AR Campus Navigation System** is a next-generation mobile wayfinding platform inspired by **Google Maps Live View**. It solves indoor GPS attenuation and disorientation within complex campus corridors across Buildings B101–B107, C101–C110, D101–D106, E101–E115, F-series classrooms, JPDD building, School Lobby, Canteen, Quadrangle, and Evacuation Safety Areas.

The application features:
1. **Interactive Vector 2D Floor Plan**: Minimalist, color-coded indoor floor plan with search and category filtering (**Classrooms, Labs, Offices, Restrooms, Safety Areas**).
2. **Synchronized 55/45 AR Split View**: When held upright, the top 55% presents the real-time rear camera feed with 3D AR floating waypoints, turn arrows, and ground beacon discs; the bottom 45% shows the user puck with directional flashlight cone.
3. **Tilt-to-Switch Gesture**: Tilting the phone flat horizontally automatically triggers a smooth CSS spring transition into a full-screen top-down 2D vector map.
4. **Real-Time Dynamic Route Trimming**: As the student physically steps along the path, the route line and completed waypoint dots are sliced and erased behind them in real-time, matching Google Maps navigation.
5. **Full-Screen Arrival State**: When within 2 meters of the destination, a celebratory blue arrival screen confirms arrival with journey statistics.
6. **Zero GPS Drift via QR Spatial Anchors**: Camera-based QR checkpoint scanning relocalizes user coordinates instantly inside steel-and-concrete indoor environments.

---

### 2. Tech Stack Trade-Off Analysis & Capstone Recommendation

| Criterion | Option A: WebXR + Three.js + Leaflet (Recommended) | Option B: React Native / Expo + ViroReact | Option C: Unity 3D + AR Foundation |
| :--- | :--- | :--- | :--- |
| **Deployment Barrier** | **Zero install**: Runs instantly via mobile browser (Chrome/Safari) via QR code / link. | Requires sideloading APK or TestFlight provisioning profiles. | Requires ~150MB APK installation; high battery and GPU footprint. |
| **Capstone Defense Testing** | **Fastest**: Panelists and testers can scan a QR code on their own phones to test immediately. | Moderate: Needs pre-installed Expo Go or standalone build. | Complex: Requires physical Android/iOS devices with ARCore support. |
| **Indoor Mapping (2D)** | **Native vector & tile support** (Leaflet, MapLibre, SVG) with smooth CSS transitions. | Requires React Native Skia or WebViews for complex 2D maps. | Requires custom 2D UI canvas and Orthographic Camera sync. |
| **AR Capabilities** | WebGL/Three.js camera background + device orientation + 3D floor beacons. | ARKit/ARCore plane detection with native bridges. | Complete SLAM, surface occlusion, and meshing. |
| **Maintenance & Portability** | Universal across Android, iOS, tablet, and desktop kiosk mode. | Subject to React Native/React version mismatches. | Heavy project dependencies; long build compile times. |

> **Verdict for Capstone Defense**: **Option A (WebXR / Three.js + Leaflet + Django/Node Backend)** is the optimal architecture for student thesis defense and campus-wide student adoption. It allows immediate zero-install testing for faculty evaluators, instant floor plan updates via PostgreSQL/JSON, and rapid cross-platform deployment.

---

### 3. System Architecture (C4 Container Diagram)

```mermaid
flowchart TD
    subgraph ClientLayer ["Mobile Client Runtime (Browser / PWA)"]
        UI["Student-Friendly UI Shell\n(Split View / Top Navigation Banner / Bottom Card)"]
        Sensors["Device Motion & Spatial Pipeline\n(Orientation / Accelerometer Pedometer)"]
        AR["Three.js AR Engine\n(Floating Turn Arrow / Waypoint Disc / Stem)"]
        Map2D["Leaflet 2D Floor Plan Engine\n(Dynamic Route Trimming / Location Puck)"]
        Router["A* (A-Star) Pathfinding Client Engine\n(Euclidean Heuristic)"]
        QRScanner["Html5Qrcode Relocalization Anchor"]
    end

    subgraph BackendLayer ["Application Server (Django / PostgreSQL)"]
        Endpoints["REST API & Template Controllers\n(/api/v1/routes, /api/v1/destinations)"]
        DB[(PostgreSQL 18 Database\nNodes, Edges, QR Checkpoints, Buildings)]
    end

    UI --> Sensors
    Sensors --> AR
    Sensors --> Map2D
    UI --> Router
    Router --> AR
    Router --> Map2D
    QRScanner --> Router
    Endpoints --> UI
    DB --> Endpoints
```

---

### 4. Complete Project Directory Structure

```text
school-map/
├── manage.py                     # Django runtime CLI
├── requirements.txt              # Python server dependencies
├── INDOOR_AR_CAMPUS_NAVIGATION_SPEC.md # Capstone Engineering Specification
├── campusnav/                    # Core project configurations
│   ├── settings.py               # Database, staticfiles, security settings
│   ├── urls.py                   # Global routing definitions
│   └── wsgi.py                   # WSGI deployment entry point
├── campus/                       # Campus data app
│   ├── models.py                 # Node, Edge, Destination, Category ORM models
│   ├── views.py                  # API views & index renderers
│   ├── serializers.py            # DRF serializers
│   └── urls.py                   # API routes (/api/routes, /api/destinations)
├── templates/
│   └── index.html                # Single-page AR & 2D Split View HTML shell
├── static/
│   ├── css/
│   │   └── liveview.css          # Google Maps Live View CSS & responsive styles
│   ├── js/
│   │   ├── graph-data.js         # A* Pathfinding Engine, campus nodes & edges
│   │   ├── ar-scene.js           # Three.js 3D WebGL camera projection & AR disc
│   │   └── liveview-app.js       # Main controller, pedometer, tilt & arrival state
│   ├── vendor/                   # Offline vendor libraries (FontAwesome, Leaflet, Three.js)
│   └── images/
│       └── school_map.jpg        # Architectural campus blueprint reference
```

---

### 5. Step-by-Step Setup Instructions

#### Prerequisites:
* Python 3.10+ (with virtual environment)
* PostgreSQL 14+ (or SQLite fallback)
* Modern Mobile Browser (Google Chrome on Android, Safari on iOS)

#### Installation Commands:
```bash
# 1. Clone repository
git clone https://github.com/your-campus/ilink-ar-campus-map.git
cd "school map"

# 2. Activate virtual environment
.\.venv\Scripts\activate   # On Windows
source .venv/bin/activate  # On macOS/Linux

# 3. Install dependencies
pip install -r requirements.txt

# 4. Run database migrations
python manage.py migrate

# 5. Start development server
python manage.py runserver 0.0.0.0:8000
```
*Access on Mobile*: Connect phone to same Wi-Fi network and open `http://<your-computer-ip>:8000`.

---

### 6. Campus Pathfinding Graph Data Structure (JSON Specification)

```json
{
  "config": {
    "name": "i-Link College of Science & Technology, Inc.",
    "bounds": [[0, 0], [500, 1000]],
    "pixelsToMeters": 0.18,
    "defaultStartNode": "guard_house"
  },
  "nodes": [
    {
      "id": "comlab_1",
      "name": "Computer Laboratory 1 (E107)",
      "code": "E107",
      "zone": "E",
      "floor": 1,
      "y": 305,
      "x": 510,
      "type": "room",
      "category": "labs",
      "qrCode": "ILINK_COMLAB",
      "initialHeading": 90
    },
    {
      "id": "field_safety",
      "name": "Main Campus Field (Primary Safety Area)",
      "code": "SAFETY-FIELD",
      "zone": "JPDD",
      "floor": 1,
      "y": 205,
      "x": 775,
      "type": "checkpoint",
      "category": "safety",
      "qrCode": "ILINK_FIELD",
      "initialHeading": 270
    }
  ],
  "edges": [
    ["guard_house", "junc_gate_path"],
    ["junc_gate_path", "junc_f_path"],
    ["junc_f_path", "college_library"],
    ["comlab_2", "comlab_1"],
    ["comlab_1", "hrmt_lab"]
  ]
}
```

---

### 7. A* (A-Star) Pathfinding Algorithm with Euclidean Heuristic

The pathfinding engine implements $f(n) = g(n) + h(n)$, where:
* $g(n)$ is the exact distance traveled from the start node.
* $h(n)$ is the Euclidean straight-line distance to the target:
  $$h(n) = \sqrt{(x_{\text{target}} - x_n)^2 + (y_{\text{target}} - y_n)^2} \times \text{pixelsToMeters}$$

Because Euclidean distance is strictly monotonic and admissible ($h(n) \le d^*(n)$), A* finds the provably shortest walkway path with minimal node evaluations compared to unguided Dijkstra.

---

### 8. Device Tilt-Detection Hook & Gyroscope State Machine

```javascript
/**
 * Tilt-to-Switch Gesture Handler
 * Pitch < 35°: Flat horizontal hold -> Expands to full-screen 2D top-down map
 * Pitch >= 35°: Upright vertical hold -> Restores 55/45 AR live view
 */
function useDeviceTiltSwitch(onTiltFlat, onTiltUpright) {
    if (!window.DeviceOrientationEvent) return;

    window.addEventListener('deviceorientation', (event) => {
        const pitch = event.beta; // Tilt angle in degrees (-180 to 180)
        if (pitch === null || pitch === undefined) return;

        if (pitch < 35) {
            onTiltFlat();
        } else if (pitch >= 38) {
            onTiltUpright();
        }
    }, false);
}
```

---

### 9. Visual Positioning System (VPS) & QR Anchor Calibration Pipeline
Indoor GPS signals suffer from multipath reflection and wall penetration loss, resulting in up to 30-meter positional drift.

To eliminate drift:
1. **Physical Anchors**: Distinct QR code stickers are mounted at eye-level ($1.4\text{m}$) at key campus junctions:
   * `ILINK_GUARD` (Guard House Main Entrance)
   * `ILINK_LOBBY` (School Lobby Center)
   * `ILINK_STAGE` (Stage Platform / Canteen Junction)
   * `ILINK_COMLAB` (North Wing Computer Laboratory Corridor)
   * `ILINK_CLINIC` (Zone C Health Services Corridor)
2. **Instant Re-localization**: Scanning a QR code sets the user coordinate $(y_0, x_0)$ to the exact calibrated survey node coordinates with zero GPS error.
3. **Dead Reckoning via Pedometer**: Between QR checkpoints, the system employs accelerometer peak detection to step along the graph edges at $0.75\text{m/step}$.

---

### 10. Key Evaluation Metrics for Capstone Defense

1. **Routing Latency**: Path calculation across 50+ campus nodes takes $< 2\text{ms}$ via client-side A*.
2. **Animation Refresh Rate**: Smooth 60 FPS interpolation during route trimming and marker transitions.
3. **Orientation Accuracy**: Dynamic flashlight cone synchronized with device compass within $\pm 3^\circ$.
4. **Usability (SUS) Score**: Target $> 85$ System Usability Scale rating among students navigating to unfamiliar campus rooms and laboratories.


---

### 11. Multi-Floor Elevation & Stairs Transition Architecture
For multi-story structures (e.g., JPDD Building: Floors 1, 2, and 3):
1. **Vertical Floor Level Selector (`1F`, `2F`, `3F`)**: A floating Google Maps-style pill stack on the right side of the 2D map allows direct floor switching and layer filtering.
2. **Stairs Transition Graph Nodes**: Explicit intermediate connectors (`jpdd_stairs_1to2`, `jpdd_stairs_2to3`) link floor plans across elevation boundaries.
3. **Turn-by-Turn Stairs Elevation Alerts**:
   * Header Banner: Displays `<i class="fa-solid fa-stairs"></i> Take stairs up to Floor 2 (JPDD Building)`.
   * Three.js AR View: The floating blue disc icon transforms to `<i class="fa-solid fa-stairs"></i>` and the white badge reads `Take Stairs to Floor 2`.
   * Voice Synthesizer: Broadcasts *"Take the stairs up to Floor 2."*
4. **Dynamic Floor State Transition**: As the user takes physical steps past the stairs node, `this.currentFloor` automatically increments/decrements, animating the floor selector pill to `2F` or `3F` and dynamically adjusting floor plan layer opacities.
