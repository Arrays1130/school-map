/** Coordinates the short route overview with Leaflet's ordinary pan and zoom. */
export class RouteCamera {
    constructor(app, perspective) {
        this.app = app;
        this.map = app.leafletMap;
        this.perspective = perspective;
        this.follow = false;
        this.minZoom = this.map.getMinZoom();
        this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        const interrupt = () => this.cancel();
        const container = this.map.getContainer();
        container.addEventListener('pointerdown', interrupt, { passive: true });
        container.addEventListener('wheel', interrupt, { passive: true });
        container.addEventListener('keydown', interrupt);
    }

    setTilt(tilted) {
        this.perspective.setTilted(tilted);
        const button = document.getElementById('btn-map-pitch');
        button.setAttribute('aria-pressed', String(tilted));
        button.textContent = tilted ? '3D' : '2D';
        button.title = tilted ? 'Switch to flat map' : 'Switch to tilted map';
    }

    cancel() {
        this.follow = false;
        clearTimeout(this.overviewTimer);
        cancelAnimationFrame(this.layoutFrame);
        if (this.flying) this.map.stop();
        this.flying = false;
    }

    // Restrict the overview to the selected floor. The stairs provide the exit from it.
    frameFloor(animate) {
        const { activeRoute, currentStepIndex, currentFloor, currentUserLatLng } = this.app;
        if (!activeRoute) return;
        const nodes = activeRoute.nodes.slice(currentStepIndex);
        const coords = nodes.filter(n => (n.floor || 1) === currentFloor).map(n => [n.y, n.x]);
        if ((nodes[0]?.floor || 1) === currentFloor) coords.push(currentUserLatLng);
        if (!coords.length) return;
        const mapEl = this.map.getContainer();
        const rect = mapEl.getBoundingClientRect();
        const sheet = document.getElementById('bottom-dest-card').getBoundingClientRect();
        const search = document.getElementById('student-search-bar').getBoundingClientRect();
        const top = Math.min(rect.height * .34, Math.max(28, search.bottom - rect.top + 24));
        const bottom = Math.min(rect.height * .34, Math.max(24, rect.bottom - sheet.top + 10));
        const side = Math.min(80, rect.width * .19);
        const upper = this.perspective.screenToMapPoint(L.point(side, top), true);
        const lower = this.perspective.screenToMapPoint(L.point(rect.width - side, rect.height - bottom), true);
        const options = {
            paddingTopLeft: [Math.max(0, upper.x), Math.max(0, upper.y)],
            paddingBottomRight: [Math.max(0, rect.width - lower.x), Math.max(0, rect.height - lower.y)],
            maxZoom: 2, animate, duration: .85,
        };
        const bounds = L.latLngBounds(coords);
        if (animate) this.map.flyToBounds(bounds, options);
        else this.map.fitBounds(bounds, options);
    }

    // The Overview button fits the route in the free map space in the current projection.
    // Controls float on different sides in portrait, landscape and the camera split.
    overview() {
        this.cancel();
        const route = this.app.activeRoute;
        if (!route) return;
        this.map.stop();
        this.map.invalidateSize({ animate: false, pan: false });
        const surface = this.map.getContainer().closest('.map-surface');
        const frame = surface.getBoundingClientRect();
        const padding = 9;
        let spaces = [{ left: padding, right: frame.width - padding, top: padding, bottom: frame.height - padding }];
        const controls = surface.querySelectorAll('.campus-heading, #student-search-bar, #btn-view-mode, #btn-place-me, .map-presentation-controls, #floor-selector-bar, #map-zoom-controls, .yt-nav-floating-controls, #bottom-dest-card');
        for (const control of controls) {
            const rect = control.getBoundingClientRect();
            if (!rect.width || !rect.height) continue;
            const left = rect.left - frame.left - padding, right = rect.right - frame.left + padding;
            const actionClearance = !this.perspective.tilted && control.matches('.yt-nav-floating-controls') ? 20 : 0;
            const top = rect.top - frame.top - padding - actionClearance, bottom = rect.bottom - frame.top + padding;
            spaces = spaces.flatMap(space => {
                if (right <= space.left || left >= space.right || bottom <= space.top || top >= space.bottom) return [space];
                return [
                    { ...space, right: left }, { ...space, left: right },
                    { ...space, bottom: top }, { ...space, top: bottom },
                ].filter(r => r.right - r.left > 34 && r.bottom - r.top > 34);
            });
        }

        const bounds = L.latLngBounds(route.nodes.map(n => [n.y, n.x])).extend(this.app.currentUserLatLng);
        const span = this.map.project(bounds.getSouthEast(), 0).subtract(this.map.project(bounds.getNorthWest(), 0));
        const pin = this.app.destMarker.getElement().querySelector('.route-pin-label');
        const caption = this.app.userMarker.getElement().querySelector('.walker-caption');
        const labelHalf = Math.max(pin.offsetWidth, caption.offsetWidth, 36) / 2;
        const labelTop = Math.max(pin.offsetHeight + 12, caption.offsetHeight + 12);
        const { cosine, depthSlope } = this.perspective.projection(true);
        let best = null;
        for (const space of spaces) {
            // Reserve the label's projected footprint at the near edge before
            // unprojecting the usable corners of the tilted plane.
            const magnification = Math.max(1, 1 - (space.bottom - frame.height / 2) * depthSlope / cosine);
            const preferredInset = this.perspective.tilted ? 16 : 6;
            // In a short landscape or compact phone viewport, reserve the label
            // and dot first. Fit the extra breathing room to what is left.
            const spareWidth = space.right - space.left - 2 * labelHalf * magnification;
            const spareHeight = space.bottom - space.top - (labelTop + 12) * magnification;
            const insetX = Math.max(0, Math.min(preferredInset, spareWidth / 5));
            const insetY = Math.max(0, Math.min(preferredInset, spareHeight / 5));
            const side = labelHalf * magnification + insetX;
            const x0 = space.left + side, x1 = space.right - side;
            const y0 = space.top + labelTop * magnification + insetY, y1 = space.bottom - 12 * magnification - insetY;
            if (x0 >= x1 || y0 >= y1) continue;
            const unproject = (x, y) => this.perspective.screenToMapPoint(L.point(x, y), true);
            const tl = unproject(x0, y0), br = unproject(x1, y1);
            const left = Math.max(tl.x, unproject(x0, y1).x);
            const right = Math.min(br.x, unproject(x1, y0).x);
            const scale = Math.min((right - left) / Math.max(1, span.x), (br.y - tl.y) / Math.max(1, span.y));
            if (scale > 0 && (!best || scale > best.scale)) {
                best = { scale, middle: L.point((left + right) / 2, (tl.y + br.y) / 2) };
            }
        }
        if (!best) {
            if (!this.app.isMapExpanded) {
                this.app.setMapExpanded(true);
                this.layoutFrame = requestAnimationFrame(() => this.overview());
            } else this.map.fitBounds(bounds, { padding: [24, 24], animate: !this.reduced.matches, maxZoom: 2 });
            return;
        }
        const snap = this.map.options.zoomSnap;
        const zoom = Math.min(2, Math.floor(this.map.getScaleZoom(best.scale, 0) / snap) * snap);
        if (zoom < this.map.getMinZoom()) this.map.setMinZoom(zoom);
        const offset = this.map.getSize().divideBy(2).subtract(best.middle);
        const center = this.map.unproject(this.map.project(bounds.getCenter(), zoom).add(offset), zoom);
        this.flying = !this.reduced.matches;
        this.map.flyTo(center, zoom, { animate: this.flying, duration: .75 });
    }

    recenterCampus() {
        this.cancel();
        this.layoutFrame = requestAnimationFrame(() => {
            this.map.invalidateSize({ animate: false, pan: false });
            const campus = L.latLngBounds(window.CAMPUS_CONFIG.bounds);
            const size = this.map.getSize();
            const viewport = document.getElementById('app-container');
            // The split view can still be growing into the full map after Done.
            const finalSize = L.point(Math.max(size.x, viewport.clientWidth), Math.max(size.y, viewport.clientHeight));
            const coverZoom = this.map.getBoundsZoom(campus, true, size.subtract(finalSize).subtract([4, 4]));
            let center = campus.getCenter(), zoom = coverZoom;
            if (this.app.currentFloor > 1) {
                const floor = L.latLngBounds(this.app.floorFocusNodes(this.app.currentFloor).map(n => [n.y, n.x]));
                if (floor.isValid()) {
                    zoom = Math.max(coverZoom, Math.min(2.5, this.map.getBoundsZoom(floor, false, [56, 56])));
                    const nw = this.map.project(campus.getNorthWest(), zoom).add(finalSize.divideBy(2));
                    const se = this.map.project(campus.getSouthEast(), zoom).subtract(finalSize.divideBy(2));
                    const focus = this.map.project(floor.getCenter(), zoom);
                    const x = Math.max(nw.x, Math.min(se.x, focus.x));
                    const y = Math.max(nw.y, Math.min(se.y, focus.y));
                    center = this.map.unproject(L.point(x, y), zoom);
                }
            }
            this.flying = !this.reduced.matches;
            this.map.flyTo(center, zoom, { animate: this.flying, duration: .55 });
        });
    }

    flyover() {
        this.cancel();
        if (!this.app.activeRoute) return;
        this.layoutFrame = requestAnimationFrame(() => {
            this.map.invalidateSize({ animate: false, pan: false });
            if (this.reduced.matches) {
                this.frameFloor(false);
                return;
            }
            this.flying = true;
            this.setTilt(true);
            const walker = this.app.activeRoute.nodes[this.app.currentStepIndex];
            if ((walker.floor || 1) === this.app.currentFloor) {
                this.map.flyTo(this.app.currentUserLatLng, 1.9, { duration: .48 });
            }
            this.app.revealRoute();
            this.overviewTimer = setTimeout(() => this.frameFloor(true), 630);
        });
    }

    start() {
        this.cancel();
        this.follow = true;
        this.setTilt(true);
        if (this.reduced.matches) this.map.setView(this.app.currentUserLatLng, 1.8, { animate: false });
        else {
            this.flying = true;
            this.map.flyTo(this.app.currentUserLatLng, 1.8, { duration: .65 });
            this.app.revealRoute();
        }
    }
}
