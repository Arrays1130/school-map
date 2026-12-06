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

        // Turn-by-Turn Landmark Guidance (Feature #4)
        this.currentInstructionIndex = 0;
        this.lastAnnouncedStepIndex = -1;

        // QR Checkpoint Calibration (Feature #1)
        this.html5QrCode = null;
        this.isScanningQR = false;
        this.toastTimeout = null;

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
        this.setupQRScanner();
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
        // 0. Top Bar Diagnostics Toggle
        const btnToggleDiag = document.getElementById('btn-toggle-diagnostics');
        const diagDrawer = document.getElementById('navsu-log-console-drawer');
        if (btnToggleDiag && diagDrawer) {
            btnToggleDiag.addEventListener('click', (e) => {
                e.stopPropagation();
                const isShown = diagDrawer.style.display === 'block';
                diagDrawer.style.display = isShown ? 'none' : 'block';
                btnToggleDiag.classList.toggle('active', !isShown);
            });
        }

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

        // 2. Tutorial Steps & Quick Skip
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

        const btnTutPrev = document.getElementById('btn-tutorial-prev');
        if (btnTutPrev) {
            btnTutPrev.addEventListener('click', () => {
                if (this.currentTutorialStep > 1) {
                    this.currentTutorialStep--;
                    this.updateTutorialStep(this.currentTutorialStep);
                } else {
                    this.showScreen('screen-welcome');
                }
            });
        }

        const btnTutSkip = document.getElementById('btn-tutorial-skip');
        if (btnTutSkip) {
            btnTutSkip.addEventListener('click', () => {
                this.showScreen('screen-categories');
                this.log("[Log] Tutorial skipped -> Choose Destination");
            });
        }

        // Popular Quick-Tap Shortcuts (Categories Screen)
        document.querySelectorAll('.popular-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const query = chip.dataset.query;
                this.openCategory('all', `Popular: ${chip.textContent.trim()}`);
                const searchInput = document.getElementById('search-input-destinations');
                const btnClearDest = document.getElementById('btn-clear-search-dest');
                if (searchInput) {
                    searchInput.value = query;
                    if (btnClearDest) btnClearDest.style.display = 'flex';
                }
                this.filterDestinations(query);
            });
        });

        // Voice Guidance Controls (Feature #3)
        const btnVoiceToggle = document.getElementById('btn-ar-voice-toggle');
        if (btnVoiceToggle) {
            btnVoiceToggle.addEventListener('click', () => {
                const isEnabled = this.voice.toggle();
                btnVoiceToggle.innerHTML = isEnabled 
                    ? `<i class="fa-solid fa-volume-high"></i>`
                    : `<i class="fa-solid fa-volume-xmark"></i>`;
                btnVoiceToggle.style.color = isEnabled ? '#38bdf8' : '#94a3b8';
            });
        }

        const btnLangToggle = document.getElementById('btn-ar-lang-toggle');
        if (btnLangToggle) {
            btnLangToggle.addEventListener('click', () => {
                const newLang = this.voice.language === 'tl' ? 'en' : 'tl';
                this.voice.setLanguage(newLang);
                btnLangToggle.textContent = newLang.toUpperCase();
                this.updateLandmarkGuidanceHUD();
                this.populateCheckpointsList();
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

        // Search Inputs with Clear Buttons
        const searchCat = document.getElementById('search-input-categories');
        const btnClearCat = document.getElementById('btn-clear-search-cat');
        if (searchCat) {
            searchCat.addEventListener('input', (e) => {
                const val = e.target.value.trim();
                if (btnClearCat) btnClearCat.style.display = val.length > 0 ? 'flex' : 'none';
                if (val.length > 0) {
                    this.openCategory('all', 'Search Results');
                    this.filterDestinations(val);
                }
            });
        }
        if (btnClearCat && searchCat) {
            btnClearCat.addEventListener('click', () => {
                searchCat.value = '';
                btnClearCat.style.display = 'none';
            });
        }

        const searchDest = document.getElementById('search-input-destinations');
        const btnClearDest = document.getElementById('btn-clear-search-dest');
        if (searchDest) {
            searchDest.addEventListener('input', (e) => {
                const val = e.target.value.trim();
                if (btnClearDest) btnClearDest.style.display = val.length > 0 ? 'flex' : 'none';
                this.filterDestinations(val);
            });
        }
        if (btnClearDest && searchDest) {
            btnClearDest.addEventListener('click', () => {
                searchDest.value = '';
                btnClearDest.style.display = 'none';
                this.renderDestinationsGrid(this.selectedCategory, this.selectedFloorFilter);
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

        const btnInfoNav = document.getElementById('btn-info-start-nav');
        if (btnInfoNav) {
            btnInfoNav.addEventListener('click', () => {
                this.closeDestinationInfo();
                if (this.selectedDestination) {
                    this.startStabilizingModal(this.selectedDestination);
                }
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
        const btnPrev = document.getElementById('btn-tutorial-prev');
        const dots = document.querySelectorAll('.p-dot');

        dots.forEach((d, i) => d.classList.toggle('active', i === step - 1));
        if (btnPrev) btnPrev.style.display = step > 1 ? 'flex' : 'none';

        if (step === 1) {
            img.src = '/static/images/tutorial_step1.jpg';
            tag.textContent = 'STEP 1 OF 3 • GETTING STARTED';
            title.textContent = 'Point Your Phone at Pathways';
            desc.textContent = 'Hold your phone upright and point the camera forward. i-Link Navigator will overlay glowing AR arrows directly on pathways to guide you step-by-step.';
            btn.innerHTML = `<span>Next</span> <i class="fa-solid fa-chevron-right"></i>`;
        } else if (step === 2) {
            img.src = '/static/images/tutorial_step2.jpg';
            tag.textContent = 'STEP 2 OF 3 • CHOOSE ROOM';
            title.textContent = 'Pick Your Destination';
            desc.textContent = 'Browse by category or search for any classroom, office, or facility. Tap Navigate to begin AR route guidance instantly.';
            btn.innerHTML = `<span>Next</span> <i class="fa-solid fa-chevron-right"></i>`;
        } else if (step === 3) {
            img.src = '/static/images/tutorial_step3.jpg';
            tag.textContent = 'STEP 3 OF 3 • LIVE AR';
            title.textContent = 'Follow the Arrow, Arrive with Ease';
            desc.textContent = 'Walk toward the glowing blue AR arrow. i-Link Navigator guides you turn-by-turn until you reach your room — no guessing needed.';
            btn.innerHTML = `<span>Let's Go!</span> <i class="fa-solid fa-chevron-right"></i>`;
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
            grid.innerHTML = `
                <div class="dest-empty-state">
                    <i class="fa-solid fa-layer-group"></i>
                    <h4>No rooms on this floor</h4>
                    <p>There are no locations recorded for this category on Floor ${activeFloor}.</p>
                    <button class="btn-reset-search" id="btn-floor-reset-all">Show All Floors</button>
                </div>
            `;
            const resetBtn = document.getElementById('btn-floor-reset-all');
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    const allFloorBtn = document.querySelector('.floor-btn[data-floor="all"]');
                    if (allFloorBtn) allFloorBtn.click();
                });
            }
            return;
        }

        list.forEach(dest => {
            const card = document.createElement('div');
            card.className = 'dest-photo-card';
            const floorLabel = dest.floor ? (dest.floor === 1 ? '1st Flr' : (dest.floor === 2 ? '2nd Flr' : `${dest.floor}rd Flr`)) : '1st Flr';
            const bldName = dest.building || (dest.category ? dest.category.toUpperCase() : 'Campus');
            card.innerHTML = `
                <div class="dest-card-thumb-wrap">
                    <img src="${dest.image}" alt="${dest.name}" onerror="this.src='/static/images/ilink/bld_e.jpg'">
                    <span class="card-floor-tag"><i class="fa-solid fa-layer-group"></i> ${floorLabel}</span>
                    <span class="dest-card-bld-badge">${bldName}</span>
                </div>
                <div class="dest-card-footer">
                    <div class="dest-card-name" title="${dest.name}">${dest.name}</div>
                    <div class="dest-card-btn-row">
                        <button class="btn-card-nav" title="Navigate with AR"><i class="fa-solid fa-diamond-turn-right"></i> Navigate</button>
                        <button class="btn-card-info" title="Room Details"><i class="fa-solid fa-circle-info"></i></button>
                    </div>
                </div>
            `;
            const navBtn = card.querySelector('.btn-card-nav');
            if (navBtn) {
                navBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.startStabilizingModal(dest);
                });
            }
            const infoBtn = card.querySelector('.btn-card-info');
            if (infoBtn) {
                infoBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.openDestinationInfo(dest);
                });
            }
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
            grid.innerHTML = `
                <div class="dest-empty-state">
                    <i class="fa-solid fa-magnifying-glass-location"></i>
                    <h4>No locations found</h4>
                    <p>We couldn't find any rooms matching "<strong>${query}</strong>".</p>
                    <button class="btn-reset-search" id="btn-empty-reset-search">View All Locations</button>
                </div>
            `;
            const resetBtn = document.getElementById('btn-empty-reset-search');
            if (resetBtn) {
                resetBtn.addEventListener('click', () => {
                    const searchInput = document.getElementById('search-input-destinations');
                    if (searchInput) searchInput.value = '';
                    const btnClear = document.getElementById('btn-clear-search-dest');
                    if (btnClear) btnClear.style.display = 'none';
                    this.renderDestinationsGrid('all', 'all');
                });
            }
            return;
        }
        filtered.forEach(dest => {
            const card = document.createElement('div');
            card.className = 'dest-photo-card';
            const floorLabel = dest.floor ? (dest.floor === 1 ? '1st Flr' : (dest.floor === 2 ? '2nd Flr' : `${dest.floor}rd Flr`)) : '1st Flr';
            const bldName = dest.building || (dest.category ? dest.category.toUpperCase() : 'Campus');
            card.innerHTML = `
                <div class="dest-card-thumb-wrap">
                    <img src="${dest.image}" alt="${dest.name}" onerror="this.src='/static/images/ilink/bld_e.jpg'">
                    <span class="card-floor-tag"><i class="fa-solid fa-layer-group"></i> ${floorLabel}</span>
                    <span class="dest-card-bld-badge">${bldName}</span>
                </div>
                <div class="dest-card-footer">
                    <div class="dest-card-name" title="${dest.name}">${dest.name}</div>
                    <div class="dest-card-btn-row">
                        <button class="btn-card-nav" title="Navigate with AR"><i class="fa-solid fa-diamond-turn-right"></i> Navigate</button>
                        <button class="btn-card-info" title="Room Details"><i class="fa-solid fa-circle-info"></i></button>
                    </div>
                </div>
            `;
            const navBtn = card.querySelector('.btn-card-nav');
            if (navBtn) {
                navBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.startStabilizingModal(dest);
                });
            }
            const infoBtn = card.querySelector('.btn-card-info');
            if (infoBtn) {
                infoBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.openDestinationInfo(dest);
                });
            }
            card.addEventListener('click', () => {
                this.startStabilizingModal(dest);
            });
            grid.appendChild(card);
        });
    }

    /* ----------------------------------------------------
       STABILIZING AR (Fast & Friendly)
       ---------------------------------------------------- */
    startStabilizingModal(dest) {
        this.selectedDestination = dest;
        const modal = document.getElementById('modal-stabilizing');
        const timerText = document.getElementById('stabilizing-timer-text');
        modal.classList.add('active');

        this.log(`[Log] Destination '${dest.name}' selected. Initializing AR guide...`);

        let sec = 1;
        timerText.innerHTML = `<span>Stabilizing AR... ${sec}/3s</span><br><button id="btn-skip-stabilizing" style="margin-top:10px; background:rgba(37,99,235,0.85); color:#fff; border:1px solid #38bdf8; border-radius:18px; padding:5px 14px; font-size:11px; font-weight:700; cursor:pointer;">Start Now <i class="fa-solid fa-bolt"></i></button>`;

        const proceed = () => {
            if (this.stabilizeTimer) {
                clearInterval(this.stabilizeTimer);
                this.stabilizeTimer = null;
            }
            modal.classList.remove('active');
            this.startARNavigation(dest);
        };

        const skipBtn = document.getElementById('btn-skip-stabilizing');
        if (skipBtn) skipBtn.onclick = (e) => { e.stopPropagation(); proceed(); };

        if (this.stabilizeTimer) clearInterval(this.stabilizeTimer);
        this.stabilizeTimer = setInterval(() => {
            sec++;
            if (sec >= 3) {
                proceed();
            } else {
                timerText.innerHTML = `<span>Stabilizing AR... ${sec}/3s</span><br><button id="btn-skip-stabilizing" style="margin-top:10px; background:rgba(37,99,235,0.85); color:#fff; border:1px solid #38bdf8; border-radius:18px; padding:5px 14px; font-size:11px; font-weight:700; cursor:pointer;">Start Now <i class="fa-solid fa-bolt"></i></button>`;
                const newSkipBtn = document.getElementById('btn-skip-stabilizing');
                if (newSkipBtn) newSkipBtn.onclick = (e) => { e.stopPropagation(); proceed(); };
            }
        }, 600); // 1.8s total smooth wait, or instant with "Start Now"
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

        // Initialize Landmark-based Turn Guidance (Feature #4)
        this.currentInstructionIndex = 0;
        this.lastAnnouncedStepIndex = -1;
        this.updateLandmarkGuidanceHUD();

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

        // Update Landmark-based Turn Guidance Card (Feature #4)
        this.updateLandmarkGuidanceHUD();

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
       FEATURE #4: LANDMARK TURN GUIDANCE HUD
       ---------------------------------------------------- */
    updateLandmarkGuidanceHUD() {
        const landmarkCard = document.getElementById('ar-landmark-turn-card');
        const stairsBanner = document.getElementById('ar-floor-stairs-banner');
        if (!landmarkCard) return;

        if (!this.selectedDestination || !this.activeRoute || !this.activeRoute.instructions || this.activeRoute.instructions.length === 0) {
            landmarkCard.style.display = 'none';
            return;
        }

        // Adjust vertical position if stairs banner is active
        if (stairsBanner && stairsBanner.style.display !== 'none') {
            landmarkCard.classList.add('with-stairs-banner');
        } else {
            landmarkCard.classList.remove('with-stairs-banner');
        }

        const instructions = this.activeRoute.instructions;
        if (this.currentInstructionIndex >= instructions.length) {
            this.currentInstructionIndex = instructions.length - 1;
        }

        const currentInstr = instructions[this.currentInstructionIndex];
        if (currentInstr && currentInstr.targetNode) {
            // Distance from user to next waypoint
            const distToNext = CampusGraph.haversineDistance(
                this.userLocation.lat, this.userLocation.lng,
                currentInstr.targetNode.lat, currentInstr.targetNode.lng
            );

            // If user approaches within 8 meters of waypoint, advance instruction step
            if (distToNext <= 8 && this.currentInstructionIndex < instructions.length - 1) {
                this.currentInstructionIndex++;
                const nextInstr = instructions[this.currentInstructionIndex];
                if (this.currentInstructionIndex !== this.lastAnnouncedStepIndex) {
                    this.lastAnnouncedStepIndex = this.currentInstructionIndex;
                    this.voice.speak(nextInstr.text, nextInstr.text_tl);
                }
            }
        }

        const activeInstr = instructions[this.currentInstructionIndex] || instructions[0];
        const isTl = this.voice.language === 'tl';

        const distLabelEl = document.getElementById('ar-landmark-step-dist');
        const textEl = document.getElementById('ar-landmark-instruction');
        const iconEl = document.getElementById('ar-landmark-icon');

        if (distLabelEl && textEl && iconEl) {
            let distText = '';
            if (activeInstr.targetNode) {
                const d = Math.round(CampusGraph.haversineDistance(
                    this.userLocation.lat, this.userLocation.lng,
                    activeInstr.targetNode.lat, activeInstr.targetNode.lng
                ));
                distText = isTl ? `SUSUNOD NA HAKBANG • ${d}M SA HARAP` : `NEXT TURN • ${d}M AHEAD`;
            } else {
                distText = isTl ? `DESTINASYON` : `DESTINATION`;
            }

            distLabelEl.textContent = distText;
            textEl.textContent = isTl ? (activeInstr.text_tl || activeInstr.text) : activeInstr.text;
            iconEl.innerHTML = `<i class="fa-solid ${activeInstr.icon}"></i>`;
            landmarkCard.style.display = 'flex';
        }
    }

    /* ----------------------------------------------------
       FEATURE #1: QR CHECKPOINT CALIBRATION & SYNC
       ---------------------------------------------------- */
    setupQRScanner() {
        const btnArQR = document.getElementById('btn-ar-qr-sync');
        if (btnArQR) {
            btnArQR.addEventListener('click', () => this.openQRScanner());
        }
        const btnOpenQR = document.getElementById('btn-open-qr-sync');
        if (btnOpenQR) {
            btnOpenQR.addEventListener('click', () => this.openQRScanner());
        }
        const btnCloseQR = document.getElementById('btn-close-qr-scanner');
        if (btnCloseQR) {
            btnCloseQR.addEventListener('click', () => this.closeQRScanner());
        }
    }

    populateCheckpointsList() {
        const container = document.getElementById('qr-checkpoints-chips');
        if (!container || !this.campusData || !this.campusData.nodes) return;
        container.innerHTML = '';

        // Get nodes that have landmarks or qr_code
        const checkpointNodes = this.campusData.nodes.filter(n => n.qr_code || n.landmark);
        checkpointNodes.forEach(node => {
            const btn = document.createElement('button');
            btn.className = 'qr-chip-btn';
            const lm = this.voice.language === 'tl' ? (node.landmark_tl || node.landmark || node.name) : (node.landmark || node.name);
            btn.innerHTML = `
                <span><i class="fa-solid fa-location-dot" style="color:#38bdf8;"></i> ${lm}</span>
                <span class="qr-chip-code">${node.qr_code || node.id}</span>
            `;
            btn.addEventListener('click', () => {
                this.calibrateAtNode(node);
            });
            container.appendChild(btn);
        });
    }

    openQRScanner() {
        const modal = document.getElementById('modal-qr-scanner');
        if (!modal) return;
        modal.classList.add('active');
        this.populateCheckpointsList();

        if (window.Html5Qrcode && !this.html5QrCode) {
            try {
                this.html5QrCode = new Html5Qrcode('qr-reader-viewport');
            } catch (e) {
                console.warn('Html5Qrcode init error:', e);
            }
        }

        if (this.html5QrCode && !this.isScanningQR) {
            this.isScanningQR = true;
            this.html5QrCode.start(
                { facingMode: 'environment' },
                { fps: 10, qrbox: { width: 170, height: 170 } },
                (decodedText) => {
                    this.handleScannedQRCode(decodedText);
                },
                (error) => {}
            ).catch(err => {
                console.warn('Camera scan not started or permission denied:', err);
                this.isScanningQR = false;
            });
        }
    }

    async closeQRScanner() {
        const modal = document.getElementById('modal-qr-scanner');
        if (modal) modal.classList.remove('active');

        if (this.html5QrCode && this.isScanningQR) {
            try {
                await this.html5QrCode.stop();
            } catch (e) {}
            this.isScanningQR = false;
        }
    }

    handleScannedQRCode(scannedCode) {
        if (!scannedCode) return;
        const node = this.graph.findNodeByQRCode(scannedCode);
        if (node) {
            this.calibrateAtNode(node);
        } else {
            this.showToast(`Checkpoint unrecognized: ${scannedCode}`);
        }
    }

    calibrateAtNode(node) {
        this.userLocation = { lat: node.lat, lng: node.lng };
        if (node.initial_heading !== undefined && node.initial_heading !== null) {
            this.userHeading = node.initial_heading;
        }
        this.closeQRScanner();

        const lmName = this.voice.language === 'tl' ? (node.landmark_tl || node.landmark || node.name) : (node.landmark || node.name);
        this.showToast(`📍 Checkpoint Synced: ${lmName}`);
        this.log(`[Checkpoint] Position calibrated to ${lmName} (${node.qr_code || node.id})`);

        // If currently navigating, recalculate Dijkstra route from this checkpoint!
        if (this.selectedDestination) {
            const targetNodeId = this.selectedDestination.node_id || ('n_' + this.selectedDestination.id);
            this.activeRoute = this.graph.findShortestPath(node.id, targetNodeId);
            this.currentInstructionIndex = 0;
            this.lastAnnouncedStepIndex = -1;

            if (this.activeRoute) {
                this.distanceMeters = this.activeRoute.totalDistance;
                document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
            }
            this.updateLandmarkGuidanceHUD();
            this.updateAR3D();

            this.voice.speak(
                `Location calibrated at ${lmName}. Continuing navigation to ${this.selectedDestination.name}.`,
                `Na-recalibrate ang lokasyon sa ${lmName}. Ipinagpapatuloy ang gabay papuntang ${this.selectedDestination.name}.`
            );
        } else {
            this.voice.speak(
                `Location calibrated at ${lmName}.`,
                `Na-recalibrate ang lokasyon sa ${lmName}.`
            );
        }
        this.onUserMoved();
    }

    showToast(message) {
        const toast = document.getElementById('navsu-toast');
        const msgEl = document.getElementById('navsu-toast-msg');
        if (!toast || !msgEl) return;
        msgEl.textContent = message;
        toast.classList.add('active');
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            toast.classList.remove('active');
        }, 3200);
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
                    this.distanceMeters = Math.max(5, this.distanceMeters - 12);
                    document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;

                    // Advance simulated position along route nodes
                    if (this.activeRoute && this.activeRoute.nodes && this.activeRoute.nodes.length > 1) {
                        const targetIdx = Math.min(this.activeRoute.nodes.length - 1, this.currentInstructionIndex + 1);
                        const targetStepNode = this.activeRoute.nodes[targetIdx];
                        if (targetStepNode) {
                            this.userLocation.lat += (targetStepNode.lat - this.userLocation.lat) * 0.35;
                            this.userLocation.lng += (targetStepNode.lng - this.userLocation.lng) * 0.35;
                        }
                    }

                    this.onUserMoved();
                    this.log(`[Log] User walking: distance remaining ${this.distanceMeters}m`);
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
            btn.style.background = "#2563eb";
            if (this.autoWalkTimer) clearInterval(this.autoWalkTimer);
        }
    }

    stepForward() {
        if (!this.selectedDestination) return;
        if (this.activeRoute && this.activeRoute.nodes && this.activeRoute.nodes.length > 1) {
            const targetIdx = Math.min(this.activeRoute.nodes.length - 1, this.currentInstructionIndex + 1);
            const targetStepNode = this.activeRoute.nodes[targetIdx];
            if (targetStepNode) {
                this.userLocation.lat += (targetStepNode.lat - this.userLocation.lat) * 0.45;
                this.userLocation.lng += (targetStepNode.lng - this.userLocation.lng) * 0.45;
            }
        }
        if (this.distanceMeters > 5) {
            this.distanceMeters = Math.max(5, this.distanceMeters - 10);
            document.getElementById('ar-hud-distance-label').textContent = `${this.distanceMeters} m`;
            this.onUserMoved();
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

    calculateRouteTo(dest) {
        if (!dest) return null;
        this.selectedDestination = dest;

        let startNode = null;
        if (this.graph && this.graph.nodes && this.graph.nodes.length > 0) {
            const nearest = this.graph.findNearestNode(this.userLocation.lat, this.userLocation.lng);
            if (nearest && nearest.node) {
                startNode = nearest.node;
            }
        }

        const targetNodeId = dest.node_id || ('n_' + dest.id);
        const startId = startNode ? startNode.id : 'n_gate';

        if (this.graph) {
            this.activeRoute = this.graph.findShortestPath(startId, targetNodeId);
        }

        if (this.activeRoute && this.activeRoute.nodes && this.activeRoute.nodes.length > 0) {
            this.distanceMeters = this.activeRoute.totalDistance;
        } else {
            this.distanceMeters = Math.round(CampusGraph.haversineDistance(
                this.userLocation.lat, this.userLocation.lng,
                dest.lat, dest.lng
            ));
        }

        this.currentInstructionIndex = 0;
        this.lastAnnouncedStepIndex = -1;
        return this.activeRoute;
    }

    selectGmapDestination(d) {
        this.selectedDestination = d;
        this.calculateRouteTo(d);
        this.updateGmapRouteBanner();
        this.renderGmapMarkers(this.currentCategoryFilter || 'all');
        this.renderGmapNavigationRoute();
        this.renderGmapTurnByTurnDirections();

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
            color: '#1d4ed8',
            weight: 9,
            opacity: 0.9,
            lineCap: 'round',
            lineJoin: 'round'
        }).addTo(this.leafletMap);

        // 2. Bright Walking Blue Core Line (Google Maps blue)
        this.gmapRouteCore = L.polyline(latlngs, {
            color: '#38bdf8',
            weight: 5,
            opacity: 1.0,
            lineCap: 'round',
            lineJoin: 'round'
        }).addTo(this.leafletMap);

        // Fit route bounds with padding
        try {
            this.leafletMap.fitBounds(this.gmapRouteCasing.getBounds(), {
                paddingTopLeft: [40, 40],
                paddingBottomRight: [40, 60],
                maxZoom: 19.5
            });
        } catch (e) {
            console.warn('Could not fit route bounds:', e);
        }
    }

    toggleGmapStepsList() {
        const listEl = document.getElementById('gmap-turn-directions-list');
        const btnLabel = document.getElementById('gmap-steps-btn-label');
        if (!listEl) return;
        const isHidden = listEl.style.display === 'none';
        listEl.style.display = isHidden ? 'block' : 'none';
        if (btnLabel) {
            const count = (this.activeRoute && this.activeRoute.instructions) ? this.activeRoute.instructions.length : 0;
            btnLabel.textContent = isHidden ? `Hide Steps (${count})` : `Steps (${count})`;
        }
    }

    renderGmapTurnByTurnDirections() {
        const container = document.getElementById('gmap-turn-directions-list');
        const btnLabel = document.getElementById('gmap-steps-btn-label');
        if (!container) return;

        if (!this.activeRoute || !this.activeRoute.instructions || this.activeRoute.instructions.length === 0) {
            container.innerHTML = '<div style="padding:10px;font-size:12px;color:#64748b;">Direct walking route to destination.</div>';
            if (btnLabel) btnLabel.textContent = 'Steps (0)';
            return;
        }

        const instructions = this.activeRoute.instructions;
        if (btnLabel) btnLabel.textContent = `Hide Steps (${instructions.length})`;
        container.style.display = 'block';

        let html = '';
        instructions.forEach((inst, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === instructions.length - 1;
            const iconClass = isLast ? 'fa-flag-checkered' : (inst.icon || 'fa-person-walking');
            const iconBg = isLast ? '#ef4444' : (isFirst ? '#2563eb' : '#0284c7');

            html += `
                <div class="gmap-turn-step-item">
                    <div class="turn-step-badge" style="background:${iconBg};">
                        <i class="fa-solid ${iconClass}"></i>
                    </div>
                    <div class="turn-step-content">
                        <div class="turn-step-text">${inst.text}</div>
                        <div class="turn-step-meta">
                            <span class="turn-step-dist"><i class="fa-solid fa-ruler-horizontal"></i> ${inst.distance}m</span>
                            ${inst.landmark ? `<span class="turn-step-landmark"><i class="fa-solid fa-location-pin"></i> ${inst.landmark}</span>` : ''}
                        </div>
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;
    }

    updateGmapRouteBanner() {
        const banner = document.getElementById('gmap-route-banner');
        if (!banner) return;

        if (this.selectedDestination) {
            banner.style.display = 'block';
            const nameEl = document.getElementById('gmap-route-dest-name');
            if (nameEl) nameEl.textContent = this.selectedDestination.name;
            const floorText = this.selectedDestination.floor ? (this.selectedDestination.floor === 1 ? '1st Floor' : `Floor ${this.selectedDestination.floor}`) : 'Ground Floor';
            const bldgText = this.selectedDestination.building || 'Main Campus';
            const detailsEl = document.getElementById('gmap-route-details');
            if (detailsEl) detailsEl.textContent = `${this.distanceMeters} meters • ${floorText} (${bldgText})`;
            
            const mins = Math.max(1, Math.round(this.distanceMeters / 60));
            const etaEl = document.getElementById('gmap-route-eta');
            if (etaEl) etaEl.textContent = `~${mins} min walk`;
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
            const target = (this.campusData.destinations && this.campusData.destinations.length > 0)
                ? this.campusData.destinations[0]
                : null;
            if (target) {
                this.selectGmapDestination(target);
            }
        } else {
            this.calculateRouteTo(this.selectedDestination);
            this.renderGmapNavigationRoute();
            this.renderGmapTurnByTurnDirections();
            this.updateGmapRouteBanner();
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

    openDestinationInfo(dest = null) {
        if (dest) this.selectedDestination = dest;
        if (!this.selectedDestination) return;
        const d = this.selectedDestination;
        document.getElementById('info-modal-title').textContent = d.name;
        document.getElementById('info-modal-img').src = d.image;
        document.getElementById('info-modal-desc').textContent = d.description || 'i-Link College Campus Facility.';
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
