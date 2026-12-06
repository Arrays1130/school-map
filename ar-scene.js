/**
 * ========================================================
 * i-LINK COLLEGE AR SCENE (Three.js WebGL Engine)
 * Exact YouTube Short Match:
 * - Floating Blue AR Disc with white turn arrow (←, ↑, →)
 * - White room name pill below disc ("Pizza" style)
 * - Soft glowing Blue Waypoint Dot on floor tiles
 * - Real-Time Dynamic 3D Distance Scaling as User Walks
 * ========================================================
 */

class CampusARScene {
    constructor(containerId, options = {}) {
        this.container = document.getElementById(containerId);
        if (!this.container) return;

        this.options = Object.assign({
            groundHeight: -1.35, // meters below eye-level
            pixelsToMeters: 0.18
        }, options);

        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.clock = new THREE.Clock();

        // 3D Objects
        this.floorDotMesh = null;
        this.groundRing = null;
        this.floorMarkerGroup = null;

        // Path & Spatial Data
        this.activeWaypoints = [];
        this.targetNode = null;
        this.userNode = null;
        this.currentUserPos = null; // { x, y }
        this.currentDistMeters = 10;
        this.userHeading = 0;
        this.smoothedHeading = 0;
        this.devicePitch = 70;

        // Floating HTML Badge
        this.badgeElement = document.getElementById('ar-floating-badge');

        this.init();
    }

    init() {
        const width = this.container.clientWidth || window.innerWidth;
        const height = this.container.clientHeight || (window.innerHeight * 0.5);

        // 1. Scene
        this.scene = new THREE.Scene();

        // 2. Camera
        this.camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 500);
        this.camera.position.set(0, 0, 0);

        // 3. Transparent WebGL Renderer
        this.renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true,
            powerPreference: "high-performance"
        });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.domElement.id = "ar-webgl-canvas";
        this.renderer.domElement.style.position = "absolute";
        this.renderer.domElement.style.inset = "0";
        this.renderer.domElement.style.width = "100%";
        this.renderer.domElement.style.height = "100%";
        this.renderer.domElement.style.pointerEvents = "none";
        this.renderer.domElement.style.zIndex = "5";

        this.container.appendChild(this.renderer.domElement);

        // 4. Floor Waypoint Marker (Blue Disc on Floor from Video)
        this.createFloorWaypointMarker();

        // 5. Resize Listener
        window.addEventListener('resize', () => this.onWindowResize());

        // 6. Animation Loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);
    }

    /**
     * Soft Blue Waypoint Circle on Floor Tiles (Matches YouTube Video frame 857)
     */
    createFloorWaypointMarker() {
        const group = new THREE.Group();

        // Floor Blue Dot (0.45m radius)
        const dotGeo = new THREE.CircleGeometry(0.45, 32);
        dotGeo.rotateX(-Math.PI / 2); // Flat on floor
        const dotMat = new THREE.MeshBasicMaterial({
            color: 0x1a73e8,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide
        });
        this.floorDotMesh = new THREE.Mesh(dotGeo, dotMat);
        this.floorDotMesh.position.y = this.options.groundHeight + 0.01;
        group.add(this.floorDotMesh);

        // Outer Pulsing Ring
        const ringGeo = new THREE.RingGeometry(0.5, 0.68, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.6,
            side: THREE.DoubleSide
        });
        this.groundRing = new THREE.Mesh(ringGeo, ringMat);
        this.groundRing.position.y = this.options.groundHeight + 0.015;
        group.add(this.groundRing);

        this.floorMarkerGroup = group;
        this.floorMarkerGroup.visible = false;
        this.scene.add(this.floorMarkerGroup);
    }

    /**
     * Update AR waypoint position based on continuous user coordinates
     */
    updateUserPosition(userY, userX, upcomingNodes, heading = 0) {
        if (!upcomingNodes || upcomingNodes.length === 0) {
            if (this.floorMarkerGroup) this.floorMarkerGroup.visible = false;
            if (this.badgeElement) this.badgeElement.style.display = 'none';
            return;
        }

        this.currentUserPos = { x: userX, y: userY };
        this.activeWaypoints = upcomingNodes;
        this.userNode = upcomingNodes[0];
        this.targetNode = upcomingNodes[upcomingNodes.length - 1];
        this.userHeading = heading;

        // Choose next turn or destination node
        const nextWp = (upcomingNodes.length > 1) ? upcomingNodes[1] : this.targetNode;

        const theta = THREE.MathUtils.degToRad(this.userHeading);
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const dx = (nextWp.x - userX) * this.options.pixelsToMeters;
        const dy = (nextWp.y - userY) * this.options.pixelsToMeters;

        // Distance clamp so waypoint stays within visible corridor view (2.5m - 20m)
        const rawDist = Math.hypot(dx, dy);
        this.currentDistMeters = rawDist;
        const clampedDist = Math.max(3.0, Math.min(18.0, rawDist));
        const scale = (rawDist > 0) ? (clampedDist / rawDist) : 1;

        const scaledDx = dx * scale;
        const scaledDy = dy * scale;

        const localX = scaledDx * cosT - scaledDy * sinT;
        const localZ = -(scaledDx * sinT + scaledDy * cosT);

        // Position 3D floor marker
        this.floorMarkerGroup.position.set(localX, 0, localZ);
        this.floorMarkerGroup.visible = true;

        if (this.badgeElement) {
            this.badgeElement.style.display = 'block';
        }
    }

    updateFloorTrail(waypoints, heading = 0) {
        if (!waypoints || waypoints.length === 0) return;
        const userNode = waypoints[0];
        this.updateUserPosition(userNode.y, userNode.x, waypoints, heading);
    }

    setCompassHeading(headingDeg) {
        this.userHeading = headingDeg;
    }

    setDevicePitch(pitchDeg) {
        this.devicePitch = pitchDeg;
    }

    onWindowResize() {
        if (!this.container || !this.renderer || !this.camera) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    animate() {
        requestAnimationFrame(this.animate);

        const time = this.clock.getElapsedTime();

        // 1. Pulse Ground Ring
        if (this.groundRing) {
            const s = 1.0 + Math.sin(time * 3.5) * 0.18;
            this.groundRing.scale.set(s, s, s);
        }

        // 2. Smooth Heading Interpolation
        let diff = this.userHeading - this.smoothedHeading;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        this.smoothedHeading += diff * 0.15;

        // Camera yaw & pitch
        const radYaw = -THREE.MathUtils.degToRad(this.smoothedHeading);
        const radPitch = THREE.MathUtils.degToRad(Math.max(-20, Math.min(60, this.devicePitch - 70)));
        this.camera.rotation.set(radPitch, radYaw, 0, 'YXZ');

        // 3. Project 3D floor waypoint to 2D screen for HTML badge
        this.updateFloatingBadge();

        this.renderer.render(this.scene, this.camera);
    }

    /**
     * Position Floating Blue Disc & White Pill (Matches YouTube Short)
     * With Dynamic Distance Scaling as the user approaches the waypoint
     */
    updateFloatingBadge() {
        if (!this.badgeElement || !this.floorMarkerGroup || !this.targetNode) return;

        const width = this.container.clientWidth || window.innerWidth;
        const height = this.container.clientHeight || (window.innerHeight * 0.5);

        // Calculate turn angle relative to current user heading
        const userX = this.currentUserPos ? this.currentUserPos.x : (this.userNode ? this.userNode.x : 0);
        const userY = this.currentUserPos ? this.currentUserPos.y : (this.userNode ? this.userNode.y : 0);
        const nextWp = (this.activeWaypoints.length > 1) ? this.activeWaypoints[1] : this.targetNode;

        const dx = nextWp.x - userX;
        const dy = nextWp.y - userY;
        let targetAngle = THREE.MathUtils.radToDeg(Math.atan2(dx, dy));
        let relAngle = targetAngle - this.userHeading;
        while (relAngle < -180) relAngle += 360;
        while (relAngle > 180) relAngle -= 360;

        // 3D position above floor marker
        const markerPos = new THREE.Vector3();
        this.floorMarkerGroup.getWorldPosition(markerPos);
        markerPos.y += 1.25; // Eye level float

        const screenPos = markerPos.clone().project(this.camera);

        let screenX = width * 0.5;
        let screenY = height * 0.45;

        if (screenPos.z <= 1.0) {
            screenX = (screenPos.x * 0.5 + 0.5) * width;
            screenY = (-(screenPos.y * 0.5) + 0.5) * height;
        } else {
            // Behind camera: pin to left/right edge
            screenX = (relAngle < 0) ? 65 : (width - 65);
            screenY = height * 0.45;
        }

        // Keep inside screen boundaries
        const marginX = 65;
        const minY = 65;
        const maxY = height - 45;
        screenX = Math.max(marginX, Math.min(width - marginX, screenX));
        screenY = Math.max(minY, Math.min(maxY, screenY));

        // Real-time perspective distance scale (grows larger as user walks closer)
        const dist = Math.max(2.5, this.currentDistMeters || 10);
        const badgeScale = Math.max(0.85, Math.min(1.22, 10.0 / dist));

        this.badgeElement.style.display = 'block';
        this.badgeElement.style.opacity = '1';
        this.badgeElement.style.left = `${screenX}px`;
        this.badgeElement.style.top = `${screenY}px`;
        this.badgeElement.style.transform = `translate(-50%, -100%) scale(${badgeScale.toFixed(2)})`;

        // Update badge text ("to [Room Name]" or "Take Stairs to Flr 2")
        const nameEl = document.getElementById('ar-badge-dest-name');
        const isStairs = nextWp.type === 'stairs' || (this.userNode && nextWp.floor && nextWp.floor !== this.userNode.floor);

        if (nameEl) {
            if (isStairs) {
                nameEl.textContent = `Take Stairs to Floor ${nextWp.floor || 2}`;
            } else {
                nameEl.textContent = `to ${this.targetNode.name}`;
            }
        }

        // Update arrow or stairs icon in blue disc: left, straight, right, or stairs
        const iconEl = document.getElementById('ar-waypoint-icon');
        if (iconEl) {
            if (isStairs) {
                iconEl.className = "fa-solid fa-stairs";
            } else if (relAngle < -20) {
                iconEl.className = "fa-solid fa-arrow-left";
            } else if (relAngle > 20) {
                iconEl.className = "fa-solid fa-arrow-right";
            } else {
                iconEl.className = "fa-solid fa-arrow-up";
            }
        }
    }
}

// Global Export
window.CampusARScene = CampusARScene;
