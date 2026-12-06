/**
 * Campus AR Navigation System
 * Dijkstra Shortest Path Algorithm & Turn-by-Turn Instruction Generator
 */

class CampusGraph {
    constructor(nodes = [], edges = []) {
        this.nodes = new Map(); // id -> node object
        this.adjacency = new Map(); // id -> [{ targetId, distance }]
        this.init(nodes, edges);
    }

    init(nodes, edges) {
        this.nodes.clear();
        this.adjacency.clear();

        nodes.forEach(node => {
            this.nodes.set(node.id, node);
            this.adjacency.set(node.id, []);
        });

        edges.forEach(edge => {
            const u = edge.from;
            const v = edge.to;
            const nodeU = this.nodes.get(u);
            const nodeV = this.nodes.get(v);

            if (nodeU && nodeV) {
                // Compute true geographic distance in meters using Haversine formula
                const dist = edge.distance || CampusGraph.haversineDistance(
                    nodeU.lat, nodeU.lng,
                    nodeV.lat, nodeV.lng
                );

                this.adjacency.get(u).push({ targetId: v, distance: dist });
                this.adjacency.get(v).push({ targetId: u, distance: dist }); // Undirected pedestrian paths
            }
        });
    }

    /**
     * Dijkstra's Algorithm: Finds optimal shortest path from startNodeId to targetNodeId
     */
    findShortestPath(startNodeId, targetNodeId) {
        if (!this.nodes.has(startNodeId) || !this.nodes.has(targetNodeId)) {
            console.error("Invalid start or end node ID", { startNodeId, targetNodeId });
            return null;
        }

        if (startNodeId === targetNodeId) {
            const node = this.nodes.get(startNodeId);
            return {
                path: [startNodeId],
                nodes: [node],
                totalDistance: 0,
                walkingTimeSeconds: 0,
                instructions: [{
                    text: `You have arrived at ${node.name}.`,
                    icon: 'fa-location-dot',
                    distance: 0,
                    bearing: 0
                }]
            };
        }

        const distances = new Map();
        const previous = new Map();
        const unvisited = new Set();

        this.nodes.forEach((_, id) => {
            distances.set(id, Infinity);
            previous.set(id, null);
            unvisited.add(id);
        });

        distances.set(startNodeId, 0);

        while (unvisited.size > 0) {
            // Find node with minimum distance in unvisited set
            let current = null;
            let minDistance = Infinity;

            for (const id of unvisited) {
                const dist = distances.get(id);
                if (dist < minDistance) {
                    minDistance = dist;
                    current = id;
                }
            }

            if (current === null || minDistance === Infinity) break;
            if (current === targetNodeId) break; // Destination reached!

            unvisited.delete(current);

            const neighbors = this.adjacency.get(current) || [];
            for (const neighbor of neighbors) {
                if (!unvisited.has(neighbor.targetId)) continue;

                const tentativeDistance = distances.get(current) + neighbor.distance;
                if (tentativeDistance < distances.get(neighbor.targetId)) {
                    distances.set(neighbor.targetId, tentativeDistance);
                    previous.set(neighbor.targetId, current);
                }
            }
        }

        // Reconstruct path
        const path = [];
        let curr = targetNodeId;
        while (curr !== null) {
            path.unshift(curr);
            curr = previous.get(curr);
        }

        if (path[0] !== startNodeId) {
            return null; // No available route
        }

        const pathNodes = path.map(id => this.nodes.get(id));
        const totalDistance = distances.get(targetNodeId);
        // Average human walking speed: 1.35 m/s (~4.8 km/h)
        const walkingTimeSeconds = Math.round(totalDistance / 1.35);

        const instructions = this.generateInstructions(pathNodes);

        return {
            path,
            nodes: pathNodes,
            totalDistance: Math.round(totalDistance),
            walkingTimeSeconds,
            walkingTimeMinutes: Math.max(1, Math.round(walkingTimeSeconds / 60)),
            instructions
        };
    }

    /**
     * Converts a series of graph nodes into rich, landmark-based turn-by-turn guidance
     */
    generateInstructions(pathNodes) {
        if (pathNodes.length < 2) return [];

        const getLm = (n, lang = 'en') => {
            if (!n) return '';
            if (lang === 'tl') return n.landmark_tl || n.landmark || n.name;
            return n.landmark || n.name;
        };

        const instructions = [];
        let currentBearing = CampusGraph.calculateBearing(
            pathNodes[0].lat, pathNodes[0].lng,
            pathNodes[1].lat, pathNodes[1].lng
        );

        // First step (Depart)
        const firstDist = CampusGraph.haversineDistance(
            pathNodes[0].lat, pathNodes[0].lng,
            pathNodes[1].lat, pathNodes[1].lng
        );

        const startNameEn = getLm(pathNodes[0], 'en');
        const startNameTl = getLm(pathNodes[0], 'tl');
        const nextNameEn = getLm(pathNodes[1], 'en');
        const nextNameTl = getLm(pathNodes[1], 'tl');

        instructions.push({
            step: 1,
            action: 'depart',
            text: `Start from ${startNameEn} and head towards ${nextNameEn}`,
            text_tl: `Magsimula sa ${startNameTl} at tumungo papuntang ${nextNameTl}`,
            landmark: startNameEn,
            landmark_tl: startNameTl,
            targetLandmark: nextNameEn,
            targetLandmark_tl: nextNameTl,
            distance: Math.round(firstDist),
            bearing: currentBearing,
            icon: 'fa-arrow-up',
            node: pathNodes[0],
            targetNode: pathNodes[1]
        });

        for (let i = 1; i < pathNodes.length - 1; i++) {
            const prev = pathNodes[i - 1];
            const curr = pathNodes[i];
            const next = pathNodes[i + 1];

            const legDist = CampusGraph.haversineDistance(curr.lat, curr.lng, next.lat, next.lng);
            const inBearing = CampusGraph.calculateBearing(prev.lat, prev.lng, curr.lat, curr.lng);
            const outBearing = CampusGraph.calculateBearing(curr.lat, curr.lng, next.lat, next.lng);

            // Relative turn angle in degrees (-180 to +180)
            let angleDiff = outBearing - inBearing;
            while (angleDiff < -180) angleDiff += 360;
            while (angleDiff > 180) angleDiff -= 360;

            const currLmEn = getLm(curr, 'en');
            const currLmTl = getLm(curr, 'tl');
            const nextLmEn = getLm(next, 'en');
            const nextLmTl = getLm(next, 'tl');

            let turnAction = 'straight';
            let turnText = `Continue straight past ${currLmEn} towards ${nextLmEn}`;
            let turnTextTl = `Magpatuloy nang diretso lagpas ng ${currLmTl} papuntang ${nextLmTl}`;
            let turnIcon = 'fa-arrow-up';

            if (angleDiff > 45 && angleDiff <= 135) {
                turnAction = 'right';
                turnText = `Turn right beside ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Lumiko pakanan sa may ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-turn-up fa-rotate-90';
            } else if (angleDiff > 135) {
                turnAction = 'sharp-right';
                turnText = `Make a sharp right near ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Kabigin pakanan sa tabi ng ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-rotate-right';
            } else if (angleDiff < -45 && angleDiff >= -135) {
                turnAction = 'left';
                turnText = `Turn left beside ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Lumiko pakaliwa sa may ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-turn-down fa-rotate-90';
            } else if (angleDiff < -135) {
                turnAction = 'sharp-left';
                turnText = `Make a sharp left near ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Kabigin pakaliwa sa tabi ng ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-rotate-left';
            } else if (angleDiff > 20) {
                turnAction = 'slight-right';
                turnText = `Bear slightly right past ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Bahagyang kumanan lagpas ng ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-trend-up';
            } else if (angleDiff < -20) {
                turnAction = 'slight-left';
                turnText = `Bear slightly left past ${currLmEn} towards ${nextLmEn}`;
                turnTextTl = `Bahagyang kumaliwa lagpas ng ${currLmTl} papuntang ${nextLmTl}`;
                turnIcon = 'fa-arrow-trend-down';
            }

            instructions.push({
                step: i + 1,
                action: turnAction,
                text: turnText,
                text_tl: turnTextTl,
                landmark: currLmEn,
                landmark_tl: currLmTl,
                targetLandmark: nextLmEn,
                targetLandmark_tl: nextLmTl,
                distance: Math.round(legDist),
                bearing: outBearing,
                icon: turnIcon,
                node: curr,
                targetNode: next
            });
        }

        // Final arrival step
        const destination = pathNodes[pathNodes.length - 1];
        const destLmEn = getLm(destination, 'en');
        const destLmTl = getLm(destination, 'tl');
        instructions.push({
            step: pathNodes.length,
            action: 'arrive',
            text: `You have arrived at your destination: ${destination.name}! (near ${destLmEn})`,
            text_tl: `Nakarating ka na sa iyong destinasyon: ${destination.name}! (sa may ${destLmTl})`,
            landmark: destLmEn,
            landmark_tl: destLmTl,
            targetLandmark: destLmEn,
            targetLandmark_tl: destLmTl,
            distance: 0,
            bearing: 0,
            icon: 'fa-flag-checkered',
            node: destination,
            targetNode: destination
        });

        return instructions;
    }

    /**
     * Find node by QR checkpoint code or node id
     */
    findNodeByQRCode(qrCode) {
        if (!qrCode) return null;
        const cleanCode = qrCode.trim().toUpperCase();
        for (const [id, node] of this.nodes.entries()) {
            if (node.qr_code && node.qr_code.toUpperCase() === cleanCode) {
                return node;
            }
        }
        for (const [id, node] of this.nodes.entries()) {
            if (id.toUpperCase() === cleanCode || id.toUpperCase() === 'N_' + cleanCode) {
                return node;
            }
        }
        return null;
    }

    /**
     * Find nearest graph node to any given GPS coordinate
     */
    findNearestNode(lat, lng) {
        let nearest = null;
        let minDistance = Infinity;

        this.nodes.forEach(node => {
            const dist = CampusGraph.haversineDistance(lat, lng, node.lat, node.lng);
            if (dist < minDistance) {
                minDistance = dist;
                nearest = node;
            }
        });

        return { node: nearest, distance: minDistance };
    }

    /**
     * Haversine formula: Calculates great-circle distance between two points in meters
     */
    static haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth radius in meters
        const phi1 = lat1 * Math.PI / 180;
        const phi2 = lat2 * Math.PI / 180;
        const deltaPhi = (lat2 - lat1) * Math.PI / 180;
        const deltaLambda = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
                  Math.cos(phi1) * Math.cos(phi2) *
                  Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    /**
     * Calculates initial azimuth/bearing from point 1 to point 2 (0 - 360 degrees)
     */
    static calculateBearing(lat1, lon1, lat2, lon2) {
        const phi1 = lat1 * Math.PI / 180;
        const phi2 = lat2 * Math.PI / 180;
        const lambda1 = lon1 * Math.PI / 180;
        const lambda2 = lon2 * Math.PI / 180;

        const y = Math.sin(lambda2 - lambda1) * Math.cos(phi2);
        const x = Math.cos(phi1) * Math.sin(phi2) -
                  Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda2 - lambda1);
        const theta = Math.atan2(y, x);

        return (theta * 180 / Math.PI + 360) % 360;
    }
}

window.CampusGraph = CampusGraph;
