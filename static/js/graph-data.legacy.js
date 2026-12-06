/**
 * ========================================================
 * i-LINK COLLEGE OF SCIENCE & TECHNOLOGY, INC.
 * Indoor Campus Graph & Dijkstra Navigation Engine
 * Floor Plan Grid: [y: 0 - 500, x: 0 - 1000]
 * ========================================================
 */

const CAMPUS_CONFIG = {
    name: "i-Link College of Science & Technology, Inc.",
    shortName: "i-Link College",
    bounds: [[0, 0], [500, 1000]], // [y, x] Leaflet L.CRS.Simple
    imagePath: (typeof DJANGO_STATIC_URL !== "undefined") ? (DJANGO_STATIC_URL + "images/school_map.jpg") : "/static/images/school_map.jpg",
    pixelsToMeters: 0.18, // ~1000px = ~180m campus width
    defaultStartNode: "guard_house"
};

// All Campus Nodes (Rooms, Hallways, Intersections, QR Checkpoints)
const CAMPUS_NODES = [
    // ----------------------------------------------------
    // ZONE F: ENTRANCE, VEHICLE GATE, COLLEGE LIBRARY
    // ----------------------------------------------------
    { id: "guard_house", name: "Guard House / Main Entrance", code: "GATE", zone: "F", floor: 1, y: 55, x: 885, type: "checkpoint", qrCode: "ILINK_GUARD", initialHeading: 0 },
    { id: "exit_gate", name: "Campus Exit", code: "EXIT", zone: "F", floor: 1, y: 45, x: 775, type: "room" },
    { id: "college_library", name: "College Library (F)", code: "LIB-F", zone: "F", floor: 1, y: 135, x: 725, type: "room", qrCode: "ILINK_LIBRARY", initialHeading: 0 },
    { id: "osas_office", name: "OSAS Office", code: "OSAS", zone: "F", floor: 1, y: 135, x: 785, type: "room" },
    { id: "tech_voc_office", name: "Tech Voc Office", code: "TECH-VOC", zone: "F", floor: 1, y: 135, x: 815, type: "room" },
    { id: "classrooms_f", name: "Classrooms F101-F104", code: "F101-F104", zone: "F", floor: 1, y: 90, x: 775, type: "room" },

    // ----------------------------------------------------
    // JPDD BUILDING (RIGHT - YELLOW)
    // ----------------------------------------------------
    { id: "jpdd_sublobby", name: "JPDD Stairs / Sub Lobby", code: "JPDD-LOBBY", zone: "JPDD", floor: 1, y: 135, x: 885, type: "stairs", qrCode: "ILINK_JPDD", initialHeading: 0 },
    { id: "crim_lab", name: "Criminology Laboratory", code: "CRIM-LAB", zone: "JPDD", floor: 1, y: 185, x: 920, type: "room" },
    { id: "field_safety", name: "Field / Main Safety Area", code: "SAFETY-MAIN", zone: "JPDD", floor: 1, y: 205, x: 775, type: "checkpoint", qrCode: "ILINK_FIELD", initialHeading: 270 },
    { id: "jpdd_flr1", name: "JPDD Classrooms (1st Floor)", code: "JPDD 101-109", zone: "JPDD", floor: 1, y: 365, x: 745, type: "room" },
    { id: "jpdd_flr2", name: "JPDD Classrooms (2nd Floor)", code: "JPDD 201-209", zone: "JPDD", floor: 2, y: 400, x: 745, type: "room" },
    { id: "jpdd_flr3", name: "JPDD Classrooms (3rd Floor)", code: "JPDD 301-309", zone: "JPDD", floor: 3, y: 435, x: 745, type: "room" },

    // ----------------------------------------------------
    // ZONE E: MAIN LOBBY, COMLABS & ADMIN
    // ----------------------------------------------------
    { id: "school_lobby", name: "School Lobby Center", code: "LOBBY", zone: "E", floor: 1, y: 225, x: 550, type: "checkpoint", qrCode: "ILINK_LOBBY", initialHeading: 270 },
    { id: "stage", name: "Stage Platform", code: "STAGE", zone: "E", floor: 1, y: 225, x: 455, type: "checkpoint", qrCode: "ILINK_STAGE", initialHeading: 270 },
    { id: "school_canteen", name: "School Canteen", code: "CANTEEN", zone: "E", floor: 1, y: 225, x: 405, type: "room" },
    { id: "business_office", name: "Business Office / Finance (E111)", code: "E111", zone: "E", floor: 1, y: 265, x: 685, type: "room", qrCode: "ILINK_FINANCE", initialHeading: 180 },
    { id: "rotc_office", name: "ROTC Office (E110)", code: "E110", zone: "E", floor: 1, y: 305, x: 645, type: "room" },
    { id: "security_lab", name: "Security Lab (E109)", code: "E109", zone: "E", floor: 1, y: 305, x: 605, type: "room" },
    { id: "comlab_2", name: "Computer Laboratory 2 (E108)", code: "E108", zone: "E", floor: 1, y: 305, x: 560, type: "room" },
    { id: "comlab_1", name: "Computer Laboratory 1 (E107)", code: "E107", zone: "E", floor: 1, y: 305, x: 510, type: "room", qrCode: "ILINK_COMLAB", initialHeading: 90 },
    { id: "hrmt_lab", name: "HRMT Laboratory (E106)", code: "E106", zone: "E", floor: 1, y: 305, x: 460, type: "room" },
    { id: "classrooms_e", name: "Classrooms E101-E104", code: "E101-E104", zone: "E", floor: 1, y: 145, x: 530, type: "room" },
    { id: "gso_office", name: "GSO Office (E105)", code: "E105", zone: "E", floor: 1, y: 145, x: 645, type: "room" },
    { id: "faculty_college", name: "Faculty Room College (E112)", code: "E112", zone: "E", floor: 1, y: 90, x: 585, type: "room" },
    { id: "vpaa_room", name: "VPAA Room", code: "VPAA", zone: "E", floor: 1, y: 90, x: 515, type: "room" },
    { id: "archive_e114", name: "Archive & Extension (E114/E115)", code: "E114-E115", zone: "E", floor: 1, y: 90, x: 465, type: "room" },

    // ----------------------------------------------------
    // ZONE A: TOP WING (ORANGE)
    // ----------------------------------------------------
    { id: "classrooms_a", name: "Classrooms A102-A108", code: "A102-A108", zone: "A", floor: 1, y: 380, x: 520, type: "room" },
    { id: "science_chem_lab", name: "Science & Chemistry Lab", code: "SCI-LAB", zone: "A", floor: 1, y: 390, x: 385, type: "room" },

    // ----------------------------------------------------
    // ZONE B: TOP-LEFT (GREEN)
    // ----------------------------------------------------
    { id: "classrooms_b_north", name: "JHS Classrooms B101-B104", code: "B101-B104", zone: "B", floor: 1, y: 395, x: 200, type: "room" },
    { id: "hs_principal_b106", name: "HS Principal & Faculty (B105-B107)", code: "B105-B107", zone: "B", floor: 1, y: 245, x: 110, type: "room" },

    // ----------------------------------------------------
    // ZONE D: MID-LEFT
    // ----------------------------------------------------
    { id: "hs_library_d", name: "High School Library (D101) & D102-D106", code: "D101-D106", zone: "D", floor: 1, y: 225, x: 220, type: "room" },

    // ----------------------------------------------------
    // ZONE C: BOTTOM-LEFT
    // ----------------------------------------------------
    { id: "automotive_lab_c101", name: "Automotive Laboratory (C101)", code: "C101", zone: "C", floor: 1, y: 135, x: 110, type: "room" },
    { id: "pe_tle_c102", name: "P.E. Room (C102) & HS TLE Lab (C103)", code: "C102-C103", zone: "C", floor: 1, y: 55, x: 130, type: "room" },
    { id: "school_clinic_c106", name: "School Clinic (C106)", code: "C106", zone: "C", floor: 1, y: 55, x: 265, type: "room", qrCode: "ILINK_CLINIC", initialHeading: 0 },
    { id: "driving_vso_c109", name: "Driving (C109) & VDD Office (C110)", code: "C109-C110", zone: "C", floor: 1, y: 55, x: 375, type: "room" },

    // ----------------------------------------------------
    // PATHWAY / HALLWAY JUNCTION NODES (FOR CLEAN ROUTING)
    // ----------------------------------------------------
    { id: "junc_gate_path", name: "Entrance Walkway Junction", zone: "PATH", floor: 1, y: 95, x: 885, type: "hallway" },
    { id: "junc_f_path", name: "Building F Walkway Junction", zone: "PATH", floor: 1, y: 95, x: 775, type: "hallway" },
    { id: "junc_field_path", name: "Field & Lobby East Junction", zone: "PATH", floor: 1, y: 225, x: 775, type: "hallway" },
    { id: "junc_east_lobby", name: "East Lobby Corridor", zone: "PATH", floor: 1, y: 225, x: 685, type: "hallway" },
    { id: "junc_comlab_hall", name: "ComLab North Hallway Junction", zone: "PATH", floor: 1, y: 305, x: 685, type: "hallway" },
    { id: "junc_admin_hall", name: "South Admin Hallway Junction", zone: "PATH", floor: 1, y: 145, x: 685, type: "hallway" },
    { id: "junc_faculty_hall", name: "Faculty Walkway Junction", zone: "PATH", floor: 1, y: 90, x: 645, type: "hallway" },
    { id: "junc_north_jpdd", name: "JPDD North Walkway Junction", zone: "PATH", floor: 1, y: 350, x: 745, type: "hallway" },
    { id: "junc_zone_a_entry", name: "Zone A Walkway Junction", zone: "PATH", floor: 1, y: 380, x: 620, type: "hallway" },
    { id: "junc_north_b_entry", name: "Zone B North Pathway Junction", zone: "PATH", floor: 1, y: 395, x: 290, type: "hallway" },
    { id: "junc_quad_west", name: "Quadrangle West Junction", zone: "PATH", floor: 1, y: 225, x: 340, type: "hallway" },
    { id: "junc_hs_west", name: "West Corridor Junction", zone: "PATH", floor: 1, y: 225, x: 110, type: "hallway" },
    { id: "junc_south_c_path", name: "Building C Walkway Junction", zone: "PATH", floor: 1, y: 55, x: 430, type: "hallway" }
];

// Hallway & Route Connections (Dijkstra Edges)
const CAMPUS_EDGES = [
    // Entrance & Zone F
    ["guard_house", "junc_gate_path"],
    ["junc_gate_path", "jpdd_sublobby"],
    ["junc_gate_path", "junc_f_path"],
    ["junc_f_path", "exit_gate"],
    ["junc_f_path", "classrooms_f"],
    ["junc_f_path", "osas_office"],
    ["osas_office", "tech_voc_office"],
    ["junc_f_path", "college_library"],
    ["college_library", "field_safety"],
    ["junc_gate_path", "crim_lab"],

    // Field & East Corridor
    ["jpdd_sublobby", "field_safety"],
    ["field_safety", "junc_field_path"],
    ["junc_field_path", "junc_north_jpdd"],
    ["junc_north_jpdd", "jpdd_flr1"],
    ["jpdd_flr1", "jpdd_flr2"],
    ["jpdd_flr2", "jpdd_flr3"],
    ["junc_field_path", "junc_east_lobby"],

    // East Lobby & ComLab / Admin Branches
    ["junc_east_lobby", "business_office"],
    ["junc_east_lobby", "junc_comlab_hall"],
    ["junc_east_lobby", "junc_admin_hall"],
    ["junc_east_lobby", "school_lobby"],

    // ComLab Row (East to West along Zone E North)
    ["junc_comlab_hall", "rotc_office"],
    ["rotc_office", "security_lab"],
    ["security_lab", "comlab_2"],
    ["comlab_2", "comlab_1"],
    ["comlab_1", "hrmt_lab"],
    ["hrmt_lab", "stage"],

    // Zone A (Top Pathway)
    ["junc_comlab_hall", "junc_zone_a_entry"],
    ["junc_zone_a_entry", "classrooms_a"],
    ["classrooms_a", "science_chem_lab"],
    ["science_chem_lab", "junc_north_b_entry"],

    // Admin & South Row (Zone E South)
    ["junc_admin_hall", "gso_office"],
    ["gso_office", "classrooms_e"],
    ["junc_admin_hall", "junc_faculty_hall"],
    ["junc_faculty_hall", "faculty_college"],
    ["faculty_college", "vpaa_room"],
    ["vpaa_room", "archive_e114"],
    ["archive_e114", "junc_south_c_path"],

    // Lobby Center, Stage & Canteen
    ["school_lobby", "stage"],
    ["stage", "school_canteen"],
    ["school_canteen", "junc_quad_west"],

    // Zone D & Quadrangle
    ["junc_quad_west", "hs_library_d"],
    ["hs_library_d", "junc_hs_west"],

    // Zone B (North-West)
    ["junc_north_b_entry", "classrooms_b_north"],
    ["classrooms_b_north", "junc_hs_west"],
    ["junc_hs_west", "hs_principal_b106"],

    // Zone C (South-West)
    ["junc_hs_west", "automotive_lab_c101"],
    ["automotive_lab_c101", "pe_tle_c102"],
    ["pe_tle_c102", "school_clinic_c106"],
    ["school_clinic_c106", "driving_vso_c109"],
    ["driving_vso_c109", "junc_south_c_path"]
];

/**
 * Campus Graph & Dijkstra Shortest Path Finder
 */
class CampusGraphEngine {
    constructor(nodes, edges) {
        this.nodes = new Map();
        this.adjacency = new Map();
        this.nodesList = nodes;
        this.edgesList = edges;

        this.init();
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

    findShortestPath(startId, targetId) {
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

        const distances = new Map();
        const previous = new Map();
        const unvisited = new Set();

        this.nodes.forEach((_, id) => {
            distances.set(id, Infinity);
            unvisited.add(id);
        });

        distances.set(startId, 0);

        while (unvisited.size > 0) {
            let currentId = null;
            let shortest = Infinity;

            unvisited.forEach(id => {
                const d = distances.get(id);
                if (d < shortest) {
                    shortest = d;
                    currentId = id;
                }
            });

            if (currentId === null || shortest === Infinity) break;
            if (currentId === targetId) break;

            unvisited.delete(currentId);

            const neighbors = this.adjacency.get(currentId) || [];
            neighbors.forEach(neighbor => {
                if (!unvisited.has(neighbor.to)) return;
                const alt = distances.get(currentId) + neighbor.distance;
                if (alt < distances.get(neighbor.to)) {
                    distances.set(neighbor.to, alt);
                    previous.set(neighbor.to, currentId);
                }
            });
        }

        // Reconstruct path
        const pathNodeIds = [];
        let curr = targetId;
        while (curr !== undefined) {
            pathNodeIds.unshift(curr);
            curr = previous.get(curr);
        }

        if (pathNodeIds.length === 0 || pathNodeIds[0] !== startId) {
            console.warn(`No path found between ${startId} and ${targetId}`);
            return null;
        }

        const pathNodes = pathNodeIds.map(id => this.getNode(id));
        const totalMeters = distances.get(targetId);
        const instructions = this.generateInstructions(pathNodes);

        return {
            nodeIds: pathNodeIds,
            nodes: pathNodes,
            totalMeters: Math.round(totalMeters),
            instructions
        };
    }

    generateInstructions(nodes) {
        if (nodes.length <= 1) return [];
        const instructions = [];

        for (let i = 0; i < nodes.length - 1; i++) {
            const curr = nodes[i];
            const next = nodes[i + 1];
            const segDist = Math.round(Math.hypot(next.x - curr.x, next.y - curr.y) * CAMPUS_CONFIG.pixelsToMeters);

            // Compute compass bearing from curr to next
            // In Leaflet CRS.Simple: dx = next.x - curr.x (East), dy = next.y - curr.y (North)
            const angleDeg = (Math.atan2(next.x - curr.x, next.y - curr.y) * 180 / Math.PI + 360) % 360;

            let turnType = "straight";
            let icon = "fa-arrow-up";
            let text = `Walk straight toward ${next.name} (${segDist}m)`;

            if (i > 0) {
                const prev = nodes[i - 1];
                const prevAngle = (Math.atan2(curr.x - prev.x, curr.y - prev.y) * 180 / Math.PI + 360) % 360;
                let diff = angleDeg - prevAngle;
                while (diff > 180) diff -= 360;
                while (diff < -180) diff += 360;

                if (diff > 35 && diff <= 120) {
                    turnType = "turn-right";
                    icon = "fa-arrow-right";
                    text = `Turn right toward ${next.name} (${segDist}m)`;
                } else if (diff < -35 && diff >= -120) {
                    turnType = "turn-left";
                    icon = "fa-arrow-left";
                    text = `Turn left toward ${next.name} (${segDist}m)`;
                } else if (diff > 120 || diff < -120) {
                    turnType = "u-turn";
                    icon = "fa-rotate-left";
                    text = `Make a U-turn toward ${next.name} (${segDist}m)`;
                }
            }

            if (i === nodes.length - 2) {
                // Approaching destination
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

// Global Export
window.CAMPUS_CONFIG = CAMPUS_CONFIG;
window.CAMPUS_NODES = CAMPUS_NODES;
window.CAMPUS_EDGES = CAMPUS_EDGES;
window.CampusGraphEngine = CampusGraphEngine;
