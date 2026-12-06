/**
 * Campus GPS & AR Simulator
 * Allows full testing of Dijkstra routing, real-time GPS tracking, and AR compass arrows
 * without needing to physically walk around campus. Ideal for desktop demos, defense, and testing!
 */

class CampusSimulator {
    constructor(app) {
        this.app = app;
        this.isAutoWalking = false;
        this.autoWalkTimer = null;
        this.walkSpeedMs = 1200; // time per step
        this.simulatedHeading = 0;
        this.routeStepIndex = 0;
    }

    /**
     * Teleport user to a specific node or coordinate
     */
    teleportTo(lat, lng, name = "Custom Location") {
        this.app.setUserLocation(lat, lng, true);
    }

    /**
     * Start auto-walking along the currently active Dijkstra route
     */
    startAutoWalk() {
        if (!this.app.currentRoute || !this.app.currentRoute.nodes) {
            alert("Please calculate a route first before starting simulation!");
            return;
        }

        if (this.isAutoWalking) {
            this.stopAutoWalk();
            return;
        }

        this.isAutoWalking = true;
        this.routeStepIndex = 0;
        const nodes = this.app.currentRoute.nodes;

        const btn = document.getElementById('btn-sim-autowalk');
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-pause"></i> Pause Walk`;
            btn.classList.add('btn-sim-active');
        }

        const stepThroughRoute = () => {
            if (!this.isAutoWalking || this.routeStepIndex >= nodes.length) {
                this.stopAutoWalk();
                return;
            }

            const currNode = nodes[this.routeStepIndex];
            this.app.setUserLocation(currNode.lat, currNode.lng, true);

            // Compute heading towards next node
            if (this.routeStepIndex < nodes.length - 1) {
                const nextNode = nodes[this.routeStepIndex + 1];
                const bearing = CampusGraph.calculateBearing(
                    currNode.lat, currNode.lng,
                    nextNode.lat, nextNode.lng
                );
                this.setHeading(bearing);
            }

            // Advance step
            this.routeStepIndex++;

            if (this.routeStepIndex < nodes.length) {
                this.autoWalkTimer = setTimeout(stepThroughRoute, this.walkSpeedMs);
            } else {
                this.stopAutoWalk();
                // Play arrival sound/speech
                if (this.app.voice) {
                    this.app.voice.speak(`You have arrived at ${nodes[nodes.length - 1].name}!`);
                }
            }
        };

        stepThroughRoute();
    }

    /**
     * Advance one single step along the route
     */
    stepForward() {
        if (!this.app.currentRoute || !this.app.currentRoute.nodes) return;
        const nodes = this.app.currentRoute.nodes;

        if (this.routeStepIndex < nodes.length - 1) {
            this.routeStepIndex++;
            const nextNode = nodes[this.routeStepIndex];
            this.app.setUserLocation(nextNode.lat, nextNode.lng, true);

            if (this.routeStepIndex < nodes.length - 1) {
                const targetNode = nodes[this.routeStepIndex + 1];
                const bearing = CampusGraph.calculateBearing(
                    nextNode.lat, nextNode.lng,
                    targetNode.lat, targetNode.lng
                );
                this.setHeading(bearing);
            }
        }
    }

    stopAutoWalk() {
        this.isAutoWalking = false;
        if (this.autoWalkTimer) {
            clearTimeout(this.autoWalkTimer);
            this.autoWalkTimer = null;
        }

        const btn = document.getElementById('btn-sim-autowalk');
        if (btn) {
            btn.innerHTML = `<i class="fa-solid fa-play"></i> Auto-Walk Route`;
            btn.classList.remove('btn-sim-active');
        }
    }

    /**
     * Manually update the simulated compass heading
     */
    setHeading(deg) {
        this.simulatedHeading = (deg + 360) % 360;

        const slider = document.getElementById('sim-heading-slider');
        const label = document.getElementById('sim-heading-value');
        if (slider) slider.value = Math.round(this.simulatedHeading);
        if (label) label.textContent = `${Math.round(this.simulatedHeading)}°`;

        if (this.app.arEngine) {
            this.app.arEngine.setSimulatedHeading(this.simulatedHeading);
        }
        if (this.app.mapController) {
            this.app.mapController.updateUserHeading(this.simulatedHeading);
        }
    }
}

window.CampusSimulator = CampusSimulator;
