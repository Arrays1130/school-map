/**
 * NAvSU - AR Based Navigation System
 * Main Application Orchestrator & State Manager
 */

class NAvSUApp {
    constructor() {
        this.campusData = null;
        this.graph = null;
        this.renderer3D = null;
        this.selectedCategory = 'all';
        this.selectedDestination = null;
        this.activeRoute = null;
        this.currentStep = 0;
        this.cameraStream = null;
        this.selectedFloorFilter = 'all';

        // Voice Guidance Engine (Feature #3)
        this.voice = new CampusVoiceGuidance();

        // User Geolocation & Compass (i-Link College: 7.208465, 124.539010)
        this.userLocation = { lat: 7.2081152, lng: 124.5397602 }; // Entrance for Vehicle / Guard House
        this.userHeading = 0;
        this.targetBearing = 0;
        this.distanceMeters = 95;

        // Simulator
        this.isAutoWalking = false;
        this.autoWalkTimer = null;
        this.stabilizeTimer = null;

        this.init();
    }

    async init() {
        // 1. Instant zero-latency load from Django PostgreSQL context
        const preloadedEl = document.getElementById('django-campus-data');
        if (preloadedEl && preloadedEl.textContent.trim()) {
            try {
                this.campusData = JSON.parse(preloadedEl.textContent);
                console.log("[PostgreSQL] Loaded campus data from Django backend:", this.campusData);
            } catch (err) {
                console.warn("Could not parse django-campus-data script tag:", err);
            }
        }

        // 2. Fetch from Django REST Framework endpoint
        if (!this.campusData) {
            try {
                const resp = await fetch('/api/campus/');
                if (resp.ok) {
                    this.campusData = await resp.json();
                }
            } catch (e) {
                console.warn("/api/campus/ fetch failed:", e);
            }
        }

        // 3. Fallbacks
        if (!this.campusData) {
            try {
                const resp = await fetch('api/campus.php');
                this.campusData = await resp.json();
            } catch (e) {
                try {
                    const resp2 = await fetch('database/campus_data.json');
                    this.campusData = await resp2.json();
                } catch (e2) {
                    console.error("Local JSON fallback failed:", e2);
                }
            }
        }

        if (!this.campusData) return;

        // Init Graph for Dijkstra
        this.graph = new CampusGraph(this.campusData.nodes, this.campusData.edges);

        // Bind UI Elements & Event Listeners
        this.setupNavigationFlow();
        this.setupSensorTracking();
        this.initMiniMap();

        // Populate Destination Cards
        this.renderCategoryGrid();
        this.renderDestinationsGrid('offices');
    }

    /* ----------------------------------------------------
       SCREEN ROUTING & FLOW (Mirroring TikTok Video)
       ---------------------------------------------------- */
    showScreen(screenId) {
        document.querySelectorAll('.navsu-screen').forEach(s => s.classList.remove('active'));
        const target = document.getElementById(screenId);
        if (target) {
            target.classList.add('active');
        }
    }

    setupNavigationFlow() {
        // 1. Welcome Screen -> Tutorial
        const btnExplore = document.getElementById('btn-welcome-explore');
        if (btnExplore) {
            btnExplore.addEventListener('click', () => {
                this.currentTutorialStep = 1;
                this.updateTutorialStep(1);
                this.showScreen('screen-tutorial');
                this.log("[Log] Welcome -> Tutorial started");
            });
        }

        // 2. Tutorial Steps (1 of 3, 2 of 3, 3 of 3)
        this.currentTutorialStep = 1;
        const btnTutNext = document.getElementById('btn-tutorial-next');
        if (btnTutNext) {
            btnTutNext.addEventListener('click', () => {
                if (this.currentTutorialStep < 3) {
                    this.currentTutorialStep++;
                    this.updateTutorialStep(this.currentTutorialStep);
                } else {
                    // Step 3 finished -> Category Selection
                    this.showScreen('screen-categories');
                    this.log("[Log] Tutorial completed -> Choose Destination");
                }
            });
        }

        // Voice Guidance Controls (Feature #3)
        const btnVoiceToggle = document.getElementById('btn-ar-voice-toggle');
        if (btnVoiceToggle) {
            btnVoiceToggle.addEventListener('click', () => {
                const isEnabled = this.voice.toggle();
                btnVoiceToggle.innerHTML = isEnabled 
                    ? `<i class="fa-solid fa-volume-high"></i>`
                    : `<i class="fa-solid fa-volume-xmark"></i>`;
                btnVoiceToggle.style.color = isEnabled ? '#22c55e' : '#94a3b8';
            });
        }

        const btnLangToggle = document.getElementById('btn-ar-lang-toggle');
        if (btnLangToggle) {
            btnLangToggle.addEventListener('click', () => {
                const newLang = this.voice.language === 'tl' ? 'en' : 'tl';
                this.voice.setLanguage(newLang);
                btnLangToggle.textContent = newLang.toUpperCase();
                // Announce switch
                if (newLang === 'tl') {
                    this.voice.speak('', 'Nasa wikang Tagalog na ang gabay sa boses.');
                } else {
                    this.voice.speak('Voice guidance is now in English.');
                }
            });
        }

        // Floor Filter Tabs (Feature #2)
        const floorBtns = document.querySelectorAll('.floor-btn');
        floorBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                floorBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedFloorFilter = btn.dataset.floor;
                this.renderDestinationsGrid(this.selectedCategory, this.selectedFloorFilter);
            });
        });

        // 3. Category Buttons (All, Offices, Buildings, Facilities, Departments)
        const catAll = document.getElementById('btn-cat-all');
        if (catAll) {
            catAll.addEventListener('click', () => this.openCategory('all', 'All Destinations'));
        }
        const catOffices = document.getElementById('btn-cat-offices');
        if (catOffices) {
            catOffices.addEventListener('click', () => this.openCategory('offices', 'Offices'));
        }
        const catBuildings = document.getElementById('btn-cat-buildings');
        if (catBuildings) {
            catBuildings.addEventListener('click', () => this.openCategory('buildings', 'Buildings'));
        }
        const catFacilities = document.getElementById('btn-cat-facilities');
        if (catFacilities) {
            catFacilities.addEventListener('click', () => this.openCategory('facilities', 'Facilities'));
        }
        const catDepts = document.getElementById('btn-cat-departments');
        if (catDepts) {
            catDepts.addEventListener('click', () => this.openCategory('departments', 'Departments'));
        }

        // 4. Back button from Destination List to Category
        const btnBackToCat = document.getElementById('btn-back-to-categories');
        if (btnBackToCat) {
            btnBackToCat.addEventListener('click', () => {
                this.showScreen('screen-categories');
            });
        }

        // Search Inputs
        const searchCat = document.getElementById('search-input-categories');
        if (searchCat) {
            searchCat.addEventListener('input', (e) => {
                if (e.target.value.trim().length > 0) {
                    this.openCategory('all', 'Search Results');
                    this.filterDestinations(e.target.value.trim());
                }
            });
        }
        const searchDest = document.getElementById('search-input-destinations');
        if (searchDest) {
            searchDest.addEventListener('input', (e) => {
                this.filterDestinations(e.target.value.trim());
            });
        }

        // 5. Stabilizing Modal Cancel
        const btnCancelStab = document.getElementById('btn-cancel-stabilizing');
        if (btnCancelStab) {
            btnCancelStab.addEventListener('click', () => {
                if (this.stabilizeTimer) clearInterval(this.stabilizeTimer);
                document.getElementById('modal-stabilizing').classList.remove('active');
            });
        }

        // 6. Bottom Navigation Action Bar (Exit, Map, Information)
        const btnExit = document.getElementById('btn-navsu-exit');
        if (btnExit) {
            btnExit.addEventListener('click', () => {
                this.stopNavigation();
                this.showScreen('screen-destinations-list');
                this.log("[Log] Navigation cleared");
            });
        }

        const btnMap = document.getElementById('btn-navsu-map');
        if (btnMap) {
            btnMap.addEventListener('click', () => {
                this.openFullscreenMap();
            });
        }

        const btnInfo = document.getElementById('btn-navsu-info');
        if (btnInfo) {
            btnInfo.addEventListener('click', () => {
                this.openDestinationInfo();
            });
        }

        // Mini Map PiP click opens full map
        const miniMapCard = document.getElementById('ar-minimap-card');
        if (miniMapCard) {
            miniMapCard.addEventListener('click', () => this.openFullscreenMap());
        }

        // Simulator toggle button
        const btnToggleSim = document.getElementById('btn-toggle-sim-float');
        const simPanel = document.getElementById('floating-simulator-panel');
        if (btnToggleSim && simPanel) {
            btnToggleSim.addEventListener('click', () => {
                simPanel.style.display = simPanel.style.display === 'block' ? 'none' : 'block';
            });
        }
        const btnSimWalk = document.getElementById('btn-sim-autowalk');
        if (btnSimWalk) {
            btnSimWalk.addEventListener('click', () => this.toggleAutoWalk());
        }
        const btnSimStep = document.getElementById('btn-sim-step');
        if (btnSimStep) {
            btnSimStep.addEventListener('click', () => this.stepForward());
        }
        const simHeadingSlider = document.getElementById('sim-heading-slider');
        if (simHeadingSlider) {
            simHeadingSlider.addEventListener('input', (e) => {
                this.userHeading = parseFloat(e.target.value);
                document.getElementById('sim-heading-val').textContent = `${Math.round(this.userHeading)}°`;
                this.updateAR3D();
            });
        }
    }

    updateTutorialStep(step) {
        const img = document.getElementById('tutorial-img');
        const tag = document.getElementById('tutorial-tag');
        const title = document.getElementById('tutorial-title');
        const desc = document.getElementById('tutorial-desc');
        const btn = document.getElementById('btn-tutorial-next');
        const dots = document.querySelectorAll('.p-dot');

        dots.forEach((d, i) => d.classList.toggle('active', i === step - 1));

        if (step === 1) {
            img.src = 'assets/images/tutorial_step1.jpg';
            tag.textContent = 'STEP 1 OF 3';
            title.textContent = 'Point Your Phone at the Pathways';
            desc.textContent = 'Hold your phone upright and point the camera forward. NAvSU will overlay AR arrows directly on your view to guide you.';
            btn.innerHTML = `Next <i class="fa-solid fa-chevron-right"></i>`;
        } else if (step === 2) {
            img.src = 'assets/images/tutorial_step2.jpg';
            tag.textContent = 'STEP 2 OF 3';
            title.textContent = 'Pick Your Destination';
            desc.textContent = 'Browse by category or search for any office, building, or facility on campus. Tap one to start navigating instantly.';
            btn.innerHTML = `Next <i class="fa-solid fa-chevron-right"></i>`;
        } else if (step === 3) {
            img.src = 'assets/images/tutorial_step3.jpg';
            tag.textContent = 'STEP 3 OF 3';
            title.textContent = 'Follow the Arrow, Arrive with Ease';
            desc.textContent = 'Walk toward the green AR arrow. NAvSU guides you node by node until you reach your destination — no guessing needed.';
            btn.innerHTML = `Let's Go! <i class="fa-solid fa-chevron-right"></i>`;
        }
    }

    openCategory(catId, catTitle) {
        this.selectedCategory = catId;
        document.getElementById('dest-list-title').textContent = catTitle;
        this.renderDestinationsGrid(catId);
        this.showScreen('screen-destinations-list');
        this.log(`[Log] [CategoryScreen] Selected: ${catTitle}`);
    }

    renderCategoryGrid() {
        const dests = this.campusData.destinations || this.campusData.buildings;
        const count = dests.length;
        document.getElementById('cat-total-count').textContent = `${count} locations available`;
        document.getElementById('dest-total-count').textContent = `${count} locations available`;
    }

    renderDestinationsGrid(catId, floorFilter = null) {
        const grid = document.getElementById('destinations-photo-grid');
        if (!grid) return;
        grid.innerHTML = '';

        const activeFloor = floorFilter !== null ? floorFilter : this.selectedFloorFilter;
        const all = this.campusData.destinations || this.campusData.buildings || [];
        
        let list = catId === 'all' ? all : all.filter(d => {
            if (catId === 'facilities') return d.category === 'facilities' || d.category === 'labs';
            if (catId === 'departments') return d.category === 'departments' || d.category === 'classrooms';
            return d.category === catId;
        });

        // Apply floor filter if not 'all'
        if (activeFloor !== 'all') {
            const targetFloor = parseInt(activeFloor);
            list = list.filter(d => (d.floor || 1) === targetFloor);
        }

        const countBadge = document.getElementById('dest-total-count');
        if (countBadge) {
            countBadge.textContent = `${list.length} locations available`;
        }

        if (list.length === 0) {
            grid.innerHTML = `<div style="grid-column: 1 / -1; padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;">No rooms found on this floor.</div>`;
            return;
        }

        list.forEach(dest => {
            const card = document.createElement('div');
            card.className = 'dest-photo-card';
            const floorLabel = dest.floor ? (dest.floor === 1 ? '1st Flr' : (dest.floor === 2 ? '2nd Flr' : `${dest.floor}rd Flr`)) : '1st Flr';
            card.innerHTML = `
                <img src="${dest.image}" alt="${dest.name}" onerror="this.src='assets/images/ilink/bld_e.jpg'">
                <div class="card-floor-tag">${floorLabel}</div>
                <div class="dest-card-glass-pill">${dest.name}</div>
            `;
            card.addEventListener('click', () => {
                this.startStabilizingModal(dest);
            });
            grid.appendChild(card);
        });
    }

    filterDestinations(query) {
        const q = query.toLowerCase();
        const all = this.campusData.destinations || this.campusData.buildings || [];
        const filtered = all.filter(d => d.name.toLowerCase().includes(q) || (d.description && d.description.toLowerCase().includes(q)) || (d.building && d.building.toLowerCase().includes(q)));
        
        const countBadge = document.getElementById('dest-total-count');
        if (countBadge) {
            countBadge.textContent = `${filtered.length} locations found`;
        }

        const grid = document.getElementById('destinations-photo-grid');
        grid.innerHTML = '';
        if (filtered.length === 0) {
            grid.innerHTML = `<div style="grid-column: 1 / -1; padding: 24px; text-align: center; color: #94a3b8; font-size: 13px;">No destinations matching "${query}".</div>`;
            return;
        }
        filtered.forEach(dest => {
            const card = document.createElement('div');
            card.className = 'dest-photo-card';
            const floorLabel = dest.floor ? (dest.floor === 1 ? '1st Flr' : (dest.floor === 2 ? '2nd Flr' : `${dest.floor}rd Flr`)) : '1st Flr';
            card.innerHTML = `
                <img src="${dest.image}" alt="${dest.name}" onerror="this.src='assets/images/ilink/bld_e.jpg'">
                <div class="card-floor-tag">${floorLabel}</div>
                <div class="dest-card-glass-pill">${dest.name}</div>
            `;
            card.addEventListener('click', () => {
                this.startStabilizingModal(dest);
            });
            grid.appendChild(card);
        });
    }

    /* ----------------------------------------------------
       STABILIZING AR (1/10s ... 10/10s)
       ---------------------------------------------------- */
    startStabilizingModal(dest) {
        this.selectedDestination = dest;
        const modal = document.getElementById('modal-stabilizing');
        const timerText = document.getElementById('stabilizing-timer-text');
        modal.classList.add('active');

        this.log(`[Log] Destination '${dest.name}' selected. Waiting for localization...`);
        this.log(`[Log] Localization conditions met - starting stability timer`);

        let sec = 1;
        timerText.textContent = `Stabilizing AR... 1/10s`;

        if (this.stabilizeTimer) clearInterval(this.stabilizeTimer);
        this.stabilizeTimer = setInterval(() => {
            sec++;
            timerText.textContent = `Stabilizing AR... ${sec}/10s`;
            if (sec >= 10) {
                clearInterval(this.stabilizeTimer);
                modal.classList.remove('active');
                this.startARNavigation(dest);
            }
        }, 300); // Fast countdown for smooth feel
    }

    /* ----------------------------------------------------
       START AR NAVIGATION SCREEN
       ---------------------------------------------------- */
    async startARNavigation(dest) {
        this.showScreen('screen-ar-camera');
        this.hasAnnouncedProximity = false;
        this.hasAnnouncedArrival = false;

        // Start Camera
        await this.startCamera();

        // Calculate Dijkstra Route
        const startNode = this.graph.findNearestNode(this.userLocation.lat, this.userLocation.lng).node;
        const targetNodeId = dest.node_id || ('n_' + dest.id);
        
        this.activeRoute = this.graph.findShortestPath(startNode ? startNode.id : 'n_gate', targetNodeId);

        // Update HUD
        document.getElementById('ar-hud-dest-title').textContent = dest.name;
        
        // Multi-Floor & Stairs Guidance (Feature #2)
        const stairsBanner = document.getElementById('ar-floor-stairs-banner');
        const targetFloor = dest.floor || 1;
        if (targetFloor > 1) {
            stairsBanner.style.display = 'flex';
            document.getElementById('ar-floor-target-label').textContent = `FLOOR ${targetFloor} (USE STAIRS)`;
            document.getElementById('ar-stairs-instruction').textContent = `Head to ${dest.building || ''} Stairs, then go up`;
            // Voice Guidance initial prompt
            this.voice.speak(
                `Navigating to ${dest.name}. Located on Floor ${targetFloor}. Follow the red chevrons to the stairs.`,
                `Papuntang ${dest.name}. Nasa Floor ${targetFloor}. Sundan ang mga pulang palaso papuntang hagdanan.`
            );
        } else {
            stairsBanner.style.display = 'none';
            // Ground floor voice guidance
            this.voice.speak(
                `Navigating to ${dest.name}. Follow the red chevrons along the walkway.`,
                `Papuntang ${dest.name}. Sundan ang mga pulang palaso sa pasilyo.`
            );
        }

        if (this.activeRoute) {
            this.distanceMeters = this.activeRoute.totalDistance;
            document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
            this.log(`[Log] Dijkstra: ${this.activeRoute.nodes.length} nodes, ${this.distanceMeters}m to ${dest.name}`);
        } else {
            this.distanceMeters = Math.round(CampusGraph.haversineDistance(this.userLocation.lat, this.userLocation.lng, dest.lat, dest.lng));
            document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
        }

        // Init or wake 3D Renderer
        const canvasContainer = document.getElementById('ar-webgl-canvas');
        if (!this.renderer3D) {
            this.renderer3D = new NAvSU3DRenderer(canvasContainer);
        } else {
            this.renderer3D.start();
        }

        this.updateAR3D();
        this.log(`[Log] Navigation started: 3D AR red chevrons spawned`);
    }

    async startCamera() {
        const video = document.getElementById('camera-video-feed');
        const simulated = document.getElementById('simulated-walkway');
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false
            });
            this.cameraStream = stream;
            video.srcObject = stream;
            await video.play();
            video.style.display = 'block';
            simulated.style.display = 'none';
        } catch (e) {
            console.warn("Camera not available, activating simulated walkway background:", e);
            video.style.display = 'none';
            simulated.style.display = 'block';
        }
    }

    stopNavigation() {
        if (this.cameraStream) {
            this.cameraStream.getTracks().forEach(t => t.stop());
            this.cameraStream = null;
        }
        this.selectedFloorFilter = 'all';

        // Voice Guidance Engine (Feature #3)
        this.voice = new CampusVoiceGuidance();
        if (this.renderer3D) {
            this.renderer3D.stop();
        }
        this.isAutoWalking = false;
        if (this.autoWalkTimer) clearInterval(this.autoWalkTimer);
    }

    /* ----------------------------------------------------
       SENSORS & REAL-TIME AR 3D MATH
       ---------------------------------------------------- */
    setupSensorTracking() {
        const handleOrientation = (e) => {
            if (this.isAutoWalking) return; // simulator override

            if (e.webkitCompassHeading !== undefined) {
                this.userHeading = e.webkitCompassHeading;
            } else if (e.alpha !== null) {
                this.userHeading = (360 - e.alpha) % 360;
            }
            this.updateAR3D();
        };

        if (window.DeviceOrientationEvent) {
            window.addEventListener('deviceorientationabsolute', handleOrientation, true);
            window.addEventListener('deviceorientation', handleOrientation, true);
        }

        // Geolocation
        if ('geolocation' in navigator) {
            navigator.geolocation.watchPosition(
                (pos) => {
                    if (!this.isAutoWalking) {
                        this.userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                        this.onUserMoved();
                    }
                },
                (err) => console.warn(err.message),
                { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
            );
        }
    }

    onUserMoved() {
        if (!this.selectedDestination) return;

        // Recalculate distance to target
        const dist = CampusGraph.haversineDistance(
            this.userLocation.lat, this.userLocation.lng,
            this.selectedDestination.lat, this.selectedDestination.lng
        );
        this.distanceMeters = Math.max(0, Math.round(dist));

        document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;

        // Calculate Bearing towards destination
        this.targetBearing = CampusGraph.calculateBearing(
            this.userLocation.lat, this.userLocation.lng,
            this.selectedDestination.lat, this.selectedDestination.lng
        );

        this.updateAR3D();

        const destFloor = this.selectedDestination.floor || 1;

        // Proximity Alert at 10-12 meters (Voice trigger)
        if (this.distanceMeters <= 12 && this.distanceMeters > 5 && !this.hasAnnouncedProximity) {
            this.hasAnnouncedProximity = true;
            if (destFloor > 1) {
                this.voice.speak(
                    `You have reached the stairs. Please climb up to Floor ${destFloor} for ${this.selectedDestination.name}.`,
                    `Nasa hagdanan ka na. Umakyat sa Floor ${destFloor} para sa ${this.selectedDestination.name}.`
                );
            } else {
                this.voice.speak(
                    `You are approaching ${this.selectedDestination.name}, 10 meters ahead.`,
                    `Malapit ka na sa ${this.selectedDestination.name}, sampung metro na lang.`
                );
            }
        }

        // Check Arrival (<= 5 meters)
        if (this.distanceMeters <= 5 && !this.hasAnnouncedArrival) {
            this.hasAnnouncedArrival = true;
            this.log(`[Log] Destination reached: ${this.selectedDestination.name}`);
            this.voice.speak(
                `You have arrived at ${this.selectedDestination.name}!`,
                `Nakarating ka na sa ${this.selectedDestination.name}!`
            );
        }

        // Keep Google Maps and Mini-Map in sync with GPS
        if (this.pipLeafletMap && this.pipUserMarker) {
            this.pipUserMarker.setLatLng([this.userLocation.lat, this.userLocation.lng]);
            this.pipLeafletMap.panTo([this.userLocation.lat, this.userLocation.lng]);
        }
        if (this.fullscreenUserMarker && this.leafletMap) {
            this.fullscreenUserMarker.setLatLng([this.userLocation.lat, this.userLocation.lng]);
        }
    }

    updateAR3D() {
        if (!this.selectedDestination) return;

        this.targetBearing = CampusGraph.calculateBearing(
            this.userLocation.lat, this.userLocation.lng,
            this.selectedDestination.lat, this.selectedDestination.lng
        );

        if (this.renderer3D) {
            this.renderer3D.update(this.userHeading, this.targetBearing, this.distanceMeters);
        }

        // Also update Mini Map user position
        if (this.miniMapUserMarker) {
            this.miniMapUserMarker.setLatLng([this.userLocation.lat, this.userLocation.lng]);
        }

        // Dynamically update Mini-Map PiP user pulsing dot
        const miniDot = document.querySelector('.ar-minimap-user-dot');
        if (miniDot) {
            const minLat = 7.2079152, maxLat = 7.2090152;
            const minLng = 124.5380102, maxLng = 124.5400102;
            const pctX = ((this.userLocation.lng - minLng) / (maxLng - minLng)) * 100;
            const pctY = (1 - (this.userLocation.lat - minLat) / (maxLat - minLat)) * 100;
            miniDot.style.left = `${Math.min(90, Math.max(10, pctX))}%`;
            miniDot.style.top = `${Math.min(90, Math.max(10, pctY))}%`;
        }
    }

    /* ----------------------------------------------------
       SIMULATOR (Auto-Walk, Step, Heading)
       ---------------------------------------------------- */
    toggleAutoWalk() {
        this.isAutoWalking = !this.isAutoWalking;
        const btn = document.getElementById('btn-sim-autowalk');
        if (this.isAutoWalking) {
            btn.textContent = "Pause Walk";
            btn.style.background = "#eab308";
            this.log("[Log] Auto-walk simulation started");

            this.autoWalkTimer = setInterval(() => {
                if (this.distanceMeters > 5) {
                    this.distanceMeters = Math.max(5, this.distanceMeters - 15);
                    // Update HUD distance exactly as seen in video (95m -> 50m -> 30m -> 10m -> 5m)
                    document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
                    this.log(`[Log] User walking: distance remaining ${this.distanceMeters}m`);
                    this.updateAR3D();

                    const destFloor = this.selectedDestination.floor || 1;
                    if (this.distanceMeters <= 12 && this.distanceMeters > 5 && !this.hasAnnouncedProximity) {
                        this.hasAnnouncedProximity = true;
                        if (destFloor > 1) {
                            this.voice.speak(
                                `You have reached the stairs. Please climb up to Floor ${destFloor} for ${this.selectedDestination.name}.`,
                                `Nasa hagdanan ka na. Umakyat sa Floor ${destFloor} para sa ${this.selectedDestination.name}.`
                            );
                        } else {
                            this.voice.speak(
                                `You are approaching ${this.selectedDestination.name}, 10 meters ahead.`,
                                `Malapit ka na sa ${this.selectedDestination.name}, sampung metro na lang.`
                            );
                        }
                    }
                } else {
                    this.toggleAutoWalk();
                    this.log(`[Log] Destination reached! Big 3D red pin shown`);
                    if (!this.hasAnnouncedArrival) {
                        this.hasAnnouncedArrival = true;
                        this.voice.speak(
                            `You have arrived at ${this.selectedDestination.name}!`,
                            `Nakarating ka na sa ${this.selectedDestination.name}!`
                        );
                    }
                }
            }, 1800);
        } else {
            btn.textContent = "Auto-Walk Route";
            btn.style.background = "#22c55e";
            if (this.autoWalkTimer) clearInterval(this.autoWalkTimer);
        }
    }

    stepForward() {
        if (this.distanceMeters > 5) {
            this.distanceMeters = Math.max(5, this.distanceMeters - 10);
            document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
            this.updateAR3D();
            this.log(`[Log] Step forward: ${this.distanceMeters}m remaining`);
        }
    }

    /* ----------------------------------------------------
       MODALS (Map & Information)
       ---------------------------------------------------- */
    /* ----------------------------------------------------
       GOOGLE MAPS TERRAIN FULLSCREEN EXPERIENCE
       ---------------------------------------------------- */
    openFullscreenMap() {
        const modal = document.getElementById('modal-fullscreen-map');
        modal.classList.add('active');

        // Update active route banner in drawer card
        this.updateGmapRouteBanner();

        setTimeout(() => {
            if (!this.leafletMap) {
                this.initGoogleTerrainMap();
            } else {
                this.leafletMap.invalidateSize();
                this.renderGmapNavigationRoute();
            }
        }, 200);
    }

    initGoogleTerrainMap() {
        const campusCenter = [7.2084652, 124.5390102];

        this.leafletMap = L.map('modal-map-view', {
            center: campusCenter,
            zoom: 18.5,
            maxZoom: 21,
            minZoom: 13,
            zoomControl: false // Using our Google Maps FAB buttons
        });

        // 1. Basemap Tile Layers
        this.gmapLayers = {
            terrain: L.tileLayer('https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', {
                maxZoom: 21,
                subdomains: ['0', '1', '2', '3'],
                attribution: '© Google Maps Terrain • Kidapawan City Topography'
            }),
            satellite: L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
                maxZoom: 21,
                subdomains: ['0', '1', '2', '3'],
                attribution: '© Google Maps Satellite Hybrid'
            }),
            streets: L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
                maxZoom: 21,
                subdomains: ['0', '1', '2', '3'],
                attribution: '© Google Maps Roads'
            })
        };

        // Add default layer (Terrain)
        this.currentGmapLayer = 'terrain';
        this.gmapLayers.terrain.addTo(this.leafletMap);

        // 2. Campus Blueprint Architectural Floor Plan Overlay
        const southWest = L.latLng(7.2079152, 124.5380102);
        const northEast = L.latLng(7.2090152, 124.5400102);
        this.campusBounds = L.latLngBounds(southWest, northEast);

        this.campusOverlay = L.imageOverlay('static/images/ilink_map.jpg', this.campusBounds, {
            opacity: 0.82,
            interactive: false
        }).addTo(this.leafletMap);
        this.isCampusPlanVisible = true;

        // 3. User Live Beacon Marker
        const userIconHtml = `
            <div class="gmap-user-beacon">
                <div class="gmap-user-core"></div>
                <div class="gmap-user-radar"></div>
            </div>`;
        const userMarkerIcon = L.divIcon({
            html: userIconHtml,
            className: 'gmap-user-divicon',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
        this.fullscreenUserMarker = L.marker([this.userLocation.lat, this.userLocation.lng], {
            icon: userMarkerIcon,
            zIndexOffset: 1000
        }).addTo(this.leafletMap).bindTooltip("Your Location (GPS)", { direction: 'top' });

        // 4. Render Destination Markers
        this.renderGmapMarkers('all');

        // 5. Draw Navigation Route if active
        this.renderGmapNavigationRoute();

        // 6. Setup Category Filter Chips & Search Box
        this.setupGmapSearchAndFilters();
    }

    switchGmapLayer(layerType) {
        if (!this.leafletMap || !this.gmapLayers[layerType]) return;
        if (this.currentGmapLayer === layerType) return;

        // Remove old layer
        if (this.gmapLayers[this.currentGmapLayer]) {
            this.leafletMap.removeLayer(this.gmapLayers[this.currentGmapLayer]);
        }

        // Add new layer
        this.gmapLayers[layerType].addTo(this.leafletMap);
        this.currentGmapLayer = layerType;

        // Update layer dock UI
        document.querySelectorAll('.gmap-layer-item').forEach(btn => {
            if (btn.id === `btn-layer-${layerType}`) {
                btn.classList.add('active');
            } else if (btn.id !== 'btn-layer-plan') {
                btn.classList.remove('active');
            }
        });

        this.log(`[Google Maps] Switched basemap to: ${layerType.toUpperCase()}`);
    }

    toggleCampusPlanOverlay() {
        if (!this.leafletMap || !this.campusOverlay) return;
        this.isCampusPlanVisible = !this.isCampusPlanVisible;

        const btnPlan = document.getElementById('btn-layer-plan');
        const planText = document.getElementById('gmap-plan-btn-text');
        const actionPlanText = document.getElementById('gmap-action-plan-text');

        if (this.isCampusPlanVisible) {
            this.campusOverlay.addTo(this.leafletMap);
            if (btnPlan) btnPlan.classList.add('active');
            if (planText) planText.textContent = 'Blueprint';
            if (actionPlanText) actionPlanText.textContent = 'Blueprint';
        } else {
            this.leafletMap.removeLayer(this.campusOverlay);
            if (btnPlan) btnPlan.classList.remove('active');
            if (planText) planText.textContent = 'Off';
            if (actionPlanText) actionPlanText.textContent = 'Plan Off';
        }
    }

    renderGmapMarkers(categoryFilter = 'all', searchQuery = '') {
        if (!this.leafletMap) return;

        // Clear existing markers group
        if (this.gmapMarkersGroup) {
            this.leafletMap.removeLayer(this.gmapMarkersGroup);
        }
        this.gmapMarkersGroup = L.layerGroup().addTo(this.leafletMap);

        const filterLower = (categoryFilter || 'all').toLowerCase();
        const searchLower = (searchQuery || '').trim().toLowerCase();

        this.campusData.destinations.forEach(d => {
            // Apply category filter
            let matchesCategory = true;
            if (filterLower !== 'all') {
                const cat = (d.category_id || '').toLowerCase();
                const name = (d.name || '').toLowerCase();

                if (filterLower === 'offices') {
                    matchesCategory = cat === 'offices' || name.includes('office') || name.includes('dean') || name.includes('registrar') || name.includes('cashier') || name.includes('accounting') || name.includes('guidance') || name.includes('extension');
                } else if (filterLower === 'buildings') {
                    matchesCategory = cat === 'buildings' || name.includes('building') || name.includes('bldg') || name.includes('wing') || name.includes('center') || name.includes('hall');
                } else if (filterLower === 'classrooms') {
                    matchesCategory = cat === 'classrooms' || name.includes('room') || name.includes('rm') || name.includes('lecture') || name.includes('class');
                } else if (filterLower === 'facilities') {
                    matchesCategory = cat === 'facilities' || name.includes('gym') || name.includes('clinic') || name.includes('library') || name.includes('canteen') || name.includes('court') || name.includes('lab');
                } else if (filterLower === 'landmarks') {
                    matchesCategory = name.includes('kidapawan') || name.includes('gate') || name.includes('entrance') || name.includes('plaza') || name.includes('terminal');
                }
            }

            // Apply search query filter
            let matchesSearch = true;
            if (searchLower) {
                const haystack = `${d.name} ${d.building || ''} ${d.code || ''} ${d.category_id || ''}`.toLowerCase();
                matchesSearch = haystack.includes(searchLower);
            }

            if (!matchesCategory || !matchesSearch) return;

            // Is this marker the currently selected destination?
            const isSelected = this.selectedDestination && this.selectedDestination.id === d.id;

            let iconHtml = '';
            let iconSize = [24, 24];
            let iconAnchor = [12, 12];

            if (isSelected) {
                // Google Maps Teardrop Red Marker Pin
                iconHtml = `
                    <div class="gmap-teardrop-pin">
                        <div class="gmap-pin-shape"><i class="fa-solid fa-location-dot"></i></div>
                        <div class="gmap-pin-shadow"></div>
                    </div>`;
                iconSize = [32, 42];
                iconAnchor = [16, 40];
            } else {
                // Clean campus pin
                iconHtml = `
                    <div style="background:#1a73e8; color:#fff; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:10px; border:2px solid #ffffff; box-shadow:0 2px 6px rgba(0,0,0,0.3); cursor:pointer;">
                        <i class="fa-solid fa-location-dot"></i>
                    </div>`;
                iconSize = [22, 22];
                iconAnchor = [11, 11];
            }

            const markerIcon = L.divIcon({
                html: iconHtml,
                className: 'gmap-marker-divicon',
                iconSize: iconSize,
                iconAnchor: iconAnchor
            });

            const m = L.marker([d.lat, d.lng], { icon: markerIcon }).addTo(this.gmapMarkersGroup);
            m.bindTooltip(`<b>${d.name}</b><br><small>${d.building || 'Campus'} • Floor ${d.floor || 1}</small>`, { direction: 'top' });

            m.on('click', () => {
                this.selectGmapDestination(d);
            });
        });
    }

    selectGmapDestination(d) {
        this.selectedDestination = d;
        this.calculateRouteTo(d);
        this.updateGmapRouteBanner();
        this.renderGmapMarkers(this.currentCategoryFilter || 'all');
        this.renderGmapNavigationRoute();

        // Voice announcement
        this.voice.speak(
            `Selected ${d.name}, ${this.distanceMeters} meters away. Tap Start AR to navigate.`,
            `Napili ang ${d.name}, ${this.distanceMeters} metro ang layo. Pindutin ang Start AR para sa 3D guide.`
        );
    }

    renderGmapNavigationRoute() {
        if (!this.leafletMap) return;

        // Clear existing polylines
        if (this.gmapRouteCasing) this.leafletMap.removeLayer(this.gmapRouteCasing);
        if (this.gmapRouteCore) this.leafletMap.removeLayer(this.gmapRouteCore);

        if (!this.activeRoute || !this.activeRoute.nodes || this.activeRoute.nodes.length === 0) {
            return;
        }

        const latlngs = this.activeRoute.nodes.map(n => [n.lat, n.lng]);

        // Dual-Casing Google Maps Route Lines
        // 1. Dark Blue Outer Glow Casing
        this.gmapRouteCasing = L.polyline(latlngs, {
            color: '#1558b0',
            weight: 9,
            opacity: 0.85,
            lineCap: 'round',
            lineJoin: 'round'
        }).addTo(this.leafletMap);

        // 2. Bright Cyan/Blue Core Line
        this.gmapRouteCore = L.polyline(latlngs, {
            color: '#38bdf8',
            weight: 5,
            opacity: 1.0,
            lineCap: 'round',
            lineJoin: 'round'
        }).addTo(this.leafletMap);

        // Fit route bounds with padding
        this.leafletMap.fitBounds(this.gmapRouteCasing.getBounds(), {
            paddingTopLeft: [60, 40],
            paddingBottomRight: [60, 60],
            maxZoom: 19
        });
    }

    updateGmapRouteBanner() {
        const banner = document.getElementById('gmap-route-banner');
        if (!banner) return;

        if (this.selectedDestination) {
            banner.style.display = 'block';
            document.getElementById('gmap-route-dest-name').textContent = this.selectedDestination.name;
            const floorText = this.selectedDestination.floor ? `Floor ${this.selectedDestination.floor}` : 'Ground';
            const bldgText = this.selectedDestination.building || 'Main Campus';
            document.getElementById('gmap-route-details').textContent = `${this.distanceMeters} meters • ${floorText} (${bldgText})`;
            
            const mins = Math.max(1, Math.round(this.distanceMeters / 60));
            document.getElementById('gmap-route-eta').textContent = `~${mins} min walk`;
        } else {
            banner.style.display = 'none';
        }
    }

    setupGmapSearchAndFilters() {
        // Category Chips
        const chips = document.querySelectorAll('.gmap-chip');
        chips.forEach(chip => {
            chip.addEventListener('click', (e) => {
                chips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                const filter = chip.dataset.filter || 'all';
                this.currentCategoryFilter = filter;
                const searchVal = document.getElementById('gmap-search-input')?.value || '';
                this.renderGmapMarkers(filter, searchVal);
            });
        });

        // Search Input
        const searchInput = document.getElementById('gmap-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value;
                this.renderGmapMarkers(this.currentCategoryFilter || 'all', query);
            });

            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const query = searchInput.value.trim().toLowerCase();
                    const match = this.campusData.destinations.find(d =>
                        d.name.toLowerCase().includes(query) ||
                        (d.building || '').toLowerCase().includes(query) ||
                        (d.code || '').toLowerCase().includes(query)
                    );
                    if (match) {
                        this.selectGmapDestination(match);
                        this.leafletMap.flyTo([match.lat, match.lng], 20, { duration: 1.0 });
                    }
                }
            });
        }
    }

    centerGmapOnUser() {
        if (!this.leafletMap) return;
        this.leafletMap.flyTo([this.userLocation.lat, this.userLocation.lng], 19.5, {
            duration: 1.2
        });
        this.log(`[Google Maps] Centered on GPS: ${this.userLocation.lat.toFixed(5)}, ${this.userLocation.lng.toFixed(5)}`);
    }

    resetGmapBearing() {
        if (!this.leafletMap) return;
        this.leafletMap.flyTo([7.2084652, 124.5390102], 18.5, {
            duration: 1.0
        });
    }

    zoomGmapIn() {
        if (this.leafletMap) this.leafletMap.zoomIn();
    }

    zoomGmapOut() {
        if (this.leafletMap) this.leafletMap.zoomOut();
    }

    toggleGmapCard() {
        const card = document.getElementById('gmap-place-card');
        if (!card) return;
        card.classList.toggle('collapsed');
        const icon = document.querySelector('#btn-collapse-gmap-card i');
        if (icon) {
            icon.classList.toggle('fa-chevron-down');
            icon.classList.toggle('fa-chevron-up');
        }
    }

    triggerGmapDirections() {
        if (!this.selectedDestination) {
            this.closeFullscreenMap();
            this.showScreen('screen-destinations-list');
        } else {
            this.renderGmapNavigationRoute();
            this.voice.speak(
                `Routing to ${this.selectedDestination.name}, ${this.distanceMeters} meters away.`,
                `Nakaturo ang ruta sa ${this.selectedDestination.name}, ${this.distanceMeters} metro ang layo.`
            );
        }
    }

    triggerGmapStartAR() {
        this.closeFullscreenMap();
        if (!this.selectedDestination) {
            const target = this.campusData.destinations.find(d => d.name.toLowerCase().includes('research')) || this.campusData.destinations[0];
            this.startStabilizingModal(target);
        } else {
            this.startStabilizingModal(this.selectedDestination);
        }
    }

    closeFullscreenMap() {
        document.getElementById('modal-fullscreen-map').classList.remove('active');
    }

    openDestinationInfo() {
        if (!this.selectedDestination) return;
        const d = this.selectedDestination;
        document.getElementById('info-modal-title').textContent = d.name;
        document.getElementById('info-modal-img').src = d.image;
        document.getElementById('info-modal-desc').textContent = d.description || 'University Campus Office.';
        document.getElementById('info-modal-hours').textContent = d.hours || 'Mon-Fri: 8:00 AM - 5:00 PM';
        document.getElementById('info-modal-contact').textContent = d.contact || 'Local 101';
        document.getElementById('modal-destination-info').classList.add('active');
    }

    closeDestinationInfo() {
        document.getElementById('modal-destination-info').classList.remove('active');
    }

    initMiniMap() {
        const pipContainer = document.getElementById('ar-pip-leaflet-map');
        if (!pipContainer || this.pipLeafletMap) return;

        try {
            this.pipLeafletMap = L.map('ar-pip-leaflet-map', {
                center: [this.userLocation.lat, this.userLocation.lng],
                zoom: 18,
                zoomControl: false,
                attributionControl: false,
                dragging: false,
                touchZoom: false,
                scrollWheelZoom: false,
                doubleClickZoom: false
            });

            // Google Maps Terrain tiles for corner PiP
            L.tileLayer('https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', {
                maxZoom: 20,
                subdomains: ['0', '1', '2', '3']
            }).addTo(this.pipLeafletMap);

            // Campus Blueprint overlay in PiP
            const southWest = L.latLng(7.2079152, 124.5380102);
            const northEast = L.latLng(7.2090152, 124.5400102);
            L.imageOverlay('static/images/ilink_map.jpg', L.latLngBounds(southWest, northEast), {
                opacity: 0.72
            }).addTo(this.pipLeafletMap);

            // Mini GPS user marker
            this.pipUserMarker = L.circleMarker([this.userLocation.lat, this.userLocation.lng], {
                radius: 5,
                color: '#ffffff',
                fillColor: '#ef4444',
                fillOpacity: 1,
                weight: 2
            }).addTo(this.pipLeafletMap);
        } catch (e) {
            console.warn('MiniMap init:', e);
        }
    }

    log(text) {
        const consoleEl = document.getElementById('navsu-live-log');
        if (consoleEl) {
            const line = document.createElement('div');
            line.textContent = text;
            consoleEl.prepend(line);
        }
    }
}

// Start on DOM Ready
window.addEventListener('DOMContentLoaded', () => {
    window.navsu = new NAvSUApp();
});
