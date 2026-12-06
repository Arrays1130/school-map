import campusGraph from '../campus-graph.json';
/**
 * ========================================================
 * i-LINK COLLEGE OF SCIENCE & TECHNOLOGY, INC.
 * Indoor Campus Graph & A* (A-Star) / Dijkstra Pathfinding Engine
 * Floor Plan Grid: [y: 0 - 500, x: 0 - 1000]
 * ========================================================
 */

const CAMPUS_CONFIG = {
    name: "i-Link College of Science & Technology, Inc.",
    shortName: "i-Link College",
    bounds: [[0, 0], [500, 1000]], // [y, x] Leaflet L.CRS.Simple
    // Resolved at runtime so Vite modules still hit /school%20map/static/...
    imagePath: null,
    // Default until a real Gate→ComLab walk locks the scale (see applyCampusScaleLock).
    // E106 bay ≈ 51 photo px → 49.8 grid units ≈ 8 m → 0.161 m per grid unit.
    pixelsToMeters: campusGraph.walking.pixelsToMeters,
    stepMeters: 0.7,
    walkMetersPerMinute: campusGraph.walking.metersPerMinute,
    lanHost: "192.168.68.55",
    defaultStartNode: "jpdd_sublobby",
    // Official Google Maps place (place id 0x32f89dc656676ed9:0x9400e0d9792ae14e).
    // The pin sits on the road-facing building, northeast of Davao-Cotabato Road.
    // Plan +x points at that highway (right side of the poster: guard and vehicle entrance).
    // Bearing 239° is the direction from the pin to the nearest point on the highway
    // between OSM nodes 7.2080620,124.5389613 and 7.2087015,124.5385708.
    google: {
        lat: 7.2084615,
        lng: 124.5390116,
        plusCode: "6G5Q+9J",
        address: "Pob 8 1, Midsayap, Cotabato",
        xBearing: 239,
        anchorId: "guard_house",
        campusRadiusM: 120
    },
    // Walk Gate → ComLab 1 once, enter measured meters here or via calibrate.html / localStorage.
    calibration: {
        fromId: "guard_house",
        toId: "comlab_1",
        measuredMeters: null,
        storageKey: campusGraph.walking.calibrationStorageKey
    }
};

const CAMPUS_NODES = campusGraph.nodes;
const CAMPUS_EDGES = campusGraph.edges;

class CampusGraphEngine {
    constructor(nodes, edges) {
        this.nodes = new Map();
        this.adjacency = new Map();
        this.nodesList = nodes;
        this.edgesList = edges;
        this.blockedEdges = new Set();

        this.init();
    }

    edgeKey(a, b) {
        return a < b ? `${a}|${b}` : `${b}|${a}`;
    }

    isEdgeBlocked(a, b) {
        return this.blockedEdges.has(this.edgeKey(a, b));
    }

    blockEdge(a, b) {
        if (!a || !b || a === b) return false;
        this.blockedEdges.add(this.edgeKey(a, b));
        return true;
    }

    unblockEdge(a, b) {
        this.blockedEdges.delete(this.edgeKey(a, b));
    }

    clearBlockedEdges() {
        this.blockedEdges.clear();
    }

    init() {
        this.nodes.clear();
        this.adjacency.clear();

        this.nodesList.forEach(node => {
            this.nodes.set(node.id, { ...node });
            this.adjacency.set(node.id, []);
        });

        this.edgesList.forEach(([fromId, toId]) => {
            const n1 = this.nodes.get(fromId);
            const n2 = this.nodes.get(toId);
            if (!n1 || !n2) return;

            const dist = Math.hypot(n2.x - n1.x, n2.y - n1.y) * CAMPUS_CONFIG.pixelsToMeters;
            this.adjacency.get(fromId).push({ to: toId, distance: dist });
            this.adjacency.get(toId).push({ to: fromId, distance: dist });
        });
    }

    getNode(id) {
        return this.nodes.get(id);
    }

    getAllRooms() {
        return this.nodesList.filter(n => n.type === 'room' || n.type === 'checkpoint' || n.type === 'stairs');
    }

    getRoomsByCategory(category) {
        if (!category || category === 'all') return this.getAllRooms();
        return this.nodesList.filter(n => n.category === category && (n.type === 'room' || n.type === 'checkpoint' || n.type === 'stairs'));
    }

    findNearestNode(y, x) {
        let nearest = null;
        let minDist = Infinity;
        this.nodes.forEach(node => {
            const dist = Math.hypot(node.x - x, node.y - y);
            if (dist < minDist) {
                minDist = dist;
                nearest = node;
            }
        });
        return nearest;
    }

    /**
     * A* (A-Star) Shortest Path Finder
     * Uses Euclidean distance as an admissible heuristic h(n)
     * f(n) = g(n) + h(n)
     */
    findShortestPath(startId, targetId) {
        return this.findShortestPathAStar(startId, targetId);
    }

    findShortestPathAStar(startId, targetId) {
        if (!this.nodes.has(startId) || !this.nodes.has(targetId)) {
            console.error(`Invalid start (${startId}) or target (${targetId})`);
            return null;
        }

        if (startId === targetId) {
            const node = this.getNode(startId);
            return {
                nodeIds: [startId],
                nodes: [node],
                totalMeters: 0,
                instructions: [{ type: "arrive", text: `You are already at ${node.name}`, distance: 0, node }]
            };
        }

        const targetNode = this.getNode(targetId);

        // Heuristic function: Euclidean straight-line distance in meters
        const heuristic = (nodeId) => {
            const n = this.getNode(nodeId);
            return Math.hypot(targetNode.x - n.x, targetNode.y - n.y) * CAMPUS_CONFIG.pixelsToMeters;
        };

        const openSet = new Set([startId]);
        const closedSet = new Set();

        const gScore = new Map(); // cost from start along best known path
        const fScore = new Map(); // estimated total cost: gScore + heuristic
        const cameFrom = new Map();

        this.nodes.forEach((_, id) => {
            gScore.set(id, Infinity);
            fScore.set(id, Infinity);
        });

        gScore.set(startId, 0);
        fScore.set(startId, heuristic(startId));

        while (openSet.size > 0) {
            // Find node in openSet with lowest fScore
            let currentId = null;
            let lowestF = Infinity;

            openSet.forEach(id => {
                const f = fScore.get(id);
                if (f < lowestF) {
                    lowestF = f;
                    currentId = id;
                }
            });

            if (currentId === targetId) {
                // Goal reached! Reconstruct path
                const pathNodeIds = [];
                let curr = targetId;
                while (curr !== undefined) {
                    pathNodeIds.unshift(curr);
                    curr = cameFrom.get(curr);
                }

                const pathNodes = pathNodeIds.map(id => this.getNode(id));
                const totalMeters = gScore.get(targetId);
                const instructions = this.generateInstructions(pathNodes);

                return {
                    nodeIds: pathNodeIds,
                    nodes: pathNodes,
                    totalMeters: Math.round(totalMeters),
                    instructions
                };
            }

            openSet.delete(currentId);
            closedSet.add(currentId);

            const neighbors = this.adjacency.get(currentId) || [];
            neighbors.forEach(neighbor => {
                if (closedSet.has(neighbor.to)) return;
                if (this.isEdgeBlocked(currentId, neighbor.to)) return;

                const tentativeG = gScore.get(currentId) + neighbor.distance;

                if (!openSet.has(neighbor.to)) {
                    openSet.add(neighbor.to);
                } else if (tentativeG >= gScore.get(neighbor.to)) {
                    return; // Not a better path
                }

                // Record best path so far to neighbor
                cameFrom.set(neighbor.to, currentId);
                gScore.set(neighbor.to, tentativeG);
                fScore.set(neighbor.to, tentativeG + heuristic(neighbor.to));
            });
        }

        console.warn(`[A*] No path found between ${startId} and ${targetId}`);
        return null;
    }

    generateInstructions(nodes) {
        if (nodes.length <= 1) return [];
        const instructions = [];

        for (let i = 0; i < nodes.length - 1; i++) {
            const curr = nodes[i];
            const next = nodes[i + 1];
            const segDist = Math.round(Math.hypot(next.x - curr.x, next.y - curr.y) * CAMPUS_CONFIG.pixelsToMeters);

            // Compute compass bearing from curr to next
            const angleDeg = (Math.atan2(next.x - curr.x, next.y - curr.y) * 180 / Math.PI + 360) % 360;

            const placeName = next.code || next.name;
            let turnType = "straight";
            let icon = "fa-arrow-up";
            let text = next.type === "hallway"
                ? "Walk straight along the pathway"
                : `Walk straight toward ${placeName} (${segDist}m)`;

            // Multi-Floor Elevation & Stairs Detection
            if (curr.floor && next.floor && curr.floor !== next.floor) {
                if (next.floor > curr.floor) {
                    turnType = "stairs-up";
                    icon = "fa-stairs";
                    text = `Take the stairs up to Floor ${next.floor}`;
                } else {
                    turnType = "stairs-down";
                    icon = "fa-stairs";
                    text = `Take the stairs down to Floor ${next.floor}`;
                }
            } else if (next.type === "room" && i === nodes.length - 2) {
                text = `Enter ${placeName}`;
            } else if (next.type === "stairs") {
                turnType = "stairs-approach";
                icon = "fa-stairs";
                text = `Walk to the ${next.name}`;
            } else if (i > 0) {
                const prev = nodes[i - 1];
                const prevAngle = (Math.atan2(curr.x - prev.x, curr.y - prev.y) * 180 / Math.PI + 360) % 360;
                let diff = angleDeg - prevAngle;
                while (diff > 180) diff -= 360;
                while (diff < -180) diff += 360;

                const onto = next.type === "hallway" ? "along the pathway" : `toward ${placeName}`;
                if (diff > 35 && diff <= 120) {
                    turnType = "turn-right";
                    icon = "fa-arrow-right";
                    text = `Turn right ${onto}`;
                } else if (diff < -35 && diff >= -120) {
                    turnType = "turn-left";
                    icon = "fa-arrow-left";
                    text = `Turn left ${onto}`;
                } else if (diff > 120 || diff < -120) {
                    turnType = "u-turn";
                    icon = "fa-rotate-left";
                    text = `Make a U-turn ${onto}`;
                }
            }

            if (i === nodes.length - 2) {
                instructions.push({
                    stepIndex: i,
                    type: turnType,
                    icon,
                    text,
                    distance: segDist,
                    node: next,
                    bearing: angleDeg
                });
                instructions.push({
                    stepIndex: i + 1,
                    type: "arrive",
                    icon: "fa-location-dot",
                    text: `Arrive at destination: ${next.name}`,
                    distance: 0,
                    node: next,
                    bearing: angleDeg
                });
            } else {
                instructions.push({
                    stepIndex: i,
                    type: turnType,
                    icon,
                    text,
                    distance: segDist,
                    node: next,
                    bearing: angleDeg
                });
            }
        }

        return instructions;
    }
}

/**
 * Lock pixelsToMeters from a real Gate→ComLab walk.
 * Priority: measuredMeters argument → CAMPUS_CONFIG.calibration.measuredMeters
 * → localStorage → keep bay-based default.
 */
function pathGridLength(fromId, toId) {
    const engine = new CampusGraphEngine(CAMPUS_NODES, CAMPUS_EDGES);
    const route = engine.findShortestPathAStar(fromId, toId);
    if (!route || !route.nodes || route.nodes.length < 2) return 0;
    let grid = 0;
    for (let i = 0; i < route.nodes.length - 1; i++) {
        const a = route.nodes[i];
        const b = route.nodes[i + 1];
        grid += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return grid;
}

function applyCampusScaleLock(measuredMeters) {
    const cal = CAMPUS_CONFIG.calibration || {};
    const fromId = cal.fromId || "guard_house";
    const toId = cal.toId || "comlab_1";
    let meters = measuredMeters;
    if (meters == null || !(meters > 0)) {
        meters = cal.measuredMeters;
    }
    if ((meters == null || !(meters > 0)) && typeof localStorage !== "undefined" && cal.storageKey) {
        const saved = parseFloat(localStorage.getItem(cal.storageKey));
        if (saved > 0) meters = saved;
    }
    const grid = pathGridLength(fromId, toId);
    if (meters > 0 && grid > 0) {
        CAMPUS_CONFIG.pixelsToMeters = meters / grid;
        CAMPUS_CONFIG.calibration.measuredMeters = meters;
        CAMPUS_CONFIG.calibration.lockedGridLength = Math.round(grid * 10) / 10;
        CAMPUS_CONFIG.calibration.locked = true;
        if (typeof localStorage !== "undefined" && cal.storageKey) {
            localStorage.setItem(cal.storageKey, String(meters));
        }
    } else {
        CAMPUS_CONFIG.calibration.locked = false;
        CAMPUS_CONFIG.calibration.lockedGridLength = Math.round(grid * 10) / 10;
    }
    return {
        pixelsToMeters: CAMPUS_CONFIG.pixelsToMeters,
        measuredMeters: CAMPUS_CONFIG.calibration.measuredMeters,
        gridLength: CAMPUS_CONFIG.calibration.lockedGridLength,
        locked: !!CAMPUS_CONFIG.calibration.locked
    };
}

applyCampusScaleLock();

function googleOffsetMeters(lat, lng) {
    const g = CAMPUS_CONFIG.google;
    const north = (lat - g.lat) * 110574;
    const east = (lng - g.lng) * 111320 * Math.cos(g.lat * Math.PI / 180);
    return { north: north, east: east, meters: Math.hypot(north, east) };
}

/** Project a Google Maps / GPS fix onto the floor plan. */
function googleFixToPlan(lat, lng) {
    const g = CAMPUS_CONFIG.google;
    if (!g) return null;
    const anchor = CAMPUS_NODES.find(n => n.id === g.anchorId) || CAMPUS_NODES.find(n => n.id === "guard_house");
    if (!anchor) return null;
    const off = googleOffsetMeters(lat, lng);
    const b = g.xBearing * Math.PI / 180;
    const xMeters = off.east * Math.sin(b) + off.north * Math.cos(b);
    const yMeters = off.east * (-Math.cos(b)) + off.north * Math.sin(b);
    const scale = CAMPUS_CONFIG.pixelsToMeters || campusGraph.walking.pixelsToMeters;
    return {
        x: anchor.x + xMeters / scale,
        y: anchor.y + yMeters / scale,
        meters: off.meters,
        onCampus: off.meters <= g.campusRadiusM
    };
}

// Global Export
window.CAMPUS_CONFIG = CAMPUS_CONFIG;
window.CAMPUS_NODES = CAMPUS_NODES;
window.CAMPUS_EDGES = CAMPUS_EDGES;
window.CampusGraphEngine = CampusGraphEngine;
window.applyCampusScaleLock = applyCampusScaleLock;
window.pathGridLength = pathGridLength;
window.googleFixToPlan = googleFixToPlan;
window.googleOffsetMeters = googleOffsetMeters;
