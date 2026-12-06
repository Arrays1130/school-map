<?php
require_once __DIR__ . '/config/db.php';
requireCampusAdmin();
$campus = CampusDatabase::getCampusData();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Campus Admin & Pathway Graph Editor | Campus AR Navigation</title>
    
    <!-- Leaflet CSS -->
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    
    <!-- FontAwesome 6 -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
    
    <!-- Bootstrap 5 -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">

    <style>
        body {
            background-color: #f1f5f9;
            color: #1e293b;
        }
        .navbar-brand {
            font-weight: 800;
            color: #2563eb !important;
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .stat-card {
            background: #fff;
            border-radius: 12px;
            padding: 20px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.04);
            border-left: 4px solid #2563eb;
        }
        .stat-val {
            font-size: 26px;
            font-weight: 800;
            color: #0f172a;
        }
        .stat-label {
            font-size: 13px;
            color: #64748b;
            font-weight: 600;
        }
        #editor-map {
            width: 100%;
            height: 520px;
            border-radius: 12px;
            box-shadow: 0 4px 14px rgba(0,0,0,0.06);
            border: 1px solid #cbd5e1;
        }
        .table-card {
            background: #fff;
            border-radius: 12px;
            padding: 20px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.04);
        }
        .mode-btn.active {
            background-color: #2563eb;
            color: #fff;
        }
    </style>
</head>
<body>

    <!-- Admin Navigation Bar -->
    <nav class="navbar navbar-expand-lg navbar-light bg-white border-bottom py-3">
        <div class="container-fluid px-4">
            <a class="navbar-brand" href="index.php">
                <img src="assets/images/ilink/logo.jpg" alt="Logo" style="width:30px; height:30px; border-radius:50%; margin-right:8px;">
                i-Link College AR Map Admin
            </a>
            <div class="d-flex align-items-center gap-3">
                <span class="badge bg-primary-subtle text-primary border border-primary-subtle">
                    Storage: <?= htmlspecialchars($campus['storage_mode'] ?? 'JSON File') ?>
                </span>
                <a href="index.php" class="btn btn-outline-primary btn-sm">
                    <i class="fa-solid fa-arrow-left"></i> Back to Live Map
                </a>
                <a href="ar-view.php" class="btn btn-info btn-sm text-white">
                    <i class="fa-solid fa-camera"></i> Test AR View
                </a>
            </div>
        </div>
    </nav>

    <div class="container-fluid px-4 py-4">
        <!-- Stats Row -->
        <div class="row g-3 mb-4">
            <div class="col-md-3">
                <div class="stat-card" style="border-left-color: #2563eb;">
                    <div class="stat-val"><?= count($campus['buildings'] ?? []) ?></div>
                    <div class="stat-label"><i class="fa-solid fa-building"></i> Total Buildings</div>
                </div>
            </div>
            <div class="col-md-3">
                <div class="stat-card" style="border-left-color: #059669;">
                    <div class="stat-val"><?= count($campus['nodes'] ?? []) ?></div>
                    <div class="stat-label"><i class="fa-solid fa-location-dot"></i> Graph Waypoint Nodes</div>
                </div>
            </div>
            <div class="col-md-3">
                <div class="stat-card" style="border-left-color: #d97706;">
                    <div class="stat-val"><?= count($campus['edges'] ?? []) ?></div>
                    <div class="stat-label"><i class="fa-solid fa-route"></i> Walkway Dijkstra Segments</div>
                </div>
            </div>
            <div class="col-md-3">
                <div class="stat-card" style="border-left-color: #7c3aed;">
                    <?php
                    $totalRooms = 0;
                    foreach ($campus['buildings'] as $b) {
                        if (!empty($b['floors'])) {
                            foreach ($b['floors'] as $f) {
                                $totalRooms += count($f['rooms'] ?? []);
                            }
                        }
                    }
                    ?>
                    <div class="stat-val"><?= $totalRooms ?></div>
                    <div class="stat-label"><i class="fa-solid fa-door-open"></i> Indexed Rooms & Offices</div>
                </div>
            </div>
        </div>

        <!-- Interactive Map & Graph Editor -->
        <div class="row g-4 mb-4">
            <div class="col-lg-8">
                <div class="table-card">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <h5 class="fw-bold mb-0"><i class="fa-solid fa-map-location-dot text-primary"></i> Interactive Campus Walkway Editor</h5>
                        <div class="btn-group btn-group-sm">
                            <button class="btn btn-outline-secondary mode-btn active" id="btn-mode-view">View Mode</button>
                            <button class="btn btn-outline-secondary mode-btn" id="btn-mode-add-node">Add Intersection Node</button>
                            <button class="btn btn-outline-secondary mode-btn" id="btn-mode-connect">Connect 2 Nodes (Edge)</button>
                        </div>
                    </div>
                    <div id="editor-map"></div>
                    <div class="mt-2 text-muted small">
                        <i class="fa-solid fa-circle-info"></i> Instructions:
                        <span id="editor-instructions">Click on markers to inspect. Switch to 'Add Intersection Node' to place new walkway nodes on the campus map.</span>
                    </div>
                </div>
            </div>

            <!-- Quick Add Building Form -->
            <div class="col-lg-4">
                <div class="table-card">
                    <h5 class="fw-bold mb-3"><i class="fa-solid fa-plus text-primary"></i> Add / Edit Building</h5>
                    <form id="building-form">
                        <input type="hidden" id="form-bld-id" value="">
                        <div class="mb-2">
                            <label class="form-label small fw-bold">Building Name</label>
                            <input type="text" id="form-bld-name" class="form-control form-control-sm" placeholder="e.g. Science Complex" required>
                        </div>
                        <div class="row g-2 mb-2">
                            <div class="col-6">
                                <label class="form-label small fw-bold">Code / Acronym</label>
                                <input type="text" id="form-bld-code" class="form-control form-control-sm" placeholder="e.g. SC-1" required>
                            </div>
                            <div class="col-6">
                                <label class="form-label small fw-bold">Category</label>
                                <select id="form-bld-category" class="form-select form-select-sm">
                                    <option value="academic">Academic</option>
                                    <option value="admin">Administration</option>
                                    <option value="food">Food & Dining</option>
                                    <option value="library">Library</option>
                                    <option value="sports">Sports</option>
                                    <option value="health">Health / Clinic</option>
                                    <option value="gate">Gates / Exit</option>
                                    <option value="amenity">Services</option>
                                </select>
                            </div>
                        </div>
                        <div class="row g-2 mb-2">
                            <div class="col-6">
                                <label class="form-label small fw-bold">Latitude</label>
                                <input type="number" step="0.0000001" id="form-bld-lat" class="form-control form-control-sm" placeholder="7.2084..." required>
                            </div>
                            <div class="col-6">
                                <label class="form-label small fw-bold">Longitude</label>
                                <input type="number" step="0.0000001" id="form-bld-lng" class="form-control form-control-sm" placeholder="120.984..." required>
                            </div>
                        </div>
                        <div class="mb-2">
                            <label class="form-label small fw-bold">Operating Hours</label>
                            <input type="text" id="form-bld-hours" class="form-control form-control-sm" placeholder="Mon-Fri: 8AM - 5PM">
                        </div>
                        <div class="mb-2">
                            <label class="form-label small fw-bold">Contact Details</label>
                            <input type="text" id="form-bld-contact" class="form-control form-control-sm" placeholder="local 101, dept@school.edu">
                        </div>
                        <div class="mb-2">
                            <label class="form-label small fw-bold">Description</label>
                            <textarea id="form-bld-desc" class="form-control form-control-sm" rows="2" placeholder="Brief info about this building..."></textarea>
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-bold">Photo URL</label>
                            <input type="url" id="form-bld-img" class="form-control form-control-sm" placeholder="https://images.unsplash.com/..." value="https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800">
                        </div>
                        <div class="d-flex gap-2">
                            <button type="submit" class="btn btn-primary btn-sm flex-fill fw-bold">
                                <i class="fa-solid fa-floppy-disk"></i> Save Building
                            </button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-reset-form">
                                Clear
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>

        <!-- Buildings Management Table -->
        <div class="table-card">
            <h5 class="fw-bold mb-3"><i class="fa-solid fa-list-check text-primary"></i> Registered Campus Buildings & Facilities</h5>
            <div class="table-responsive">
                <table class="table table-hover align-middle">
                    <thead class="table-light">
                        <tr>
                            <th>Code</th>
                            <th>Building Name</th>
                            <th>Category</th>
                            <th>GPS Coordinates</th>
                            <th>Operating Hours</th>
                            <th>Floors / Rooms</th>
                            <th class="text-end">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($campus['buildings'] as $b): ?>
                        <tr>
                            <td><span class="badge bg-secondary"><?= htmlspecialchars($b['code']) ?></span></td>
                            <td class="fw-bold"><?= htmlspecialchars($b['name']) ?></td>
                            <td><span class="badge bg-light text-dark border"><?= htmlspecialchars(ucfirst($b['category'])) ?></span></td>
                            <td><code><?= number_format($b['lat'], 5) ?>, <?= number_format($b['lng'], 5) ?></code></td>
                            <td><small><?= htmlspecialchars($b['hours']) ?></small></td>
                            <td>
                                <span class="badge bg-primary-subtle text-primary">
                                    <?= count($b['floors'] ?? []) ?> Floor(s)
                                </span>
                            </td>
                            <td class="text-end">
                                <button class="btn btn-sm btn-outline-primary" onclick='editBuilding(<?= json_encode($b) ?>)'>
                                    <i class="fa-solid fa-pen-to-square"></i>
                                </button>
                                <button class="btn btn-sm btn-outline-danger" onclick='deleteBuilding("<?= $b['id'] ?>")'>
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            </td>
                        </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        </div>
    </div>

    <!-- Leaflet JS -->
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

    <script>
        const campusData = <?= json_encode($campus) ?>;
        let map;
        let currentMode = 'view';
        let edgeConnectFirstNode = null;

        document.addEventListener('DOMContentLoaded', () => {
            const center = campusData.campus_info.center;
            map = L.map('editor-map').setView([center.lat, center.lng], 18);

            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

            // Render Edges
            const nodeMap = new Map();
            campusData.nodes.forEach(n => nodeMap.set(n.id, n));

            campusData.edges.forEach(edge => {
                const u = nodeMap.get(edge.from);
                const v = nodeMap.get(edge.to);
                if (u && v) {
                    L.polyline([[u.lat, u.lng], [v.lat, v.lng]], {
                        color: '#6366f1',
                        weight: 3,
                        opacity: 0.7
                    }).addTo(map);
                }
            });

            // Render Nodes
            campusData.nodes.forEach(node => {
                const isBld = node.type === 'building';
                const circle = L.circleMarker([node.lat, node.lng], {
                    radius: isBld ? 7 : 5,
                    color: isBld ? '#2563eb' : '#64748b',
                    fillColor: isBld ? '#60a5fa' : '#ffffff',
                    fillOpacity: 1,
                    weight: 2
                }).addTo(map).bindTooltip(node.name);

                circle.on('click', () => {
                    if (currentMode === 'connect') {
                        handleConnectNodeClick(node);
                    }
                });
            });

            // Map click for placing nodes or setting building coords
            map.on('click', (e) => {
                if (currentMode === 'add-node') {
                    const name = prompt("Enter a name for this pathway intersection node:", "Pathway Crossroad");
                    if (name) {
                        fetch('api/nodes.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', 'X-Campus-Edit': '1' },
                            body: JSON.stringify({
                                action: 'add_node',
                                name: name,
                                lat: e.latlng.lat,
                                lng: e.latlng.lng,
                                type: 'intersection'
                            })
                        }).then(r => r.json()).then(res => {
                            if (res.success) {
                                alert("Node added! Reloading map...");
                                location.reload();
                            }
                        });
                    }
                } else {
                    // Update form coordinates
                    document.getElementById('form-bld-lat').value = e.latlng.lat.toFixed(7);
                    document.getElementById('form-bld-lng').value = e.latlng.lng.toFixed(7);
                }
            });

            // Mode Buttons
            const btnView = document.getElementById('btn-mode-view');
            const btnAddNode = document.getElementById('btn-mode-add-node');
            const btnConnect = document.getElementById('btn-mode-connect');

            btnView.addEventListener('click', () => setMode('view'));
            btnAddNode.addEventListener('click', () => setMode('add-node'));
            btnConnect.addEventListener('click', () => setMode('connect'));

            // Building Form Submit
            document.getElementById('building-form').addEventListener('submit', (e) => {
                e.preventDefault();
                const payload = {
                    id: document.getElementById('form-bld-id').value,
                    name: document.getElementById('form-bld-name').value,
                    code: document.getElementById('form-bld-code').value,
                    category: document.getElementById('form-bld-category').value,
                    lat: parseFloat(document.getElementById('form-bld-lat').value),
                    lng: parseFloat(document.getElementById('form-bld-lng').value),
                    hours: document.getElementById('form-bld-hours').value,
                    contact: document.getElementById('form-bld-contact').value,
                    description: document.getElementById('form-bld-desc').value,
                    image: document.getElementById('form-bld-img').value
                };

                fetch('api/buildings.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Campus-Edit': '1' },
                    body: JSON.stringify(payload)
                }).then(r => r.json()).then(res => {
                    if (res.success) {
                        alert(res.message);
                        location.reload();
                    } else {
                        alert("Error: " + res.message);
                    }
                });
            });

            document.getElementById('btn-reset-form').addEventListener('click', () => {
                document.getElementById('building-form').reset();
                document.getElementById('form-bld-id').value = '';
            });
        });

        function setMode(mode) {
            currentMode = mode;
            edgeConnectFirstNode = null;
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));

            const inst = document.getElementById('editor-instructions');
            if (mode === 'view') {
                document.getElementById('btn-mode-view').classList.add('active');
                inst.textContent = "Click on the map to autofill the Latitude and Longitude fields in the form.";
            } else if (mode === 'add-node') {
                document.getElementById('btn-mode-add-node').classList.add('active');
                inst.textContent = "Click anywhere on the map to add a new walkway intersection node.";
            } else if (mode === 'connect') {
                document.getElementById('btn-mode-connect').classList.add('active');
                inst.textContent = "Click on the FIRST node, then click on the SECOND node to connect them with a Dijkstra walkway edge.";
            }
        }

        function handleConnectNodeClick(node) {
            if (!edgeConnectFirstNode) {
                edgeConnectFirstNode = node;
                alert(`Selected node: ${node.name}. Now click on the 2nd node to connect!`);
            } else {
                if (edgeConnectFirstNode.id === node.id) {
                    alert("Cannot connect a node to itself.");
                    return;
                }
                fetch('api/nodes.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Campus-Edit': '1' },
                    body: JSON.stringify({
                        action: 'add_edge',
                        from: edgeConnectFirstNode.id,
                        to: node.id
                    })
                }).then(r => r.json()).then(res => {
                    alert(`Connected ${edgeConnectFirstNode.name} to ${node.name}!`);
                    location.reload();
                });
            }
        }

        function editBuilding(bld) {
            document.getElementById('form-bld-id').value = bld.id;
            document.getElementById('form-bld-name').value = bld.name;
            document.getElementById('form-bld-code').value = bld.code;
            document.getElementById('form-bld-category').value = bld.category;
            document.getElementById('form-bld-lat').value = bld.lat;
            document.getElementById('form-bld-lng').value = bld.lng;
            document.getElementById('form-bld-hours').value = bld.hours;
            document.getElementById('form-bld-contact').value = bld.contact;
            document.getElementById('form-bld-desc').value = bld.description;
            document.getElementById('form-bld-img').value = bld.image;
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        function deleteBuilding(id) {
            if (confirm("Are you sure you want to delete this building?")) {
                fetch(`api/buildings.php?id=${id}`, { method: 'DELETE', headers: { 'X-Campus-Edit': '1' } })
                    .then(r => r.json())
                    .then(res => {
                        alert(res.message);
                        location.reload();
                    });
            }
        }
    </script>
</body>
</html>
