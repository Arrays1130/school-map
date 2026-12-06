/**
 * NAvSU 3D AR Path Renderer (Three.js WebGL Engine)
 * Renders the authentic bright red extruded 3D chevron path markers
 * and the 3D arrival pin directly in the camera viewfinder!
 */

class NAvSU3DRenderer {
    constructor(canvasContainer) {
        this.container = canvasContainer;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.chevrons = [];
        this.arrivalPin = null;
        this.userHeading = 0;
        this.targetBearing = 0;
        this.distanceMeters = 95;
        this.isRunning = false;

        this.init();
    }

    init() {
        if (!window.THREE) {
            console.warn("Three.js not loaded yet");
            return;
        }

        const width = this.container.clientWidth || window.innerWidth;
        const height = this.container.clientHeight || window.innerHeight;

        // Scene
        this.scene = new THREE.Scene();

        // Camera (FOV 60 matching typical smartphone cameras)
        this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
        this.camera.position.set(0, 1.5, 0); // eye height ~1.5m above ground

        // Renderer with alpha transparency so camera feed shows through!
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
        this.scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(5, 10, 7);
        this.scene.add(dirLight);

        // Build 3D Red Extruded Chevron Geometry
        this.createChevrons();

        // Build 3D Arrival Pin
        this.createArrivalPin();

        // Window resize
        window.addEventListener('resize', () => this.onResize());

        this.start();
    }

    createChevrons() {
        // Red chevron shape
        const shape = new THREE.Shape();
        // Chevron dimensions: width 1.8m, depth 0.9m
        shape.moveTo(0, 0.6);
        shape.lineTo(1.1, -0.4);
        shape.lineTo(0.7, -0.7);
        shape.lineTo(0, -0.15);
        shape.lineTo(-0.7, -0.7);
        shape.lineTo(-1.1, -0.4);
        shape.closePath();

        const extrudeSettings = {
            depth: 0.18, // 18cm thickness
            bevelEnabled: true,
            bevelSegments: 2,
            steps: 1,
            bevelSize: 0.03,
            bevelThickness: 0.03
        };

        const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);

        // Vibrant Red Material matching video
        const material = new THREE.MeshStandardMaterial({
            color: 0xef233c,
            roughness: 0.35,
            metalness: 0.1,
            emissive: 0x990000,
            emissiveIntensity: 0.25
        });

        // Create 4 spaced chevrons along the forward path
        // Distances ahead: 3m, 7m, 12m, 18m
        const distances = [3.2, 7.5, 12.5, 18.0];

        distances.forEach((zDist, idx) => {
            const mesh = new THREE.Mesh(geometry, material);
            // Rotate so it lies flat on the ground plane
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(0, -1.3, -zDist);
            this.scene.add(mesh);
            this.chevrons.push({ mesh, baseZ: -zDist, index: idx });
        });
    }

    createArrivalPin() {
        const pinGroup = new THREE.Group();

        // Sphere head
        const sphereGeo = new THREE.SphereGeometry(0.7, 32, 32);
        const pinMat = new THREE.MeshStandardMaterial({
            color: 0xef233c,
            roughness: 0.2,
            metalness: 0.2,
            emissive: 0xaa0000,
            emissiveIntensity: 0.4
        });
        const sphere = new THREE.Mesh(sphereGeo, pinMat);
        sphere.position.y = 1.0;
        pinGroup.add(sphere);

        // Cone stem pointing down
        const coneGeo = new THREE.ConeGeometry(0.68, 1.2, 32);
        const cone = new THREE.Mesh(coneGeo, pinMat);
        cone.rotation.x = Math.PI;
        cone.position.y = 0.4;
        pinGroup.add(cone);

        // Inner white dot
        const innerGeo = new THREE.SphereGeometry(0.28, 16, 16);
        const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const inner = new THREE.Mesh(innerGeo, innerMat);
        inner.position.set(0, 1.0, 0.45);
        pinGroup.add(inner);

        pinGroup.position.set(0, -0.5, -4.5);
        pinGroup.visible = false;
        this.scene.add(pinGroup);
        this.arrivalPin = pinGroup;
    }

    update(headingDeg, targetBearingDeg, distMeters, devicePitch = 0) {
        this.userHeading = headingDeg;
        this.targetBearing = targetBearingDeg;
        this.distanceMeters = distMeters;
        this.devicePitch = devicePitch;
    }

    renderFrame() {
        if (!this.renderer || !this.scene || !this.camera) return;

        // Angle difference (-180 to 180)
        let diff = this.targetBearing - this.userHeading;
        while (diff < -180) diff += 360;
        while (diff > 180) diff -= 360;

        const diffRad = (diff * Math.PI) / 180;
        const now = Date.now();

        // If distance is <= 10m: Show big red Arrival Pin!
        if (this.distanceMeters <= 10) {
            if (this.arrivalPin) {
                this.arrivalPin.visible = true;
                this.arrivalPin.position.x = Math.sin(diffRad) * 4.0;
                this.arrivalPin.position.z = -Math.cos(diffRad) * 4.0;
                // Gentle floating hover & spin
                this.arrivalPin.position.y = -0.3 + Math.sin(now * 0.004) * 0.15;
                this.arrivalPin.rotation.y += 0.02;
            }
            // Hide ground chevrons on arrival
            this.chevrons.forEach(c => {
                if (c && c.mesh) c.mesh.visible = false;
            });
        } else {
            if (this.arrivalPin) this.arrivalPin.visible = false;

            // Continuous forward-pulsing chevrons along path (Authentic TikTok animation)
            const speed = 0.0025; // smooth flowing speed
            this.chevrons.forEach((c, idx) => {
                if (!c || !c.mesh) return;
                c.mesh.visible = true;
                // Yaw turn towards target relative to heading
                c.mesh.rotation.x = -Math.PI / 2;
                c.mesh.rotation.z = -diffRad;

                // Lateral offset curve
                c.mesh.position.x = Math.sin(diffRad) * Math.abs(c.baseZ) * 0.6;

                // Continuous pulse forward
                const cycle = 3.5;
                const offset = ((now * speed) + idx * 0.8) % cycle;
                c.mesh.position.z = c.baseZ + offset;

                // Subtle bobbing on ground
                c.mesh.position.y = -1.3 + Math.sin((now * 0.003) + idx) * 0.03;
            });
        }

        this.renderer.render(this.scene, this.camera);
    }

    start() {
        this.isRunning = true;
        const animate = () => {
            if (!this.isRunning) return;
            requestAnimationFrame(animate);
            this.renderFrame();
        };
        animate();
    }

    stop() {
        this.isRunning = false;
    }

    onResize() {
        if (!this.renderer || !this.camera) return;
        const width = this.container.clientWidth || window.innerWidth;
        const height = this.container.clientHeight || window.innerHeight;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }
}

window.NAvSU3DRenderer = NAvSU3DRenderer;
