/**
 * ========================================================
 * CAMPUS GRAPH ENGINE (client side)
 * The node/edge data is injected by the Django template from
 * PostgreSQL via window.CAMPUS_NODES / window.CAMPUS_EDGES.
 * This file only provides the engine and its helpers.
 * ========================================================
 */

(function () {
    "use strict";

    const CAMPUS_CONFIG = window.CAMPUS_CONFIG || { pixelsToMeters: 0.18 };

    class CampusGraphEngine {
        constructor(nodes, edges) {
            this.nodes = new Map();
            this.adjacency = new Map();
            this.nodesList = nodes || [];
            this.edgesList = edges || [];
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
            return this.nodesList.filter(n => n.type === "room" || n.type === "checkpoint" || n.type === "stairs");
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
                    instructions: [{ type: "arrive", icon: "fa-location-dot", text: `You are already at ${node.name}`, distance: 0, node }]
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

            const pathNodeIds = [];
            let curr = targetId;
            while (curr !== undefined) {
                pathNodeIds.unshift(curr);
                curr = previous.get(curr);
            }

            if (pathNodeIds.length === 0 || pathNodeIds[0] !== startId) {
                return null;
            }

            const pathNodes = pathNodeIds.map(id => this.getNode(id));
            const totalMeters = distances.get(targetId);

            return {
                nodeIds: pathNodeIds,
                nodes: pathNodes,
                totalMeters: Math.round(totalMeters),
                instructions: this.generateInstructions(pathNodes)
            };
        }

        generateInstructions(nodes) {
            if (nodes.length <= 1) return [];
            const instructions = [];

            for (let i = 0; i < nodes.length - 1; i++) {
                const curr = nodes[i];
                const next = nodes[i + 1];
                const segDist = Math.round(Math.hypot(next.x - curr.x, next.y - curr.y) * CAMPUS_CONFIG.pixelsToMeters);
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

                instructions.push({
                    stepIndex: i,
                    type: turnType,
                    icon,
                    text,
                    distance: segDist,
                    node: next,
                    bearing: angleDeg
                });

                if (i === nodes.length - 2) {
                    instructions.push({
                        stepIndex: i + 1,
                        type: "arrive",
                        icon: "fa-location-dot",
                        text: `Arrive at destination: ${next.name}`,
                        distance: 0,
                        node: next,
                        bearing: angleDeg
                    });
                }
            }

            return instructions;
        }
    }

    window.CampusGraphEngine = CampusGraphEngine;
})();
