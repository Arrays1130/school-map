<?php
require_once __DIR__ . '/config/db.php';
$campus = CampusDatabase::getCampusData();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <title>i-Link College AR Navigation System</title>
    
    <!-- Three.js for 3D WebGL Red Extruded Chevrons & 3D Arrival Pin -->
    <script src="static/vendor/three/three.min.js"></script>
    <script>window.THREE || document.write('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"><\/script>')</script>
    
    <!-- Leaflet 1.9.4 for Interactive Map View -->
    <link rel="stylesheet" href="static/vendor/leaflet/leaflet.css" />
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <script src="static/vendor/leaflet/leaflet.js"></script>
    <script>window.L || document.write('<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script>')</script>

    <!-- FontAwesome 6 -->
    <link rel="stylesheet" href="static/vendor/fontawesome/css/all.min.css" />
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />

    <!-- Exact Stylesheet matching TikTok Video -->
    <link rel="stylesheet" href="assets/css/style.css">
</head>
<body>

    <div id="navsu-app-container">

        <!-- Top Right Terminal Debug Log Console (seen in TikTok video) -->
        <div class="navsu-top-log-console">
            <div><span class="log-status-dot"></span><span id="log-status-text">VPS/GPS: Active</span></div>
            <div id="navsu-live-log">
                <div>[Log] Campus map PNG loaded</div>
                <div>[Log] Graph loaded: 54 nodes, 87 edges</div>
                <div>[Log] Office mapping: 42 locations</div>
            </div>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 1: SPLASH / WELCOME SCREEN                   -->
        <!-- ==================================================== -->
        <div id="screen-welcome" class="navsu-screen bg-forest-screen active">
            <!-- Center Glowing Radar -->
            <div class="welcome-center-radar">
                <div class="welcome-radar-ring"></div>
                <div class="welcome-radar-arrow"></div>
                <div class="welcome-radar-dot"></div>
            </div>

            <!-- Brand Logo & Title -->
            <div class="welcome-brand-group">
                <div style="margin-bottom: 8px;">
                    <img src="assets/images/ilink/logo.jpg" alt="i-Link College Logo" style="width: 70px; height: 70px; border-radius: 50%; border: 2px solid #22c55e; box-shadow: 0 0 15px rgba(34,197,94,0.5);">
                </div>
                <h1 class="navsu-main-logo" style="font-size: 32px; letter-spacing: 1px;">i-LINK <span class="navsu-logo-v">COLLEGE</span></h1>
                <p class="navsu-main-subtitle" style="font-size: 13px;">AR - Based Navigation System</p>
                <p style="font-size: 11px; color: #94a3b8; margin-top: 2px;">i-Link College of Science & Technology, Inc.</p>
            </div>

            <!-- Important Notes Card -->
            <div class="navsu-notes-card">
                <h3 class="navsu-notes-title">Important Notes:</h3>
                <ul class="navsu-notes-list">
                    <li>Make sure you are outside before navigating</li>
                    <li>Walk around for faster tracking</li>
                    <li>Make sure to have a stable internet connection</li>
                    <li>Make sure your GPS is turned on</li>
                </ul>
            </div>

            <!-- Explore Now Button -->
            <button class="btn-navsu-explore" id="btn-welcome-explore">
                Explore Now!
            </button>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 2: 3-STEP ONBOARDING TUTORIAL                 -->
        <!-- ==================================================== -->
        <div id="screen-tutorial" class="navsu-screen bg-forest-screen">
            <!-- Phone Graphic Card -->
            <div class="tutorial-illustration-card">
                <img id="tutorial-img" src="assets/images/tutorial_step1.jpg" alt="Step Illustration">
            </div>

            <!-- Step Tag -->
            <div class="tutorial-tag-pill" id="tutorial-tag">STEP 1 OF 3</div>

            <!-- Title & Description -->
            <div class="tutorial-text-block">
                <h2 class="tutorial-title" id="tutorial-title">Point Your Phone at the Pathways</h2>
                <p class="tutorial-desc" id="tutorial-desc">
                    Hold your phone upright and point the camera forward. NAvSU will overlay AR arrows directly on your view to guide you.
                </p>
            </div>

            <!-- Pagination Dots -->
            <div class="tutorial-pagination-dots">
                <div class="p-dot active"></div>
                <div class="p-dot"></div>
                <div class="p-dot"></div>
            </div>

            <!-- Next Button -->
            <button class="btn-tutorial-next" id="btn-tutorial-next">
                Next <i class="fa-solid fa-chevron-right"></i>
            </button>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 3: CHOOSE DESTINATION (CATEGORIES)            -->
        <!-- ==================================================== -->
        <div id="screen-categories" class="navsu-screen bg-dark-funnel">
            <!-- Header -->
            <div class="navsu-screen-header">
                <div class="header-compass-icon">
                    <i class="fa-solid fa-location-arrow"></i>
                </div>
                <div class="header-titles">
                    <h2 class="header-main-title">Choose Destination</h2>
                    <div class="header-sub-count" id="cat-total-count">42 locations available</div>
                </div>
            </div>

            <!-- Search Bar -->
            <div class="navsu-search-pill">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input type="text" id="search-input-categories" placeholder="Search landmarks..." autocomplete="off">
            </div>

            <!-- White Card with Categories -->
            <div class="navsu-content-card">
                <h3 class="content-section-title">All Destinations</h3>

                <!-- All (Full width green card) -->
                <button class="cat-all-wide-btn" id="btn-cat-all">
                    <i class="fa-solid fa-building"></i>
                    <span>All</span>
                </button>

                <!-- 2x2 Grid -->
                <div class="categories-2x2-grid">
                    <button class="cat-grid-card" id="btn-cat-offices">
                        <i class="fa-solid fa-chair" style="color: #22c55e;"></i>
                        <span>Offices</span>
                    </button>
                    <button class="cat-grid-card" id="btn-cat-buildings">
                        <i class="fa-solid fa-school" style="color: #38bdf8;"></i>
                        <span>Buildings</span>
                    </button>
                    <button class="cat-grid-card" id="btn-cat-facilities">
                        <i class="fa-solid fa-store" style="color: #f97316;"></i>
                        <span>Facilities</span>
                    </button>
                    <button class="cat-grid-card" id="btn-cat-departments">
                        <i class="fa-solid fa-graduation-cap" style="color: #c084fc;"></i>
                        <span>Departments</span>
                    </button>
                </div>
            </div>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 4: DESTINATIONS LIST (OFFICES / CARDS GRID)   -->
        <!-- ==================================================== -->
        <div id="screen-destinations-list" class="navsu-screen bg-dark-funnel">
            <!-- Header with Back Button -->
            <div class="navsu-screen-header">
                <button class="btn-header-back" id="btn-back-to-categories">Back</button>
                <div class="header-titles">
                    <h2 class="header-main-title" id="dest-list-title">Offices</h2>
                    <div class="header-sub-count" id="dest-total-count">42 locations available</div>
                </div>
            </div>

            <!-- Search Bar -->
            <div class="navsu-search-pill">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input type="text" id="search-input-destinations" placeholder="Search landmarks..." autocomplete="off">
            </div>

            <!-- White Card with 2-Column Photo Grid -->
            <div class="navsu-content-card">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                    <h3 class="content-section-title" style="margin-bottom:0;">All Destinations</h3>
                </div>

                <!-- Floor Level Filter Tabs (Feature #2) -->
                <div class="floor-selector-bar" id="floor-selector-bar">
                    <button class="floor-btn active" data-floor="all">All Floors</button>
                    <button class="floor-btn" data-floor="1">1st Floor</button>
                    <button class="floor-btn" data-floor="2">2nd Floor</button>
                    <button class="floor-btn" data-floor="3">3rd Floor</button>
                </div>

                <div class="destinations-photo-grid" id="destinations-photo-grid"></div>
            </div>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 5: STABILIZING AR MODAL (LOCALIZATION)        -->
        <!-- ==================================================== -->
        <div id="modal-stabilizing">
            <div class="stabilizing-dialog-card">
                <div class="stabilizing-diamond-icon">
                    <div class="stabilizing-diamond-inner"></div>
                </div>
                <div class="stabilizing-timer-text" id="stabilizing-timer-text">Stabilizing AR... 1/10s</div>
                <div class="stabilizing-gps-acc">GPS accuracy: 1.3m</div>
                <button class="btn-stabilizing-back" id="btn-cancel-stabilizing">Back</button>
            </div>
        </div>

        <!-- ==================================================== -->
        <!-- SCREEN 6: REAL-TIME AR CAMERA NAVIGATION (THE VIDEO!)-->
        <!-- ==================================================== -->
        <div id="screen-ar-camera" class="navsu-screen">
            <!-- Camera Viewfinder Video -->
            <video id="camera-video-feed" playsinline autoplay muted></video>
            <!-- Simulated Corridor Fallback for Desktop Testing -->
            <div id="simulated-walkway" class="simulated-walkway-bg"></div>

            <!-- Top Left Voice & Language Quick Controls (Feature #3) -->
            <div class="ar-top-left-controls">
                <button class="ar-control-circle" id="btn-ar-voice-toggle" title="Mute/Unmute Voice Guidance">
                    <i class="fa-solid fa-volume-high"></i>
                </button>
                <button class="ar-control-pill" id="btn-ar-lang-toggle" title="Switch Language (Tagalog / English)">
                    TL
                </button>
            </div>

            <!-- 4 Green Framing Corner Brackets -->
            <div class="hud-corner-bracket corner-top-left"></div>
            <div class="hud-corner-bracket corner-top-right"></div>
            <div class="hud-corner-bracket corner-bottom-left"></div>
            <div class="hud-corner-bracket corner-bottom-right"></div>

            <!-- Top Center Glass Pill Destination Badge -->
            <div class="ar-dest-pill-badge">
                <div class="ar-pill-dest-title" id="ar-hud-dest-title">Research Extension</div>
                <div class="ar-pill-dist-label" id="ar-hud-distance-label">95 m</div>
            </div>

            <!-- Floor Level & Stairs Guidance Banner (Feature #2) -->
            <div id="ar-floor-stairs-banner" style="display:none;" class="ar-floor-guidance-card">
                <div class="stairs-icon-box"><i class="fa-solid fa-stairs"></i></div>
                <div>
                    <div id="ar-floor-target-label" style="font-size:12px; font-weight:800; color:#38bdf8;">FLOOR 3 (USE STAIRS)</div>
                    <div id="ar-stairs-instruction" style="font-size:11px; color:#e2e8f0;">Head to JPDD Stairs, then go up</div>
                </div>
            </div>

            <!-- Top Right Mini-Map (Square PiP) -->
            <div class="ar-minimap-pip-card" id="ar-minimap-card" title="Click to view full map">
                <img src="assets/images/campus_minimap.jpg" alt="Campus Mini Map">
                <div class="ar-minimap-user-dot"></div>
            </div>

            <!-- Three.js 3D WebGL Canvas for 3D Red Chevrons & 3D Arrival Pin -->
            <div id="ar-webgl-canvas"></div>

            <!-- Bottom Navigation Action Bar -->
            <div class="navsu-bottom-actions-bar">
                <button class="btn-navsu-bar btn-navsu-exit" id="btn-navsu-exit">
                    <i class="fa-solid fa-angles-left"></i> Exit
                </button>
                <button class="btn-navsu-bar btn-navsu-map" id="btn-navsu-map">
                    <i class="fa-solid fa-map"></i> Map
                </button>
                <button class="btn-navsu-bar btn-navsu-info" id="btn-navsu-info">
                    <i class="fa-solid fa-circle-info"></i> Information
                </button>
            </div>

            <!-- Floating Simulator Drawer (For Laptop Testing / Demo) -->
            <div id="floating-simulator-panel">
                <div class="sim-ctrl-row">
                    <span>🎮 Simulator (Testing):</span>
                    <button class="btn-sim-action" id="btn-sim-autowalk">Auto-Walk Route</button>
                    <button class="btn-sim-action" id="btn-sim-step">Step Forward</button>
                </div>
                <div class="sim-ctrl-row">
                    <span>Compass Heading: <strong id="sim-heading-val">0°</strong></span>
                    <input type="range" id="sim-heading-slider" min="0" max="359" value="0" style="width:140px; accent-color:#22c55e;">
                </div>
            </div>

            <!-- Simulator Quick Toggle Icon -->
            <button id="btn-toggle-sim-float" style="position: absolute; bottom: 74px; right: 14px; background: rgba(0,0,0,0.7); border:1px solid #22c55e; color:#4ade80; border-radius:50%; width:36px; height:36px; z-index:36; cursor:pointer;" title="Toggle Simulator">
                <i class="fa-solid fa-gamepad"></i>
            </button>
        </div>

        <!-- ==================================================== -->
        <!-- MODAL: FULLSCREEN CAMPUS MAP                         -->
        <!-- ==================================================== -->
        <div id="modal-fullscreen-map" class="navsu-sheet-modal">
            <div class="sheet-modal-body">
                <div style="padding: 12px 16px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0;">
                    <h4 style="font-weight:800; font-size:16px;"><i class="fa-solid fa-map-location-dot text-primary"></i> Campus Walkway Map</h4>
                    <button class="sheet-close-btn" onclick="window.navsu.closeFullscreenMap()"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div id="modal-map-view"></div>
            </div>
        </div>

        <!-- ==================================================== -->
        <!-- MODAL: DESTINATION INFORMATION                       -->
        <!-- ==================================================== -->
        <div id="modal-destination-info" class="navsu-sheet-modal">
            <div class="sheet-modal-body">
                <button class="sheet-close-btn" onclick="window.navsu.closeDestinationInfo()"><i class="fa-solid fa-xmark"></i></button>
                <div style="text-align:center; margin-bottom:16px;">
                    <img id="info-modal-img" src="" style="width:100%; height:160px; object-fit:cover; border-radius:12px; margin-bottom:12px;">
                    <h3 id="info-modal-title" style="font-weight:800; font-size:20px; color:#0f172a;"></h3>
                </div>
                <p id="info-modal-desc" style="font-size:13px; color:#475569; line-height:1.5; margin-bottom:16px;"></p>
                <div style="background:#f8fafc; padding:12px; border-radius:10px; font-size:13px; color:#334155;">
                    <div style="margin-bottom:6px;"><i class="fa-regular fa-clock" style="color:#22c55e; width:20px;"></i> <span id="info-modal-hours"></span></div>
                    <div><i class="fa-solid fa-phone" style="color:#22c55e; width:20px;"></i> <span id="info-modal-contact"></span></div>
                </div>
            </div>
        </div>

    </div>

    <!-- Application Modules -->
    <script src="assets/js/speech.js"></script>
    <script src="assets/js/dijkstra.js"></script>
    <script src="assets/js/ar_render.js"></script>
    <script src="assets/js/app.js"></script>
</body>
</html>
