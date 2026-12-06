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
     * Converts a series of graph nodes into rich turn-by-turn guidance
     */
    generateInstructions(pathNodes) {
        if (pathNodes.length < 2) return [];

        const instructions = [];
        let currentBearing = CampusGraph.calculateBearing(
            pathNodes[0].lat, pathNodes[0].lng,
            pathNodes[1].lat, pathNodes[1].lng
        );

        // First step
        const firstDist = CampusGraph.haversineDistance(
            pathNodes[0].lat, pathNodes[0].lng,
            pathNodes[1].lat, pathNodes[1].lng
        );

        instructions.push({
            step: 1,
            action: 'depart',
            text: `Start from ${pathNodes[0].name} and head towards ${pathNodes[1].name}`,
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

            let turnAction = 'straight';
            let turnText = `Continue straight onto ${next.name}`;
            let turnIcon = 'fa-arrow-up';

            if (angleDiff > 45 && angleDiff <= 135) {
                turnAction = 'right';
                turnText = `Turn right towards ${next.name}`;
                turnIcon = 'fa-arrow-turn-up fa-rotate-90';
            } else if (angleDiff > 135) {
                turnAction = 'sharp-right';
                turnText = `Make a sharp right towards ${next.name}`;
                turnIcon = 'fa-arrow-rotate-right';
            } else if (angleDiff < -45 && angleDiff >= -135) {
                turnAction = 'left';
                turnText = `Turn left towards ${next.name}`;
                turnIcon = 'fa-arrow-turn-down fa-rotate-90';
            } else if (angleDiff < -135) {
                turnAction = 'sharp-left';
                turnText = `Make a sharp left towards ${next.name}`;
                turnIcon = 'fa-arrow-rotate-left';
            } else if (angleDiff > 20) {
                turnAction = 'slight-right';
                turnText = `Bear slightly right towards ${next.name}`;
                turnIcon = 'fa-arrow-trend-up';
            } else if (angleDiff < -20) {
                turnAction = 'slight-left';
                turnText = `Bear slightly left towards ${next.name}`;
                turnIcon = 'fa-arrow-trend-down';
            }

            instructions.push({
                step: i + 1,
                action: turnAction,
                text: turnText,
                distance: Math.round(legDist),
                bearing: outBearing,
                icon: turnIcon,
                node: curr,
                targetNode: next
            });
        }

        // Final arrival step
        const destination = pathNodes[pathNodes.length - 1];
        instructions.push({
            step: pathNodes.length,
            action: 'arrive',
            text: `You have arrived at your destination: ${destination.name}!`,
            distance: 0,
            bearing: 0,
            icon: 'fa-flag-checkered',
            node: destination,
            targetNode: destination
        });

        return instructions;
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
