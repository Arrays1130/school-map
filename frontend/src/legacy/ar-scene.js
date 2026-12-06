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

        const scale = (typeof CAMPUS_CONFIG !== 'undefined' && CAMPUS_CONFIG.pixelsToMeters)
            ? CAMPUS_CONFIG.pixelsToMeters
            : ((window.CAMPUS_CONFIG && window.CAMPUS_CONFIG.pixelsToMeters) || 0.161);
        this.options = Object.assign({
            groundHeight: -1.35, // meters below eye-level
            pixelsToMeters: scale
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
            premultipliedAlpha: false,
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
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.domElement.style.zIndex = "5";

        this.container.appendChild(this.renderer.domElement);

        // 4. Floor chevrons (the blue arrows painted on the aisle in the Short)
        this.createChevronOverlay();
        this.createFloorWaypointMarker();

        // 5. Resize Listener
        window.addEventListener('resize', () => this.onWindowResize());

        // 6. Animation Loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);
    }

    createChevronOverlay() {
        const canvas = document.createElement('canvas');
        canvas.id = 'ar-chevron-trail';
        canvas.style.position = 'absolute';
        canvas.style.inset = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.pointerEvents = 'none';
        canvas.style.zIndex = '6';
        this.container.appendChild(canvas);
        this.chevronCanvas = canvas;
        this.relAngle = 0;
    }

    shortPlaceName(node) {
        if (!node) return 'Destination';
        const known = {
            comlab_1: 'ComLab 1',
            comlab_2: 'ComLab 2',
            college_library: 'Library',
            school_canteen: 'Canteen',
            school_clinic_c106: 'Clinic',
            school_lobby: 'Lobby',
            guard_house: 'Guard House', jpdd_sublobby: 'Student Entrance',
            field_safety: 'Field',
            west_safety: 'West Safety',
            stage: 'Stage',
            osas_office: 'OSAS',
            business_office: 'Cashier',
            science_lab_a108: 'Science Lab',
            chemistry_lab: 'Chem Lab',
            hs_library_d: 'HS Library',
            quad_safety: 'Quadrangle',
            automotive_lab_c101: 'Auto Lab',
            faculty_college: 'Faculty'
        };
        if (known[node.id]) return known[node.id];
        if (node.code) return node.code;
        const base = (node.name || 'Destination').replace(/\(.*\)/, '').trim();
        return base.length > 18 ? base.slice(0, 16) + '…' : base;
    }

    /**
     * Blue chevrons on the floor, shrinking toward a vanishing point.
     * They slide toward the camera so the aisle feels like Live View.
     */
    drawChevronTrail() {
        const canvas = this.chevronCanvas;
        if (!canvas || !this.container) return;

        const w = this.container.clientWidth || 0;
        const h = this.container.clientHeight || 0;
        const ctx = canvas.getContext('2d');
        if (!ctx || w < 20 || h < 20) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pw = Math.floor(w * dpr);
        const ph = Math.floor(h * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
            canvas.width = pw;
            canvas.height = ph;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const active = this.floorMarkerGroup && this.floorMarkerGroup.visible && h > 40;
        if (!active) {
            if (this.badgeElement) this.badgeElement.style.display = 'none';
            return;
        }

        // Bend toward the next turn: near arrows stay centered, far arrows curve.
        const lookAhead = this.computeLookAheadTurn();
        const turn = Math.max(-1, Math.min(1, lookAhead / 55));
        const floorX = w * 0.5;
        const floorY = h * 0.98;
        const vanishX = w * (0.5 + turn * 0.34);
        const vanishY = h * 0.34;
        const count = 7;
        const travel = (performance.now() % 1500) / 1500;

        const depths = [];
        for (let i = 0; i < count; i++) {
            let depth = (i + travel) / count;
            if (depth >= 1) depth -= 1;
            depths.push(depth);
        }
        depths.sort((a, b) => a - b);

        // Soft glowing path ribbon under the chevrons (YouTube Short floor trail)
        const ribbon = ctx.createLinearGradient(floorX, floorY, vanishX, vanishY);
        ribbon.addColorStop(0, 'rgba(26, 115, 232, 0.42)');
        ribbon.addColorStop(0.55, 'rgba(26, 115, 232, 0.18)');
        ribbon.addColorStop(1, 'rgba(26, 115, 232, 0.02)');
        ctx.beginPath();
        ctx.moveTo(floorX - 28, floorY);
        ctx.quadraticCurveTo(
            floorX + turn * w * 0.08,
            (floorY + vanishY) * 0.55,
            vanishX - 4,
            vanishY
        );
        ctx.quadraticCurveTo(
            floorX + turn * w * 0.08,
            (floorY + vanishY) * 0.55,
            floorX + 28,
            floorY
        );
        ctx.closePath();
        ctx.fillStyle = ribbon;
        ctx.fill();

        // Blue floor dots like the Short (between chevrons)
        for (let i = 0; i < 5; i++) {
            const t = ((i + travel * 0.8) % 5) / 5;
            const eased = Math.pow(t, 1.1);
            const curve = Math.pow(1 - eased, 1.5);
            const bow = turn * w * 0.2 * curve;
            const x = floorX + (vanishX - floorX) * (1 - eased) + bow * eased;
            const y = floorY + (vanishY - floorY) * (1 - eased);
            const r = 3.5 + 7 * eased;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(26, 115, 232, ${(0.25 + 0.55 * eased).toFixed(3)})`;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${(0.35 + 0.4 * eased).toFixed(3)})`;
            ctx.fill();
        }

        depths.forEach((depth) => {
            const eased = Math.pow(depth, 1.15);
            // Stronger lateral curve as arrows approach the turn / vanishing point
            const curve = Math.pow(1 - eased, 1.6);
            const bow = turn * w * 0.22 * curve;
            const x = floorX + (vanishX - floorX) * (1 - eased) + bow * eased;
            const y = floorY + (vanishY - floorY) * (1 - eased);
            const size = 12 + 38 * eased;
            const alpha = 0.22 + 0.78 * eased;

            const nextEased = Math.max(0, eased - 0.07);
            const nextCurve = Math.pow(1 - nextEased, 1.6);
            const nextBow = turn * w * 0.22 * nextCurve;
            const tipX = floorX + (vanishX - floorX) * (1 - nextEased) + nextBow * nextEased;
            const tipY = floorY + (vanishY - floorY) * (1 - nextEased);
            const dir = Math.atan2(tipY - y, tipX - x);

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(dir + Math.PI / 2);
            // Soft extruded chevron (more 3D than flat TikTok arrows)
            ctx.beginPath();
            ctx.moveTo(0, -size * 0.68);
            ctx.lineTo(size * 0.82, size * 0.4);
            ctx.lineTo(size * 0.82, size * 0.08);
            ctx.lineTo(0, -size * 0.22);
            ctx.lineTo(-size * 0.82, size * 0.08);
            ctx.lineTo(-size * 0.82, size * 0.4);
            ctx.closePath();
            const fill = ctx.createLinearGradient(0, -size, 0, size);
            fill.addColorStop(0, `rgba(66, 133, 244, ${alpha.toFixed(3)})`);
            fill.addColorStop(1, `rgba(26, 115, 232, ${alpha.toFixed(3)})`);
            ctx.fillStyle = fill;
            ctx.shadowColor = 'rgba(26, 115, 232, 0.55)';
            ctx.shadowBlur = 14 * eased;
            ctx.fill();
            ctx.restore();
        });

        if (this.badgeElement) {
            this.badgeElement.style.display = 'block';
            this.badgeElement.style.left = `${vanishX}px`;
            this.badgeElement.style.top = `${Math.max(58, vanishY - 8)}px`;
            this.badgeElement.style.transform = 'translate(-50%, -100%)';
        }
    }

    /**
     * Prefer the upcoming turn angle so the chevron trail bends before the corner.
     */
    computeLookAheadTurn() {
        if (!this.activeWaypoints || this.activeWaypoints.length < 2 || !this.currentUserPos) {
            return this.relAngle || 0;
        }

        const userX = this.currentUserPos.x;
        const userY = this.currentUserPos.y;
        let best = this.relAngle || 0;

        // Find the first meaningful corner within the next few waypoints
        for (let i = 0; i < Math.min(this.activeWaypoints.length - 2, 4); i++) {
            const a = this.activeWaypoints[i];
            const b = this.activeWaypoints[i + 1];
            const c = this.activeWaypoints[i + 2];
            if (!a || !b || !c) continue;

            const ab = Math.atan2(b.x - a.x, b.y - a.y);
            const bc = Math.atan2(c.x - b.x, c.y - b.y);
            let delta = THREE.MathUtils.radToDeg(bc - ab);
            while (delta < -180) delta += 360;
            while (delta > 180) delta -= 360;

            if (Math.abs(delta) > 25) {
                const toCorner = Math.atan2(b.x - userX, b.y - userY);
                let rel = THREE.MathUtils.radToDeg(toCorner) - this.userHeading;
                while (rel < -180) rel += 360;
                while (rel > 180) rel -= 360;
                // Blend heading-to-corner with the turn itself
                best = rel * 0.45 + delta * 0.55;
                break;
            }
        }

        return best;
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
        this.floorDotMesh.visible = false;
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
        this.groundRing.visible = false;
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

        // 3. Turn arrow + place name, then the floor chevron trail
        this.updateFloatingBadge();
        this.drawChevronTrail();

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
        const floorChange = !!(nextWp.toFloor || (this.userNode && nextWp.floor && nextWp.floor !== this.userNode.floor));
        const isStairs = floorChange && (nextWp.type === 'stairs' || nextWp.toFloor);

        this.relAngle = relAngle;

        if (nameEl) {
            if (isStairs) {
                nameEl.textContent = `Floor ${nextWp.toFloor || nextWp.floor || 2}`;
            } else {
                nameEl.textContent = this.shortPlaceName(this.targetNode);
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
