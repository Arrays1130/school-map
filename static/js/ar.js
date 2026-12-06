/**
 * Campus AR Navigation Engine
 * Real-time Camera Viewfinder + Compass Sensor Tracking + 3D Augmented Reality Directional Arrows
 * "AR + GPS + Dijkstra's Algorithm = Real-time AR arrows guiding you to any building"
 */

class CampusAREngine {
    constructor(options = {}) {
        this.videoElement = options.videoElement || null;
        this.overlayElement = options.overlayElement || null;
        this.compassStrip = options.compassStrip || null;
        this.activeRoute = null;
        this.currentStepIndex = 0;
        
        // Sensor states
        this.userHeading = 0; // 0 to 360 (degrees from North)
        this.userLocation = options.initialLocation || { lat: 7.2084652, lng: 124.5390102 };
        this.devicePitch = 0; // Device tilt up/down (beta)
        this.deviceRoll = 0;  // Device tilt left/right (gamma)
        
        this.stream = null;
        this.isRunning = false;
        this.isSimulated = false;
        
        // Animation loop ID
        this.animFrameId = null;

        // Sound / Speech synthesizer callback
        this.onStepAdvance = options.onStepAdvance || null;
        this.onArrival = options.onArrival || null;
        this.onHeadingChange = options.onHeadingChange || null;

        this.initSensors();
    }

    /**
     * Start Camera & Sensor Feed
     */
    async start() {
        if (this.isRunning) return;

        try {
            // Request back-facing camera
            const constraints = {
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: false
            };

            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            if (this.videoElement) {
                this.videoElement.srcObject = this.stream;
                await this.videoElement.play();
            }
        } catch (err) {
            console.warn("Camera access failed or unavailable (using simulated AR mode):", err);
            this.showSimulatedCameraBackground();
        }

        this.isRunning = true;
        this.renderLoop();
    }

    /**
     * Stop Camera & Sensors
     */
    stop() {
        this.isRunning = false;
        if (this.animFrameId) {
            cancelAnimationFrame(this.animFrameId);
            this.animFrameId = null;
        }

        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }

        if (this.videoElement) {
            this.videoElement.srcObject = null;
        }
    }

    /**
     * Set up device compass and gyro sensors
     */
    initSensors() {
        const handleOrientation = (e) => {
            if (this.isSimulated) return;

            // iOS WebKit Compass Heading
            if (e.webkitCompassHeading !== undefined) {
                this.userHeading = e.webkitCompassHeading;
            } else if (e.alpha !== null) {
                // Android / Chrome standard alpha (0 is north if absolute event)
                this.userHeading = (360 - e.alpha) % 360;
            }

            if (e.beta !== null) this.devicePitch = e.beta;
            if (e.gamma !== null) this.deviceRoll = e.gamma;

            if (this.onHeadingChange) {
                this.onHeadingChange(this.userHeading);
            }
        };

        // Standard DeviceOrientation
        if (window.DeviceOrientationEvent) {
            window.addEventListener('deviceorientationabsolute', handleOrientation, true);
            window.addEventListener('deviceorientation', handleOrientation, true);
        }
    }

    /**
     * Request permission on iOS 13+ devices
     */
    async requestOrientationPermission() {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
            try {
                const response = await DeviceOrientationEvent.requestPermission();
                return response === 'granted';
            } catch (e) {
                console.warn("DeviceOrientation permission error:", e);
                return false;
            }
        }
        return true;
    }

    /**
     * Fallback simulated camera background for laptop/desktop development
     */
    showSimulatedCameraBackground() {
        if (this.videoElement) {
            this.videoElement.style.display = 'none';
        }
        const container = document.getElementById('ar-viewport');
        if (container) {
            container.classList.add('simulated-camera-bg');
        }
    }

    /**
     * Attach an active Dijkstra route to the AR engine
     */
    setRoute(route, currentStep = 0) {
        this.activeRoute = route;
        this.currentStepIndex = currentStep;
        this.updateHUD();
    }

    /**
     * Update current user GPS location (from Geolocation API or Simulator)
     */
    updateUserLocation(lat, lng) {
        this.userLocation = { lat, lng };

        if (!this.activeRoute || !this.activeRoute.nodes || this.activeRoute.nodes.length === 0) return;

        // Check distance to next target node
        const targetNode = this.getCurrentTargetNode();
        if (targetNode) {
            const dist = CampusGraph.haversineDistance(
                this.userLocation.lat, this.userLocation.lng,
                targetNode.lat, targetNode.lng
            );

            // If within 6 meters of waypoint, automatically advance to next waypoint!
            if (dist < 6 && this.currentStepIndex < this.activeRoute.nodes.length - 1) {
                this.advanceToNextStep();
            } else if (dist < 6 && this.currentStepIndex === this.activeRoute.nodes.length - 1) {
                if (this.onArrival) {
                    this.onArrival(targetNode);
                }
            }
        }
    }

    getCurrentTargetNode() {
        if (!this.activeRoute || !this.activeRoute.nodes) return null;
        const targetIdx = Math.min(this.currentStepIndex + 1, this.activeRoute.nodes.length - 1);
        return this.activeRoute.nodes[targetIdx];
    }

    getFinalDestinationNode() {
        if (!this.activeRoute || !this.activeRoute.nodes) return null;
        return this.activeRoute.nodes[this.activeRoute.nodes.length - 1];
    }

    advanceToNextStep() {
        if (!this.activeRoute) return;
        if (this.currentStepIndex < this.activeRoute.nodes.length - 1) {
            this.currentStepIndex++;
            const stepNode = this.activeRoute.nodes[this.currentStepIndex];
            if (this.onStepAdvance) {
                this.onStepAdvance(this.currentStepIndex, stepNode);
            }
            this.updateHUD();
        }
    }

    /**
     * Set simulated heading manually (from desktop slider/keys)
     */
    setSimulatedHeading(heading) {
        this.isSimulated = true;
        this.userHeading = (heading + 360) % 360;
        if (this.onHeadingChange) {
            this.onHeadingChange(this.userHeading);
        }
    }

    /**
     * Main 60fps AR Rendering Loop
     */
    renderLoop() {
        if (!this.isRunning) return;

        this.renderAROverlay();
        this.renderCompassRibbon();

        this.animFrameId = requestAnimationFrame(() => this.renderLoop());
    }

    /**
     * Projects 3D AR arrow and distance beacon in 3D world space
     */
    renderAROverlay() {
        const arrowContainer = document.getElementById('ar-3d-arrow-container');
        const beaconPin = document.getElementById('ar-floating-beacon');
        const offScreenPrompt = document.getElementById('ar-offscreen-turn-alert');
        const hudDistanceBadge = document.getElementById('ar-hud-distance-text');
        const hudStepText = document.getElementById('ar-hud-step-instruction');
        const hudIcon = document.getElementById('ar-hud-turn-icon');

        if (!this.activeRoute || !this.activeRoute.nodes) {
            if (arrowContainer) arrowContainer.style.display = 'none';
            if (beaconPin) beaconPin.style.display = 'none';
            if (offScreenPrompt) offScreenPrompt.style.display = 'none';
            return;
        }

        const targetNode = this.getCurrentTargetNode();
        const destinationNode = this.getFinalDestinationNode();
        if (!targetNode) return;

        // Calculate Bearing from user location to target node
        const targetBearing = CampusGraph.calculateBearing(
            this.userLocation.lat, this.userLocation.lng,
            targetNode.lat, targetNode.lng
        );

        // Distance in meters
        const distanceToTarget = CampusGraph.haversineDistance(
            this.userLocation.lat, this.userLocation.lng,
            targetNode.lat, targetNode.lng
        );

        // Relative angle between camera facing heading and target bearing
        // -180 to +180 degrees
        let angleDiff = targetBearing - this.userHeading;
        while (angleDiff < -180) angleDiff += 360;
        while (angleDiff > 180) angleDiff -= 360;

        // Camera horizontal field of view (~65 degrees on mobile phones)
        const hFOV = 65;
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // Update HUD text
        if (hudDistanceBadge) {
            hudDistanceBadge.textContent = distanceToTarget < 1000 
                ? `${Math.round(distanceToTarget)}m` 
                : `${(distanceToTarget / 1000).toFixed(1)}km`;
        }

        // Check if target is inside camera field of view
        const isInFieldOfView = Math.abs(angleDiff) <= (hFOV / 2);

        // Calculate horizontal screen position X (-1 to +1, where 0 is dead center)
        const screenXPercent = angleDiff / (hFOV / 2); // e.g. 0 = center, 1 = right edge, -1 = left edge
        const pixelX = (viewportWidth / 2) + (screenXPercent * (viewportWidth / 2));

        // 3D Arrow Display Logic
        if (arrowContainer) {
            arrowContainer.style.display = 'block';

            // 3D perspective pitch based on phone inclination and distance
            // Clamped pitch so arrows lie realistically on the ground plane
            const groundPitch = Math.max(35, Math.min(75, 60 + (this.devicePitch ? (this.devicePitch - 55) * 0.4 : 0)));
            
            // Yaw rotation: Arrow tilts towards the target node
            const arrowYaw = Math.max(-65, Math.min(65, angleDiff * 1.5));

            // Perspective transform for ground-projected 3D guidance arrows
            arrowContainer.style.transform = `
                perspective(800px)
                rotateX(${groundPitch}deg)
                rotateZ(${-arrowYaw}deg)
                scale(${Math.max(0.7, 1 - (distanceToTarget * 0.003))})
            `;
        }

        // Floating 3D Destination Beacon Pin
        if (beaconPin) {
            if (isInFieldOfView) {
                beaconPin.style.display = 'flex';
                // Scale beacon pin inversely proportional to distance (closer = bigger)
                const scale = Math.max(0.65, Math.min(1.4, 1.2 - (distanceToTarget * 0.01)));
                const clampedY = viewportHeight * 0.35; // floats in upper third of viewfinder

                beaconPin.style.left = `${pixelX}px`;
                beaconPin.style.top = `${clampedY}px`;
                beaconPin.style.transform = `translate(-50%, -50%) scale(${scale})`;

                const beaconDistSpan = beaconPin.querySelector('.beacon-dist');
                if (beaconDistSpan) {
                    beaconDistSpan.textContent = `${Math.round(distanceToTarget)}m`;
                }
                const beaconNameSpan = beaconPin.querySelector('.beacon-name');
                if (beaconNameSpan) {
                    beaconNameSpan.textContent = targetNode.name;
                }
            } else {
                beaconPin.style.display = 'none';
            }
        }

        // Off-screen turn warning / guidance arrow
        if (offScreenPrompt) {
            if (!isInFieldOfView) {
                offScreenPrompt.style.display = 'flex';
                const turnDirection = angleDiff > 0 ? 'Right' : 'Left';
                const turnAngle = Math.round(Math.abs(angleDiff));
                
                offScreenPrompt.innerHTML = angleDiff > 0
                    ? `<span class="turn-label">Turn ${turnDirection} (${turnAngle}°)</span> <i class="fa-solid fa-circle-arrow-right pulse-arrow"></i>`
                    : `<i class="fa-solid fa-circle-arrow-left pulse-arrow"></i> <span class="turn-label">Turn ${turnDirection} (${turnAngle}°)</span>`;
            } else {
                offScreenPrompt.style.display = 'none';
            }
        }
    }

    /**
     * Render the top smooth compass ribbon HUD (N, NE, E, SE, S, SW, W, NW)
     */
    renderCompassRibbon() {
        const compassStrip = document.getElementById('ar-compass-tape');
        const targetMarker = document.getElementById('ar-compass-target-indicator');
        const headingDisplay = document.getElementById('ar-compass-heading-deg');

        if (headingDisplay) {
            headingDisplay.textContent = `${Math.round(this.userHeading)}°`;
        }

        if (compassStrip) {
            // One full 360 degree rotation in pixels on the strip
            // Each degree is 4 pixels
            const pxPerDeg = 3.5;
            const offset = (this.userHeading % 360) * pxPerDeg;
            compassStrip.style.transform = `translateX(-${offset}px)`;
        }

        // Position target waypoint icon on compass tape
        if (targetMarker && this.activeRoute && this.activeRoute.nodes) {
            const targetNode = this.getCurrentTargetNode();
            if (targetNode) {
                const targetBearing = CampusGraph.calculateBearing(
                    this.userLocation.lat, this.userLocation.lng,
                    targetNode.lat, targetNode.lng
                );

                let diff = targetBearing - this.userHeading;
                while (diff < -180) diff += 360;
                while (diff > 180) diff -= 360;

                // Center is 50%, offset horizontally by diff
                const pxOffset = diff * 2.2;
                targetMarker.style.left = `calc(50% + ${pxOffset}px)`;
                targetMarker.style.display = 'block';
            } else {
                targetMarker.style.display = 'none';
            }
        }
    }

    /**
     * Update HUD card with turn instruction
     */
    updateHUD() {
        if (!this.activeRoute) return;

        const hudStepText = document.getElementById('ar-hud-step-instruction');
        const hudIcon = document.getElementById('ar-hud-turn-icon');
        const hudDestName = document.getElementById('ar-hud-dest-title');

        const destNode = this.getFinalDestinationNode();
        if (hudDestName && destNode) {
            hudDestName.textContent = destNode.name;
        }

        if (this.activeRoute.instructions && this.activeRoute.instructions[this.currentStepIndex]) {
            const step = this.activeRoute.instructions[this.currentStepIndex];
            if (hudStepText) hudStepText.textContent = step.text;
            if (hudIcon) {
                hudIcon.className = `fa-solid ${step.icon || 'fa-arrow-up'}`;
            }
        }
    }
}

window.CampusAREngine = CampusAREngine;
