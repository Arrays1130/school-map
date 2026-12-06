/**
 * Campus Interactive 2D Map Controller
 * Powered by Leaflet.js with custom campus vector overlays, building pins, Dijkstra route polyline, and GPS tracking
 */

class CampusMapController {
    constructor(elementId, campusData, onBuildingSelect, onLocationPick) {
        this.elementId = elementId;
        this.data = campusData;
        this.onBuildingSelect = onBuildingSelect;
        this.onLocationPick = onLocationPick;
        
        this.map = null;
        this.buildingMarkers = new Map();
        this.routePolyline = null;
        this.routeNodesLayer = null;
        this.userMarker = null;
        this.userAccuracyCircle = null;
        this.userHeadingCone = null;
        this.networkGraphLayer = null;
        this.showNetwork = false;
        
        this.init();
    }

    init() {
        const center = this.data.campus_info.center;
        const zoom = this.data.campus_info.default_zoom || 18;

        // Initialize Leaflet map
        this.map = L.map(this.elementId, {
            center: [center.lat, center.lng],
            zoom: zoom,
            maxZoom: 20,
            minZoom: 15,
            zoomControl: false
        });

        // Add Zoom Control to bottom-right
        L.control.zoom({ position: 'bottomright' }).addTo(this.map);

        // Standard OpenStreetMap Tile Layer
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors | Campus AR Nav',
            maxZoom: 20
        }).addTo(this.map);

        // Draw Campus Boundary & Grounds styling
        this.drawCampusGrounds();

        // Render Building Markers
        this.renderBuildings();

        // Render Pathway Network (initially hidden or subtle)
        this.renderPathwayNetwork();

        // Map Click Listener (e.g. to set custom start location)
        this.map.on('click', (e) => {
            if (this.onLocationPick) {
                this.onLocationPick(e.latlng.lat, e.latlng.lng);
            }
        });
    }

    /**
     * Draw decorative campus layout polygons (walkways, plaza, gardens)
     */
    drawCampusGrounds() {
        // Campus outer boundary (i-Link College grounds)
        const campusBoundary = [
            [7.2079, 124.5380],
            [7.2090, 124.5380],
            [7.2090, 124.5400],
            [7.2079, 124.5400]
        ];

        L.polygon(campusBoundary, {
            color: '#10b981',
            weight: 2,
            opacity: 0.7,
            fillColor: '#ecfdf5',
            fillOpacity: 0.25,
            dashArray: '4, 4'
        }).addTo(this.map);

        // Central Plaza quadrangle
        const plaza = [
            [14.5993, 120.9839],
            [14.5998, 120.9839],
            [14.5998, 120.9843],
            [14.5993, 120.9843]
        ];

        L.polygon(plaza, {
            color: '#cbd5e1',
            fillColor: '#f8fafc',
            fillOpacity: 0.5,
            weight: 1
        }).addTo(this.map).bindTooltip("Grand University Plaza", { permanent: false, direction: 'center' });
    }

    /**
     * Render all interactive building markers
     */
    renderBuildings() {
        const catMap = new Map();
        if (this.data.categories) {
            this.data.categories.forEach(c => catMap.set(c.id, c));
        }

        this.data.buildings.forEach(bld => {
            const cat = catMap.get(bld.category) || { color: '#3b82f6', icon: 'fa-building' };

            // Custom HTML Marker Pin
            const iconHtml = `
                <div class="campus-marker-pin" style="background-color: ${cat.color};">
                    <i class="fa-solid ${cat.icon}"></i>
                </div>
                <div class="campus-marker-label">${bld.name}</div>
            `;

            const customIcon = L.divIcon({
                className: 'campus-custom-marker-wrapper',
                html: iconHtml,
                iconSize: [40, 40],
                iconAnchor: [20, 20],
                popupAnchor: [0, -25]
            });

            const marker = L.marker([bld.lat, bld.lng], { icon: customIcon }).addTo(this.map);

            // Click event opens details drawer
            marker.on('click', () => {
                if (this.onBuildingSelect) {
                    this.onBuildingSelect(bld);
                }
            });

            this.buildingMarkers.set(bld.id, marker);
        });
    }

    /**
     * Render all pathways (edges) in the graph
     */
    renderPathwayNetwork() {
        if (this.networkGraphLayer) {
            this.map.removeLayer(this.networkGraphLayer);
        }

        this.networkGraphLayer = L.layerGroup();
        const nodeMap = new Map();
        this.data.nodes.forEach(n => nodeMap.set(n.id, n));

        this.data.edges.forEach(edge => {
            const u = nodeMap.get(edge.from);
            const v = nodeMap.get(edge.to);
            if (u && v) {
                const line = L.polyline([[u.lat, u.lng], [v.lat, v.lng]], {
                    color: '#94a3b8',
                    weight: 3,
                    opacity: 0.6,
                    dashArray: '3, 6'
                });
                this.networkGraphLayer.addLayer(line);
            }
        });

        // Add intersection node dots
        this.data.nodes.forEach(node => {
            if (node.type === 'intersection') {
                const dot = L.circleMarker([node.lat, node.lng], {
                    radius: 3,
                    color: '#64748b',
                    fillColor: '#ffffff',
                    fillOpacity: 1,
                    weight: 2
                });
                this.networkGraphLayer.addLayer(dot);
            }
        });

        if (this.showNetwork) {
            this.networkGraphLayer.addTo(this.map);
        }
    }

    toggleNetworkGraph(show) {
        this.showNetwork = show;
        if (show) {
            this.networkGraphLayer.addTo(this.map);
        } else {
            this.map.removeLayer(this.networkGraphLayer);
        }
    }

    /**
     * Draw Dijkstra shortest path route on the map
     */
    drawRoute(route) {
        this.clearRoute();

        if (!route || !route.nodes || route.nodes.length < 2) return;

        const latlngs = route.nodes.map(n => [n.lat, n.lng]);

        // Glowing outer casing
        const casing = L.polyline(latlngs, {
            color: '#1d4ed8',
            weight: 8,
            opacity: 0.4,
            lineCap: 'round',
            lineJoin: 'round'
        });

        // Main colored route line
        const mainLine = L.polyline(latlngs, {
            color: '#3b82f6',
            weight: 5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
            dashArray: '1, 10'
        });

        this.routePolyline = L.layerGroup([casing, mainLine]).addTo(this.map);

        // Add route markers (start & destination pins)
        this.routeNodesLayer = L.layerGroup();

        // Start Node Dot
        const startNode = route.nodes[0];
        const startMarker = L.circleMarker([startNode.lat, startNode.lng], {
            radius: 7,
            color: '#16a34a',
            fillColor: '#ffffff',
            fillOpacity: 1,
            weight: 3
        }).bindTooltip(`Start: ${startNode.name}`);
        this.routeNodesLayer.addLayer(startMarker);

        // Destination Flag Pin
        const endNode = route.nodes[route.nodes.length - 1];
        const endIconHtml = `
            <div class="campus-destination-flag">
                <i class="fa-solid fa-flag-checkered"></i>
            </div>
        `;
        const endIcon = L.divIcon({
            className: 'campus-flag-marker',
            html: endIconHtml,
            iconSize: [32, 32],
            iconAnchor: [16, 32]
        });
        const endMarker = L.marker([endNode.lat, endNode.lng], { icon: endIcon })
            .bindTooltip(`Destination: ${endNode.name}`, { permanent: true, direction: 'top', offset: [0, -25] });
        this.routeNodesLayer.addLayer(endMarker);

        this.routeNodesLayer.addTo(this.map);

        // Fit map bounds to encompass the entire route
        this.map.fitBounds(casing.getBounds(), { padding: [50, 50], maxZoom: 19 });
    }

    clearRoute() {
        if (this.routePolyline) {
            this.map.removeLayer(this.routePolyline);
            this.routePolyline = null;
        }
        if (this.routeNodesLayer) {
            this.map.removeLayer(this.routeNodesLayer);
            this.routeNodesLayer = null;
        }
    }

    /**
     * Update user's GPS marker with accuracy circle & directional cone
     */
    updateUserPosition(lat, lng, accuracy = 10, heading = 0) {
        if (!this.userMarker) {
            const userIconHtml = `
                <div class="user-gps-pulse-outer">
                    <div class="user-gps-pulse-core"></div>
                    <div class="user-gps-heading-arrow" id="user-heading-arrow"></div>
                </div>
            `;
            const userIcon = L.divIcon({
                className: 'user-gps-marker',
                html: userIconHtml,
                iconSize: [28, 28],
                iconAnchor: [14, 14]
            });

            this.userMarker = L.marker([lat, lng], { icon: userIcon, zIndexOffset: 1000 }).addTo(this.map);
            this.userAccuracyCircle = L.circle([lat, lng], {
                radius: Math.min(accuracy, 25),
                color: '#3b82f6',
                weight: 1,
                fillColor: '#93c5fd',
                fillOpacity: 0.15
            }).addTo(this.map);
        } else {
            this.userMarker.setLatLng([lat, lng]);
            this.userAccuracyCircle.setLatLng([lat, lng]);
            this.userAccuracyCircle.setRadius(Math.min(accuracy, 25));
        }

        this.updateUserHeading(heading);
    }

    updateUserHeading(heading) {
        const arrow = document.getElementById('user-heading-arrow');
        if (arrow) {
            arrow.style.transform = `rotate(${heading}deg)`;
        }
    }

    panTo(lat, lng, zoom = 19) {
        this.map.setView([lat, lng], zoom, { animate: true });
    }
}

window.CampusMapController = CampusMapController;
