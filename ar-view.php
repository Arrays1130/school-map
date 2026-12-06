<?php
require_once __DIR__ . '/config/db.php';
$campus = CampusDatabase::getCampusData();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <title>AR Camera Navigation | Campus Navigator</title>
    
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <link rel="stylesheet" href="assets/css/style.css">
    
    <style>
        body, html {
            background: #000;
            overflow: hidden;
            width: 100vw;
            height: 100vh;
        }
        #ar-fullscreen-container {
            position: relative;
            width: 100vw;
            height: 100vh;
        }
        /* Top Navigation Bar */
        .ar-top-nav-bar {
            position: absolute;
            top: 16px;
            left: 16px;
            right: 16px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            z-index: 40;
            pointer-events: auto;
        }
        .btn-ar-back {
            background: rgba(15, 23, 42, 0.75);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
            color: #fff;
            padding: 8px 16px;
            border-radius: 20px;
            text-decoration: none;
            font-size: 13px;
            font-weight: 700;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        /* Mini Map Picture-in-Picture */
        #ar-mini-map {
            position: absolute;
            bottom: 24px;
            right: 20px;
            width: 110px;
            height: 110px;
            border-radius: 50%;
            border: 3px solid #06b6d4;
            box-shadow: 0 0 20px rgba(6, 182, 212, 0.6);
            overflow: hidden;
            z-index: 30;
            pointer-events: auto;
        }
        /* Large Turn Guidance Banner */
        .ar-large-guidance-card {
            position: absolute;
            bottom: 24px;
            left: 20px;
            right: 140px;
            background: rgba(15, 23, 42, 0.85);
            backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            border-radius: 18px;
            padding: 14px 18px;
            color: #fff;
            display: flex;
            align-items: center;
            gap: 14px;
            z-index: 30;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        }
        .ar-turn-icon-huge {
            width: 50px;
            height: 50px;
            background: linear-gradient(135deg, #06b6d4, #2563eb);
            border-radius: 14px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 24px;
            color: #fff;
            flex-shrink: 0;
        }
        .ar-instruction-title {
            font-size: 15px;
            font-weight: 800;
            color: #fff;
        }
        .ar-instruction-dist {
            font-size: 13px;
            font-weight: 600;
            color: #38bdf8;
        }
    </style>
</head>
<body>

    <div id="ar-fullscreen-container">
        <!-- Main Camera Feed -->
        <video id="ar-video-feed" playsinline autoplay muted></video>

        <!-- Top Header with Back button and Status -->
        <div class="ar-top-nav-bar">
            <a href="index.php" class="btn-ar-back">
                <i class="fa-solid fa-arrow-left"></i> Map View
            </a>
            
            <button class="action-circle-btn" id="btn-ar-speech" style="background: rgba(15, 23, 42, 0.75); color:#fff;">
                <i class="fa-solid fa-volume-high"></i>
            </button>
        </div>

        <!-- AR Dynamic Overlay -->
        <div id="ar-overlay">
            <!-- Top Compass Ribbon -->
            <div class="ar-compass-hud">
                <div class="ar-compass-center-line"></div>
                <div id="ar-compass-target-indicator"><i class="fa-solid fa-diamond"></i></div>
                <div class="ar-compass-tape" id="ar-compass-tape">
                    <span class="compass-tick compass-cardinal">N</span>
                    <span class="compass-tick">030°</span>
                    <span class="compass-tick">060°</span>
                    <span class="compass-tick compass-cardinal">E</span>
                    <span class="compass-tick">120°</span>
                    <span class="compass-tick">150°</span>
                    <span class="compass-tick compass-cardinal">S</span>
                    <span class="compass-tick">210°</span>
                    <span class="compass-tick">240°</span>
                    <span class="compass-tick compass-cardinal">W</span>
                    <span class="compass-tick">300°</span>
                    <span class="compass-tick">330°</span>
                    <span class="compass-tick compass-cardinal">N</span>
                </div>
                <div id="ar-compass-heading-deg">0°</div>
            </div>

            <!-- Off-screen turn warning -->
            <div id="ar-offscreen-turn-alert"></div>

            <!-- 3D Directional AR Guidance Arrows -->
            <div id="ar-3d-arrow-container">
                <div class="ar-arrow-chevron c-1"></div>
                <div class="ar-arrow-chevron c-2"></div>
                <div class="ar-arrow-chevron c-3"></div>
                <div class="ar-arrow-chevron c-4"></div>
            </div>

            <!-- Floating 3D Destination Beacon Pin -->
            <div id="ar-floating-beacon">
                <div class="beacon-bubble">
                    <i class="fa-solid fa-location-dot text-primary"></i>
                    <span class="beacon-name">Destination</span>
                    <span class="beacon-dist">0m</span>
                </div>
                <div class="beacon-stem"></div>
                <div class="beacon-ripple"></div>
            </div>
        </div>

        <!-- Bottom Guidance Card -->
        <div class="ar-large-guidance-card">
            <div class="ar-turn-icon-huge">
                <i id="ar-hud-turn-icon" class="fa-solid fa-arrow-up"></i>
            </div>
            <div>
                <div class="ar-instruction-dist" id="ar-hud-distance-text">Calculating route...</div>
                <div class="ar-instruction-title" id="ar-hud-step-instruction">Follow the 3D arrows</div>
            </div>
        </div>

        <!-- Circular Mini Map (PiP) -->
        <div id="ar-mini-map"></div>
    </div>

    <!-- Scripts -->
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script src="assets/js/dijkstra.js"></script>
    <script src="assets/js/ar.js"></script>
    <script src="assets/js/speech.js"></script>

    <script>
        document.addEventListener('DOMContentLoaded', async () => {
            const resp = await fetch('api/campus.php');
            const data = await resp.json();
            
            const graph = new CampusGraph(data.nodes, data.edges);
            const voice = new CampusVoiceGuidance();

            // Default Route: Gate 1 to Library for immediate AR demo
            const route = graph.findShortestPath('n_gate1', 'n_lib');

            const arEngine = new CampusAREngine({
                videoElement: document.getElementById('ar-video-feed'),
                overlayElement: document.getElementById('ar-overlay'),
                compassStrip: document.getElementById('ar-compass-tape'),
                initialLocation: { 
                    lat: <?php echo json_encode($campus['campus_info']['center']['lat'] ?? 7.2084652); ?>, 
                    lng: <?php echo json_encode($campus['campus_info']['center']['lng'] ?? 124.5390102); ?> 
                },
                onStepAdvance: (idx, node) => {
                    const step = route.instructions[idx];
                    if (step) {
                        document.getElementById('ar-hud-step-instruction').textContent = step.text;
                        document.getElementById('ar-hud-turn-icon').className = `fa-solid ${step.icon}`;
                        voice.speak(step.text);
                    }
                },
                onArrival: (node) => {
                    voice.speak(`You have reached ${node.name}!`);
                    alert(`🎉 Arrived at ${node.name}!`);
                }
            });

            await arEngine.start();
            await arEngine.requestOrientationPermission();
            arEngine.setRoute(route, 0);

            // Mini Map Setup
            const miniMap = L.map('ar-mini-map', {
                center: [14.59850, 120.98380],
                zoom: 17,
                zoomControl: false,
                attributionControl: false
            });
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(miniMap);
            
            const latlngs = route.nodes.map(n => [n.lat, n.lng]);
            L.polyline(latlngs, { color: '#06b6d4', weight: 4 }).addTo(miniMap);

            const userMarker = L.circleMarker([14.59850, 120.98380], {
                radius: 6,
                color: '#2563eb',
                fillColor: '#60a5fa',
                fillOpacity: 1
            }).addTo(miniMap);

            // Watch user position
            if ('geolocation' in navigator) {
                navigator.geolocation.watchPosition(pos => {
                    const lat = pos.coords.latitude;
                    const lng = pos.coords.longitude;
                    arEngine.updateUserLocation(lat, lng);
                    userMarker.setLatLng([lat, lng]);
                    miniMap.panTo([lat, lng]);
                });
            }

            // Voice button toggle
            document.getElementById('btn-ar-speech').addEventListener('click', () => {
                const en = voice.toggle();
                document.getElementById('btn-ar-speech').innerHTML = en 
                    ? `<i class="fa-solid fa-volume-high"></i>`
                    : `<i class="fa-solid fa-volume-xmark"></i>`;
            });

            // Initial voice prompt
            if (route && route.instructions.length > 0) {
                voice.speak(route.instructions[0].text);
            }
        });
    </script>
</body>
</html>
