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
    // Default until a real Gate→ComLab walk locks the scale (see applyCampusScaleLock).
    // E106 bay ≈ 51 photo px → 49.8 grid units ≈ 8 m → 0.161 m per grid unit.
    pixelsToMeters: 0.161,
    stepMeters: 0.7,
    walkMetersPerMinute: 72,
    lanHost: "192.168.68.55",
    defaultStartNode: "guard_house",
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
        campusRadiusM: 90
    },
    // Walk Gate → ComLab 1 once, enter measured meters here or via calibrate.html / localStorage.
    calibration: {
        fromId: "guard_house",
        toId: "comlab_1",
        measuredMeters: null,
        storageKey: "ilink_gate_comlab_meters"
    }
};

// Rooms traced on school_map.jpg (1024×538). y=0 is the bottom of the photo.
// Hallway nodes sit on the drawn pathways. Each room is a dead-end door off that hall.
const MAP_W = 1024;
const MAP_H = 538;

function at(px, py) {
    return {
        x: Math.round(px / MAP_W * 1000),
        y: Math.round((MAP_H - py) / MAP_H * 500)
    };
}

function hall(id, px, py, floor, extra) {
    return Object.assign({
        id, name: "Pathway", zone: "PATH", floor: floor || 1, type: "hallway"
    }, at(px, py), extra || {});
}

function place(id, name, code, zone, floor, px, py, category, type, extra) {
    return Object.assign({
        id, name, code, zone, floor, type: type || "room", category
    }, at(px, py), extra || {});
}

const CAMPUS_NODES = [
    // ---- Checkpoints you can stand on (QR resets "you are here") ----
    place("guard_house", "Guard House / Main Entrance", "GATE", "F", 1, 912, 492, "offices", "checkpoint", { qrCode: "ILINK_GUARD", initialHeading: 0 }),
    place("exit_gate", "Campus Exit", "EXIT", "F", 1, 792, 490, "safety", "checkpoint"),
    place("school_lobby", "School Lobby", "LOBBY", "E", 1, 590, 308, "safety", "checkpoint", { qrCode: "ILINK_LOBBY", initialHeading: 270 }),
    place("stage", "School Stage", "STAGE", "E", 1, 452, 308, "safety", "checkpoint", { qrCode: "ILINK_STAGE", initialHeading: 270 }),
    place("school_canteen", "School Canteen", "CANTEEN", "E", 1, 395, 308, "offices", "checkpoint"),
    place("field_safety", "Field Safety Area", "SAFETY-FIELD", "JPDD", 1, 795, 325, "safety", "checkpoint", { qrCode: "ILINK_FIELD", initialHeading: 270 }),
    place("west_safety", "West Safety Area", "SAFETY-WEST", "B", 1, 62, 348, "safety", "checkpoint", { qrCode: "ILINK_WEST" }),
    place("south_safety", "South Safety Area", "SAFETY-SOUTH", "C", 1, 555, 508, "safety", "checkpoint", { qrCode: "ILINK_SOUTH" }),
    place("entry_stairs", "Entrance Stairs", "STAIRS", "F", 1, 950, 400, "offices", "stairs", { qrCode: "ILINK_STAIRS" }),
    place("jpdd_stairs", "JPDD Stairs", "JPDD-STAIRS", "JPDD", 1, 863, 155, "offices", "stairs", { qrCode: "ILINK_JPDD" }),

    // ---- Zone B ----
    place("b104", "JHS Classroom B104", "B104", "B", 1, 111, 150, "classrooms"),
    place("b103", "JHS Classroom B103", "B103", "B", 1, 156, 150, "classrooms"),
    place("b102", "JHS Classroom B102", "B102", "B", 1, 201, 150, "classrooms"),
    place("b101", "JHS Classroom B101", "B101", "B", 1, 246, 150, "classrooms"),
    place("restroom_b_m", "Restroom Male (Zone B)", "CR-B-M", "B", 1, 285, 140, "restrooms"),
    place("restroom_b_f", "Restroom Female (Zone B)", "CR-B-F", "B", 1, 295, 162, "restrooms"),
    place("b105", "HS Faculty Room (B105)", "B105", "B", 1, 111, 215, "offices"),
    place("b106", "HS Principal Office (B106)", "B106", "B", 1, 111, 255, "offices"),
    place("b107", "Classroom B107", "B107", "B", 1, 111, 298, "classrooms"),

    // ---- Zone A ----
    place("carpentry", "Carpentry Shop", "CARPENTRY", "A", 1, 348, 140, "labs"),
    place("chemistry_lab", "Chemistry Lab", "CHEM-LAB", "A", 1, 401, 142, "labs"),
    place("science_lab_a108", "Science Lab (A108)", "A108", "A", 1, 393, 165, "labs"),
    place("a107", "Classroom A107", "A107", "A", 1, 439, 168, "classrooms"),
    place("a106", "Classroom A106", "A106", "A", 1, 465, 165, "classrooms"),
    place("a105", "Classroom A105", "A105", "A", 1, 491, 165, "classrooms"),
    place("a104", "Classroom A104", "A104", "A", 1, 526, 165, "classrooms"),
    place("a103", "Classroom A103", "A103", "A", 1, 562, 165, "classrooms"),
    place("a102", "Classroom A102", "A102", "A", 1, 597, 165, "classrooms"),

    // ---- JPDD (only the rooms printed on the plan) ----
    place("jpdd_309", "JPDD 309", "JPDD 309", "JPDD", 3, 699, 133, "classrooms"),
    place("jpdd_308", "JPDD 308", "JPDD 308", "JPDD", 3, 740, 133, "classrooms"),
    place("jpdd_307", "JPDD 307", "JPDD 307", "JPDD", 3, 783, 133, "classrooms"),
    place("jpdd_306", "JPDD 306", "JPDD 306", "JPDD", 3, 827, 133, "classrooms"),
    place("jpdd_209", "JPDD 209", "JPDD 209", "JPDD", 2, 699, 156, "classrooms"),
    place("jpdd_208", "JPDD 208", "JPDD 208", "JPDD", 2, 740, 156, "classrooms"),
    place("jpdd_207", "JPDD 207", "JPDD 207", "JPDD", 2, 783, 156, "classrooms"),
    place("jpdd_206", "JPDD 206", "JPDD 206", "JPDD", 2, 827, 156, "classrooms"),
    place("jpdd_109", "JPDD 109", "JPDD 109", "JPDD", 1, 699, 180, "classrooms"),
    place("jpdd_108", "JPDD 108", "JPDD 108", "JPDD", 1, 740, 180, "classrooms"),
    place("jpdd_107", "JPDD 107", "JPDD 107", "JPDD", 1, 783, 180, "classrooms"),
    place("jpdd_106", "JPDD 106", "JPDD 106", "JPDD", 1, 827, 180, "classrooms"),
    place("jpdd_it", "JPDD IT Room", "IT ROOM", "JPDD", 1, 882, 142, "labs"),
    place("restroom_jpdd", "Restroom JPDD", "CR-J", "JPDD", 1, 904, 148, "restrooms"),

    // ---- Zone E north (labs) and finance ----
    place("hrmt_lab", "HRMT Training Laboratory (E106)", "E106", "E", 1, 471, 230, "labs"),
    place("comlab_1", "Computer Laboratory 1 (E107)", "E107", "E", 1, 523, 230, "labs"),
    place("comlab_2", "Computer Laboratory 2 (E108)", "E108", "E", 1, 571, 230, "labs"),
    place("security_lab", "Security Lab (E109)", "E109", "E", 1, 620, 230, "labs"),
    place("rotc_office", "ROTC Office (E110)", "E110", "E", 1, 662, 228, "offices"),
    place("business_office", "Business Office / Cashier (E111)", "E111", "E", 1, 704, 256, "offices"),

    // ---- Zone D ----
    place("hs_library_d", "High School Library (D101)", "D101", "D", 1, 224, 305, "offices"),
    place("d102", "Classroom D102", "D102", "D", 1, 274, 305, "classrooms"),
    place("d103", "Classroom D103", "D103", "D", 1, 324, 305, "classrooms"),
    place("d104", "Classroom D104", "D104", "D", 1, 224, 360, "classrooms"),
    place("d105", "Classroom D105", "D105", "D", 1, 274, 360, "classrooms"),
    place("d106", "Classroom D106", "D106", "D", 1, 324, 360, "classrooms"),

    // ---- Zone E south classrooms and faculty ----
    place("e101", "Classroom E101", "E101", "E", 1, 478, 405, "classrooms"),
    place("e102", "Classroom E102", "E102", "E", 1, 517, 400, "classrooms"),
    place("e103", "Classroom E103", "E103", "E", 1, 568, 400, "classrooms"),
    place("e104", "Classroom E104", "E104", "E", 1, 619, 400, "classrooms"),
    place("gso_office", "GSO Office (E105)", "E105", "E", 1, 662, 400, "offices"),
    place("extension_e115", "Extension & Research Office (E115)", "E115", "E", 1, 471, 438, "offices"),
    place("archive_e114", "Archive (E114)", "E114", "E", 1, 527, 438, "offices"),
    place("vpaa_room", "VPAA Room (E113)", "E113", "E", 1, 570, 438, "offices"),
    place("faculty_college", "Faculty Room College (E112)", "E112", "E", 1, 635, 438, "offices"),

    // ---- Zone C ----
    place("automotive_lab_c101", "Automotive Laboratory (C101)", "C101", "C", 1, 111, 436, "labs"),
    place("c102", "P.E. Room (C102)", "C102", "C", 1, 151, 484, "classrooms"),
    place("c103", "HS TLE Lab (C103)", "C103", "C", 1, 187, 484, "labs"),
    place("c104", "Classroom C104", "C104", "C", 1, 238, 484, "classrooms"),
    place("c105", "Classroom C105", "C105", "C", 1, 270, 484, "classrooms"),
    place("school_clinic_c106", "School Clinic (C106)", "C106", "C", 1, 304, 484, "safety"),
    place("c107", "Classroom C107", "C107", "C", 1, 337, 484, "classrooms"),
    place("c108", "Classroom C108", "C108", "C", 1, 377, 484, "classrooms"),
    place("c109", "Driving Area (C109)", "C109", "C", 1, 407, 484, "offices"),
    place("c110", "VDD Office (C110)", "C110", "C", 1, 432, 470, "offices"),

    // ---- Zone F ----
    place("college_library", "College Library", "LIB-F", "F", 1, 728, 440, "offices"),
    place("f204", "Classroom F204", "F204", "F", 2, 772, 428, "classrooms"),
    place("f203", "Classroom F203", "F203", "F", 2, 796, 428, "classrooms"),
    place("osas_office", "OSAS Office", "OSAS", "F", 2, 820, 428, "offices"),
    place("tech_voc_office", "Tech Voc Office", "TECH VOC", "F", 2, 842, 428, "offices"),
    place("f104", "Classroom F104", "F104", "F", 1, 719, 458, "classrooms"),
    place("f103", "Classroom F103", "F103", "F", 1, 755, 458, "classrooms"),
    place("f102", "Classroom F102", "F102", "F", 1, 792, 458, "classrooms"),
    place("f101", "Classroom F101", "F101", "F", 1, 827, 458, "classrooms"),

    // ---- Hallway spine (not searchable) ----
    hall("h_b104", 111, 198), hall("h_b103", 156, 198), hall("h_b102", 201, 198),
    hall("h_b101", 246, 198, 1, { qrCode: "ILINK_HALL_B", name: "Zone B hallway" }),
    hall("h_crb", 300, 198), hall("h_carp", 348, 198), hall("h_chem", 401, 198), hall("h_sci", 393, 198),
    hall("h_a107", 439, 198), hall("h_a106", 465, 198),
    hall("h_a105", 491, 198, 1, { qrCode: "ILINK_HALL_A", name: "Zone A hallway" }), hall("h_a104", 526, 198),
    hall("h_a103", 562, 198), hall("h_a102", 597, 198), hall("h_aj", 650, 198),
    hall("h_j109", 699, 198), hall("h_j108", 740, 198), hall("h_j107", 783, 198), hall("h_j106", 827, 198),

    hall("h_b105", 150, 215), hall("h_b106", 150, 255), hall("h_b107", 150, 298),
    hall("h_ws", 150, 348), hall("h_c101", 150, 436),
    hall("h_cwest", 150, 500, 1, { qrCode: "ILINK_HALL_C", name: "Zone C hallway" }),

    hall("h_d_w", 170, 332), hall("h_d1", 224, 332),
    hall("h_d2", 274, 332, 1, { qrCode: "ILINK_HALL_D", name: "Zone D hallway" }), hall("h_d3", 324, 332),

    hall("h_e106", 471, 258),
    hall("h_e107", 523, 258, 1, { qrCode: "ILINK_COMLAB" }), hall("h_e108", 571, 258), hall("h_e109", 620, 258), hall("h_e110", 662, 258),
    hall("h_fin", 704, 285, 1, { qrCode: "ILINK_FINANCE" }),

    hall("h_e101", 478, 372), hall("h_e102", 517, 372),
    hall("h_e103", 568, 372, 1, { qrCode: "ILINK_HALL_E", name: "Zone E hallway" }),
    hall("h_e104", 619, 372), hall("h_e105", 662, 372), hall("h_e105s", 662, 482),

    hall("h_c102", 151, 500), hall("h_c103", 187, 500), hall("h_c104", 238, 500), hall("h_c105", 270, 500),
    hall("h_clinic", 304, 500, 1, { qrCode: "ILINK_CLINIC" }),
    hall("h_c107", 337, 500), hall("h_c108", 377, 500), hall("h_c109", 407, 500), hall("h_c110", 432, 500),

    hall("h_e115", 471, 482), hall("h_e114", 527, 482), hall("h_vpaa", 570, 482), hall("h_fac", 635, 482),
    hall("h_lib", 728, 482, 1, { qrCode: "ILINK_LIBRARY" }),
    hall("h_f104", 719, 482), hall("h_f103", 755, 482), hall("h_f102", 792, 482), hall("h_f101", 827, 482),

    hall("h_f204", 772, 405, 2),
    hall("h_f203", 796, 405, 2, { qrCode: "ILINK_HALL_F2", name: "Building F, 2nd floor" }),
    hall("h_osas", 820, 405, 2), hall("h_tech", 842, 405, 2),

    hall("h_j209", 699, 156, 2), hall("h_j208", 740, 156, 2),
    hall("h_j207", 783, 156, 2, { qrCode: "ILINK_HALL_J2", name: "JPDD 2nd floor" }), hall("h_j206", 827, 156, 2),
    hall("h_j309", 699, 133, 3), hall("h_j308", 740, 133, 3),
    hall("h_j307", 783, 133, 3, { qrCode: "ILINK_HALL_J3", name: "JPDD 3rd floor" }), hall("h_j306", 827, 133, 3),
    hall("h_sub", 948, 380)
];

function chain(ids) {
    const edges = [];
    for (let i = 0; i < ids.length - 1; i++) edges.push([ids[i], ids[i + 1]]);
    return edges;
}

const CAMPUS_EDGES = [
    // North pathway under B, A, and JPDD floor 1
    ...chain(["h_b104", "h_b103", "h_b102", "h_b101", "h_crb", "h_carp", "h_sci", "h_chem", "h_a107", "h_a106", "h_a105", "h_a104", "h_a103", "h_a102", "h_aj", "h_j109", "h_j108", "h_j107", "h_j106"]),
    // West spine
    ...chain(["h_b103", "h_b105", "h_b106", "h_b107", "h_ws", "h_c101", "h_cwest"]),
    // Through D, canteen, stage, lobby
    ...chain(["h_b107", "h_d_w", "h_d1", "h_d2", "h_d3", "school_canteen", "stage", "school_lobby"]),
    // ComLab corridor, then down into the lobby and across to the field
    ...chain(["h_e106", "h_e107", "h_e108", "h_e109", "h_e110"]),
    ["h_aj", "h_e110"],
    ["h_e108", "school_lobby"],
    ...chain(["h_e110", "h_fin", "field_safety", "h_sub", "entry_stairs", "guard_house"]),
    ["school_lobby", "h_fin"],
    // E101–E105 corridor above the red classrooms
    ...chain(["h_e101", "h_e102", "h_e103", "h_e104", "h_e105", "h_e105s"]),
    ["h_e103", "school_lobby"],
    // Bottom pathway: C rooms, faculty, library, F, exit, gate
    ...chain(["h_cwest", "h_c102", "h_c103", "h_c104", "h_c105", "h_clinic", "h_c107", "h_c108", "h_c109", "h_c110", "h_e115", "h_e114", "h_vpaa", "h_fac", "h_e105s", "h_lib", "h_f104", "h_f103", "h_f102", "h_f101", "exit_gate", "guard_house"]),
    // Building F second floor, reached from the entrance stairs
    ...chain(["h_f204", "h_f203", "h_osas", "h_tech", "entry_stairs"]),
    // JPDD upper floors, reached only from the JPDD stairs
    ...chain(["h_j209", "h_j208", "h_j207", "h_j206"]),
    ...chain(["h_j309", "h_j308", "h_j307", "h_j306"]),
    ["h_j106", "jpdd_stairs"],
    ["jpdd_stairs", "h_j206"],
    ["jpdd_stairs", "h_j306"],

    // Doors: room → hallway only. Routes never pass through another room.
    ["b104", "h_b104"], ["b103", "h_b103"], ["b102", "h_b102"], ["b101", "h_b101"],
    ["restroom_b_m", "h_crb"], ["restroom_b_f", "h_crb"],
    ["b105", "h_b105"], ["b106", "h_b106"], ["b107", "h_b107"],
    ["west_safety", "h_ws"],
    ["carpentry", "h_carp"], ["chemistry_lab", "h_chem"], ["science_lab_a108", "h_sci"],
    ["a107", "h_a107"], ["a106", "h_a106"], ["a105", "h_a105"], ["a104", "h_a104"],
    ["a103", "h_a103"], ["a102", "h_a102"],
    ["jpdd_109", "h_j109"], ["jpdd_108", "h_j108"], ["jpdd_107", "h_j107"], ["jpdd_106", "h_j106"],
    ["jpdd_209", "h_j209"], ["jpdd_208", "h_j208"], ["jpdd_207", "h_j207"], ["jpdd_206", "h_j206"],
    ["jpdd_309", "h_j309"], ["jpdd_308", "h_j308"], ["jpdd_307", "h_j307"], ["jpdd_306", "h_j306"],
    ["jpdd_it", "jpdd_stairs"], ["restroom_jpdd", "jpdd_stairs"],
    ["hrmt_lab", "h_e106"], ["comlab_1", "h_e107"], ["comlab_2", "h_e108"],
    ["security_lab", "h_e109"], ["rotc_office", "h_e110"], ["business_office", "h_fin"],
    ["hs_library_d", "h_d1"], ["d104", "h_d1"],
    ["d102", "h_d2"], ["d105", "h_d2"],
    ["d103", "h_d3"], ["d106", "h_d3"],
    ["e101", "h_e101"], ["e102", "h_e102"], ["e103", "h_e103"], ["e104", "h_e104"], ["gso_office", "h_e105"],
    ["extension_e115", "h_e115"], ["archive_e114", "h_e114"], ["vpaa_room", "h_vpaa"], ["faculty_college", "h_fac"],
    ["south_safety", "h_vpaa"],
    ["automotive_lab_c101", "h_c101"],
    ["c102", "h_c102"], ["c103", "h_c103"], ["c104", "h_c104"], ["c105", "h_c105"],
    ["school_clinic_c106", "h_clinic"], ["c107", "h_c107"], ["c108", "h_c108"], ["c109", "h_c109"], ["c110", "h_c110"],
    ["college_library", "h_lib"],
    ["f104", "h_f104"], ["f103", "h_f103"], ["f102", "h_f102"], ["f101", "h_f101"],
    ["f204", "h_f204"], ["f203", "h_f203"], ["osas_office", "h_osas"], ["tech_voc_office", "h_tech"]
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
    const scale = CAMPUS_CONFIG.pixelsToMeters || 0.161;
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
