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

class CampusNavigationApp {
    constructor() {
        this.graph = new CampusGraphEngine(window.CAMPUS_NODES, window.CAMPUS_EDGES);
        this.arScene = null;
        this.leafletMap = null;

        // Navigation State
        this.currentStartNodeId = "guard_house";
        this.currentTargetNodeId = "comlab_1";
        this.activeRoute = null;
        this.currentStepIndex = 0;
        this.currentUserLatLng = null; // [lat, lng]
        this.selectedCategory = "all";
        this.currentFloor = 1; // 1 = Ground, 2 = Second Floor, 3 = Third Floor
        this.hasTriggeredArrival = false;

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
        // 1. Initialize Three.js AR Scene
        this.arScene = new CampusARScene('top-ar-container', {
            groundHeight: -1.35,
            pixelsToMeters: CAMPUS_CONFIG.pixelsToMeters
        });

        // 2. Setup Camera Auto Permission Prompt & Start Live Camera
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

        // 5. Calculate and Render Initial Route
        this.calculateAndRenderRoute();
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

                this.showToast("📷 Humihingi ng camera permission...");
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
                this.showToast("Nasa 2D Campus Floor Plan Mode");
            });
        }

        // Auto-request on first screen tap anywhere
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
            this.showToast("⚠️ HTTPS required on mobile phone for camera feed");
            return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            console.log("Corridor perspective background fallback active.");
            this.updateCameraIcon(false);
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
                this.updateCameraIcon(true);
                if (promptOverlay) promptOverlay.classList.add('hidden');
                if (permModal) permModal.classList.add('hidden');
                this.showToast("📷 Live Camera Connected!");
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
            if (permModal) permModal.classList.remove('hidden');
            if (lastError) {
                console.error("Camera access error:", lastError);
                if (lastError.name === 'NotAllowedError' || lastError.name === 'PermissionDeniedError') {
                    this.showToast("⚠️ Paki-tap ang 'Allow' sa browser popup para sa camera!");
                } else if (!isSecure) {
                    if (insecureHint) insecureHint.style.display = 'flex';
                    this.showToast("⚠️ HTTPS required on mobile phone for camera.");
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
            this.updateCameraIcon(false);
            if (promptOverlay) promptOverlay.classList.remove('hidden');
            this.showToast("Corridor Perspective View");
        } else {
            this.startCameraFeed().then(() => {
                if (video.style.opacity === '1') {
                    this.showToast("Live Camera Active");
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

        // 1. Draw Clean Vector Campus Floor Plan
        this.drawCleanFloorPlan();
        this.leafletMap.fitBounds(bounds);

        // Group for route dots
        this.routeDotsGroup = L.layerGroup().addTo(this.leafletMap);

        // 2. User Location Puck with Directional Flashlight Cone
        const userIconHtml = `
            <div class="user-marker-container">
                <svg id="leaflet-user-cone" class="user-marker-cone" viewBox="0 0 60 60">
                    <polygon points="30,4 12,48 48,48" fill="rgba(26,115,232,0.30)" stroke="#1a73e8" stroke-width="1.2" />
                </svg>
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

        // 3. Destination Pin
        const destIconHtml = `<div class="destination-marker-icon"><i class="fa-solid fa-location-dot"></i></div>`;
        const destIcon = L.divIcon({
            html: destIconHtml,
            className: '',
            iconSize: [22, 22],
            iconAnchor: [11, 11]
        });

        const destNode = this.graph.getNode(this.currentTargetNodeId);
        this.destMarker = L.marker([destNode.y, destNode.x], { icon: destIcon, zIndexOffset: 990 }).addTo(this.leafletMap);

        // Tap Map to Toggle Expanded View (like tilting flat)
        this.leafletMap.on('click', () => {
            this.setMapExpanded(!this.isMapExpanded);
        });
    }

    drawCleanFloorPlan() {
        const map = this.leafletMap;

        // Clean Background Campus Boundary
        L.rectangle([[0, 0], [500, 1000]], {
            fillColor: '#f4f6f8',
            fillOpacity: 1,
            color: '#cbd5e1',
            weight: 2
        }).addTo(map);

        // Corridors & Hallways (Neutral soft gray)
        const corridors = [
            [[210, 0], [250, 1000]],
            [[0, 850], [500, 900]],
            [[60, 400], [115, 760]],
            [[280, 440], [330, 760]],
        ];
        corridors.forEach(b => {
            L.rectangle(b, {
                fillColor: '#e2e8f0',
                fillOpacity: 0.7,
                color: '#cbd5e1',
                weight: 1
            }).addTo(map);
        });

        // Comprehensive Campus Buildings & Rooms (B, C, D, E, F, JPDD Floors 1-3, Safety)
        const rooms = [
            // ZONE E (Lavender/Purple Blocks) - Floor 1
            { bounds: [[290, 490], [325, 535]], label: 'COMLAB 1\nE107', id: 'comlab_1', floor: 1, category: 'labs', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[290, 540], [325, 580]], label: 'COMLAB 2\nE108', id: 'comlab_2', floor: 1, category: 'labs', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[290, 585], [325, 625]], label: 'Security E109', id: 'security_lab', floor: 1, category: 'labs', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[290, 630], [325, 665]], label: 'ROTC E110', id: 'rotc_office', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[250, 660], [295, 710]], label: 'Finance E111', id: 'business_office', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[290, 440], [325, 480]], label: 'HRMT E106', id: 'hrmt_lab', floor: 1, category: 'labs', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[290, 400], [325, 435]], label: 'CR (E-M)', id: 'restroom_e_m', floor: 1, category: 'restrooms', color: '#e0f2fe', stroke: '#0284c7' },
            { bounds: [[60, 500], [120, 570]], label: 'Classrooms E\nE101-E104', id: 'classrooms_e', floor: 1, category: 'classrooms', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[130, 620], [165, 670]], label: 'GSO E105', id: 'gso_office', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[60, 575], [120, 660]], label: 'Faculty E112', id: 'faculty_college', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[75, 490], [105, 535]], label: 'VPAA E113', id: 'vpaa_room', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[75, 440], [105, 485]], label: 'Archive E114', id: 'archive_e114', floor: 1, category: 'offices', color: '#ddd6fe', stroke: '#8b5cf6' },
            { bounds: [[130, 400], [165, 435]], label: 'CR (E-F)', id: 'restroom_e_f', floor: 1, category: 'restrooms', color: '#e0f2fe', stroke: '#0284c7' },
            { bounds: [[210, 520], [245, 580]], label: 'School Lobby', id: 'school_lobby', floor: 1, category: 'safety', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[210, 440], [245, 480]], label: 'Stage', id: 'stage', floor: 1, category: 'safety', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[210, 390], [250, 435]], label: 'Canteen', id: 'school_canteen', floor: 1, category: 'offices', color: '#fef9c3', stroke: '#ca8a04' },
            { bounds: [[210, 310], [245, 370]], label: 'Quadrangle\n(Safety Area)', id: 'quad_safety', floor: 1, category: 'safety', color: '#bbf7d0', stroke: '#16a34a' },

            // ZONE F (Mint Green Blocks) - Floor 1
            { bounds: [[115, 700], [165, 750]], label: 'College Library', id: 'college_library', floor: 1, category: 'offices', color: '#bbf7d0', stroke: '#22c55e' },
            { bounds: [[115, 755], [165, 800]], label: 'OSAS Office', id: 'osas_office', floor: 1, category: 'offices', color: '#bbf7d0', stroke: '#22c55e' },
            { bounds: [[115, 805], [165, 840]], label: 'Tech Voc', id: 'tech_voc_office', floor: 1, category: 'offices', color: '#bbf7d0', stroke: '#22c55e' },
            { bounds: [[30, 855], [85, 915]], label: 'Guard House', id: 'guard_house', floor: 1, category: 'offices', color: '#bbf7d0', stroke: '#22c55e' },
            { bounds: [[70, 750], [105, 800]], label: 'F101-F104', id: 'classrooms_f', floor: 1, category: 'classrooms', color: '#bbf7d0', stroke: '#22c55e' },
            { bounds: [[70, 810], [105, 845]], label: 'CR (F)', id: 'restroom_f', floor: 1, category: 'restrooms', color: '#e0f2fe', stroke: '#0284c7' },

            // JPDD BUILDING - MULTI-FLOOR SYSTEM (Floors 1, 2, 3 + Stairs)
            { bounds: [[115, 855], [165, 920]], label: 'JPDD Lobby & Stairs', id: 'jpdd_sublobby', floor: 1, category: 'offices', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[350, 720], [380, 780]], label: 'JPDD 1st Flr\nJ101-J109', id: 'jpdd_flr1', floor: 1, category: 'classrooms', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[382, 735], [398, 765]], label: 'Stairs 1→2', id: 'jpdd_stairs_1to2', floor: 1, category: 'offices', color: '#fed7aa', stroke: '#ea580c' },
            { bounds: [[400, 720], [416, 780]], label: 'JPDD 2nd Flr\nJ201-J209', id: 'jpdd_flr2', floor: 2, category: 'classrooms', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[418, 735], [432, 765]], label: 'Stairs 2→3', id: 'jpdd_stairs_2to3', floor: 2, category: 'offices', color: '#fed7aa', stroke: '#ea580c' },
            { bounds: [[435, 720], [465, 780]], label: 'JPDD 3rd Flr\nJ301-J309', id: 'jpdd_flr3', floor: 3, category: 'classrooms', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[175, 900], [215, 945]], label: 'Crim Lab', id: 'crim_lab', floor: 1, category: 'labs', color: '#fef08a', stroke: '#eab308' },
            { bounds: [[185, 740], [225, 810]], label: 'Campus Field\n(Safety Area)', id: 'field_safety', floor: 1, category: 'safety', color: '#bbf7d0', stroke: '#16a34a' },

            // ZONE A: TOP WING (Peach) - Floor 1
            { bounds: [[365, 490], [420, 555]], label: 'Classrooms A\nA102-A108', id: 'classrooms_a', floor: 1, category: 'classrooms', color: '#fed7aa', stroke: '#f97316' },
            { bounds: [[375, 350], [420, 420]], label: 'Science Lab', id: 'science_chem_lab', floor: 1, category: 'labs', color: '#fed7aa', stroke: '#f97316' },

            // ZONE B: TOP-LEFT (Green) - Floor 1
            { bounds: [[380, 165], [430, 240]], label: 'JHS B101-B104', id: 'classrooms_b_north', floor: 1, category: 'classrooms', color: '#ccfbf1', stroke: '#14b8a6' },
            { bounds: [[230, 80], [270, 140]], label: 'HS Principal\nB105-B107', id: 'hs_principal_b106', floor: 1, category: 'offices', color: '#ccfbf1', stroke: '#14b8a6' },

            // ZONE D: MID-LEFT (Orange) - Floor 1
            { bounds: [[210, 240], [245, 290]], label: 'HS Library\nD101', id: 'hs_library_d', floor: 1, category: 'offices', color: '#fed7aa', stroke: '#f97316' },
            { bounds: [[210, 170], [245, 230]], label: 'Classrooms\nD102-D106', id: 'hs_classrooms_d', floor: 1, category: 'classrooms', color: '#fed7aa', stroke: '#f97316' },

            // ZONE C: BOTTOM-LEFT (Rose) - Floor 1
            { bounds: [[120, 80], [160, 140]], label: 'Automotive\nC101', id: 'automotive_lab_c101', floor: 1, category: 'labs', color: '#fce7f3', stroke: '#ec4899' },
            { bounds: [[35, 100], [75, 160]], label: 'P.E. & TLE\nC102-C103', id: 'pe_tle_c102', floor: 1, category: 'classrooms', color: '#fce7f3', stroke: '#ec4899' },
            { bounds: [[30, 240], [75, 300]], label: 'Clinic C106', id: 'school_clinic_c106', floor: 1, category: 'safety', color: '#fce7f3', stroke: '#ec4899' },
            { bounds: [[35, 340], [75, 400]], label: 'Driving/VDD\nC109-C110', id: 'driving_vso_c109', floor: 1, category: 'offices', color: '#fce7f3', stroke: '#ec4899' },
            { bounds: [[80, 180], [110, 220]], label: 'CR (C)', id: 'restroom_c', floor: 1, category: 'restrooms', color: '#e0f2fe', stroke: '#0284c7' }
        ];

        rooms.forEach(r => {
            const rect = L.rectangle(r.bounds, {
                fillColor: r.color,
                fillOpacity: 0.82,
                color: r.stroke,
                weight: 1.5
            }).addTo(map);

            const center = [
                (r.bounds[0][0] + r.bounds[1][0]) / 2,
                (r.bounds[0][1] + r.bounds[1][1]) / 2
            ];

            // Clean permanent vector pill badge on map
            const shortLabel = r.label.split('\n')[0];
            const badgeHtml = `<div class="room-pill-badge room-${r.category || 'default'}">${shortLabel}</div>`;
            const badgeIcon = L.divIcon({
                className: 'room-map-badge-container',
                html: badgeHtml,
                iconSize: [80, 22],
                iconAnchor: [40, 11]
            });
            const labelMarker = L.marker(center, { icon: badgeIcon, interactive: false }).addTo(map);

            rect.bindTooltip(r.label.replace('\n', ' - '), { direction: 'center', permanent: false });

            rect.on('click', (e) => {
                L.DomEvent.stopPropagation(e);
                this.selectDestination(r.id);
            });

            this.roomLayers.set(r.id, { layer: rect, labelMarker: labelMarker, data: r });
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

    switchFloor(floor) {
        this.currentFloor = floor;
        this.updateFloorPills();
        this.showToast(`🏢 Floor ${floor} View Active`);

        // Update layer opacities for multi-floor visibility
        this.roomLayers.forEach(({ layer, labelMarker, data }) => {
            const roomFloor = data.floor || 1;
            if (roomFloor === this.currentFloor) {
                layer.setStyle({ fillOpacity: 0.85, opacity: 1.0, weight: 2 });
                if (labelMarker && labelMarker.getElement()) {
                    labelMarker.getElement().style.opacity = '1.0';
                }
            } else {
                layer.setStyle({ fillOpacity: 0.12, opacity: 0.2, weight: 1 });
                if (labelMarker && labelMarker.getElement()) {
                    labelMarker.getElement().style.opacity = '0.15';
                }
            }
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
        // Use A* Pathfinding Engine
        const route = this.graph.findShortestPathAStar(this.currentStartNodeId, this.currentTargetNodeId);
        if (!route) {
            this.showToast("No pathway found between these points.");
            return;
        }

        this.activeRoute = route;
        this.currentStepIndex = 0;
        this.hasTriggeredArrival = false;

        const startNode = route.nodes[0];
        const destNode = route.nodes[route.nodes.length - 1];

        this.currentFloor = startNode.floor || 1;
        this.updateFloorPills();

        this.currentUserLatLng = [startNode.y, startNode.x];
        this.userMarker.setLatLng(this.currentUserLatLng);
        this.destMarker.setLatLng([destNode.y, destNode.x]);

        // Draw initial polyline and dots
        this.renderRouteAhead(this.currentUserLatLng);

        // Fit map bounds softly around route
        const latLngs = route.nodes.map(n => [n.y, n.x]);
        if (latLngs.length > 1) {
            this.leafletMap.fitBounds(L.latLngBounds(latLngs).pad(0.35), { animate: true });
        }

        // Auto-orient heading toward first movement vector
        if (route.nodes.length > 1) {
            const nextNode = route.nodes[1];
            const bearing = (Math.atan2(nextNode.x - startNode.x, nextNode.y - startNode.y) * 180 / Math.PI + 360) % 360;
            this.setHeading(bearing);
        }

        // Update AR Scene, Turn Card, Bottom Card, and Spoken Announcement
        this.updateLiveNavigationState();

        const destName = destNode.name || 'your destination';
        if (destNode.floor && destNode.floor > this.currentFloor) {
            this.speak(`Navigating to ${destName} on Floor ${destNode.floor}. Walk toward the JPDD central stairs.`);
        } else {
            this.speak(`Navigating to ${destName}. Walk straight along the hallway.`);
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
                color: 'rgba(26, 115, 232, 0.26)',
                weight: 12,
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
                weight: 5,
                opacity: 0.95,
                dashArray: '5, 8',
                lineCap: 'round',
                lineJoin: 'round'
            }).addTo(this.leafletMap);
        }

        // 2. Dotted Markers along upcoming waypoints (dots behind are removed)
        this.routeDotsGroup.clearLayers();
        for (let i = 0; i < upcomingNodes.length; i++) {
            const n = upcomingNodes[i];
            L.circleMarker([n.y, n.x], {
                radius: 3.5,
                color: '#1a73e8',
                fillColor: '#ffffff',
                fillOpacity: 1,
                weight: 2
            }).addTo(this.routeDotsGroup);
        }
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

        // 2. Check for Arrival Condition (<= 2 meters or final node reached)
        if (meters <= 2.0 && this.currentStepIndex >= this.activeRoute.nodes.length - 2) {
            this.triggerArrivalState(destNode);
            return;
        }

        // 3. Multi-Floor Stairs Elevation Detection
        let turnInstruction = "Walk straight along hallway";
        let turnIconClass = "fa-solid fa-arrow-up";
        let turnAngle = 0;

        if (upcomingNodes.length > 1) {
            const nextNode = upcomingNodes[1];
            const targetBearing = (Math.atan2(nextNode.x - userX, nextNode.y - userY) * 180 / Math.PI + 360) % 360;
            turnAngle = targetBearing - this.userHeading;
            while (turnAngle < -180) turnAngle += 360;
            while (turnAngle > 180) turnAngle -= 360;

            const nextDist = Math.round(Math.hypot(nextNode.x - userX, nextNode.y - userY) * CAMPUS_CONFIG.pixelsToMeters);
            const isStairs = nextNode.type === 'stairs' || (nextNode.floor && nextNode.floor !== this.currentFloor);

            if (isStairs) {
                const targetFloor = nextNode.floor || nextNode.toFloor || (this.currentFloor === 1 ? 2 : 1);
                turnInstruction = (targetFloor > this.currentFloor) ? 
                    `Take stairs up to Floor ${targetFloor}` : 
                    `Take stairs down to Floor ${targetFloor}`;
                turnIconClass = "fa-solid fa-stairs";
            } else if (turnAngle < -25) {
                turnInstruction = (nextDist <= 5) ? `Turn left now toward ${nextNode.name}` : `In ${nextDist}m, turn left`;
                turnIconClass = "fa-solid fa-arrow-left";
            } else if (turnAngle > 25) {
                turnInstruction = (nextDist <= 5) ? `Turn right now toward ${nextNode.name}` : `In ${nextDist}m, turn right`;
                turnIconClass = "fa-solid fa-arrow-right";
            } else {
                turnInstruction = `Walk straight toward ${nextNode.name} (${nextDist}m)`;
                turnIconClass = "fa-solid fa-arrow-up";
            }
        }

        // 4. Update Live Turn Card (Google Maps Blue Header on Top of Camera)
        const turnMainEl = document.getElementById('turn-main-instruction');
        const turnSubEl = document.getElementById('turn-sub-instruction');
        const turnIconEl = document.getElementById('turn-card-icon');

        if (turnMainEl) turnMainEl.textContent = turnInstruction;
        if (turnSubEl) {
            const floorTag = destNode.floor > 1 ? ` • Floor ${destNode.floor}` : '';
            turnSubEl.textContent = `${meters} m remaining • ~${Math.max(1, Math.round(meters / 50))} min walk${floorTag}`;
        }
        if (turnIconEl) turnIconEl.innerHTML = `<i class="${turnIconClass}"></i>`;

        // 5. Update Bottom Destination Card
        const titleEl = document.getElementById('bottom-card-dest-title');
        const subEl = document.getElementById('bottom-card-dest-sub');
        const emojiEl = document.getElementById('dest-card-emoji');
        const tiltText = document.getElementById('gmap-tilt-dest-text');

        if (titleEl) titleEl.textContent = destNode.name;
        if (subEl) subEl.textContent = `${meters} m away • Floor ${destNode.floor || 1} • Zone ${destNode.zone || 'Campus'}`;
        if (tiltText) tiltText.textContent = `to ${destNode.name}`;

        const emojis = {
            'comlab_1': '💻', 'comlab_2': '💻', 'college_library': '📚',
            'school_canteen': '🍔', 'school_clinic_c106': '🏥',
            'guard_house': '🚪', 'business_office': '💳', 'osas_office': '📄',
            'jpdd_flr2': '🏢', 'jpdd_flr3': '🏢', 'field_safety': '🛡️'
        };
        if (emojiEl) emojiEl.textContent = emojis[destNode.id] || '📍';

        // 6. Update 3D AR Scene with Continuous User Position
        if (this.arScene) {
            this.arScene.updateUserPosition(userY, userX, upcomingNodes, this.userHeading);
        }

        // 7. Voice Guidance Announcement if turn or stairs transition is imminent
        if (turnInstruction !== this.lastInstructionText && (turnInstruction.includes("stairs") || turnInstruction.includes("Turn left") || turnInstruction.includes("Turn right"))) {
            this.speak(turnInstruction);
        }
        this.lastInstructionText = turnInstruction;
    }

    /**
     * Triggers Full-Screen Blue Arrival Confirmation Screen (<= 2m)
     */
    triggerArrivalState(destNode) {
        if (this.hasTriggeredArrival) return;
        this.hasTriggeredArrival = true;
        this.stopAutoWalk();

        const modal = document.getElementById('modal-arrival-screen');
        if (!modal) return;

        const nameEl = document.getElementById('arrival-dest-name');
        const subEl = document.getElementById('arrival-dest-sub');
        const distEl = document.getElementById('arrival-stat-dist');
        const timeEl = document.getElementById('arrival-stat-time');

        if (nameEl) nameEl.textContent = destNode.name;
        if (subEl) subEl.textContent = `Floor ${destNode.floor || 1} • Zone ${destNode.zone || 'Campus'} • i-Link College`;
        if (distEl) distEl.textContent = `${this.activeRoute.totalMeters || 104} m`;
        if (timeEl) timeEl.textContent = `~${Math.max(1, Math.round((this.activeRoute.totalMeters || 104) / 50))} min`;

        modal.classList.add('active');
        this.speak(`You have arrived at ${destNode.name}!`);
    }

    /* ----------------------------------------------------
       5. SMOOTH WALKING ENGINE (60 FPS Interpolation)
       ---------------------------------------------------- */
    stepForward() {
        if (!this.activeRoute || this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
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
                this.currentFloor = targetNode.floor;
                this.updateFloorPills();
                this.showToast(`🏢 Now on Floor ${this.currentFloor}`);
                this.speak(`Now arriving on Floor ${this.currentFloor}`);
            }

            // Auto-orient heading to upcoming node
            if (this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                const nextNext = this.activeRoute.nodes[this.currentStepIndex + 1];
                const bearing = (Math.atan2(nextNext.x - targetNode.x, nextNext.y - targetNode.y) * 180 / Math.PI + 360) % 360;
                this.setHeading(bearing);
            }

            this.updateLiveNavigationState();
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
        if (!this.activeRoute) return;

        if (this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
            this.currentStepIndex = 0;
            const firstNode = this.activeRoute.nodes[0];
            this.currentFloor = firstNode.floor || 1;
            this.updateFloorPills();
            this.currentUserLatLng = [firstNode.y, firstNode.x];
            this.userMarker.setLatLng(this.currentUserLatLng);
            this.hasTriggeredArrival = false;
        }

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

            if (mag > 12.2 && (now - this.lastStepTimestamp > 360)) {
                this.lastStepTimestamp = now;
                this.totalStepsTaken++;

                if (!this.isAutoWalking && this.activeRoute && this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                    this.stepForward();
                }
            }
        }, false);
    }

    /* ----------------------------------------------------
       7. SPATIAL SENSORS (Heading & Phone Tilt-to-Switch)
       ---------------------------------------------------- */
    setupOrientationSensors() {
        if (window.DeviceOrientationEvent) {
            window.addEventListener('deviceorientation', (e) => {
                let compass = e.webkitCompassHeading || (360 - e.alpha);
                if (compass !== undefined && !isNaN(compass)) {
                    this.setHeading(compass);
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

        // GPS Geolocation on Mobile
        if ('geolocation' in navigator) {
            navigator.geolocation.watchPosition(
                (pos) => {
                    if (pos.coords.heading !== null && !isNaN(pos.coords.heading)) {
                        this.setHeading(pos.coords.heading);
                    }
                },
                (err) => {},
                { enableHighAccuracy: true, maximumAge: 2000, timeout: 8000 }
            );
        }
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

        if (expanded) {
            app.classList.add('map-expanded');
        } else {
            app.classList.remove('map-expanded');
        }

        setTimeout(() => {
            if (this.leafletMap) this.leafletMap.invalidateSize();
            if (this.arScene) this.arScene.onWindowResize();
        }, 460);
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
                container.innerHTML = `<div style="text-align:center; padding: 28px; color: #94a3b8; font-size: 13px;">Walang nakitang kwarto na "${filterText}"</div>`;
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

                item.innerHTML = `
                    <div class="dest-item-avatar" style="background: ${iconColor}18; color: ${iconColor};">
                        <i class="fa-solid ${iconClass}"></i>
                    </div>
                    <div class="dest-item-body">
                        <div class="dest-picker-name">${r.name}</div>
                        <div class="dest-picker-zone">Floor ${r.floor || 1} • Zone ${r.zone || 'Campus'} • ${r.category ? r.category.toUpperCase() : 'ROOM'}</div>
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
        const nextBtn = document.getElementById('btn-choose-next-dest');

        if (finishBtn) {
            finishBtn.addEventListener('click', () => {
                if (arrivalModal) arrivalModal.classList.remove('active');
                this.showToast("Navigation completed.");
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                if (arrivalModal) arrivalModal.classList.remove('active');
                const pickerModal = document.getElementById('modal-destination-picker');
                if (pickerModal) pickerModal.classList.add('active');
            });
        }
    }

    selectDestination(nodeId) {
        this.currentTargetNodeId = nodeId;
        this.hasTriggeredArrival = false;
        this.calculateAndRenderRoute();
        const destNode = this.graph.getNode(nodeId);
        if (destNode) {
            this.showToast(`Navigating to ${destNode.name}`);
        }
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
            utterance.rate = 1.05;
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
            this.showToast("🔊 Voice Guidance On");
            this.speak("Voice guidance enabled.");
        } else {
            if (icon) icon.className = "fa-solid fa-volume-xmark";
            if (btn) btn.classList.add('active');
            if (this.speechSynth) this.speechSynth.cancel();
            this.showToast("🔇 Voice Guidance Muted");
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
                if (this.routeGlowPolyline) this.leafletMap.removeLayer(this.routeGlowPolyline);
                if (this.routePolyline) this.leafletMap.removeLayer(this.routePolyline);
                if (this.routeDotsGroup) this.routeDotsGroup.clearLayers();
                if (this.arScene && this.arScene.floorMarkerGroup) this.arScene.floorMarkerGroup.visible = false;
                if (this.arScene && this.arScene.badgeElement) this.arScene.badgeElement.style.display = 'none';
                this.showToast("Route ended.");
            });
        }

        // Bottom Destination Card Tapped -> Open Destination Search Modal
        const card = document.getElementById('bottom-dest-card');
        if (card) {
            card.addEventListener('click', (e) => {
                if (e.target.id === 'btn-card-got-it') {
                    e.stopPropagation();
                    this.showToast("✓ Heading to destination");
                    if (!this.isAutoWalking) {
                        this.startAutoWalk();
                    }
                    return;
                }
                const modal = document.getElementById('modal-destination-picker');
                if (modal) modal.classList.add('active');
            });
        }

        // Top Tilt Banner Tapped -> Restore Split View
        const tiltBanner = document.getElementById('gmap-top-tilt-banner');
        if (tiltBanner) {
            tiltBanner.addEventListener('click', () => {
                this.setMapExpanded(false);
            });
        }

        // QR Scanner Modal
        const btnQr = document.getElementById('btn-open-qr');
        if (btnQr) {
            btnQr.addEventListener('click', () => {
                document.getElementById('modal-qr-scanner').classList.add('active');
            });
        }

        const btnCloseQr = document.getElementById('btn-close-qr');
        if (btnCloseQr) {
            btnCloseQr.addEventListener('click', () => {
                document.getElementById('modal-qr-scanner').classList.remove('active');
            });
        }

        // Preset QR Relocalization Chips
        document.querySelectorAll('.btn-qr-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const qrVal = chip.getAttribute('data-qr');
                const qrMap = {
                    'ILINK_GUARD': 'guard_house',
                    'ILINK_LOBBY': 'school_lobby',
                    'ILINK_STAGE': 'stage',
                    'ILINK_COMLAB': 'comlab_1',
                    'ILINK_JPDD': 'jpdd_sublobby'
                };
                const nodeId = qrMap[qrVal];
                if (nodeId) {
                    this.currentStartNodeId = nodeId;
                    document.getElementById('modal-qr-scanner').classList.remove('active');
                    this.calculateAndRenderRoute();
                    this.showToast(`📍 Relocalized to ${chip.querySelector('span').textContent}`);
                }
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
