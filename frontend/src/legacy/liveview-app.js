import { MapPerspective } from './mapPerspective.js';
import { RouteCamera } from './routeCamera.js';
import { updateRouteGuidance } from './routeGuidance.js';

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

// Compact placement follows the west-to-east order of the four adjoining rooms.
const buildingFLabels = new Map([
    ['f204', 'label-west label-above'], ['f203', 'label-west label-below'],
    ['osas_office', 'label-east label-above'], ['tech_voc_office', 'label-east label-below']
]);

class CampusNavigationApp {
    constructor() {
        this.graph = new CampusGraphEngine(window.CAMPUS_NODES, window.CAMPUS_EDGES);
        this.arScene = null;
        this.leafletMap = null;

        // Navigation State — open like the YouTube Short (route already visible)
        this.currentStartNodeId = "jpdd_sublobby";
        this.currentTargetNodeId = null;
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
        this.isMapExpanded = true;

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
        this.locationRequestId = 0;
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
        const cfg = window.CAMPUS_CONFIG || {};

        // Map first so the UI never stays on the splash if AR/camera fails.
        try {
            this.initLeafletMap();
        } catch (err) {
            console.error('Leaflet map init failed:', err);
            // Still allow Live View chrome; map can retry after layout.
            setTimeout(() => {
                try {
                    if (!this.leafletMap) this.initLeafletMap();
                } catch (retryErr) {
                    console.error('Leaflet map retry failed:', retryErr);
                }
            }, 400);
        }

        try {
            this.arScene = new CampusARScene('top-ar-container', {
                groundHeight: -1.35,
                pixelsToMeters: cfg.pixelsToMeters || 0.161
            });
        } catch (err) {
            console.warn('AR scene unavailable:', err);
            this.arScene = null;
        }

        this.setupCameraAutoPrompt();
        this.setupFloorSelector();
        this.setupCategoryChips();
        this.setupSearchModal();
        this.setupScaleLockModal();
        this.setupArrivalModal();
        this.setupUIEventListeners();
        this.setupOrientationSensors();
        this.setupPedometer();

        if (window.CAMPUS_CONFIG?.calibration?.locked) {
            const m = window.CAMPUS_CONFIG.calibration.measuredMeters;
            setTimeout(() => this.showToast(`Scale locked · Gate→ComLab ${m} m`), 600);
        }

        try {
            this.calculateAndRenderRoute();
        } catch (err) {
            console.warn('Initial route failed:', err);
        }

        const arrivalModal = document.getElementById('modal-arrival-screen');
        if (arrivalModal) arrivalModal.classList.remove('active');

        this.updateIdleDestinationCard();

        this.setupStartingLocation();

        // Camera remains opt-in; do not prompt until the user chooses AR.
        if (this.leafletMap) {
            const map = this.leafletMap;
            const refreshMap = () => {
                if (!map.getContainer().isConnected) return;
                map.invalidateSize({ animate: false });
                this.updateRoomLabelVisibility();
            };
            requestAnimationFrame(() => requestAnimationFrame(refreshMap));
            setTimeout(refreshMap, 350);
            window.addEventListener('resize', refreshMap, { passive: true });
        }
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
        this.routeCamera?.cancel();
        if (this.routeCamera && this.leafletMap.getMinZoom() < this.routeCamera.minZoom) {
            this.leafletMap.setMinZoom(this.routeCamera.minZoom);
        }
        if (this.routeGlowPolyline) {
            this.leafletMap.removeLayer(this.routeGlowPolyline);
            this.routeGlowPolyline = null;
        }
        if (this.routePolyline) {
            this.leafletMap.removeLayer(this.routePolyline);
            this.routePolyline = null;
        }
        this.routeArrowState = null;
        if (this.routeDotsGroup) this.routeDotsGroup.clearLayers();
        if (this.arScene && this.arScene.floorMarkerGroup) this.arScene.floorMarkerGroup.visible = false;
        if (this.arScene && this.arScene.badgeElement) this.arScene.badgeElement.style.display = 'none';
    }

    placeSymbol(node) {
        if (node.id.includes('library')) return 'library';
        if (node.id.includes('clinic')) return 'clinic';
        if (node.id.includes('canteen')) return 'canteen';
        return ['classrooms', 'labs', 'offices', 'restrooms', 'safety'].includes(node.category)
            ? node.category : 'destination';
    }

    updateIdleDestinationCard() {
        document.getElementById('app-container')?.classList.remove('has-route');
        const titleEl = document.getElementById('bottom-card-dest-title');
        const subEl = document.getElementById('bottom-card-dest-sub');
        const symbol = document.getElementById('dest-card-symbol');
        const gotIt = document.getElementById('btn-card-got-it');
        const start = this.selectedStartNodeId ? this.graph.getNode(this.selectedStartNodeId) : null;
        const dest = this.currentTargetNodeId ? this.graph.getNode(this.currentTargetNodeId) : null;
        let title = 'Where are you?';
        let sub = 'Then choose the room';
        let action = "I'm here";
        let mode = 'place';
        if (!start && dest) {
            title = dest.name;
            sub = 'Set where you are';
        } else if (start && !dest) {
            title = 'Where are you going?';
            sub = `From ${start.name}`;
            action = 'Choose a room';
            mode = 'search';
        } else if (start && dest) {
            title = dest.name;
            sub = `From ${start.name}`;
            action = 'Choose a room';
            mode = 'search';
        }
        if (titleEl) titleEl.textContent = title;
        if (subEl) subEl.textContent = sub;
        symbol?.setAttribute('href', dest ? `#place-${this.placeSymbol(dest)}` : '#place-search');
        if (gotIt) {
            gotIt.textContent = action;
            gotIt.disabled = false;
            gotIt.dataset.mode = mode;
        }
    }

    showStartChooser(message) {
        const panel = document.getElementById('start-location-panel');
        const status = document.getElementById('start-location-message');
        if (status && message) status.textContent = message;
        if (panel) panel.hidden = false;
    }

    openDestinationSearch() {
        const modal = document.getElementById('modal-destination-picker');
        const searchInput = document.getElementById('dest-search-input');
        if (!modal) return;

        this.setMapExpanded(true);
        this.selectedCategory = 'all';
        for (const chip of document.querySelectorAll('.yt-cat-chip')) {
            chip.classList.toggle('active', chip.dataset.category === 'all');
        }
        modal.classList.add('active');
        this.renderSearchDirectory?.('', 'all');
        if (searchInput) {
            searchInput.value = '';
            searchInput.focus();
        }
    }

    secureMapUrl() {
        if (window.isSecureContext) {
            return `${location.origin}${location.pathname}${location.search}`;
        }
        const cfg = window.CAMPUS_CONFIG || {};
        const host = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
            ? (cfg.lanHost || location.hostname)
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
                this.setMapExpanded(false);

                this.showToast('Requesting camera permission…');
                await this.startCameraFeed();
            });
        }

        // Tap to Skip / Fallback to 2D
        if (btnSecondary) {
            btnSecondary.addEventListener('click', (e) => {
                e.stopPropagation();
                modal.classList.add('hidden');
                this.setMapExpanded(true);
                this.showToast('2D campus map mode');
            });
        }

    }

    async startCameraFeed() {
        if (typeof DeviceOrientationEvent !== 'undefined' &&
            typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const permission = await DeviceOrientationEvent.requestPermission();
                if (permission !== 'granted') this.showToast('Allow motion access for automatic map and camera switching');
            } catch (error) {
                console.warn('Motion permission unavailable:', error);
            }
        }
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

            let activated = false;
            const onStreamActive = () => {
                if (activated || this.cameraStream !== stream) return;
                activated = true;
                video.style.opacity = '1';
                const top = document.getElementById('top-ar-container');
                if (top) top.classList.add('camera-live');
                this.updateCameraIcon(true);
                if (promptOverlay) promptOverlay.classList.add('hidden');
                if (permModal) permModal.classList.add('hidden');
                this.setMapExpanded(this.hasTiltReading ? this.phoneTilt < 45 : false);
                this.showToast(this.hasTiltReading ? 'Lower for map / Raise for camera' : 'Camera on / Tap Full map to switch');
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
            this.cameraStream.getTracks().forEach(track => track.stop());
            this.cameraStream = null;
            video.srcObject = null;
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
        const mapEl = document.getElementById('leaflet-map');
        if (!mapEl) throw new Error('Map container #leaflet-map not found');
        const bounds = (window.CAMPUS_CONFIG && window.CAMPUS_CONFIG.bounds) || [[0, 0], [500, 1000]];

        this.leafletMap = L.map('leaflet-map', {
            crs: L.CRS.Simple,
            minZoom: -1,
            maxZoom: 3.5,
            zoomSnap: 0.25,
            zoomDelta: 0.5,
            zoomControl: false,
            attributionControl: false,
            // Prefer canvas — SVG clipBounds can be undefined before first layout on mobile.
            renderer: L.canvas({ padding: 0.5 })
        });

        // Establish pixel origin BEFORE any polylines (Leaflet _clipPoints needs bounds.min).
        this.leafletMap.setView([250, 500], 0, { animate: false });
        this.leafletMap.invalidateSize(false);

        this.mapPerspective = new MapPerspective(this.leafletMap);
        this.routeCamera = new RouteCamera(this, this.mapPerspective);
        this.routeRenderer = L.svg({ padding: .5 });
        this.drawCleanFloorPlan();
        this.fitCampusOverview(false);
        this.leafletMap.on('zoomend', () => this.updateRoomLabelVisibility());

        // Group for route dots
        this.routeDotsGroup = L.layerGroup().addTo(this.leafletMap);

        // 2. User Location Puck with Directional Flashlight Cone
        const userIconHtml = `
            <div class="user-marker-container">
                <div class="user-marker-cone" id="leaflet-user-cone"></div>
                <div class="user-marker-pulse"></div>
                <div class="user-marker-dot"></div>
                <span class="walker-caption">You are here</span>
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
        this.userMarker = L.marker(this.currentUserLatLng, { icon: userIcon, zIndexOffset: 1000, opacity: 0 }).addTo(this.leafletMap);

        // 3. Destination Pin (hidden until a room is chosen)
        const destIconHtml = '<div class="route-pin-billboard"><span class="route-pin-label"></span></div>';
        const destIcon = L.divIcon({
            html: destIconHtml,
            className: 'route-destination-pin',
            iconSize: [0, 0],
            iconAnchor: [0, 0]
        });

        this.destMarker = L.marker(this.currentUserLatLng, { icon: destIcon, interactive: false, keyboard: false, zIndexOffset: 990, opacity: 0 }).addTo(this.leafletMap);

        // Short tap lays the map flat. "I'm here" uses Google Maps GPS.
        this.leafletMap.on('click', (e) => {
            if (this.placeMeArmed) {
                this.placeMeArmed = false;
                this.updatePlaceMeButton();
                this.relocalizeToLatLng(e.latlng);
                return;
            }
            // Keep the view stable while exploring the map.
        });
        if (typeof ResizeObserver !== 'undefined') {
            const routeCard = document.getElementById('bottom-dest-card');
            const routeActions = document.querySelector('.yt-nav-floating-controls');
            const frame = document.getElementById('app-container');
            this.mapResizeObserver = new ResizeObserver(entries => {
                for (const { target } of entries) {
                    if (target === mapEl) this.leafletMap.invalidateSize({ animate: false });
                    if (target === routeCard) frame.style.setProperty('--route-card-height', routeCard.offsetHeight + 'px');
                    if (target === routeActions) frame.style.setProperty('--route-actions-height', routeActions.offsetHeight + 'px');
                }
            });
            this.mapResizeObserver.observe(mapEl);
            this.mapResizeObserver.observe(routeCard);
            this.mapResizeObserver.observe(routeActions);
        }
    }

    roomPad(id) {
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
            jpdd_sublobby: [20, 28],
            south_safety: [16, 28]
        };
        return largePads[id] || [12, 14];
    }

    categoryStyle(category) {
        const styles = {
            labs: { fill: '#bfdbfe', stroke: '#2563eb', text: '#1e3a8a' },
            classrooms: { fill: '#ddd6fe', stroke: '#7c3aed', text: '#4c1d95' },
            offices: { fill: '#fde68a', stroke: '#d97706', text: '#92400e' },
            safety: { fill: '#bbf7d0', stroke: '#16a34a', text: '#14532d' },
            restrooms: { fill: '#a5f3fc', stroke: '#0891b2', text: '#155e75' }
        };
        return styles[category] || { fill: '#e2e8f0', stroke: '#64748b', text: '#0f172a' };
    }

    drawCleanFloorPlan() {
        const map = this.leafletMap;
        const bounds = (window.CAMPUS_CONFIG && window.CAMPUS_CONFIG.bounds) || [[0, 0], [500, 1000]];
        const nodes = window.CAMPUS_NODES || [];
        const edges = window.CAMPUS_EDGES || [];
        const byId = {};
        nodes.forEach(n => { byId[n.id] = n; });

        this.campusBaseGroup = L.layerGroup().addTo(map);
        this.floorPlanOverlay = this.campusBaseGroup;

        // The map container supplies continuous paper beyond the campus boundary.
        L.rectangle(bounds, {
            fill: false,
            color: '#cbd5e1',
            weight: 2,
            interactive: false
        }).addTo(this.campusBaseGroup);

        // Soft campus yard tint
        L.rectangle([[40, 40], [460, 960]], {
            fillColor: '#dfede5',
            fillOpacity: 0.55,
            color: '#c5d7cc',
            weight: 1,
            interactive: false
        }).addTo(this.campusBaseGroup);

        // Hallway corridors (same graph edges as routing)
        // The poster remains available independently of the interactive route.
        const hallPts = [];
        edges.forEach(edge => {
            const a = byId[edge[0]];
            const b = byId[edge[1]];
            if (!a || !b) return;
            if ((a.floor || 1) !== 1 || (b.floor || 1) !== 1) return;
            if (a.type === 'room' && b.type === 'room') return;
            if (![a.y, a.x, b.y, b.x].every(Number.isFinite)) return;
            hallPts.push([[a.y, a.x], [b.y, b.x]]);
        });
        hallPts.forEach(latlngs => {
            L.polyline(latlngs, {
                color: '#94a3b8',
                weight: 10,
                opacity: 0.8,
                lineCap: 'round',
                lineJoin: 'round',
                interactive: false,
                noClip: true
            }).addTo(this.campusBaseGroup);
            L.polyline(latlngs, {
                color: '#ffffff',
                weight: 7,
                opacity: 1,
                lineCap: 'round',
                lineJoin: 'round',
                interactive: false,
                noClip: true
            }).addTo(this.campusBaseGroup);
        });

        const rooms = nodes
            .filter(n => n.type === 'room' || n.type === 'checkpoint' || n.type === 'stairs')
            .map(n => {
                const [padY, padX] = this.roomPad(n.id);
                return {
                    bounds: [[n.y - padY, n.x - padX], [n.y + padY, n.x + padX]],
                    label: n.code ? `${n.code}\n${n.name}` : n.name,
                    id: n.id,
                    floor: n.floor || 1,
                    category: n.category || 'classrooms',
                    code: n.code || '',
                    name: n.name,
                    type: n.type
                };
            });

        rooms.forEach(r => {
            const style = this.categoryStyle(r.category);
            const isStairs = r.type === 'stairs';
            const rect = L.rectangle(r.bounds, {
                fillColor: isStairs ? '#fef08a' : style.fill,
                fillOpacity: 0.08,
                color: isStairs ? '#ca8a04' : style.stroke,
                weight: 1.5,
                opacity: r.floor === 1 ? 1 : 0.35,
                className: 'room-hit-area'
            }).addTo(map);

            const center = [
                (r.bounds[0][0] + r.bounds[1][0]) / 2,
                (r.bounds[0][1] + r.bounds[1][1]) / 2
            ];

            const shortLabel = this.shortRoomLabel(r);
            const badgeHtml = `<div class="room-pill-badge room-${r.category || 'default'}">${shortLabel}</div>`;
            const placement = buildingFLabels.get(r.id);
            const badgeIcon = L.divIcon({
                className: placement ? `room-map-badge-container building-f-room ${placement}` : 'room-map-badge-container',
                html: badgeHtml,
                iconSize: [86, 22],
                iconAnchor: [43, 11]
            });
            const labelMarker = L.marker(center, {
                icon: badgeIcon,
                interactive: false,
                opacity: r.floor === 1 ? 1 : 0,
                zIndexOffset: 200
            }).addTo(map);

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

    floorZoneLabel(room) {
        const zone = String(room?.zone || '').trim();
        if (!zone || /^campus$/i.test(zone)) return 'Campus';
        if (/^building\s+/i.test(zone) || /^zone\s+/i.test(zone)) return zone;
        if (/^[A-Z]$/i.test(zone) || /^jpdd$/i.test(zone)) return `Zone ${zone.toUpperCase()}`;
        return zone;
    }

    shortRoomLabel(room) {
        const known = {
            comlab_1: 'ComLab 1',
            comlab_2: 'ComLab 2',
            college_library: 'Library',
            school_clinic_c106: 'Clinic',
            school_canteen: 'Canteen',
            school_lobby: 'Lobby',
            guard_house: 'Guard House', jpdd_sublobby: 'Student Entrance',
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
            extension_e115: 'Archive',
            archive_e114: 'VPAA',
            vpaa_room: 'E113'
        };
        if (known[room.id]) return known[room.id];
        if (room.code) return room.code;
        return (room.label || room.name || '').split('\n')[0];
    }

    updateRoomLabelVisibility() {
        if (!this.leafletMap) return;
        const zoom = this.leafletMap.getZoom();
        const landmarks = new Set(['guard_house', 'school_lobby', 'college_library', 'school_clinic_c106', 'comlab_1', 'jpdd_stairs']);
        this.roomLayers.forEach(({ layer, labelMarker, data }) => {
            const onFloor = (data.floor || 1) === this.currentFloor;
            if (layer) {
                const style = this.categoryStyle(data.category);
                const isStairs = data.type === 'stairs';
                layer.setStyle({
                    fillColor: isStairs ? '#fef08a' : style.fill,
                    fillOpacity: onFloor ? 0.82 : 0,
                    color: isStairs ? '#ca8a04' : style.stroke,
                    opacity: onFloor ? 0.85 : 0,
                    weight: onFloor ? 1.5 : 1
                });
                layer.options.interactive = onFloor;
                if (layer._path) {
                    layer._path.style.pointerEvents = onFloor ? 'auto' : 'none';
                }
            }
            if (!labelMarker) return;
            const prominent = landmarks.has(data.id) || data.id === this.currentTargetNodeId;
            const hasRoutePin = this.activeRoute && (data.id === this.currentTargetNodeId || data.id === this.currentStartNodeId);
            const visible = onFloor && !hasRoutePin && (prominent || buildingFLabels.has(data.id) || zoom >= 1.25);
            labelMarker.setOpacity(visible ? 1 : 0);
            const el = labelMarker.getElement();
            if (el && buildingFLabels.has(data.id)) el.classList.toggle('spread-label', zoom < 1.75);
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
        if (!options.keepCamera) this.routeCamera?.cancel();
        this.currentFloor = floor;
        this.updateFloorPills();
        this.applyFloorPresentation(floor, !!options.keepCamera);
        if (this.activeRoute && this.currentUserLatLng) this.renderRouteAhead(this.currentUserLatLng);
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
            if (!keepCamera && this.leafletMap) {
                this.leafletMap.invalidateSize();
                this.fitCampusOverview(false);
            }
            return;
        }

        const nodes = this.floorFocusNodes(floor);
        const zoneNames = { F: 'Building F', JPDD: 'JPDD', E: 'Zone E', B: 'Zone B', C: 'Zone C', D: 'Zone D', A: 'Zone A' };
        const zones = [...new Set(nodes.filter(n => n.type === 'room').map(n => zoneNames[n.zone] || n.zone))];
        const floorName = floor === 2 ? '2F' : floor === 3 ? '3F' : '1F';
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
        if (!keepCamera && this.leafletMap) {
            this.leafletMap.invalidateSize();
            this.leafletMap.fitBounds(bounds, { animate: false, padding: [28, 28], maxZoom: 2.6 });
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
                color: '#839799',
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
            if (buildingFLabels.has(n.id)) return; // The room pill is its label at every zoom.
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
            btn.setAttribute('aria-pressed', String(f === this.currentFloor));
        });
    }

    /* ----------------------------------------------------
       4. REAL-TIME ROUTING & DYNAMIC ROUTE TRIMMING
       Exact Google Maps Live View navigation behavior
       ---------------------------------------------------- */
    calculateAndRenderRoute(options = {}) {
        if (!this.currentTargetNodeId) return false;

        const route = this.graph.findShortestPathAStar(this.currentStartNodeId, this.currentTargetNodeId);
        if (!route) {
            if (!options.silent) this.showToast("No other way to that room.");
            return false;
        }

        this.cancelStepAnimation();
        this.activeRoute = route;
        document.getElementById('app-container')?.classList.add('has-route');
        this.hasTriggeredArrival = false;
        this.lastSpokenText = '';
        this.lastInstructionText = '';

        const startNode = route.nodes[0];
        const destNode = route.nodes[route.nodes.length - 1];

        if (!options.keepPosition) {
            this.isNavigating = false;
            this.currentStepIndex = 0;
            this.currentFloor = startNode.floor || 1;
            this.currentUserLatLng = [startNode.y, startNode.x];
            if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);
        } else {
            this.currentStepIndex = this.nearestStepOnRoute(route);
        }

        this.updateFloorPills();
        this.applyFloorPresentation(this.currentFloor, true);

        const pin = this.destMarker.getElement().querySelector('.route-pin-label');
        const shortName = this.shortPlaceName(destNode);
        pin.textContent = destNode.code && !shortName.includes(destNode.code) ? `${shortName} · ${destNode.code}` : shortName;
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            for (const animation of pin.getAnimations()) animation.cancel();
            pin.animate([
                { transform: 'translate3d(-50%,6px,0) scale(.86)', opacity: 0 },
                { transform: 'translate3d(-50%,-2px,0) scale(1.04)' },
                { transform: 'translate3d(-50%,0,0) scale(1)', opacity: 1 }
            ], { duration: 420, easing: 'ease-out' });
        }
        this.destMarker.setLatLng([destNode.y, destNode.x]);
        this.destMarker.setOpacity(1);
        this.drawBlockedEdges();

        this.routeCamera.cancel();
        this.renderRouteAhead(this.currentUserLatLng);
        if (!options.keepPosition && !options.silent) this.routeCamera.flyover();
        else this.focusOnWalker(false);

        const headFrom = options.keepPosition
            ? (route.nodes[this.currentStepIndex] || startNode)
            : startNode;
        const headNext = options.keepPosition
            ? route.nodes[this.currentStepIndex + 1]
            : route.nodes[1];
        if (headFrom && headNext) {
            const bearing = (Math.atan2(headNext.x - headFrom.x, headNext.y - headFrom.y) * 180 / Math.PI + 360) % 360;
            this.setHeading(bearing);
        }

        this.updateLiveNavigationState();

        const gotIt = document.getElementById('btn-card-got-it');
        if (gotIt && !options.keepPosition) {
            gotIt.textContent = 'Start navigation';
            gotIt.disabled = false;
            gotIt.dataset.mode = 'start';
        }
        return true;
    }

    nearestStepOnRoute(route) {
        if (!route || !route.nodes || !this.currentUserLatLng) return 0;
        const [uy, ux] = this.currentUserLatLng;
        let best = 0;
        let bestD = Infinity;
        route.nodes.forEach((n, i) => {
            const d = Math.hypot(n.x - ux, n.y - uy);
            if (d < bestD) {
                bestD = d;
                best = i;
            }
        });
        return Math.min(best, Math.max(0, route.nodes.length - 2));
    }

    /** Block the hallway ahead and search for another way to the same room. */
    avoidBlockedPath() {
        if (!this.activeRoute || !this.currentTargetNodeId) {
            this.showToast('Pick a room first');
            return;
        }
        if (this.isAutoWalking) {
            this.showToast('End the preview before marking a real obstruction.');
            return;
        }
        const nodes = this.activeRoute.nodes;
        const i = Math.min(this.currentStepIndex, nodes.length - 2);
        const a = nodes[i];
        const b = nodes[i + 1];
        if (!a || !b) {
            this.showToast('No path ahead to avoid');
            return;
        }
        this.stopAutoWalk();
        this.currentStartNodeId = a.id;
        this.graph.blockEdge(a.id, b.id);
        const wasNavigating = this.isNavigating;
        const ok = this.calculateAndRenderRoute({ keepPosition: true, silent: true });
        if (!ok) {
            this.isNavigating = false;
            this.activeRoute = null;
            this.currentTargetNodeId = null;
            this.clearRouteLayers();
            this.destMarker?.setOpacity(0);
            this.updateIdleDestinationCard();
            this.drawBlockedEdges();
            this.showToast('No other way to that room');
            this.speak('No other way to that room');
            return;
        }
        this.isNavigating = wasNavigating;
        this.updateLiveNavigationState();
        this.showToast('New route · that path is blocked');
        this.speak('Path blocked. Taking another way.');
    }

    drawBlockedEdges() {
        if (!this.leafletMap || !this.graph) return;
        if (this.blockedLayer) {
            this.leafletMap.removeLayer(this.blockedLayer);
            this.blockedLayer = null;
        }
        const blocked = this.graph.blockedEdges;
        if (!blocked || blocked.size === 0) return;
        this.blockedLayer = L.layerGroup().addTo(this.leafletMap);
        blocked.forEach(key => {
            const [idA, idB] = key.split('|');
            const a = this.graph.getNode(idA);
            const b = this.graph.getNode(idB);
            if (!a || !b) return;
            L.polyline([[a.y, a.x], [b.y, b.x]], {
                color: '#dc2626',
                weight: 6,
                opacity: 0.9,
                dashArray: '6 8',
                interactive: false
            }).addTo(this.blockedLayer);
        });
    }

    beginGuidance() {
        if (!this.activeRoute) {
            this.openDestinationSearch();
            return;
        }
        this.isNavigating = true;
        this.doorConfirmed = false;
        this.hasTriggeredArrival = false;
        this.realSteps = 0;
        this.updateLiveNavigationState();
        if (document.getElementById('btn-card-got-it')?.dataset.mode === 'door') return;
        this.routeCamera.start();
        const instruction = this.lastInstructionText || `Walk toward ${this.shortPlaceName(this.activeRoute.nodes[this.activeRoute.nodes.length - 1])}`;
        this.speak(instruction);
        this.showToast('Follow the blue arrows');
        const gotIt = document.getElementById('btn-card-got-it');
        if (gotIt) {
            gotIt.textContent = 'On route';
            gotIt.disabled = true;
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
        const walkerFloor = this.activeRoute.nodes[this.currentStepIndex]?.floor || 1;
        const puckOpacity = walkerFloor === this.currentFloor ? 1 : 0;
        if (this.userMarker.options.opacity !== puckOpacity) this.userMarker.setOpacity(puckOpacity);
        const pathCoords = [];
        let segment = walkerFloor === this.currentFloor ? [currentCoord] : [];
        for (const node of upcomingNodes) {
            if ((node.floor || 1) === this.currentFloor) {
                segment.push([node.y, node.x]);
            } else {
                if (segment.length > 1) pathCoords.push(segment);
                segment = [];
            }
        }
        if (segment.length > 1) pathCoords.push(segment);
        const destination = this.activeRoute.nodes[this.activeRoute.nodes.length - 1];
        const pinOpacity = (destination.floor || 1) === this.currentFloor ? 1 : 0;
        if (this.destMarker.options.opacity !== pinOpacity) this.destMarker.setOpacity(pinOpacity);

        const style = { renderer: this.routeRenderer, interactive: false, lineCap: 'round', lineJoin: 'round', noClip: true };
        if (!this.routePolyline) {
            this.routeGlowPolyline = L.polyline(pathCoords, { ...style, color: '#54adff', weight: 12, opacity: .45 }).addTo(this.leafletMap);
            this.routePolyline = L.polyline(pathCoords, { ...style, color: '#1767d8', weight: 5.5 }).addTo(this.leafletMap);
            for (const line of [this.routeGlowPolyline, this.routePolyline]) line.getElement().setAttribute('pathLength', '1');
            this.revealRoute();
        } else {
            this.routeGlowPolyline.setLatLngs(pathCoords);
            this.routePolyline.setLatLngs(pathCoords);
        }
        this.updateRouteArrows(currentCoord);
    }

    revealRoute() {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        for (const line of [this.routeGlowPolyline, this.routePolyline]) {
            const path = line?.getElement();
            if (!path) continue;
            for (const animation of path.getAnimations()) animation.cancel();
            path.animate([{ strokeDasharray: '1', strokeDashoffset: '1' }, { strokeDasharray: '1', strokeDashoffset: '0' }], {
                duration: 1050, easing: 'cubic-bezier(.2,.55,.35,1)'
            });
        }
    }

    updateRouteArrows(currentCoord) {
        const route = this.activeRoute;
        const step = this.currentStepIndex;
        const floor = this.currentFloor;
        let state = this.routeArrowState;
        // Walking updates the polyline each frame. Rebuild arrows only on a new leg or floor.
        if (!state || state.route !== route || state.step !== step || state.floor !== floor) {
            this.routeDotsGroup.clearLayers();
            state = { route, step, floor, first: null };
            this.routeArrowState = state;
            let count = 0;
            for (let i = step; i < route.nodes.length - 1 && count < 6; i++) {
                const from = route.nodes[i], to = route.nodes[i + 1];
                if ((from.floor || 1) !== floor || (to.floor || 1) !== floor) continue;
                const dx = to.x - from.x, dy = to.y - from.y;
                if (Math.hypot(dx, dy) < 32) continue;
                const middle = [(from.y + to.y) / 2, (from.x + to.x) / 2];
                const angle = Math.atan2(-dy, dx) * 180 / Math.PI;
                const icon = L.divIcon({
                    className: 'map-route-arrow', iconSize: [12, 12], iconAnchor: [6, 6],
                    html: `<svg aria-hidden="true" width="12" height="12" viewBox="-6 -6 12 12"><g transform="rotate(${angle})"><path d="m-2 -2.2 3 2.2-3 2.2"/></g></svg>`
                });
                const marker = L.marker(middle, { icon, keyboard: false, interactive: false, zIndexOffset: -100 }).addTo(this.routeDotsGroup);
                if (i === step) state.first = { marker, middle, dx, dy };
                count++;
            }
        }
        // Keep the first arrow ahead of the user as the remaining line gets shorter.
        if (state.first) {
            const { marker, middle, dx, dy } = state.first;
            const passed = (currentCoord[1] - middle[1]) * dx + (currentCoord[0] - middle[0]) * dy >= 0;
            const opacity = passed ? 0 : 1;
            if (marker.options.opacity !== opacity) marker.setOpacity(opacity);
        }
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
        this.leafletMap.fitBounds(L.latLngBounds(pts).pad(0.55), {
            animate: animate,
            duration: 0.45,
            maxZoom: this.currentFloor > 1 ? 2.4 : 1.85
        });
    }

    /** Zoom the poster so room labels are readable in the split map. */
    fitCampusOverview(animate = false) {
        if (!this.leafletMap) return;
        const nodes = (window.CAMPUS_NODES || []).filter(n => (n.floor || 1) === 1);
        if (!nodes.length) {
            const full = (window.CAMPUS_CONFIG && window.CAMPUS_CONFIG.bounds) || [[0, 0], [500, 1000]];
            this.leafletMap.fitBounds(full, { animate: false, padding: [8, 8] });
            return;
        }
        const ys = nodes.map(n => n.y);
        const xs = nodes.map(n => n.x);
        const bounds = L.latLngBounds(
            [Math.min(...ys) - 18, Math.min(...xs) - 28],
            [Math.max(...ys) + 18, Math.max(...xs) + 28]
        );
        this.leafletMap.fitBounds(bounds, {
            animate,
            padding: [10, 10],
            maxZoom: 1.35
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
        const walkerFloor = this.isAutoWalking ? this.activeRoute.nodes[this.currentStepIndex].floor : this.confirmedFloor;
        const atDoor = meters <= 4 && this.currentStepIndex >= this.activeRoute.nodes.length - 2 &&
            walkerFloor === (destNode.floor || 1);
        const routeButton = document.getElementById('btn-card-got-it');
        if (this.isNavigating && !atDoor && routeButton?.dataset.mode === 'door') {
            routeButton.textContent = 'On route';
            routeButton.disabled = true;
            routeButton.dataset.mode = 'active';
        }
        if (this.isNavigating && atDoor) {
            this.triggerArrivalState(destNode);
            if (this.hasTriggeredArrival) return;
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
            const floorChange = nextNode.floor && nextNode.floor !== (walkerFloor || this.activeRoute.nodes[this.currentStepIndex].floor);
            const place = nextNode.code || nextNode.name;
            const alongHall = nextNode.type === 'hallway';

            if (floorChange) {
                turnInstruction = nextNode.floor > (walkerFloor || this.activeRoute.nodes[this.currentStepIndex].floor)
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

        if (turnMainEl && turnMainEl.textContent !== turnInstruction) turnMainEl.textContent = turnInstruction;
        const distPill = document.getElementById('turn-dist-pill');
        const turnDetail = document.getElementById('turn-sub-detail');
        const floorTag = destNode.floor > 1 ? ` · ${destNode.floor}F` : '';
        const pace = CAMPUS_CONFIG.walkMetersPerMinute || 72;
        const etaMin = Math.ceil(meters / pace);
        const distanceText = meters + ' m';
        const detailText = `· ~${etaMin} min walk${floorTag}`;
        if (distPill && distPill.textContent !== distanceText) distPill.textContent = distanceText;
        if (turnDetail && turnDetail.textContent !== detailText) turnDetail.textContent = detailText;
        if (!turnDetail && turnSubEl) turnSubEl.textContent = `${distanceText} remaining ${detailText}`;
        const icon = turnIconEl?.firstElementChild;
        if (icon && icon.className !== turnIconClass) icon.className = turnIconClass;

        // 5. Update Bottom Destination Card
        const titleEl = document.getElementById('bottom-card-dest-title');
        const symbol = document.getElementById('dest-card-symbol');
        const tiltText = document.getElementById('gmap-tilt-dest-text');

        const place = this.shortPlaceName(destNode);
        if (titleEl && titleEl.textContent !== (destNode.name || place)) titleEl.textContent = destNode.name || place;
        updateRouteGuidance(this, meters);
        if (tiltText && tiltText.textContent !== `to ${place}`) tiltText.textContent = `to ${place}`;

        const symbolId = '#place-' + this.placeSymbol(destNode);
        if (symbol && symbol.getAttribute('href') !== symbolId) symbol.setAttribute('href', symbolId);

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
        if (this.hasTriggeredArrival || (!this.isAutoWalking && this.confirmedFloor !== (destNode.floor || 1))) return;
        // Sitting still must not count. GPS at the door, or real steps, does.
        if (this.isAutoWalking && this.currentStepIndex < this.activeRoute.nodes.length - 1) return;
        if (!this.isAutoWalking && !this.doorConfirmed) {
            const button = document.getElementById('btn-card-got-it');
            if (button) {
                button.textContent = 'Confirm door';
                button.dataset.mode = 'door';
                button.disabled = false;
            }
            return;
        }
        this.doorConfirmed = false;
        const demoArrival = this.isAutoWalking;
        this.hasTriggeredArrival = true;
        this.stopAutoWalk();
        this.isNavigating = false;

        const modal = document.getElementById('modal-arrival-screen');
        if (!modal) return;

        const nameEl = document.getElementById('arrival-dest-name');
        if (nameEl) nameEl.textContent = this.shortPlaceName(destNode);

        const status = modal.querySelector('.arrival-status-text');
        if (status) status.textContent = demoArrival ? 'Preview complete' : "You've arrived!";
        modal.dataset.arrival = demoArrival ? 'preview' : 'walk';
        modal.classList.add('active');
        this.speak(demoArrival ? 'Preview complete' : `You've arrived at ${this.shortPlaceName(destNode)}`);
    }

    /* ----------------------------------------------------
       5. SMOOTH WALKING ENGINE (60 FPS Interpolation)
       ---------------------------------------------------- */
    stepForward() {
        if (!this.activeRoute || !this.currentTargetNodeId) return;
        if (!this.isNavigating && !this.isAutoWalking) {
            this.showToast('Tap Start navigation to begin');
            return;
        }
        if (this.currentStepIndex >= this.activeRoute.nodes.length - 1) {
            this.triggerArrivalState(this.graph.getNode(this.currentTargetNodeId));
            return;
        }

        const nextIndex = this.currentStepIndex + 1;
        const targetNode = this.activeRoute.nodes[nextIndex];
        if (!this.isAutoWalking && (targetNode.floor || 1) !== this.confirmedFloor) {
            this.showToast(`Use the stairs to floor ${targetNode.floor}. Mark your landing on the map.`);
            this.switchFloor(targetNode.floor);
            this.armPlaceMeOnMap();
            return;
        }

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
            if (this.routeCamera.follow) this.focusOnWalker(true);
        });
    }

    animateUserToNode(targetNode, duration = 700, onComplete = null) {
        if (!this.userMarker) return;

        const startY = this.currentUserLatLng[0];
        const startX = this.currentUserLatLng[1];
        const endY = targetNode.y;
        const endX = targetNode.x;
        const startTime = performance.now();
        if (this.routeCamera.follow) {
            this.leafletMap.panTo([endY, endX], {
                animate: !this.routeCamera.reduced.matches, duration: duration / 1000
            });
        }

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
            this.calculateAndRenderRoute({ keepPosition: true });
            if (this.isNavigating) this.beginGuidance();
        } else {
            this.startAutoWalk();
        }
    }

    startAutoWalk() {
        if (!this.activeRoute) {
            this.openDestinationSearch();
            return;
        }

        this.cancelStepAnimation();
        this.previewOrigin = {
            nodeId: this.currentStartNodeId,
            position: [...this.currentUserLatLng],
            floor: this.currentFloor,
            navigating: this.isNavigating
        };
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
        this.userMarker.getElement().querySelector('.walker-caption').textContent = 'Simulated walk';
        this.routeCamera.start();
        this.updateLiveNavigationState();
        const btn = document.getElementById('btn-auto-walk');
        if (btn) {
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
            btn.innerHTML = `<i class="fa-solid fa-stop" aria-hidden="true"></i> End preview`;
        }
        this.showToast('Route preview · simulated walk');

        this.autoWalkTimer = setInterval(() => {
            if (this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                this.stepForward();
            } else {
                this.triggerArrivalState(this.activeRoute.nodes.at(-1));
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
        if (this.routeCamera.follow) this.focusOnWalker(false);
    }

    cancelStepAnimation() {
        if (this.activeAnimFrame != null) cancelAnimationFrame(this.activeAnimFrame);
        this.activeAnimFrame = null;
    }

    stopAutoWalk() {
        this.cancelStepAnimation();
        this.isAutoWalking = false;
        clearInterval(this.autoWalkTimer);
        const caption = this.userMarker?.getElement()?.querySelector('.walker-caption');
        if (caption) caption.textContent = 'You are here';
        if (this.previewOrigin) {
            const origin = this.previewOrigin;
            this.previewOrigin = null;
            this.currentStartNodeId = origin.nodeId;
            this.currentUserLatLng = origin.position;
            this.currentFloor = origin.floor;
            this.isNavigating = origin.navigating;
            this.userMarker?.setLatLng(origin.position);
            this.updateFloorPills();
            this.applyFloorPresentation(origin.floor, true);
        }
        const btn = document.getElementById('btn-auto-walk');
        if (btn) {
            btn.classList.remove('active');
            btn.setAttribute('aria-pressed', 'false');
            btn.innerHTML = `<i class="fa-solid fa-play" aria-hidden="true"></i> Preview walk`;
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

            if (mag > 11.4 && (now - this.lastStepTimestamp > 380)) {
                this.lastStepTimestamp = now;
                this.totalStepsTaken++;
                if (this.isNavigating) this.realSteps++;

                // Outdoor GPS owns the puck on ground floor; indoors / upper floors use steps.
                const floor = this.currentFloor || 1;
                if (this.gpsOnCampus && floor <= 1 && !this.placeMeArmed) return;
                if (!this.isAutoWalking && this.isNavigating && this.activeRoute && this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                    if (this.realSteps === 5) this.showToast('Position unconfirmed. Mark your location or scan a checkpoint.');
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
                let compass = e.webkitCompassHeading ?? (e.alpha === null ? NaN : 360 - e.alpha);
                if (compass !== undefined && !isNaN(compass)) {
                    this.setHeading(this.geoHeadingToPlan(compass));
                }

                if (!Number.isFinite(e.beta)) return;
                this.devicePitch = e.beta;
                this.hasTiltReading = true;
                const radians = Math.PI / 180;
                const roll = Number.isFinite(e.gamma) ? e.gamma : 0;
                const vertical = Math.cos(e.beta * radians) * Math.cos(roll * radians);
                this.phoneTilt = Math.acos(Math.min(1, Math.abs(vertical))) / radians;
                this.arScene?.setDevicePitch(this.devicePitch);

                let posture = this.lastPhonePosture;
                if (this.phoneTilt <= 30) posture = 'flat';
                if (this.phoneTilt >= 45) posture = 'upright';
                if (!posture || posture === this.lastPhonePosture) return;
                this.lastPhonePosture = posture;
                if (posture === 'flat' && !this.isMapExpanded) this.setMapExpanded(true);
                if (posture === 'upright' && this.cameraStream && this.isMapExpanded) this.setMapExpanded(false);
            }, false);
        }

    }

    setupStartingLocation() {
        const select = document.getElementById('start-location-choice');
        const message = document.getElementById('start-location-message');
        const panel = document.getElementById('start-location-panel');
        const places = this.graph.getRoomsByCategory('all').slice().sort((a, b) => a.name.localeCompare(b.name));
        for (const node of places) select.add(new Option(`${node.name} · ${node.floor || 1}F`, node.id));
        select.onchange = () => {
            const node = this.graph.getNode(select.value);
            if (!node) return;
            this.relocalizeToNode(node.id, node.name);
            panel.hidden = true;
        };
        document.getElementById('btn-start-gps')?.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.locateWithGoogle();
        });
        document.getElementById('btn-start-map')?.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            panel.hidden = true;
            this.armPlaceMeOnMap();
        });
        if (!navigator.geolocation) {
            message.textContent = 'Choose where you are to start';
            return;
        }
        navigator.geolocation.getCurrentPosition(pos => {
            if (this.selectedStartNodeId || this.placeMeArmed || this.isAutoWalking) return;
            const {latitude, longitude, accuracy} = pos.coords;
            const fix = window.googleFixToPlan(latitude, longitude);
            if (!fix?.onCampus) {
                message.textContent = 'Outside campus. Choose a starting point to preview a route.';
                return;
            }
            const scale = window.CAMPUS_CONFIG.pixelsToMeters;
            const outdoor = new Set(['guard_house', 'exit_gate', 'field_safety', 'west_safety', 'south_safety']);
            const distance = node => Math.hypot(node.x - fix.x, node.y - fix.y) * scale;
            const landmarks = places.filter(node => outdoor.has(node.id)).sort((a, b) => distance(a) - distance(b));
            const nearest = landmarks[0];
            // A horizontal fix cannot distinguish stacked rooms. Only suggest an isolated outdoor landmark.
            const nearBuilding = places.some(node => node.type === 'room' && distance(node) <= accuracy + 5);
            if (nearest && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 8 &&
                distance(nearest) + accuracy <= 12 && !nearBuilding &&
                (!landmarks[1] || distance(landmarks[1]) - distance(nearest) > 2 * accuracy)) {
                this.relocalizeToNode(nearest.id, nearest.name);
                this.showToast(`GPS start · near ${nearest.name}`);
                return;
            }
            message.textContent = 'GPS cannot identify your room or floor. Choose a starting point.';
            if (this.leafletMap && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 42) {
                this.startEstimate = L.circleMarker([fix.y, fix.x], {
                    radius: 10, color: '#1766bd', fillOpacity: 0.2, dashArray: '3 3'
                }).addTo(this.leafletMap).bindTooltip('Approximate GPS location');
                this.leafletMap.panTo([fix.y, fix.x]);
            }
        }, () => {
            message.textContent = 'Location unavailable. Choose a room or checkpoint.';
        }, {enableHighAccuracy: true, maximumAge: 0, timeout: 9000});
    }

    startLocationWatch() {
        if (navigator.geolocation && this.locationWatchId == null) {
            this.locationWatchId = navigator.geolocation.watchPosition(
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
            this.showToast('No GPS — long-press I’m here, then tap the map');
            this.armPlaceMeOnMap();
            return;
        }
        const requestId = ++this.locationRequestId;
        this.showToast('Finding your location…');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (requestId !== this.locationRequestId) return;
                this.applyGoogleFix(pos, true);
                if (this.gpsOnCampus && !this.placeMeArmed) this.startLocationWatch();
            },
            () => {
                if (requestId !== this.locationRequestId) return;
                this.showToast('GPS blocked — tap your spot on the map');
                this.armPlaceMeOnMap();
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
        );
    }

    armPlaceMeOnMap() {
        this.locationRequestId++;
        this.placeMeArmed = true;
        this.updatePlaceMeButton();
        this.setMapExpanded(true);
        this.showToast('Tap the hallway or room where you are');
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
            if ((a.floor || 1) !== (this.confirmedFloor || 1) || (b.floor || 1) !== (this.confirmedFloor || 1)) continue;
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
        const accuracy = Number(pos.coords.accuracy) || 999;
        const scale = CAMPUS_CONFIG.pixelsToMeters || 0.161;
        if (this.isAutoWalking || this.placeMeArmed) return;
        const floor = this.confirmedFloor || 1;

        if (!fix.onCampus) {
            this.gpsOnCampus = false;
            this.updateGpsUi();
            if (fromButton) {
                const away = Math.round(fix.meters);
                this.showToast(`Away from i-LINK (${away} m). Tap the map, or use Gate.`);
                this.armPlaceMeOnMap();
            }
            return;
        }

        // Upper floors: GPS is too coarse indoors — keep last campus flag, don't yank the puck.
        if (floor > 1 && !fromButton) {
            this.gpsOnCampus = true;
            this.updateGpsUi();
            return;
        }

        const maxAcc = this.isNavigating ? 55 : 42;
        if (accuracy > maxAcc) {
            if (fromButton) {
                this.showToast('Weak GPS — tap your spot on the map');
                this.armPlaceMeOnMap();
            }
            return;
        }

        this.gpsOnCampus = true;
        this.updateGpsUi();

        const now = performance.now();
        if (!fromButton && this.lastGpsSnapAt && now - this.lastGpsSnapAt < 900) return;

        // While navigating: lock the blue puck onto the route hallway.
        if (this.isNavigating && this.activeRoute) {
            const hit = this.projectFixOntoRoute(fix.x, fix.y);
            if (!hit || hit.dist * scale > 36) {
                if (fromButton || !this.placeMeArmed) {
                    this.isNavigating = false;
                    this.showToast('GPS ok, but far from the blue route — tap the map');
                    this.armPlaceMeOnMap();
                }
                return;
            }
            const prev = this.currentUserLatLng || [hit.y, hit.x];
            const movedM = Math.hypot(hit.x - prev[1], hit.y - prev[0]) * scale;
            if (!fromButton && movedM < 1.6 && hit.segIndex === this.currentStepIndex) return;

            this.lastGpsSnapAt = now;
            // Smooth short GPS jumps so the puck doesn't jump hallways.
            const blend = fromButton || movedM > 8 ? 1 : 0.55;
            const smoothY = prev[0] + (hit.y - prev[0]) * blend;
            const smoothX = prev[1] + (hit.x - prev[1]) * blend;
            this.currentUserLatLng = [smoothY, smoothX];
            if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);

            let step = hit.segIndex;
            if (hit.t > 0.78) step = Math.min(hit.segIndex + 1, this.activeRoute.nodes.length - 1);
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

        // Prefer hallway nodes on the active floor; fall back to any floor if sparse.
        let nodes = (window.CAMPUS_NODES || []).filter(n => n.type !== 'room' && (n.floor || 1) === floor);
        if (nodes.length < 4) {
            nodes = (window.CAMPUS_NODES || []).filter(n => n.type !== 'room');
        }
        let best = null;
        let bestD = Infinity;
        nodes.forEach(n => {
            const floorBias = (n.floor || 1) === floor ? 0 : 18;
            const d = Math.hypot(n.x - fix.x, n.y - fix.y) + floorBias;
            if (d < bestD) {
                bestD = d;
                best = n;
            }
        });
        if (!best) return;
        const trueDist = Math.hypot(best.x - fix.x, best.y - fix.y);
        if (trueDist * scale > 55) {
            if (fromButton) {
                this.showToast('On campus, but outside the floor plan — tap the map');
                this.armPlaceMeOnMap();
            }
            return;
        }

        const current = this.graph.getNode(this.currentStartNodeId);
        const currentD = current ? Math.hypot(current.x - fix.x, current.y - fix.y) : Infinity;
        const moved = (currentD - trueDist) * scale;
        if (!fromButton && best.id === this.currentStartNodeId) return;
        if (!fromButton && moved < 2.2) return;
        this.lastGpsSnapAt = now;

        const label = best.name && best.name !== 'Pathway' ? best.name : 'hallway';
        this.relocalizeToNode(best.id, label, true);
        if (!this.gpsAnnounced || fromButton) {
            this.gpsAnnounced = true;
            this.showToast(fromButton ? `You're near ${label}` : "Google Maps · you're at i-LINK");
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
        this.routeCamera?.cancel();
        this.isMapExpanded = expanded;
        const app = document.getElementById('app-container');
        if (!app) return;
        app.classList.toggle('map-expanded', expanded);
        const viewButton = document.getElementById('btn-view-mode');
        if (viewButton) {
            document.getElementById('view-mode-label').textContent = expanded ? 'Camera view' : 'Full map';
            viewButton.setAttribute('aria-pressed', String(!expanded));
        }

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
                    const searchInput = document.getElementById('dest-search-input');
                    if (modal) {
                        modal.classList.add('active');
                        if (searchInput) searchInput.value = '';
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
            const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const query = normalize(filterText);

            const rooms = this.graph.getRoomsByCategory(category);
            const filtered = rooms.filter(r => {
                if (!query) return true;
                return [r.name, r.id, r.code, r.zone].some(value => normalize(value).includes(query));
            });

            if (filtered.length === 0) {
                const q = filterText ? ` for "${escapeHtml(filterText)}"` : '';
                container.innerHTML = `<div style="text-align:center; padding: 28px; color: #94a3b8; font-size: 13px;">No rooms found${q}</div>`;
                return;
            }

            filtered
                .slice()
                .sort((a, b) => (Number(a.floor) || 1) - (Number(b.floor) || 1) || String(a.name).localeCompare(String(b.name)))
                .forEach(r => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'dest-picker-item' + (r.id === this.currentTargetNodeId ? ' active' : '');
                
                const symbol = this.placeSymbol(r);
                const safeName = escapeHtml(r.name);
                const zoneLabel = escapeHtml(this.floorZoneLabel(r));
                item.innerHTML = `
                    <div class="dest-item-avatar place-${symbol}">
                        <svg width="20" height="20" aria-hidden="true"><use href="#place-${symbol}" /></svg>
                    </div>
                    <div class="dest-item-body">
                        <div class="dest-picker-name">${safeName}</div>
                        <div class="dest-picker-zone"><span class="floor-chip">${Number(r.floor) || 1}F</span> ${zoneLabel}</div>
                    </div>
                    <div class="dest-item-action">
                        <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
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
                this.openDestinationSearch();
            });
        }

        const micBtn = document.getElementById('btn-voice-search') || document.querySelector('.search-mic-icon');
        if (micBtn) {
            micBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.startVoiceSearch();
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

    setupScaleLockModal() {
        const modal = document.getElementById('modal-scale-lock');
        const openBtn = document.getElementById('btn-open-scale');
        const closeBtn = document.getElementById('btn-close-scale');
        const lockBtn = document.getElementById('btn-lock-scale');
        const clearBtn = document.getElementById('btn-clear-scale');
        const metersInput = document.getElementById('scale-meters-input');
        const minutesInput = document.getElementById('scale-minutes-input');
        const statusEl = document.getElementById('scale-lock-status');
        if (!modal) return;

        const refreshStatus = () => {
            const cfg = window.CAMPUS_CONFIG || {};
            const cal = cfg.calibration || {};
            const grid = cal.lockedGridLength ||
                (typeof window.pathGridLength === 'function'
                    ? window.pathGridLength(cal.fromId || 'guard_house', cal.toId || 'comlab_1')
                    : 0);
            const preview = Math.round(grid * (cfg.pixelsToMeters || 0.161));
            if (!statusEl) return;
            statusEl.innerHTML = cal.locked
                ? `<span class="scale-ok">Locked</span> · measured <strong>${cal.measuredMeters} m</strong><br>` +
                  `App Gate→ComLab distance: <strong>${preview} m</strong>`
                : `Using bay default · preview Gate→ComLab <strong>${preview} m</strong>`;
            if (cal.measuredMeters && metersInput) metersInput.value = cal.measuredMeters;
        };

        const open = () => {
            modal.classList.add('active');
            refreshStatus();
        };
        const close = () => modal.classList.remove('active');

        if (openBtn) openBtn.addEventListener('click', (e) => { e.stopPropagation(); open(); });
        if (closeBtn) closeBtn.addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

        if (lockBtn) {
            lockBtn.addEventListener('click', () => {
                let m = parseFloat(metersInput && metersInput.value);
                const mins = parseFloat(minutesInput && minutesInput.value);
                const pace = (window.CAMPUS_CONFIG && window.CAMPUS_CONFIG.walkMetersPerMinute) || 72;
                if (!(m > 0) && mins > 0) {
                    m = Math.round(mins * pace);
                    if (metersInput) metersInput.value = String(m);
                }
                if (!(m > 0)) {
                    if (statusEl) statusEl.textContent = 'Enter meters or walk minutes.';
                    return;
                }
                if (typeof window.applyCampusScaleLock !== 'function') {
                    if (statusEl) statusEl.textContent = 'Scale lock unavailable.';
                    return;
                }
                const result = window.applyCampusScaleLock(m);
                if (this.arScene && window.CAMPUS_CONFIG) {
                    this.arScene.options.pixelsToMeters = window.CAMPUS_CONFIG.pixelsToMeters;
                }
                if (this.activeRoute) this.updateLiveNavigationState();
                refreshStatus();
                this.showToast(`Scale locked · ${result.measuredMeters} m Gate→ComLab`);
            });
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                const cfg = window.CAMPUS_CONFIG;
                const key = cfg && cfg.calibration && cfg.calibration.storageKey;
                if (key) localStorage.removeItem(key);
                if (cfg && cfg.calibration) {
                    cfg.calibration.measuredMeters = null;
                    cfg.calibration.locked = false;
                }
                if (cfg) cfg.pixelsToMeters = 0.161;
                if (typeof window.applyCampusScaleLock === 'function') window.applyCampusScaleLock();
                if (metersInput) metersInput.value = '';
                if (minutesInput) minutesInput.value = '';
                if (this.arScene && window.CAMPUS_CONFIG) {
                    this.arScene.options.pixelsToMeters = window.CAMPUS_CONFIG.pixelsToMeters;
                }
                if (this.activeRoute) this.updateLiveNavigationState();
                refreshStatus();
                this.showToast('Scale reset to bay default');
            });
        }

        refreshStatus();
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
                if (this.graph) this.graph.clearBlockedEdges();
                this.drawBlockedEdges();
                this.clearRouteLayers();
                if (this.destMarker) this.destMarker.setOpacity(0);
                this.updateIdleDestinationCard();
                if (arrivalModal.dataset.arrival !== 'preview') {
                    this.openDestinationSearch();
                    return;
                }
                this.setMapExpanded(true);
                const flat = !this.mapPerspective.tilted;
                this.applyFloorPresentation(this.currentFloor, flat);
                if (flat) this.routeCamera.recenterCampus();
                document.getElementById('btn-open-search')?.focus({ preventScroll: true });
            });
        }
    }

    selectDestination(nodeId) {
        this.currentTargetNodeId = nodeId;
        this.hasTriggeredArrival = false;
        this.stopAutoWalk();
        this.isNavigating = false;
        if (!this.selectedStartNodeId) {
            const dest = this.graph.getNode(nodeId);
            this.showStartChooser(dest ? `Going to ${dest.name}. Set where you are.` : 'Set where you are.');
            this.updateIdleDestinationCard();
            return;
        }
        if (this.calculateAndRenderRoute()) {
            this.showToast('Route ready');
        } else {
            this.currentTargetNodeId = null;
            this.activeRoute = null;
            this.clearRouteLayers();
            this.destMarker?.setOpacity(0);
            this.updateIdleDestinationCard();
        }
    }

    relocalizeToNode(nodeId, label, fromGps = false) {
        this.locationRequestId++;
        if (!fromGps && this.locationWatchId != null) {
            navigator.geolocation.clearWatch(this.locationWatchId);
            this.locationWatchId = null;
            this.gpsOnCampus = false;
            this.updateGpsUi();
        }
        if (this.isAutoWalking) this.stopAutoWalk();
        const node = this.graph.getNode(nodeId);
        if (!node) return;
        const wasNavigating = this.isNavigating;
        this.startEstimate?.remove();
        this.userMarker?.setOpacity(1);
        const locationPanel = document.getElementById('start-location-panel');
        if (locationPanel) locationPanel.hidden = true;
        this.confirmedFloor = node.floor || 1;
        this.currentStartNodeId = nodeId;
        this.selectedStartNodeId = nodeId;
        this.currentUserLatLng = [node.y, node.x];
        if (this.userMarker) this.userMarker.setLatLng(this.currentUserLatLng);
        this.currentFloor = node.floor || 1;
        this.updateFloorPills();
        this.hasTriggeredArrival = false;
        if (this.currentTargetNodeId) {
            if (!this.calculateAndRenderRoute()) {
                this.stopAutoWalk();
                this.isNavigating = false;
                this.activeRoute = null;
                this.currentTargetNodeId = null;
                this.clearRouteLayers();
                this.destMarker?.setOpacity(0);
                this.updateIdleDestinationCard();
                this.closeQrScanner();
                this.showToast('No route from this location. Choose another destination.');
                return;
            }
            if (wasNavigating) this.beginGuidance();
        }
        this.showToast(`You are here · ${label || this.shortPlaceName(node)}`);
        this.closeQrScanner();
        if (this.leafletMap) this.leafletMap.panTo(this.currentUserLatLng, { animate: true });
    }

    relocalizeToLatLng(latlng) {
        const floor = this.currentFloor || 1;
        const nodes = (window.CAMPUS_NODES || []).filter(n => n.type !== 'room' && (n.floor || 1) === floor);
        let best = null;
        let bestScore = Infinity;
        nodes.forEach(n => {
            const floorBias = (n.floor || 1) === floor ? 0 : 28;
            const score = Math.hypot(n.x - latlng.lng, n.y - latlng.lat) + floorBias;
            if (score < bestScore) {
                bestScore = score;
                best = n;
            }
        });
        if (!best) return;
        this.gpsOnCampus = false;
        this.updateGpsUi();
        const label = best.name && best.name !== 'Pathway' ? best.name : 'hallway';
        this.relocalizeToNode(best.id, label);
    }

    updatePlaceMeButton() {
        const btn = document.getElementById('btn-place-me');
        if (!btn) return;
        btn.classList.toggle('armed', this.placeMeArmed);
        document.getElementById('place-me-label').textContent = this.placeMeArmed ? 'Tap the map' : "I'm here";
    }

    startVoiceSearch() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            this.showToast('Voice search not supported on this browser');
            return;
        }
        if (this._voiceRec && this._voiceListening) {
            try { this._voiceRec.stop(); } catch (_) {}
            return;
        }
        const recog = new SpeechRecognition();
        this._voiceRec = recog;
        recog.lang = 'en-US';
        recog.interimResults = false;
        recog.maxAlternatives = 1;
        this._voiceListening = true;
        const mic = document.getElementById('btn-voice-search');
        if (mic) mic.classList.add('listening');
        this.showToast('Listening… say a room name');
        recog.onresult = (ev) => {
            const said = (ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || '';
            this.handleVoiceSearchQuery(said.trim());
        };
        recog.onerror = () => {
            this.showToast('Could not hear that — try again');
        };
        recog.onend = () => {
            this._voiceListening = false;
            if (mic) mic.classList.remove('listening');
        };
        try {
            recog.start();
        } catch (_) {
            this._voiceListening = false;
            if (mic) mic.classList.remove('listening');
            this.showToast('Mic busy — try again');
        }
    }

    handleVoiceSearchQuery(query) {
        if (!query) {
            this.showToast('No speech heard');
            return;
        }
        const q = query.toLowerCase();
        const rooms = (window.CAMPUS_NODES || []).filter(n => n.type === 'room');
        let best = null;
        let bestScore = 0;
        rooms.forEach(r => {
            const name = (r.name || '').toLowerCase();
            const code = (r.code || '').toLowerCase();
            const id = (r.id || '').toLowerCase();
            let score = 0;
            if (name === q || code === q) score = 100;
            else if (name.includes(q) || q.includes(name)) score = 80;
            else if (code && (code.includes(q) || q.includes(code))) score = 70;
            else if (id.replace(/_/g, ' ').includes(q)) score = 50;
            else {
                const tokens = q.split(/\s+/).filter(Boolean);
                const hits = tokens.filter(t => name.includes(t) || code.includes(t)).length;
                score = hits * 25;
            }
            if (score > bestScore) {
                bestScore = score;
                best = r;
            }
        });
        const modal = document.getElementById('modal-destination-picker');
        const searchInput = document.getElementById('dest-search-input');
        if (best && bestScore >= 50) {
            this.selectDestination(best.id);
            if (modal) modal.classList.remove('active');
            this.showToast(`Going to ${best.name || best.code}`);
            return;
        }
        if (modal) modal.classList.add('active');
        if (searchInput) {
            searchInput.value = query;
            if (this.renderSearchDirectory) this.renderSearchDirectory(query, this.selectedCategory);
        }
        this.showToast(`Search: “${query}”`);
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
        document.getElementById("btn-change-start")?.addEventListener("click", event => {
            event.stopPropagation();
            const here = this.selectedStartNodeId ? this.graph.getNode(this.selectedStartNodeId) : null;
            this.showStartChooser(here ? `Now at ${here.name}. Change it below.` : 'Use GPS, tap the map, or pick your room.');
        });
        document.getElementById('btn-view-mode')?.addEventListener('click', () => {
            if (this.isMapExpanded && !this.cameraStream) {
                this.startCameraFeed();
            } else {
                this.setMapExpanded(!this.isMapExpanded);
            }
        });
        // Step Forward Button
        const btnStep = document.getElementById('btn-step-forward');
        if (btnStep) btnStep.addEventListener('click', () => this.stepForward());

        // Auto-Walk Toggle
        const btnAutoWalk = document.getElementById('btn-auto-walk');
        if (btnAutoWalk) btnAutoWalk.addEventListener('click', event => {
            event.stopPropagation();
            this.toggleAutoWalk();
        });

        // Voice Toggle
        const btnVoice = document.getElementById('btn-toggle-voice');
        if (btnVoice) btnVoice.addEventListener('click', () => this.toggleVoice());

        const btnBlocked = document.getElementById('btn-path-blocked');
        if (btnBlocked) {
            btnBlocked.addEventListener('click', (e) => {
                e.stopPropagation();
                this.avoidBlockedPath();
            });
        }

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
                if (this.graph) this.graph.clearBlockedEdges();
                this.drawBlockedEdges();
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
                    if (mode === 'place') {
                        this.showStartChooser('Use GPS, tap the map, or pick your room.');
                        this.locateWithGoogle();
                    } else if (mode === 'search' || !this.activeRoute) {
                        this.openDestinationSearch();
                    } else if (mode === 'door') {
                        const dest = this.graph.getNode(this.currentTargetNodeId);
                        if (window.confirm(`Are you at the door of ${dest.name} on floor ${dest.floor || 1}?`)) {
                            this.doorConfirmed = true;
                            this.triggerArrivalState(dest);
                        }
                    } else {
                        const panel = document.getElementById('start-location-panel');
                        if (panel && !this.selectedStartNodeId) {
                            panel.hidden = false;
                            document.getElementById('start-location-choice')?.focus();
                            this.showToast('Choose your current room first');
                            return;
                        }
                        const start = this.graph.getNode(this.currentStartNodeId);
                        if (this.selectedStartNodeId !== this.currentStartNodeId && !window.confirm(`Start from ${start.name} on floor ${start.floor || 1}? Choose Cancel to mark your actual location.`)) {
                            this.armPlaceMeOnMap();
                            return;
                        }
                        this.confirmedFloor = start.floor || 1;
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
            let placeHoldTimer = null;
            let placeHoldFired = false;
            const clearPlaceHold = () => {
                if (placeHoldTimer) {
                    clearTimeout(placeHoldTimer);
                    placeHoldTimer = null;
                }
            };
            btnPlace.addEventListener('pointerdown', (e) => {
                e.stopPropagation();
                placeHoldFired = false;
                clearPlaceHold();
                placeHoldTimer = setTimeout(() => {
                    placeHoldFired = true;
                    this.armPlaceMeOnMap();
                }, 480);
            });
            btnPlace.addEventListener('pointerup', (e) => {
                e.stopPropagation();
                clearPlaceHold();
                if (placeHoldFired) return;
                if (this.placeMeArmed) {
                    this.placeMeArmed = false;
                    this.updatePlaceMeButton();
                    this.showToast('Map place cancelled');
                    return;
                }
                this.locateWithGoogle();
            });
            btnPlace.addEventListener('pointerleave', clearPlaceHold);
            btnPlace.addEventListener('pointercancel', clearPlaceHold);
            btnPlace.addEventListener('click', (e) => e.preventDefault());
        }

        document.getElementById('btn-map-pitch').addEventListener('click', () => {
            this.routeCamera.cancel();
            this.routeCamera.setTilt(!this.mapPerspective.tilted);
        });
        document.getElementById('btn-route-overview').addEventListener('click', () => this.routeCamera.overview());
        const btnZoomIn = document.getElementById('btn-map-zoom-in');
        const btnZoomOut = document.getElementById('btn-map-zoom-out');
        if (btnZoomIn) {
            btnZoomIn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.routeCamera.cancel();
                if (this.leafletMap) this.leafletMap.zoomIn(0.5);
            });
        }
        if (btnZoomOut) {
            btnZoomOut.addEventListener('click', (e) => {
                e.stopPropagation();
                this.routeCamera.cancel();
                if (this.leafletMap) this.leafletMap.zoomOut(0.5);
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
            if (e.target.closest?.('input, textarea, select, button, [contenteditable="true"]')) return;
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

window.CampusNavigationApp = CampusNavigationApp;

export function bootLiveView() {
    if (window.app) return window.app;
    window.app = new CampusNavigationApp();
    return window.app;
}
