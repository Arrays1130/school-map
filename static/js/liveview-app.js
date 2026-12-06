/**
 * ========================================================
 * i-LINK COLLEGE AR INDOOR NAVIGATION CONTROLLER
 * Senior Full-Stack & Augmented Reality (AR) Engineer
 * Features:
 * - A* (A-Star) & Dijkstra Spatial Pathfinding
 * - Multi-Floor Elevation & Stairs Transition Indicator (Floor 1, 2, 3)
 * - Real-Time Dynamic Route Trimming (Google Maps style)
 * - Vector 2D Floor Plan (Buildings B, C, D, E, F, JPDD, Field, Safety Areas)
 * - Category Filter Pills (Classrooms, Labs, Offices, Restrooms, Safety Areas)
 * - Live Camera AR View (55/45 Split) & Gyroscope Tilt-to-Switch (Flat = 100% Map)
 * - Turn-by-Turn Navigation with Voice Guidance (SpeechSynthesis)
 * - Full-Screen Blue Arrival Confirmation Screen (<= 2m)
 * - Pedometer Footstep Detection & QR Spatial Relocalization
 * ========================================================
 */

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

class CampusNavigationApp {
    constructor() {
        this.graph = new CampusGraphEngine(window.CAMPUS_NODES, window.CAMPUS_EDGES);
        this.arScene = null;
        this.leafletMap = null;

        // Navigation State — open like the YouTube Short (route already visible)
        this.currentStartNodeId = "guard_house";
        this.currentTargetNodeId = "comlab_1";
        this.activeRoute = null;
        this.currentStepIndex = 0;
        this.currentUserLatLng = null; // [lat, lng]
        this.selectedCategory = "all";
        this.currentFloor = 1; // 1 = Ground, 2 = Second Floor, 3 = Third Floor
        this.hasTriggeredArrival = false;
        this.isNavigating = false;
        this.qrScanner = null;
        this.lastInstructionText = "";

        // Spatial Sensors State
        this.userHeading = 0;
        this.devicePitch = 70;
        this.isMapExpanded = false;

        // Walking & Simulation State
        this.isAutoWalking = false;
        this.autoWalkTimer = null;
        this.activeAnimFrame = null;
        this.totalStepsTaken = 0;
        this.lastStepTimestamp = 0;
        this.placeMeArmed = false;
        this.floorBannerText = "";
        this.gpsOnCampus = false;
        this.gpsAnnounced = false;
        this.lastGpsSnapAt = 0;
        this.realSteps = 0;

        // Voice Guidance State
        this.isVoiceEnabled = true;
        this.lastSpokenText = "";
        this.speechSynth = window.speechSynthesis || null;

        // Leaflet Layer References
        this.routePolyline = null;
        this.routeDotsGroup = null;
        this.userMarker = null;
        this.destMarker = null;
        this.roomLayers = new Map();

        // Camera Stream
        this.cameraStream = null;

        this.init();
    }

    init() {
        this.isHandheld = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

        // 1. Initialize Three.js AR Scene
        this.arScene = new CampusARScene('top-ar-container', {
            groundHeight: -1.35,
            pixelsToMeters: CAMPUS_CONFIG.pixelsToMeters
        });

        // Live view is the camera. The paper floor plan is only the map below.
        this.setupCameraAutoPrompt();
        this.startCameraFeed();

        // 3. Initialize Leaflet 2D Floor Plan
        this.initLeafletMap();

        // 4. Setup Event Listeners & Modals
        this.setupFloorSelector();
        this.setupCategoryChips();
        this.setupSearchModal();
        this.setupArrivalModal();
        this.setupUIEventListeners();
        this.setupOrientationSensors();
        this.setupPedometer();

        // 5. First paint = Live View split like the YouTube Short (route + arrows ready)
        this.calculateAndRenderRoute();
        const arrivalModal = document.getElementById('modal-arrival-screen');
        if (arrivalModal) arrivalModal.classList.remove('active');

    }


    placeWalkerAtStart() {
        const startNode = this.graph.getNode(this.currentStartNodeId);
        if (!startNode || !this.userMarker) return;
        this.currentUserLatLng = [startNode.y, startNode.x];
        this.userMarker.setLatLng(this.currentUserLatLng);
        this.currentFloor = startNode.floor || 1;
        this.updateFloorPills();
        if (this.destMarker) this.destMarker.setOpacity(0);
        this.clearRouteLayers();
        this.updateIdleDestinationCard();
    }

    clearRouteLayers() {
        if (this.routeGlowPolyline) {
            this.leafletMap.removeLayer(this.routeGlowPolyline);
            this.routeGlowPolyline = null;
        }
        if (this.routePolyline) {
            this.leafletMap.removeLayer(this.routePolyline);
            this.routePolyline = null;
        }
        if (this.routeDotsGroup) this.routeDotsGroup.clearLayers();
        if (this.arScene && this.arScene.floorMarkerGroup) this.arScene.floorMarkerGroup.visible = false;
        if (this.arScene && this.arScene.badgeElement) this.arScene.badgeElement.style.display = 'none';
    }

    updateIdleDestinationCard() {
        const titleEl = document.getElementById('bottom-card-dest-title');
        const subEl = document.getElementById('bottom-card-dest-sub');
        const emojiEl = document.getElementById('dest-card-emoji');
        const gotIt = document.getElementById('btn-card-got-it');
        if (titleEl) titleEl.textContent = 'Where to?';
        if (subEl) subEl.textContent = 'Search a room to start';
        if (emojiEl) emojiEl.textContent = '🔍';
        if (gotIt) {
            gotIt.textContent = 'Search';
            gotIt.dataset.mode = 'search';
        }
    }

    openDestinationSearch() {
        const modal = document.getElementById('modal-destination-picker');
        const searchInput = document.getElementById('dest-search-input');
        if (!modal) return;
        modal.classList.add('active');
        if (this.renderSearchDirectory) this.renderSearchDirectory('', this.selectedCategory);
        if (searchInput) {
            searchInput.value = '';
            setTimeout(() => searchInput.focus(), 80);
        }
    }

    secureMapUrl() {
        const host = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
            ? (CAMPUS_CONFIG.lanHost || location.hostname)
            : location.hostname;
        return `https://${host}${location.pathname}${location.search}`;
    }

    wireHttpsLinks() {
        const url = this.secureMapUrl();
        document.querySelectorAll('.link-https-switch, .btn-open-secure-https').forEach(a => {
            a.href = url;
        });
    }

    /* ----------------------------------------------------
       1. LIVE CAMERA FEED & AUTO-PERMISSION PROMPT
       ---------------------------------------------------- */
    setupCameraAutoPrompt() {
        const modal = document.getElementById('modal-camera-permission');
        const btnPrimary = document.getElementById('btn-request-camera-perm');
        const btnSecondary = document.getElementById('btn-skip-camera-fallback');
        const insecureBox = document.getElementById('perm-insecure-box');

        if (!modal) return;

        this.wireHttpsLinks();

        const isSecure = window.isSecureContext || 
                         window.location.hostname === 'localhost' || 
                         window.location.hostname === '127.0.0.1';

        // If visiting over insecure HTTP on mobile, highlight HTTPS switch
        if (!isSecure && insecureBox) {
            insecureBox.style.display = 'flex';
        }

        // Tap to Grant Camera & Orientation
        if (btnPrimary) {
            btnPrimary.addEventListener('click', async (e) => {
                e.stopPropagation();

                // Request iOS Sensor Permissions if available
                if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                    try {
                        await DeviceOrientationEvent.requestPermission();
                    } catch (err) {
                        console.warn("Sensor permission notice:", err);
                    }
                }

                this.showToast('Requesting camera permission…');
                await this.startCameraFeed();
            });
        }

        // Tap to Skip / Fallback to 2D
        if (btnSecondary) {
            btnSecondary.addEventListener('click', (e) => {
                e.stopPropagation();
                modal.classList.add('hidden');
                const appContainer = document.getElementById('app-container');
                if (appContainer) appContainer.classList.add('map-expanded');
                this.showToast('2D campus map mode');
            });
        }

        // If the browser blocks the first request, the next tap asks again.
        const initialScreenTap = () => {
            if (!this.cameraStream && modal && !modal.classList.contains('hidden')) {
                this.startCameraFeed();
            }
        };
        document.body.addEventListener('click', initialScreenTap, { once: true });
        document.body.addEventListener('touchstart', initialScreenTap, { once: true });
    }

    async startCameraFeed() {
        const video = document.getElementById('camera-feed');
        if (!video) return;

        const promptOverlay = document.getElementById('camera-prompt-overlay');
        const insecureHint = document.getElementById('camera-insecure-hint');
        const permModal = document.getElementById('modal-camera-permission');

        video.muted = true;
        video.autoplay = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');

        const isSecure = window.isSecureContext || 
                         window.location.hostname === 'localhost' || 
                         window.location.hostname === '127.0.0.1';

        // Check if browser strictly blocks getUserMedia on plain HTTP
        if (!isSecure && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) {
            console.warn("Camera blocked by browser on insecure HTTP origin:", window.location.origin);
            if (insecureHint) insecureHint.style.display = 'flex';
            this.updateCameraIcon(false);
            if (insecureHint) insecureHint.style.display = 'flex';
            if (promptOverlay) promptOverlay.classList.remove('hidden');
            this.updateCameraIcon(false);
            this.showToast('HTTPS required for camera');
            return;
        }

        if (!isSecure && insecureHint) {
            // LAN IP over plain HTTP: warn even if desktop Chrome still has getUserMedia.
            insecureHint.style.display = 'flex';
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            if (promptOverlay) promptOverlay.classList.remove('hidden');
            this.updateCameraIcon(false);
            this.showToast('No camera on this browser');
            return;
        }

        // Relaxed constraints to avoid OverconstrainedError across diverse Android & iOS devices
        const cameraAttempts = [
            { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280, max: 1920 } }, audio: false },
            { video: { facingMode: "environment" }, audio: false },
            { video: { facingMode: "user" }, audio: false },
            { video: true, audio: false }
        ];

        let stream = null;
        let lastError = null;
        for (const constraints of cameraAttempts) {
            try {
                stream = await navigator.mediaDevices.getUserMedia(constraints);
                if (stream && stream.getVideoTracks().length > 0) {
                    break;
                }
            } catch (err) {
                lastError = err;
            }
        }

        if (stream) {
            this.cameraStream = stream;
            video.srcObject = stream;

            const onStreamActive = () => {
                video.style.opacity = '1';
                const top = document.getElementById('top-ar-container');
                if (top) top.classList.add('camera-live');
                this.updateCameraIcon(true);
                if (promptOverlay) promptOverlay.classList.add('hidden');
                if (permModal) permModal.classList.add('hidden');
                this.showToast('Live camera connected');
            };

            video.onloadedmetadata = () => {
                video.play().then(onStreamActive).catch(e => console.warn(e));
            };

            try {
                await video.play();
                onStreamActive();
            } catch (e) {
                const triggerPlay = () => {
                    video.play().then(onStreamActive).catch(err => console.warn(err));
                };
                document.body.addEventListener('click', triggerPlay, { once: true });
                document.body.addEventListener('touchstart', triggerPlay, { once: true });
            }
        } else {
            this.updateCameraIcon(false);
            if (promptOverlay) promptOverlay.classList.remove('hidden');
            if (lastError) {
                console.error("Camera access error:", lastError);
                if (lastError.name === 'NotAllowedError' || lastError.name === 'PermissionDeniedError') {
                    this.showToast("Tap Allow on the camera popup");
                } else if (!isSecure) {
                    if (insecureHint) insecureHint.style.display = 'flex';
                    this.showToast('HTTPS required for camera');
                }
            }
        }
    }

    toggleCamera() {
        const video = document.getElementById('camera-feed');
        if (!video) return;

        const promptOverlay = document.getElementById('camera-prompt-overlay');

        if (this.cameraStream && video.style.opacity === '1') {
            video.style.opacity = '0';
            const top = document.getElementById('top-ar-container');
            if (top) top.classList.remove('camera-live');
            this.updateCameraIcon(false);
            if (promptOverlay) promptOverlay.classList.remove('hidden');
            this.showToast('Camera off');
        } else {
            this.startCameraFeed().then(() => {
                if (video.style.opacity === '1') {
                    this.showToast('Live camera active');
                }
            });
        }
    }

    updateCameraIcon(isActive) {
        const icon = document.getElementById('cam-status-icon');
        if (icon) icon.className = isActive ? "fa-solid fa-video" : "fa-solid fa-video-slash";
    }

    /* ----------------------------------------------------
       2. LEAFLET 2D VECTOR FLOOR PLAN MAP
       Multi-Floor Support: Floor 1 (Ground), Floor 2, Floor 3
       ---------------------------------------------------- */
    initLeafletMap() {
        const bounds = CAMPUS_CONFIG.bounds; // [[0, 0], [500, 1000]]

        this.leafletMap = L.map('leaflet-map', {
            crs: L.CRS.Simple,
            minZoom: -1.5,
            maxZoom: 2,
            zoomControl: false,
            attributionControl: false
        });

        // 1. Real evacuation plan photo + invisible tap rooms
        this.drawCleanFloorPlan();
        this.leafletMap.setView([180, 720], 0);
        this.leafletMap.on('zoomend', () => this.updateRoomLabelVisibility());

        // Group for route dots
        this.routeDotsGroup = L.layerGroup().addTo(this.leafletMap);

        // 2. User Location Puck with Directional Flashlight Cone
        const userIconHtml = `
            <div class="user-marker-container">
                <div class="user-marker-pulse"></div>
                <div class="user-marker-dot"></div>
            </div>
        `;
        const userIcon = L.divIcon({
            html: userIconHtml,
            className: '',
            iconSize: [36, 36],
            iconAnchor: [18, 18]
        });

        const startNode = this.graph.getNode(this.currentStartNodeId);
        this.currentUserLatLng = [startNode.y, startNode.x];
        this.userMarker = L.marker(this.currentUserLatLng, { icon: userIcon, zIndexOffset: 1000 }).addTo(this.leafletMap);

        // 3. Destination Pin (hidden until a room is chosen)
        const destIconHtml = `<div class="destination-marker-icon"></div>`;
        const destIcon = L.divIcon({
            html: destIconHtml,
            className: '',
            iconSize: [22, 22],
            iconAnchor: [11, 11]
        });

        this.destMarker = L.marker(this.currentUserLatLng, { icon: destIcon, zIndexOffset: 990, opacity: 0 }).addTo(this.leafletMap);

        // Short tap lays the map flat. "I'm here" uses Google Maps GPS.
        this.leafletMap.on('click', (e) => {
            if (this.placeMeArmed) {
                this.placeMeArmed = false;
                this.updatePlaceMeButton();
                this.relocalizeToLatLng(e.latlng);
                return;
            }
            this.setMapExpanded(!this.isMapExpanded);
        });
    }

    drawCleanFloorPlan() {
        const map = this.leafletMap;
        const bounds = CAMPUS_CONFIG.bounds;

        L.rectangle(bounds, {
            fillColor: '#f7f8fa',
            fillOpacity: 1,
            color: '#e6eaee',
            weight: 1,
            interactive: false
        }).addTo(map);

        const imageUrl = CAMPUS_CONFIG.imagePath || 'static/images/school_map.jpg';
        this.floorPlanOverlay = L.imageOverlay(imageUrl, bounds, {
            opacity: 1,
            interactive: false,
            className: 'campus-floorplan-photo',
            zIndex: 50
        }).addTo(map);

        // Individual rooms from evacuation plan (synced with CAMPUS_NODES)
        const largePads = {
            school_lobby: [22, 40],
            field_safety: [28, 45],
            quad_safety: [22, 35],
            west_safety: [22, 22],
            stage: [18, 22],
            school_canteen: [18, 22],
            college_library: [20, 28],
            faculty_college: [20, 35],
            guard_house: [22, 28],
            jpdd_sublobby: [20, 28]
        };
        const rooms = (typeof CAMPUS_NODES !== 'undefined' ? CAMPUS_NODES : [])
            .filter(n => n.type === 'room' || n.type === 'checkpoint' || n.type === 'stairs')
            .map(n => {
                const [padY, padX] = largePads[n.id] || [11, 11];
                return {
                    bounds: [[n.y - padY, n.x - padX], [n.y + padY, n.x + padX]],
                    label: n.code ? `${n.code}\n${n.name}` : n.name,
                    id: n.id,
                    floor: n.floor || 1,
                    category: n.category || 'classrooms',
                    code: n.code || '',
                    name: n.name
                };
            });

        rooms.forEach(r => {
            const rect = L.rectangle(r.bounds, {
                fillColor: '#1a73e8',
                fillOpacity: 0.01,
                color: '#1a73e8',
                weight: 0,
                opacity: 0,
                className: 'room-hit-area'
            }).addTo(map);

            const center = [
                (r.bounds[0][0] + r.bounds[1][0]) / 2,
                (r.bounds[0][1] + r.bounds[1][1]) / 2
            ];

            const shortLabel = this.shortRoomLabel(r);
            const badgeHtml = `<div class="room-pill-badge room-${r.category || 'default'}">${shortLabel}</div>`;
            const badgeIcon = L.divIcon({
                className: 'room-map-badge-container',
                html: badgeHtml,
                iconSize: [72, 20],
                iconAnchor: [36, 10]
            });
            const labelMarker = L.marker(center, { icon: badgeIcon, interactive: false, opacity: 0 }).addTo(map);

            rect.bindTooltip(r.label.replace('\n', ' · '), { direction: 'top', opacity: 0.95 });

            rect.on('click', (e) => {
                L.DomEvent.stopPropagation(e);
                if (this.placeMeArmed) {
                    this.placeMeArmed = false;
                    this.updatePlaceMeButton();
                    this.relocalizeToNode(r.id, r.code || r.name);
                    return;
                }
                this.selectDestination(r.id);
            });

            this.roomLayers.set(r.id, { layer: rect, labelMarker: labelMarker, data: r });
        });

        this.updateRoomLabelVisibility();
    }

    shortRoomLabel(room) {
        const known = {
            comlab_1: 'ComLab 1',
            comlab_2: 'ComLab 2',
            college_library: 'Library',
            school_clinic_c106: 'Clinic',
            school_canteen: 'Canteen',
            school_lobby: 'Lobby',
            guard_house: 'Entrance',
            field_safety: 'Field',
            west_safety: 'Safety',
            quad_safety: 'Quad',
            science_lab_a108: 'Sci Lab',
            chemistry_lab: 'Chem',
            carpentry: 'Carpentry',
            business_office: 'Cashier',
            osas_office: 'OSAS',
            tech_voc_office: 'Tech Voc',
            hs_library_d: 'HS Lib',
            automotive_lab_c101: 'Auto Lab',
            faculty_college: 'Faculty',
            extension_e115: 'Ext/Res'
        };
        if (known[room.id]) return known[room.id];
        if (room.code) return room.code;
        return (room.label || room.name || '').split('\n')[0];
    }

    updateRoomLabelVisibility() {
        if (!this.leafletMap) return;
        const zoom = this.leafletMap.getZoom();
        const expanded = document.getElementById('app-container')?.classList.contains('map-expanded');
        const show = expanded || zoom >= 1.1;
        this.roomLayers.forEach(({ layer, labelMarker, data }) => {
            const onFloor = (data.floor || 1) === this.currentFloor;
            if (layer && layer._path) {
                layer._path.style.pointerEvents = onFloor ? 'auto' : 'none';
            }
            if (!labelMarker) return;
            const visible = show && onFloor;
            labelMarker.setOpacity(visible ? 1 : 0);
            const el = labelMarker.getElement();
            if (el) el.style.opacity = visible ? '1' : '0';
        });
    }

    /* ----------------------------------------------------
       3. MULTI-FLOOR ELEVATION CONTROLLER
       ---------------------------------------------------- */
    setupFloorSelector() {
        const btns = document.querySelectorAll('.yt-floor-btn');
        btns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const floor = parseInt(btn.getAttribute('data-floor'));
                this.switchFloor(floor);
            });
        });
    }

    switchFloor(floor, options = {}) {
        this.currentFloor = floor;
        this.updateFloorPills();
        this.applyFloorPresentation(floor, !!options.keepCamera);
        this.updateRoomLabelVisibility();
        const label = this.floorBannerText || `Floor ${floor}`;
        if (!options.silent) this.showToast(label);
        if (options.speak) {
            this.speak(floor === 1 ? 'Ground floor' : floor === 2 ? 'Second floor' : 'Third floor');
        }
    }

    floorFocusNodes(floor) {
        const all = window.CAMPUS_NODES || [];
        const onFloor = all.filter(n => (n.floor || 1) === floor);
        if (floor === 1 || onFloor.length === 0) {
            return all.filter(n => (n.floor || 1) === 1);
        }
        const dest = this.currentTargetNodeId ? this.graph.getNode(this.currentTargetNodeId) : null;
        const here = this.graph.getNode(this.currentStartNodeId);
        const anchor = (dest && (dest.floor || 1) === floor) ? dest
            : ((here && (here.floor || 1) === floor) ? here : null);
        let picked = onFloor;
        if (anchor) {
            const near = onFloor.filter(n => Math.hypot(n.x - anchor.x, n.y - anchor.y) < 160);
            if (near.length) picked = near;
        } else if (onFloor.length > 1) {
            const sorted = [...onFloor].sort((a, b) => b.y - a.y);
            const clusters = [];
            sorted.forEach(n => {
                const last = clusters[clusters.length - 1];
                if (!last || Math.abs(last[0].y - n.y) > 80) clusters.push([n]);
                else last.push(n);
            });
            if (clusters.length > 1 && here) {
                let best = clusters[0];
                let bestD = Infinity;
                clusters.forEach(group => {
                    const cy = group.reduce((sum, n) => sum + n.y, 0) / group.length;
                    const cx = group.reduce((sum, n) => sum + n.x, 0) / group.length;
                    const d = Math.hypot(cx - here.x, cy - here.y);
                    if (d < bestD) {
                        bestD = d;
                        best = group;
                    }
                });
                picked = best;
            }
        }
        const stairs = all.filter(n => n.type === 'stairs' && picked.some(p => Math.hypot(p.x - n.x, p.y - n.y) < 90));
        return picked.concat(stairs);
    }

    applyFloorPresentation(floor, keepCamera) {
        const banner = document.getElementById('floor-banner');
        if (floor === 1) {
            this.floorBannerText = '1st floor';
            if (banner) {
                banner.hidden = true;
                banner.textContent = '';
            }
            this.clearFloorMask();
            if (this.floorSheet) {
                this.floorSheet.remove();
                this.floorSheet = null;
            }
            if (this.floorPlanOverlay) this.floorPlanOverlay.setOpacity(1);
            if (!keepCamera && this.leafletMap) {
                this.leafletMap.invalidateSize();
                this.leafletMap.fitBounds(CAMPUS_CONFIG.bounds, { animate: false, padding: [12, 12] });
            }
            return;
        }

        const nodes = this.floorFocusNodes(floor);
        const zoneNames = { F: 'Building F', JPDD: 'JPDD', E: 'Zone E', B: 'Zone B', C: 'Zone C', D: 'Zone D', A: 'Zone A' };
        const zones = [...new Set(nodes.filter(n => n.type === 'room').map(n => zoneNames[n.zone] || n.zone))];
        const floorName = floor === 2 ? '2nd floor' : floor === 3 ? '3rd floor' : `Floor ${floor}`;
        this.floorBannerText = zones.length ? `${floorName} · ${zones.join(' · ')}` : floorName;
        if (banner) {
            banner.hidden = false;
            banner.textContent = this.floorBannerText;
        }

        const ys = nodes.map(n => n.y);
        const xs = nodes.map(n => n.x);
        const pad = 36;
        const bounds = [
            [Math.max(0, Math.min(...ys) - pad), Math.max(0, Math.min(...xs) - pad)],
            [Math.min(500, Math.max(...ys) + pad), Math.min(1000, Math.max(...xs) + pad)]
        ];
        this.drawFloorMask(bounds);
        this.drawFloorSheet(floor, nodes);
        if (this.floorPlanOverlay) this.floorPlanOverlay.setOpacity(0.92);
        if (this.activeRoute && this.currentUserLatLng) this.renderRouteAhead(this.currentUserLatLng);
        if (!keepCamera && this.leafletMap) {
            this.leafletMap.invalidateSize();
            this.leafletMap.fitBounds(bounds, { animate: false, padding: [36, 36], maxZoom: 2 });
        }
    }

    drawFloorMask(bounds) {
        this.clearFloorMask();
        const [[y1, x1], [y2, x2]] = bounds;
        const yMin = Math.min(y1, y2);
        const yMax = Math.max(y1, y2);
        const xMin = Math.min(x1, x2);
        const xMax = Math.max(x1, x2);
        const style = { stroke: false, fillColor: '#0b1220', fillOpacity: 0.58, interactive: false };
        this.floorMaskGroup = L.layerGroup([
            L.rectangle([[yMax, -40], [540, 1040]], style),
            L.rectangle([[-40, -40], [yMin, 1040]], style),
            L.rectangle([[yMin, -40], [yMax, xMin]], style),
            L.rectangle([[yMin, xMax], [yMax, 1040]], style)
        ]).addTo(this.leafletMap);
    }

    clearFloorMask() {
        if (this.floorMaskGroup) {
            this.floorMaskGroup.remove();
            this.floorMaskGroup = null;
        }
    }

    drawFloorSheet(floor, focusNodes) {
        if (this.floorSheet) this.floorSheet.remove();
        this.floorSheet = L.layerGroup().addTo(this.leafletMap);
        const byId = {};
        (window.CAMPUS_NODES || []).forEach(n => { byId[n.id] = n; });
        const focusIds = new Set((focusNodes || []).map(n => n.id));
        const shown = (n) => n && (focusIds.has(n.id) || (n.floor || 1) === floor);
        (window.CAMPUS_EDGES || []).forEach(edge => {
            const a = byId[edge[0]];
            const b = byId[edge[1]];
            if (!shown(a) || !shown(b)) return;
            if (a.type === 'room' && b.type === 'room') return;
            L.polyline([[a.y, a.x], [b.y, b.x]], {
                color: '#1a73e8',
                weight: 5,
                opacity: 0.9,
                interactive: false
            }).addTo(this.floorSheet);
        });
        (focusNodes || []).filter(n => n.type === 'room' || n.type === 'stairs').forEach(n => {
            L.circleMarker([n.y, n.x], {
                radius: n.type === 'stairs' ? 8 : 6,
                color: '#0f172a',
                weight: 2,
                fillColor: n.type === 'stairs' ? '#fde68a' : '#ffffff',
                fillOpacity: 1,
                interactive: false
            }).addTo(this.floorSheet);
            const text = n.type === 'stairs' ? 'Stairs' : (n.code || n.name);
            L.marker([n.y, n.x], {
                interactive: false,
                icon: L.divIcon({
                    className: 'floor-sheet-label',
                    html: `<span>${text}</span>`,
                    iconSize: [78, 16],
                    iconAnchor: [39, -8]
                })
            }).addTo(this.floorSheet);
        });
    }

    updateFloorPills() {
        const btns = document.querySelectorAll('.yt-floor-btn');
        btns.forEach(btn => {
            const f = parseInt(btn.getAttribute('data-floor'));
            btn.classList.toggle('active', f === this.currentFloor);
        });
    }

    /* ----------------------------------------------------
       4. REAL-TIME ROUTING & DYNAMIC ROUTE TRIMMING
       Exact Google Maps Live View navigation behavior
       ---------------------------------------------------- */
    calculateAndRenderRoute() {
        if (!this.currentTargetNodeId) return;

        const route = this.graph.findShortestPathAStar(this.currentStartNodeId, this.currentTargetNodeId);
        if (!route) {
            this.showToast("No pathway found between these points.");
            return;
        }

        this.activeRoute = route;
        this.currentStepIndex = 0;
        this.hasTriggeredArrival = false;
        this.isNavigating = false;
        this.lastSpokenText = '';
        this.lastInstructionText = '';

        const startNode = route.nodes[0];
        const destNode = route.nodes[route.nodes.length - 1];

        this.currentFloor = startNode.floor || 1;
        this.updateFloorPills();
        this.applyFloorPresentation(this.currentFloor, true);

        this.currentUserLatLng = [startNode.y, startNode.x];
        this.userMarker.setLatLng(this.currentUserLatLng);
        this.destMarker.setLatLng([destNode.y, destNode.x]);
        this.destMarker.setOpacity(1);

        this.renderRouteAhead(this.currentUserLatLng);
        this.focusOnWalker(false);

        if (route.nodes.length > 1) {
            const nextNode = route.nodes[1];
            const bearing = (Math.atan2(nextNode.x - startNode.x, nextNode.y - startNode.y) * 180 / Math.PI + 360) % 360;
            this.setHeading(bearing);
        }

        this.updateLiveNavigationState();

        const gotIt = document.getElementById('btn-card-got-it');
        if (gotIt) {
            gotIt.textContent = 'Got it';
            gotIt.dataset.mode = 'start';
        }
    }

    beginGuidance() {
        if (!this.activeRoute) {
            this.openDestinationSearch();
            return;
        }
        this.isNavigating = true;
        this.hasTriggeredArrival = false;
        this.realSteps = 0;
        this.updateLiveNavigationState();
        const instruction = this.lastInstructionText || `Walk toward ${this.shortPlaceName(this.activeRoute.nodes[this.activeRoute.nodes.length - 1])}`;
        this.speak(instruction);
        this.showToast('Follow the blue arrows');
        const gotIt = document.getElementById('btn-card-got-it');
        if (gotIt) {
            gotIt.textContent = 'Got it';
            gotIt.dataset.mode = 'active';
        }
    }

    /**
     * Renders and trims the active route ahead of the user
     * @param {Array} currentCoord - [curY, curX]
     */
    renderRouteAhead(currentCoord) {
        if (!this.activeRoute) return;

        const upcomingNodes = this.activeRoute.nodes.slice(this.currentStepIndex + 1);
        const pathCoords = [currentCoord, ...upcomingNodes.map(n => [n.y, n.x])];

        // 0. Soft Luminous Blue Glow (Google Maps Aesthetic)
        if (this.routeGlowPolyline) {
            this.routeGlowPolyline.setLatLngs(pathCoords);
        } else {
            this.routeGlowPolyline = L.polyline(pathCoords, {
                color: '#1a73e8',
                weight: 2,
                opacity: 0.28,
                lineCap: 'round',
                lineJoin: 'round'
            }).addTo(this.leafletMap);
        }

        // 1. Solid / Dotted Path Polyline (Google Maps Blue)
        if (this.routePolyline) {
            this.routePolyline.setLatLngs(pathCoords);
        } else {
            this.routePolyline = L.polyline(pathCoords, {
                color: '#1a73e8',
                weight: 7,
                opacity: 0.95,
                dashArray: '0, 16',
                lineCap: 'round',
                lineJoin: 'round'
            }).addTo(this.leafletMap);
        }

        if (this.routeDotsGroup) this.routeDotsGroup.clearLayers();
    }

    shortPlaceName(node) {
        if (this.arScene && typeof this.arScene.shortPlaceName === 'function') {
            return this.arScene.shortPlaceName(node);
        }
        return (node && node.name) || 'Destination';
    }

    focusOnWalker(animate = true) {
        if (!this.leafletMap || !this.activeRoute || !this.currentUserLatLng) return;
        const upcoming = this.activeRoute.nodes.slice(this.currentStepIndex, this.currentStepIndex + 3);
        const pts = [this.currentUserLatLng, ...upcoming.map(n => [n.y, n.x])];
        if (pts.length < 2) return;
        this.leafletMap.fitBounds(L.latLngBounds(pts).pad(1.4), {
            animate: animate,
            duration: 0.45,
            maxZoom: this.currentFloor > 1 ? 1.6 : 0.6
        });
    }

    /**
     * Updates all live navigation visuals: AR scene, turn card, distance counter, bottom card
     */
    updateLiveNavigationState() {
        if (!this.activeRoute) return;

        const destNode = this.activeRoute.nodes[this.activeRoute.nodes.length - 1];
        const upcomingNodes = this.activeRoute.nodes.slice(this.currentStepIndex);

        // 1. Calculate remaining meters from user's current point
        const userY = this.currentUserLatLng[0];
        const userX = this.currentUserLatLng[1];

        let meters = 0;
        if (upcomingNodes.length > 1) {
            const nextNode = upcomingNodes[1];
            meters += Math.hypot(nextNode.x - userX, nextNode.y - userY) * CAMPUS_CONFIG.pixelsToMeters;

            for (let i = 1; i < upcomingNodes.length - 1; i++) {
                const a = upcomingNodes[i];
                const b = upcomingNodes[i + 1];
                meters += Math.hypot(b.x - a.x, b.y - a.y) * CAMPUS_CONFIG.pixelsToMeters;
            }
        }
        meters = Math.round(meters);

        // 2. Arrival once the last doorway is within 4 m
        if (this.isNavigating && meters <= 4 && this.currentStepIndex >= this.activeRoute.nodes.length - 2) {
            this.triggerArrivalState(destNode);
            return;
        }

        // 3. Multi-Floor Stairs Elevation Detection
        let turnInstruction = 'Walk straight along hallway';
        let turnIconClass = 'fa-solid fa-arrow-up';
        let turnAngle = 0;

        if (upcomingNodes.length > 1) {
            const nextNode = upcomingNodes[1];
            const targetBearing = (Math.atan2(nextNode.x - userX, nextNode.y - userY) * 180 / Math.PI + 360) % 360;
            turnAngle = targetBearing - this.userHeading;
            while (turnAngle < -180) turnAngle += 360;
            while (turnAngle > 180) turnAngle -= 360;

            const nextDist = this.formatMeters(Math.hypot(nextNode.x - userX, nextNode.y - userY) * CAMPUS_CONFIG.pixelsToMeters);
            const floorChange = nextNode.floor && nextNode.floor !== this.currentFloor;
            const place = nextNode.code || nextNode.name;
            const alongHall = nextNode.type === 'hallway';

            if (floorChange) {
                turnInstruction = nextNode.floor > this.currentFloor
                    ? `Take the stairs up to Floor ${nextNode.floor}`
                    : `Take the stairs down to Floor ${nextNode.floor}`;
                turnIconClass = 'fa-solid fa-stairs';
            } else if (nextNode.type === 'room' && upcomingNodes.length <= 2) {
                turnInstruction = `Enter ${place}`;
                turnIconClass = 'fa-solid fa-door-open';
            } else if (turnAngle < -25) {
                turnInstruction = alongHall ? 'Turn left along the pathway' : `Turn left toward ${place}`;
                turnIconClass = 'fa-solid fa-arrow-left';
            } else if (turnAngle > 25) {
                turnInstruction = alongHall ? 'Turn right along the pathway' : `Turn right toward ${place}`;
                turnIconClass = 'fa-solid fa-arrow-right';
            } else {
                turnInstruction = alongHall ? 'Walk straight along the pathway' : `Walk straight toward ${place} (${nextDist})`;
                turnIconClass = 'fa-solid fa-arrow-up';
            }
        }

        // 4. Update Live Turn Card (Google Maps Blue Header on Top of Camera)
        const turnMainEl = document.getElementById('turn-main-instruction');
        const turnSubEl = document.getElementById('turn-sub-instruction');
        const turnIconEl = document.getElementById('turn-card-icon');

        if (turnMainEl) turnMainEl.textContent = turnInstruction;
        if (turnSubEl) {
            const floorTag = destNode.floor > 1 ? ` • Floor ${destNode.floor}` : '';
            const pace = CAMPUS_CONFIG.walkMetersPerMinute || 72;
            turnSubEl.textContent = `${this.formatMeters(meters)} remaining · ~${Math.max(1, Math.round(meters / pace))} min walk${floorTag}`;
        }
        if (turnIconEl) turnIconEl.innerHTML = `<i class="${turnIconClass}"></i>`;

        // 5. Update Bottom Destination Card
        const titleEl = document.getElementById('bottom-card-dest-title');
        const subEl = document.getElementById('bottom-card-dest-sub');
        const emojiEl = document.getElementById('dest-card-emoji');
        const tiltText = document.getElementById('gmap-tilt-dest-text');

        const place = this.shortPlaceName(destNode);
        if (titleEl) titleEl.textContent = place;
        if (subEl) subEl.textContent = `${this.formatMeters(meters)} away`;
        if (tiltText) tiltText.textContent = `to ${place}`;

        const emojis = {
            comlab_1: '💻', comlab_2: '💻', college_library: '📚',
            school_canteen: '🍔', school_clinic_c106: '🏥',
            guard_house: '🚪', business_office: '💳', osas_office: '📄',
            science_lab_a108: '🔬', chemistry_lab: '🧪', field_safety: '🛡️',
            west_safety: '🛡️', quad_safety: '🛡️', hs_library_d: '📚'
        };
        if (emojiEl) emojiEl.textContent = emojis[destNode.id] || '📍';

        // 6. Update 3D AR Scene with Continuous User Position
        if (this.arScene) {
            this.arScene.updateUserPosition(userY, userX, upcomingNodes, this.userHeading);
        }

        // 7. Speak only when the turn instruction changes (and guidance is active)
        if (this.isNavigating && turnInstruction && turnInstruction !== this.lastInstructionText) {
            this.speak(turnInstruction);
        }
        this.lastInstructionText = turnInstruction;
    }

    /**
     * Triggers Full-Screen Blue Arrival Confirmation Screen (<= 2m)
     */
    triggerArrivalState(destNode) {
        if (this.hasTriggeredArrival) return;
        // Sitting still must not count. GPS at the door, or real steps, does.
        if (!this.gpsOnCampus && this.realSteps < 8) return;
        this.hasTriggeredArrival = true;
        this.isNavigating = false;
        this.stopAutoWalk();

        const modal = document.getElementById('modal-arrival-screen');
        if (!modal) return;

        const nameEl = document.getElementById('arrival-dest-name');
        if (nameEl) nameEl.textContent = this.shortPlaceName(destNode);

        modal.classList.add('active');
        this.speak(`You've arrived at ${this.shortPlaceName(destNode)}`);
    }

    /* ----------------------------------------------------
       5. SMOOTH WALKING ENGINE (60 FPS Interpolation)
       ---------------------------------------------------- */
    stepForward() {
        if (!this.activeRoute || !this.currentTargetNodeId) return;
        if (!this.isNavigating && !this.isAutoWalking) {
            this.showToast('Tap Got it to start walking');
            return;
        }
        if (this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
            this.triggerArrivalState(this.graph.getNode(this.currentTargetNodeId));
            return;
        }

        const nextIndex = this.currentStepIndex + 1;
        const targetNode = this.activeRoute.nodes[nextIndex];

        this.animateUserToNode(targetNode, 700, () => {
            this.currentStepIndex = nextIndex;
            this.currentStartNodeId = targetNode.id;

            // Multi-Floor Elevation State Update
            if (targetNode.floor && targetNode.floor !== this.currentFloor) {
                this.switchFloor(targetNode.floor, { keepCamera: true, speak: true });
            }

            // Auto-orient heading to upcoming node
            if (this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                const nextNext = this.activeRoute.nodes[this.currentStepIndex + 1];
                const bearing = (Math.atan2(nextNext.x - targetNode.x, nextNext.y - targetNode.y) * 180 / Math.PI + 360) % 360;
                this.setHeading(bearing);
            }

            this.updateLiveNavigationState();
            this.focusOnWalker(true);
        });
    }

    animateUserToNode(targetNode, duration = 700, onComplete = null) {
        if (!this.userMarker) return;

        const startY = this.currentUserLatLng[0];
        const startX = this.currentUserLatLng[1];
        const endY = targetNode.y;
        const endX = targetNode.x;
        const startTime = performance.now();

        if (this.activeAnimFrame) {
            cancelAnimationFrame(this.activeAnimFrame);
        }

        const animateFrame = (now) => {
            const elapsed = now - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const ease = progress < 0.5 ? 2 * progress * progress : -1 + (4 - 2 * progress) * progress;

            const curY = startY + (endY - startY) * ease;
            const curX = startX + (endX - startX) * ease;

            this.currentUserLatLng = [curY, curX];
            this.userMarker.setLatLng(this.currentUserLatLng);

            // REAL-TIME ROUTE TRIMMING: route starts directly from user's current point
            this.renderRouteAhead(this.currentUserLatLng);

            // Keep user centered on map
            if (this.leafletMap) {
                this.leafletMap.panTo(this.currentUserLatLng, { animate: false });
            }

            // Update live distance and AR waypoint at 60 FPS
            this.updateLiveNavigationState();

            if (progress < 1) {
                this.activeAnimFrame = requestAnimationFrame(animateFrame);
            } else {
                this.activeAnimFrame = null;
                if (onComplete) onComplete();
            }
        };

        this.activeAnimFrame = requestAnimationFrame(animateFrame);
    }

    toggleAutoWalk() {
        if (this.isAutoWalking) {
            this.stopAutoWalk();
        } else {
            this.startAutoWalk();
        }
    }

    startAutoWalk() {
        if (!this.activeRoute) {
            this.openDestinationSearch();
            return;
        }

        if (this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
            this.currentStepIndex = 0;
            const firstNode = this.activeRoute.nodes[0];
            this.currentFloor = firstNode.floor || 1;
            this.updateFloorPills();
            this.currentUserLatLng = [firstNode.y, firstNode.x];
            this.userMarker.setLatLng(this.currentUserLatLng);
            this.hasTriggeredArrival = false;
        }

        this.isNavigating = true;
        this.isAutoWalking = true;
        const btn = document.getElementById('btn-auto-walk');
        if (btn) {
            btn.classList.add('active');
            btn.innerHTML = `<i class="fa-solid fa-pause"></i> Pause`;
        }
        this.showToast("🟢 Live Navigation Simulation Active");

        this.autoWalkTimer = setInterval(() => {
            if (this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                this.stepForward();
            } else {
                this.stopAutoWalk();
            }
        }, 1100);
    }

    formatMeters(meters) {
        const n = Math.max(0, meters);
        if (n < 12) return `${Math.max(1, Math.round(n))} m`;
        return `${Math.round(n / 5) * 5} m`;
    }

    advanceByMeters(meters) {
        if (!this.activeRoute || !this.isNavigating || this.isAutoWalking) return;
        if (this.activeAnimFrame) return;
        if (this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
            this.triggerArrivalState(this.graph.getNode(this.currentTargetNodeId));
            return;
        }

        let left = meters;
        const nodes = this.activeRoute.nodes;
        const scale = CAMPUS_CONFIG.pixelsToMeters || 0.178;
        while (left > 0.01 && this.currentStepIndex < nodes.length - 1) {
            const hereY = this.currentUserLatLng[0];
            const hereX = this.currentUserLatLng[1];
            const next = nodes[this.currentStepIndex + 1];
            const dist = Math.hypot(next.x - hereX, next.y - hereY) * scale;
            if (dist < 0.2) {
                this.currentStepIndex += 1;
                this.currentStartNodeId = next.id;
                this.currentUserLatLng = [next.y, next.x];
                if (next.floor && next.floor !== this.currentFloor) {
                    this.switchFloor(next.floor, { keepCamera: true, speak: true });
                }
                continue;
            }
            const take = Math.min(left, dist);
            const t = take / dist;
            this.currentUserLatLng = [
                hereY + (next.y - hereY) * t,
                hereX + (next.x - hereX) * t
            ];
            left -= take;
            if (take >= dist - 0.05) {
                this.currentStepIndex += 1;
                this.currentStartNodeId = next.id;
                this.currentUserLatLng = [next.y, next.x];
                if (next.floor && next.floor !== this.currentFloor) {
                    this.switchFloor(next.floor, { keepCamera: true, speak: true });
                }
                if (this.currentStepIndex < nodes.length - 1) {
                    const upcoming = nodes[this.currentStepIndex + 1];
                    const bearing = (Math.atan2(upcoming.x - next.x, upcoming.y - next.y) * 180 / Math.PI + 360) % 360;
                    this.setHeading(bearing);
                }
            }
        }

        if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);
        this.renderRouteAhead(this.currentUserLatLng);
        this.updateLiveNavigationState();
        this.focusOnWalker(false);
    }

    stopAutoWalk() {
        this.isAutoWalking = false;
        clearInterval(this.autoWalkTimer);
        const btn = document.getElementById('btn-auto-walk');
        if (btn) {
            btn.classList.remove('active');
            btn.innerHTML = `<i class="fa-solid fa-play"></i> Auto-Walk`;
        }
    }

    /* ----------------------------------------------------
       6. PHYSICAL FOOTSTEP DETECTION (devicemotion Pedometer)
       ---------------------------------------------------- */
    setupPedometer() {
        if (!window.DeviceMotionEvent) return;

        window.addEventListener('devicemotion', (e) => {
            const acc = e.accelerationIncludingGravity || e.acceleration;
            if (!acc) return;

            const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
            const now = performance.now();

            if (mag > 12.2 && (now - this.lastStepTimestamp > 420)) {
                this.lastStepTimestamp = now;
                this.totalStepsTaken++;
                if (this.isNavigating) this.realSteps++;

                if (this.gpsOnCampus) return;
                if (!this.isAutoWalking && this.isNavigating && this.activeRoute && this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                    this.advanceByMeters(CAMPUS_CONFIG.stepMeters || 0.7);
                }
            }
        }, false);
    }

    /* ----------------------------------------------------
       7. SPATIAL SENSORS (Heading & Phone Tilt-to-Switch)
       ---------------------------------------------------- */
    setupOrientationSensors() {
        if (this.isHandheld && window.DeviceOrientationEvent) {
            window.addEventListener('deviceorientation', (e) => {
                let compass = e.webkitCompassHeading || (360 - e.alpha);
                if (compass !== undefined && !isNaN(compass)) {
                    this.setHeading(this.geoHeadingToPlan(compass));
                }

                // Tilt Phone Flat (< 35°) -> Automatically Expand to Full-Screen 2D Map View
                // Phone Held Upright (>= 38°) -> 55/45 Split-Screen AR Live View
                if (e.beta !== null && e.beta !== undefined) {
                    this.devicePitch = e.beta;
                    if (this.arScene) this.arScene.setDevicePitch(this.devicePitch);

                    if (this.devicePitch < 35 && !this.isMapExpanded) {
                        this.setMapExpanded(true);
                    } else if (this.devicePitch >= 38 && this.isMapExpanded) {
                        this.setMapExpanded(false);
                    }
                }
            }, false);
        }

        if ('geolocation' in navigator) {
            navigator.geolocation.watchPosition(
                (pos) => {
                    if (pos.coords.heading !== null && !isNaN(pos.coords.heading)) {
                        this.setHeading(this.geoHeadingToPlan(pos.coords.heading));
                    }
                    this.applyGoogleFix(pos, false);
                },
                () => {},
                { enableHighAccuracy: true, maximumAge: 2000, timeout: 8000 }
            );
        }
    }

    geoHeadingToPlan(deg) {
        const bearing = (CAMPUS_CONFIG.google && CAMPUS_CONFIG.google.xBearing) || 0;
        return (deg - bearing + 90 + 360) % 360;
    }

    locateWithGoogle() {
        if (!navigator.geolocation) {
            this.showToast('No GPS on this device');
            return;
        }
        this.showToast('Getting location from Google Maps…');
        navigator.geolocation.getCurrentPosition(
            (pos) => this.applyGoogleFix(pos, true),
            () => this.showToast('Allow location to match Google Maps'),
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    }

    /** Project a plan-space point onto the active route polyline. */
    projectFixOntoRoute(fixX, fixY) {
        if (!this.activeRoute || !this.activeRoute.nodes || this.activeRoute.nodes.length < 2) return null;
        const nodes = this.activeRoute.nodes;
        let best = null;
        let bestD = Infinity;
        for (let i = 0; i < nodes.length - 1; i++) {
            const a = nodes[i];
            const b = nodes[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len2 = dx * dx + dy * dy || 1;
            let t = ((fixX - a.x) * dx + (fixY - a.y) * dy) / len2;
            t = Math.max(0, Math.min(1, t));
            const px = a.x + t * dx;
            const py = a.y + t * dy;
            const d = Math.hypot(fixX - px, fixY - py);
            if (d < bestD) {
                bestD = d;
                best = { x: px, y: py, segIndex: i, t: t, dist: d, nodeA: a, nodeB: b };
            }
        }
        return best;
    }

    applyGoogleFix(pos, fromButton) {
        if (typeof googleFixToPlan !== 'function' || !pos || !pos.coords) return;
        const fix = googleFixToPlan(pos.coords.latitude, pos.coords.longitude);
        if (!fix) return;
        const accuracy = pos.coords.accuracy;
        const scale = CAMPUS_CONFIG.pixelsToMeters || 0.161;

        if (!fix.onCampus) {
            this.gpsOnCampus = false;
            this.updateGpsUi();
            if (fromButton) {
                const away = Math.round(fix.meters);
                this.showToast(`Away from i-LINK (${away} m). Gate is the Google Maps pin.`);
                this.relocalizeToNode('guard_house', 'Gate');
            }
            return;
        }

        const maxAcc = this.isNavigating ? 45 : 35;
        if (accuracy > maxAcc) {
            if (fromButton) this.showToast('Weak GPS. Move closer to an open pathway.');
            return;
        }

        if ((this.currentFloor || 1) > 1 && !fromButton) return;

        this.gpsOnCampus = true;
        this.updateGpsUi();
        if (this.isAutoWalking) this.stopAutoWalk();

        const now = performance.now();
        if (!fromButton && this.lastGpsSnapAt && now - this.lastGpsSnapAt < 1200) return;

        // While navigating: lock the blue puck onto the route hallway.
        if (this.isNavigating && this.activeRoute) {
            const hit = this.projectFixOntoRoute(fix.x, fix.y);
            if (!hit || hit.dist * scale > 28) {
                if (fromButton) this.showToast('GPS ok, but far from the blue route.');
                return;
            }
            const prev = this.currentUserLatLng || [hit.y, hit.x];
            const movedM = Math.hypot(hit.x - prev[1], hit.y - prev[0]) * scale;
            if (!fromButton && movedM < 2.2 && hit.segIndex === this.currentStepIndex) return;

            this.lastGpsSnapAt = now;
            this.currentUserLatLng = [hit.y, hit.x];
            if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);

            let step = hit.segIndex;
            if (hit.t > 0.82) step = Math.min(hit.segIndex + 1, this.activeRoute.nodes.length - 1);
            if (step > this.currentStepIndex) this.currentStepIndex = step;

            const anchor = this.activeRoute.nodes[this.currentStepIndex] || hit.nodeA;
            this.currentStartNodeId = anchor.id;
            if (anchor.floor && anchor.floor !== this.currentFloor) {
                this.switchFloor(anchor.floor, { keepCamera: true, speak: false });
            }

            this.renderRouteAhead(this.currentUserLatLng);
            this.updateLiveNavigationState();
            if (this.leafletMap) this.leafletMap.panTo(this.currentUserLatLng, { animate: false });

            if (!this.gpsAnnounced || fromButton) {
                this.gpsAnnounced = true;
                this.showToast(fromButton ? "You're on the blue route" : "Google Maps · you're at i-LINK");
            }
            return;
        }

        const floor = this.currentFloor || 1;
        const nodes = (window.CAMPUS_NODES || []).filter(n => n.type !== 'room' && (n.floor || 1) === floor);
        let best = null;
        let bestD = Infinity;
        nodes.forEach(n => {
            const d = Math.hypot(n.x - fix.x, n.y - fix.y);
            if (d < bestD) {
                bestD = d;
                best = n;
            }
        });
        if (!best) return;
        if (bestD * scale > 45) {
            if (fromButton) this.showToast('On campus, but outside the floor plan.');
            return;
        }

        const current = this.graph.getNode(this.currentStartNodeId);
        const currentD = current ? Math.hypot(current.x - fix.x, current.y - fix.y) : Infinity;
        const moved = (currentD - bestD) * scale;
        if (!fromButton && best.id === this.currentStartNodeId) return;
        if (!fromButton && moved < 3) return;
        this.lastGpsSnapAt = now;

        const label = best.name && best.name !== 'Pathway' ? best.name : 'hallway';
        this.relocalizeToNode(best.id, label);
        if (!this.gpsAnnounced) {
            this.gpsAnnounced = true;
            this.showToast("Google Maps · you're at i-LINK");
        }
    }

    updateGpsUi() {
        const btn = document.getElementById('btn-place-me');
        if (btn) btn.classList.toggle('gps-live', !!this.gpsOnCampus);
        const pill = document.getElementById('gps-live-pill');
        if (pill) pill.hidden = !this.gpsOnCampus;
    }

    setHeading(headingDeg) {
        this.userHeading = (headingDeg + 360) % 360;

        // Rotate User Flashlight Cone on Leaflet Map
        const coneEl = document.getElementById('leaflet-user-cone');
        if (coneEl) {
            coneEl.style.transform = `rotate(${this.userHeading}deg)`;
        }

        if (this.arScene) {
            this.arScene.setCompassHeading(this.userHeading);
        }
    }

    setMapExpanded(expanded) {
        this.isMapExpanded = expanded;
        const app = document.getElementById('app-container');
        if (!app) return;
        app.classList.toggle('map-expanded', expanded);

        const redraw = () => {
            if (this.leafletMap) this.leafletMap.invalidateSize();
            if (this.arScene) this.arScene.onWindowResize();
        };
        redraw();
        setTimeout(redraw, 480);
        this.updateRoomLabelVisibility();
    }

    /* ----------------------------------------------------
       8. CATEGORY FILTER PILLS & CAMPUS SEARCH DIRECTORY
       ---------------------------------------------------- */
    setupCategoryChips() {
        const chips = document.querySelectorAll('.yt-cat-chip');
        chips.forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                chips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');

                const category = chip.getAttribute('data-category');
                const destId = chip.getAttribute('data-dest');

                if (destId) {
                    this.selectDestination(destId);
                } else if (category) {
                    this.selectedCategory = category;
                    const modal = document.getElementById('modal-destination-picker');
                    if (modal) {
                        modal.classList.add('active');
                        if (this.renderSearchDirectory) {
                            this.renderSearchDirectory('', category);
                        }
                    }
                }
            });
        });
    }

    setupSearchModal() {
        const searchBar = document.getElementById('btn-open-search');
        const modal = document.getElementById('modal-destination-picker');
        const closeBtn = document.getElementById('btn-close-picker');
        const searchInput = document.getElementById('dest-search-input');
        const container = document.getElementById('destination-list-container');

        if (!modal || !container) return;

        this.renderSearchDirectory = (filterText = '', category = this.selectedCategory) => {
            container.innerHTML = '';
            const query = filterText.toLowerCase().trim();

            const rooms = this.graph.getRoomsByCategory(category);
            const filtered = rooms.filter(r => {
                if (!query) return true;
                return (r.name && r.name.toLowerCase().includes(query)) ||
                       (r.id && r.id.toLowerCase().includes(query)) ||
                       (r.zone && r.zone.toLowerCase().includes(query));
            });

            if (filtered.length === 0) {
                container.innerHTML = `<div style="text-align:center; padding: 28px; color: #94a3b8; font-size: 13px;">No rooms found for "${escapeHtml(filterText)}"</div>`;
                return;
            }

            filtered.forEach(r => {
                const item = document.createElement('div');
                item.className = 'dest-picker-item' + (r.id === this.currentTargetNodeId ? ' active' : '');
                
                let iconClass = 'fa-door-open';
                let iconColor = '#8b5cf6';
                if (r.category === 'labs') { iconClass = 'fa-flask-vial'; iconColor = '#0284c7'; }
                else if (r.category === 'offices') { iconClass = 'fa-briefcase'; iconColor = '#f59e0b'; }
                else if (r.category === 'restrooms') { iconClass = 'fa-restroom'; iconColor = '#06b6d4'; }
                else if (r.category === 'safety') { iconClass = 'fa-shield-halved'; iconColor = '#10b981'; }

                const safeName = escapeHtml(r.name);
                const safeZone = escapeHtml(r.zone || 'Campus');
                const safeCat = escapeHtml(r.category ? r.category.toUpperCase() : 'ROOM');
                item.innerHTML = `
                    <div class="dest-item-avatar" style="background: ${iconColor}18; color: ${iconColor};">
                        <i class="fa-solid ${iconClass}"></i>
                    </div>
                    <div class="dest-item-body">
                        <div class="dest-picker-name">${safeName}</div>
                        <div class="dest-picker-zone">Floor ${Number(r.floor) || 1} • Zone ${safeZone} • ${safeCat}</div>
                    </div>
                    <div class="dest-item-action">
                        <i class="fa-solid fa-arrow-turn-up" style="transform: rotate(45deg);"></i>
                    </div>
                `;
                item.addEventListener('click', () => {
                    this.selectDestination(r.id);
                    modal.classList.remove('active');
                });
                container.appendChild(item);
            });
        };

        // Quick Picks Shortcut Listeners
        const quickPicks = document.querySelectorAll('.quick-pick-chip');
        quickPicks.forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                const destId = chip.getAttribute('data-id');
                if (destId) {
                    this.selectDestination(destId);
                    modal.classList.remove('active');
                }
            });
        });

        this.renderSearchDirectory();

        // Search Input Filter
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.renderSearchDirectory(e.target.value, this.selectedCategory);
            });
        }

        // Open Modal
        if (searchBar) {
            searchBar.addEventListener('click', (e) => {
                e.stopPropagation();
                modal.classList.add('active');
                if (searchInput) {
                    searchInput.value = '';
                    this.renderSearchDirectory('', this.selectedCategory);
                    searchInput.focus();
                }
            });
        }

        // Close Modal
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                modal.classList.remove('active');
            });
        }

        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.classList.remove('active');
        });
    }

    setupArrivalModal() {
        const arrivalModal = document.getElementById('modal-arrival-screen');
        const finishBtn = document.getElementById('btn-finish-arrival');

        if (finishBtn) {
            finishBtn.addEventListener('click', () => {
                if (arrivalModal) arrivalModal.classList.remove('active');
                this.isNavigating = false;
                this.currentTargetNodeId = null;
                this.activeRoute = null;
                this.clearRouteLayers();
                if (this.destMarker) this.destMarker.setOpacity(0);
                this.updateIdleDestinationCard();
                this.openDestinationSearch();
            });
        }
    }

    selectDestination(nodeId) {
        this.currentTargetNodeId = nodeId;
        this.hasTriggeredArrival = false;
        this.isNavigating = false;
        this.stopAutoWalk();
        this.calculateAndRenderRoute();
        const destNode = this.graph.getNode(nodeId);
        if (destNode) {
            this.showToast('Route ready · tap Got it');
        }
    }

    relocalizeToNode(nodeId, label) {
        const node = this.graph.getNode(nodeId);
        if (!node) return;
        const wasNavigating = this.isNavigating;
        this.currentStartNodeId = nodeId;
        this.currentUserLatLng = [node.y, node.x];
        if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);
        this.currentFloor = node.floor || 1;
        this.updateFloorPills();
        this.hasTriggeredArrival = false;
        if (this.currentTargetNodeId) {
            this.calculateAndRenderRoute();
            if (wasNavigating) this.beginGuidance();
        }
        this.showToast(`You are here · ${label || this.shortPlaceName(node)}`);
        this.closeQrScanner();
        if (this.leafletMap) this.leafletMap.panTo(this.currentUserLatLng, { animate: true });
    }

    relocalizeToLatLng(latlng) {
        const nodes = (window.CAMPUS_NODES || []).filter(n => n.type !== 'room');
        let best = null;
        let bestScore = Infinity;
        nodes.forEach(n => {
            const score = Math.hypot(n.x - latlng.lng, n.y - latlng.lat) + ((n.floor || 1) === this.currentFloor ? 0 : 50);
            if (score < bestScore) {
                bestScore = score;
                best = n;
            }
        });
        if (!best) return;
        const label = best.name && best.name !== 'Pathway' ? best.name : 'hallway';
        this.relocalizeToNode(best.id, label);
    }

    updatePlaceMeButton() {
        const btn = document.getElementById('btn-place-me');
        if (!btn) return;
        btn.classList.toggle('armed', this.placeMeArmed);
        btn.innerHTML = this.placeMeArmed
            ? '<i class="fa-solid fa-location-crosshairs"></i> Tap the map'
            : '<i class="fa-solid fa-location-crosshairs"></i> I\'m here';
    }

    async openQrScanner() {
        const modal = document.getElementById('modal-qr-scanner');
        if (modal) modal.classList.add('active');

        if (typeof Html5Qrcode === 'undefined') return;

        try {
            if (!this.qrScanner) {
                this.qrScanner = new Html5Qrcode('qr-reader');
            }
            const cameras = await Html5Qrcode.getCameras();
            const camId = cameras && cameras.length ? cameras[cameras.length - 1].id : undefined;
            await this.qrScanner.start(
                camId || { facingMode: 'environment' },
                { fps: 8, qrbox: { width: 220, height: 220 } },
                (decoded) => this.handleQrPayload(decoded),
                () => {}
            );
        } catch (err) {
            console.warn('QR camera unavailable:', err);
            this.showToast('Use a checkpoint chip below');
        }
    }

    closeQrScanner() {
        const modal = document.getElementById('modal-qr-scanner');
        if (modal) modal.classList.remove('active');
        if (this.qrScanner) {
            this.qrScanner.stop().catch(() => {});
        }
    }

    handleQrPayload(raw) {
        const text = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
        const nodes = window.CAMPUS_NODES || [];
        const node = nodes.find(n => n.qrCode && n.qrCode.toUpperCase() === text);
        if (!node) {
            this.showToast('Unknown checkpoint QR');
            return;
        }
        this.relocalizeToNode(node.id, node.code || node.name);
    }

    /* ----------------------------------------------------
       9. VOICE GUIDANCE (SpeechSynthesis)
       ---------------------------------------------------- */
    speak(text) {
        if (!this.isVoiceEnabled || !this.speechSynth) return;
        if (text === this.lastSpokenText) return;

        try {
            this.speechSynth.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.0;
            utterance.pitch = 1.0;
            utterance.lang = 'en-US';
            this.speechSynth.speak(utterance);
            this.lastSpokenText = text;
        } catch (e) {
            console.warn("Speech synthesis error:", e);
        }
    }

    toggleVoice() {
        this.isVoiceEnabled = !this.isVoiceEnabled;
        const icon = document.getElementById('voice-icon');
        const btn = document.getElementById('btn-toggle-voice');

        if (this.isVoiceEnabled) {
            if (icon) icon.className = "fa-solid fa-volume-high";
            if (btn) btn.classList.remove('active');
            this.showToast('Voice guidance on');
            this.speak('Voice guidance enabled.');
        } else {
            if (icon) icon.className = "fa-solid fa-volume-xmark";
            if (btn) btn.classList.add('active');
            if (this.speechSynth) this.speechSynth.cancel();
            this.showToast('Voice guidance muted');
        }
    }

    /* ----------------------------------------------------
       10. UI EVENT LISTENERS
       ---------------------------------------------------- */
    setupUIEventListeners() {
        // Step Forward Button
        const btnStep = document.getElementById('btn-step-forward');
        if (btnStep) btnStep.addEventListener('click', () => this.stepForward());

        // Auto-Walk Toggle
        const btnAutoWalk = document.getElementById('btn-auto-walk');
        if (btnAutoWalk) btnAutoWalk.addEventListener('click', () => this.toggleAutoWalk());

        // Voice Toggle
        const btnVoice = document.getElementById('btn-toggle-voice');
        if (btnVoice) btnVoice.addEventListener('click', () => this.toggleVoice());

        // Camera Toggle & Prompt Enable Button
        const btnCam = document.getElementById('btn-toggle-camera');
        if (btnCam) btnCam.addEventListener('click', () => this.toggleCamera());

        const btnEnableCam = document.getElementById('btn-enable-camera');
        if (btnEnableCam) {
            btnEnableCam.addEventListener('click', (e) => {
                e.stopPropagation();
                this.startCameraFeed();
            });
        }

        // End Route Button
        const btnEnd = document.getElementById('btn-card-end-route');
        if (btnEnd) {
            btnEnd.addEventListener('click', (e) => {
                e.stopPropagation();
                this.stopAutoWalk();
                this.isNavigating = false;
                this.currentTargetNodeId = null;
                this.activeRoute = null;
                this.clearRouteLayers();
                if (this.destMarker) this.destMarker.setOpacity(0);
                this.updateIdleDestinationCard();
                this.showToast('Route ended');
            });
        }

        // Bottom Destination Card Tapped -> Search or start guidance
        const card = document.getElementById('bottom-dest-card');
        if (card) {
            card.addEventListener('click', (e) => {
                if (e.target.id === 'btn-card-got-it' || e.target.closest('#btn-card-got-it')) {
                    e.stopPropagation();
                    const gotIt = document.getElementById('btn-card-got-it');
                    const mode = gotIt ? gotIt.dataset.mode : 'search';
                    if (mode === 'search' || !this.activeRoute) {
                        this.openDestinationSearch();
                    } else {
                        this.beginGuidance();
                    }
                    return;
                }
                this.openDestinationSearch();
            });
        }

        // Top Tilt Banner Tapped -> Restore Split View
        const tiltBanner = document.getElementById('gmap-top-tilt-banner');
        if (tiltBanner) {
            tiltBanner.addEventListener('click', () => {
                this.setMapExpanded(false);
            });
        }

        const btnPlace = document.getElementById('btn-place-me');
        if (btnPlace) {
            btnPlace.addEventListener('click', (e) => {
                e.stopPropagation();
                this.placeMeArmed = false;
                this.updatePlaceMeButton();
                this.locateWithGoogle();
            });
        }

        // QR Scanner Modal
        const btnQr = document.getElementById('btn-open-qr');
        if (btnQr) {
            btnQr.addEventListener('click', () => this.openQrScanner());
        }

        const btnCloseQr = document.getElementById('btn-close-qr');
        if (btnCloseQr) {
            btnCloseQr.addEventListener('click', () => this.closeQrScanner());
        }

        // Preset QR Relocalization Chips
        document.querySelectorAll('.btn-qr-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const qrVal = chip.getAttribute('data-qr');
                this.handleQrPayload(qrVal);
            });
        });

        // Desktop Keyboard Controls for Testing
        window.addEventListener('keydown', (e) => {
            if (e.key === ' ' || e.key === 'w' || e.key === 'ArrowUp') {
                e.preventDefault();
                this.stepForward();
            } else if (e.key === 'a' || e.key === 'ArrowLeft') {
                this.setHeading(this.userHeading - 15);
            } else if (e.key === 'd' || e.key === 'ArrowRight') {
                this.setHeading(this.userHeading + 15);
            } else if (e.key === 't' || e.key === 'Enter') {
                this.setMapExpanded(!this.isMapExpanded);
            } else if (e.key === '1') {
                this.switchFloor(1);
            } else if (e.key === '2') {
                this.switchFloor(2);
            } else if (e.key === '3') {
                this.switchFloor(3);
            }
        });
    }

    showToast(message) {
        const toast = document.getElementById('nav-toast');
        const msgEl = document.getElementById('toast-message');
        if (!toast || !msgEl) return;

        msgEl.textContent = message;
        toast.classList.add('show');
        clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
        }, 2200);
    }
}

// Global Launch
window.addEventListener('DOMContentLoaded', () => {
    window.app = new CampusNavigationApp();
});
