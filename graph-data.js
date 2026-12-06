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
    imagePath: (typeof DJANGO_STATIC_URL !== "undefined") ? (DJANGO_STATIC_URL + "images/school_map.jpg") : "/static/images/school_map.jpg",
    pixelsToMeters: 0.18, // ~1000px = ~180m campus width
    defaultStartNode: "guard_house"
};

// All Campus Nodes (Categorized for Student-Friendly Filtering)
const CAMPUS_NODES = [
    // ----------------------------------------------------
    // ZONE F: ENTRANCE, VEHICLE GATE, COLLEGE LIBRARY, OSAS
    // ----------------------------------------------------
    { id: "guard_house", name: "Guard House / Main Entrance", code: "GATE", zone: "F", floor: 1, y: 55, x: 885, type: "checkpoint", category: "offices", qrCode: "ILINK_GUARD", initialHeading: 0 },
    { id: "exit_gate", name: "Campus Exit Gate", code: "EXIT", zone: "F", floor: 1, y: 45, x: 775, type: "room", category: "safety" },
    { id: "college_library", name: "College Library (F)", code: "LIB-F", zone: "F", floor: 1, y: 135, x: 725, type: "room", category: "offices", qrCode: "ILINK_LIBRARY", initialHeading: 0 },
    { id: "osas_office", name: "OSAS (Office of Student Affairs)", code: "OSAS", zone: "F", floor: 1, y: 135, x: 785, type: "room", category: "offices" },
    { id: "tech_voc_office", name: "Tech Voc Training Office", code: "TECH-VOC", zone: "F", floor: 1, y: 135, x: 815, type: "room", category: "offices" },
    { id: "classrooms_f", name: "Classrooms F101-F104", code: "F101-F104", zone: "F", floor: 1, y: 90, x: 775, type: "room", category: "classrooms" },
    { id: "restroom_f", name: "Zone F Restroom", code: "CR-F", zone: "F", floor: 1, y: 90, x: 830, type: "room", category: "restrooms" },

    // ----------------------------------------------------
    // JPDD BUILDING & CAMPUS FIELD (SAFETY AREA)
    // Multi-Floor System: Floor 1 (J101-J109), Floor 2 (J201-J209), Floor 3 (J301-J309)
    // ----------------------------------------------------
    { id: "jpdd_sublobby", name: "JPDD Stairs & Sub-Lobby", code: "JPDD-LOBBY", zone: "JPDD", floor: 1, y: 135, x: 885, type: "stairs", category: "offices", qrCode: "ILINK_JPDD", initialHeading: 0 },
    { id: "crim_lab", name: "Criminology Laboratory (JPDD)", code: "CRIM-LAB", zone: "JPDD", floor: 1, y: 185, x: 920, type: "room", category: "labs" },
    { id: "field_safety", name: "Main Campus Field (Primary Safety Area)", code: "SAFETY-FIELD", zone: "JPDD", floor: 1, y: 205, x: 775, type: "checkpoint", category: "safety", qrCode: "ILINK_FIELD", initialHeading: 270 },
    { id: "jpdd_flr1", name: "JPDD Classrooms (1st Floor J101-J109)", code: "JPDD 101-109", zone: "JPDD", floor: 1, y: 365, x: 745, type: "room", category: "classrooms" },
    { id: "jpdd_stairs_1to2", name: "JPDD Central Stairs (Flr 1 to 2)", code: "STAIRS-1-2", zone: "JPDD", floor: 1, toFloor: 2, y: 382, x: 745, type: "stairs", category: "offices" },
    { id: "jpdd_flr2", name: "JPDD Classrooms (2nd Floor J201-J209)", code: "JPDD 201-209", zone: "JPDD", floor: 2, y: 400, x: 745, type: "room", category: "classrooms" },
    { id: "jpdd_stairs_2to3", name: "JPDD Central Stairs (Flr 2 to 3)", code: "STAIRS-2-3", zone: "JPDD", floor: 2, toFloor: 3, y: 418, x: 745, type: "stairs", category: "offices" },
    { id: "jpdd_flr3", name: "JPDD Classrooms (3rd Floor J301-J309)", code: "JPDD 301-309", zone: "JPDD", floor: 3, y: 435, x: 745, type: "room", category: "classrooms" },

    // ----------------------------------------------------
    // ZONE E: MAIN LOBBY, COMLABS (E107-E108), ADMIN (E101-E115)
    // ----------------------------------------------------
    { id: "school_lobby", name: "School Lobby & Assembly Center", code: "LOBBY", zone: "E", floor: 1, y: 225, x: 550, type: "checkpoint", category: "safety", qrCode: "ILINK_LOBBY", initialHeading: 270 },
    { id: "stage", name: "School Stage Platform", code: "STAGE", zone: "E", floor: 1, y: 225, x: 455, type: "checkpoint", category: "safety", qrCode: "ILINK_STAGE", initialHeading: 270 },
    { id: "school_canteen", name: "School Canteen & Food Hall", code: "CANTEEN", zone: "E", floor: 1, y: 225, x: 405, type: "room", category: "offices" },
    { id: "business_office", name: "Business Office / Cashier (E111)", code: "E111", zone: "E", floor: 1, y: 265, x: 685, type: "room", category: "offices", qrCode: "ILINK_FINANCE", initialHeading: 180 },
    { id: "rotc_office", name: "ROTC Office (E110)", code: "E110", zone: "E", floor: 1, y: 305, x: 645, type: "room", category: "offices" },
    { id: "security_lab", name: "Security & Forensics Lab (E109)", code: "E109", zone: "E", floor: 1, y: 305, x: 605, type: "room", category: "labs" },
    { id: "comlab_2", name: "Computer Laboratory 2 (E108)", code: "E108", zone: "E", floor: 1, y: 305, x: 560, type: "room", category: "labs" },
    { id: "comlab_1", name: "Computer Laboratory 1 (E107)", code: "E107", zone: "E", floor: 1, y: 305, x: 510, type: "room", category: "labs", qrCode: "ILINK_COMLAB", initialHeading: 90 },
    { id: "hrmt_lab", name: "HRMT Training Laboratory (E106)", code: "E106", zone: "E", floor: 1, y: 305, x: 460, type: "room", category: "labs" },
    { id: "gso_office", name: "GSO Office & Supplies (E105)", code: "E105", zone: "E", floor: 1, y: 145, x: 645, type: "room", category: "offices" },
    { id: "classrooms_e", name: "College Classrooms (E101-E104)", code: "E101-E104", zone: "E", floor: 1, y: 145, x: 530, type: "room", category: "classrooms" },
    { id: "faculty_college", name: "Faculty Room College (E112)", code: "E112", zone: "E", floor: 1, y: 90, x: 585, type: "room", category: "offices" },
    { id: "vpaa_room", name: "VPAA & Academic Affairs (E113)", code: "E113", zone: "E", floor: 1, y: 90, x: 515, type: "room", category: "offices" },
    { id: "archive_e114", name: "Archive & Extension Records (E114-E115)", code: "E114-E115", zone: "E", floor: 1, y: 90, x: 465, type: "room", category: "offices" },
    { id: "restroom_e_m", name: "Restroom Male (Zone E)", code: "CR-E-M", zone: "E", floor: 1, y: 305, x: 420, type: "room", category: "restrooms" },
    { id: "restroom_e_f", name: "Restroom Female (Zone E)", code: "CR-E-F", zone: "E", floor: 1, y: 145, x: 420, type: "room", category: "restrooms" },

    // ----------------------------------------------------
    // ZONE A: TOP WING (A102-A108, SCIENCE LAB)
    // ----------------------------------------------------
    { id: "classrooms_a", name: "Classrooms A102-A108", code: "A102-A108", zone: "A", floor: 1, y: 380, x: 520, type: "room", category: "classrooms" },
    { id: "science_chem_lab", name: "Science & Chemistry Laboratory", code: "SCI-LAB", zone: "A", floor: 1, y: 390, x: 385, type: "room", category: "labs" },

    // ----------------------------------------------------
    // ZONE B: TOP-LEFT (B101-B107, HS PRINCIPAL)
    // ----------------------------------------------------
    { id: "classrooms_b_north", name: "JHS Classrooms B101-B104", code: "B101-B104", zone: "B", floor: 1, y: 395, x: 200, type: "room", category: "classrooms" },
    { id: "hs_principal_b106", name: "HS Principal & Faculty (B105-B107)", code: "B105-B107", zone: "B", floor: 1, y: 245, x: 110, type: "room", category: "offices" },

    // ----------------------------------------------------
    // ZONE D: MID-LEFT (D101-D106, HS LIBRARY)
    // ----------------------------------------------------
    { id: "hs_library_d", name: "High School Library (D101)", code: "LIB-D", zone: "D", floor: 1, y: 225, x: 260, type: "room", category: "offices" },
    { id: "hs_classrooms_d", name: "High School Classrooms (D102-D106)", code: "D102-D106", zone: "D", floor: 1, y: 225, x: 190, type: "room", category: "classrooms" },

    // ----------------------------------------------------
    // ZONE C: BOTTOM-LEFT (C101-C110, CLINIC, RESTROOM)
    // ----------------------------------------------------
    { id: "automotive_lab_c101", name: "Automotive Laboratory (C101)", code: "C101", zone: "C", floor: 1, y: 135, x: 110, type: "room", category: "labs" },
    { id: "pe_tle_c102", name: "P.E. & TLE Classroom (C102-C103)", code: "C102-C103", zone: "C", floor: 1, y: 55, x: 130, type: "room", category: "classrooms" },
    { id: "school_clinic_c106", name: "School Clinic (C106)", code: "C106", zone: "C", floor: 1, y: 55, x: 265, type: "room", category: "safety", qrCode: "ILINK_CLINIC", initialHeading: 0 },
    { id: "driving_vso_c109", name: "Driving Simulation & VDD (C109-C110)", code: "C109-C110", zone: "C", floor: 1, y: 55, x: 375, type: "room", category: "offices" },
    { id: "restroom_c", name: "Zone C Restroom", code: "CR-C", zone: "C", floor: 1, y: 95, x: 200, type: "room", category: "restrooms" },

    // ----------------------------------------------------
    // SECONDARY EVACUATION SAFETY ZONE
    // ----------------------------------------------------
    { id: "quad_safety", name: "Center Quadrangle (Secondary Safety Area)", code: "SAFETY-QUAD", zone: "E", floor: 1, y: 225, x: 340, type: "checkpoint", category: "safety" },

    // ----------------------------------------------------
    // PATHWAY / HALLWAY JUNCTION NODES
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
    { id: "junc_hs_west", name: "West Corridor Junction", zone: "PATH", floor: 1, y: 225, x: 110, type: "hallway" },
    { id: "junc_south_c_path", name: "Building C Walkway Junction", zone: "PATH", floor: 1, y: 55, x: 430, type: "hallway" }
];

// Hallway & Route Connections (Bidirectional Graph Edges)
const CAMPUS_EDGES = [
    // Entrance & Zone F
    ["guard_house", "junc_gate_path"],
    ["junc_gate_path", "jpdd_sublobby"],
    ["junc_gate_path", "junc_f_path"],
    ["junc_f_path", "exit_gate"],
    ["junc_f_path", "classrooms_f"],
    ["classrooms_f", "restroom_f"],
    ["junc_f_path", "osas_office"],
    ["osas_office", "tech_voc_office"],
    ["junc_f_path", "college_library"],
    ["college_library", "field_safety"],
    ["junc_gate_path", "crim_lab"],

    // Field & East Corridor (Multi-Floor Elevation via JPDD Stairs)
    ["jpdd_sublobby", "field_safety"],
    ["field_safety", "junc_field_path"],
    ["junc_field_path", "junc_north_jpdd"],
    ["junc_north_jpdd", "jpdd_flr1"],
    ["jpdd_flr1", "jpdd_stairs_1to2"],
    ["jpdd_stairs_1to2", "jpdd_flr2"],
    ["jpdd_flr2", "jpdd_stairs_2to3"],
    ["jpdd_stairs_2to3", "jpdd_flr3"],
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
    ["hrmt_lab", "restroom_e_m"],
    ["hrmt_lab", "stage"],

    // Zone A (Top Pathway)
    ["junc_comlab_hall", "junc_zone_a_entry"],
    ["junc_zone_a_entry", "classrooms_a"],
    ["classrooms_a", "science_chem_lab"],
    ["science_chem_lab", "junc_north_b_entry"],

    // Admin & South Row (Zone E South)
    ["junc_admin_hall", "gso_office"],
    ["gso_office", "classrooms_e"],
    ["classrooms_e", "restroom_e_f"],
    ["junc_admin_hall", "junc_faculty_hall"],
    ["junc_faculty_hall", "faculty_college"],
    ["faculty_college", "vpaa_room"],
    ["vpaa_room", "archive_e114"],
    ["archive_e114", "junc_south_c_path"],

    // Lobby Center, Stage, Canteen & Quadrangle
    ["school_lobby", "stage"],
    ["stage", "school_canteen"],
    ["school_canteen", "quad_safety"],

    // Zone D & West Pathway
    ["quad_safety", "hs_library_d"],
    ["hs_library_d", "hs_classrooms_d"],
    ["hs_classrooms_d", "junc_hs_west"],

    // Zone B (North-West)
    ["junc_north_b_entry", "classrooms_b_north"],
    ["classrooms_b_north", "junc_hs_west"],
    ["junc_hs_west", "hs_principal_b106"],

    // Zone C (South-West)
    ["junc_hs_west", "automotive_lab_c101"],
    ["automotive_lab_c101", "pe_tle_c102"],
    ["pe_tle_c102", "restroom_c"],
    ["restroom_c", "school_clinic_c106"],
    ["school_clinic_c106", "driving_vso_c109"],
    ["driving_vso_c109", "junc_south_c_path"]
];

/**
 * ========================================================
 * CampusGraphEngine: A* (A-Star) & Dijkstra Pathfinding Engine
 * ========================================================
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

            let turnType = "straight";
            let icon = "fa-arrow-up";
            let text = `Walk straight toward ${next.name} (${segDist}m)`;

            // Multi-Floor Elevation & Stairs Detection
            if (curr.floor && next.floor && curr.floor !== next.floor) {
                if (next.floor > curr.floor) {
                    turnType = "stairs-up";
                    icon = "fa-stairs";
                    text = `Take stairs up to Floor ${next.floor} (${next.name})`;
                } else {
                    turnType = "stairs-down";
                    icon = "fa-stairs";
                    text = `Take stairs down to Floor ${next.floor} (${next.name})`;
                }
            } else if (next.type === 'stairs') {
                turnType = "stairs-approach";
                icon = "fa-stairs";
                text = `Approach stairs toward ${next.name} (${segDist}m)`;
            } else if (i > 0) {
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
