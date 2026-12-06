const DEPTH = 1100;
const PITCH = 48;
const radians = PITCH * Math.PI / 180;

export class MapPerspective {
    constructor(map) {
        this.map = map;
        this.tilted = false;
        this.plane = document.createElement('div');
        this.plane.className = 'map-perspective-plane';
        this.plane.style.setProperty('--map-depth', `${DEPTH}px`);
        this.plane.style.setProperty('--map-pitch', `${PITCH}deg`);

        // Leaflet owns the pane's translation. Its stationary parent owns the camera tilt.
        const pane = map.getPane('mapPane');
        pane.before(this.plane);
        this.plane.append(pane);

        const screenPoint = map.mouseEventToContainerPoint.bind(map);
        map.mouseEventToContainerPoint = event => this.screenToMapPoint(screenPoint(event));

        // Canvas picking, pinch, wheel and double-click all use the method above.
        // Leaflet 1.9's Draggable alone computes offsets directly from clientX/Y.
        const drag = map.dragging?._draggable;
        const container = map.getContainer();
        const rememberAnchor = event => {
            const touch = event.touches?.[0] || event;
            this.dragAnchor = map.mouseEventToContainerPoint(touch);
        };
        const correctOffset = ({ originalEvent }) => {
            const touch = originalEvent.touches?.[0] || originalEvent;
            const current = map.mouseEventToContainerPoint(touch);
            if (this.dragAnchor) drag._newPos = drag._startPos.add(current.subtract(this.dragAnchor));
        };
        const starts = window.PointerEvent ? ['pointerdown'] : ['mousedown', 'touchstart'];
        for (const type of starts) container.addEventListener(type, rememberAnchor, { capture: true, passive: true });
        drag?.on('predrag', correctOffset);
        map.once('unload', () => {
            for (const type of starts) container.removeEventListener(type, rememberAnchor, true);
            drag?.off('predrag', correctOffset);
            map.mouseEventToContainerPoint = screenPoint;
            this.plane.remove();
        });
    }

    setTilted(tilted) {
        this.tilted = Boolean(tilted);
        this.plane.classList.toggle('is-tilted', this.tilted);
        return this.tilted;
    }

    toggle() {
        return this.setTilted(!this.tilted);
    }

    projection(settled) {
        if (settled) {
            return this.tilted ? { cosine: Math.cos(radians), depthSlope: -Math.sin(radians) / DEPTH }
                : { cosine: 1, depthSlope: 0 };
        }
        // Read the actual interpolated transform, including interrupted transitions.
        const transform = getComputedStyle(this.plane).transform;
        if (transform === 'none') return { cosine: 1, depthSlope: 0 };
        const matrix = new DOMMatrixReadOnly(transform);
        return { cosine: matrix.m22, depthSlope: matrix.m24 };
    }

    mapToScreenPoint(point, settled = false) {
        const center = this.map.getSize().divideBy(2);
        const { cosine, depthSlope } = this.projection(settled);
        const y = point.y - center.y;
        const w = 1 + depthSlope * y;
        center.x += (point.x - center.x) / w;
        center.y += y * cosine / w;
        return center;
    }

    screenToMapPoint(point, settled = false) {
        const center = this.map.getSize().divideBy(2);
        const { cosine, depthSlope } = this.projection(settled);
        const screenY = point.y - center.y;
        const y = screenY / (cosine - screenY * depthSlope);
        center.x += (point.x - center.x) * (1 + depthSlope * y);
        center.y += y;
        return center;
    }
}
