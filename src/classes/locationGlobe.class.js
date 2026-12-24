class LocationGlobe {
    constructor(parentId) {
        if (!parentId) throw "Missing parameters";

        this._geodata = require("../assets/misc/grid.json");
        this.FLYNNCOMM = window.FLYNNCOMM;

        // Create DOM and include lib
        this.parent = document.getElementById(parentId);
        this.parent.insertAdjacentHTML("beforeend", `<div id="mod_globe">
            <div id="mod_globe_innercontainer">
                <h1>WORLD VIEW<i>GLOBAL NETWORK MAP</i></h1>
                <h2>ENDPOINT LAT/LON<i class="mod_globe_headerInfo">0.0000, 0.0000</i></h2>
                <div id="mod_globe_canvas_placeholder"></div>
                <h3>OFFLINE</h3>
            </div>
        </div>`);

        this.lastgeo = {};
        this.conns = [];
        this.locationEpoch = 0;
        this.queued = new Set();
        this.recent = new Set();


        setTimeout(() => {
            let container = document.getElementById("mod_globe_innercontainer");
            let placeholder = document.getElementById("mod_globe_canvas_placeholder");

            // Probe before initializing the legacy THREE renderer: without
            // WebGL it tries to use a null context after logging an error.
            try {
                const gl = document.createElement("canvas").getContext("webgl", {antialias: true, alpha: true});
                gl?.getExtension("WEBGL_lose_context")?.loseContext();
                const Globe = gl ? this.FLYNNCOMM.Globe : CanvasGlobe;
                this.globe = new Globe(placeholder.offsetWidth, placeholder.offsetHeight, {
                font: window.theme.cssvars.font_main,
                data: [],
                tiles: this._geodata.tiles,
                baseColor: window.theme.globe.base || `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`,
                markerColor: window.theme.globe.marker || `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`,
                pinColor: window.theme.globe.pin || `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`,
                satelliteColor: window.theme.globe.satellite || `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`,
                scale: 1.1,
                viewAngle: 0.630,
                dayLength: 1000 * 45,
                introLinesDuration: 2000,
                introLinesColor: window.theme.globe.marker || `rgb(${window.theme.r},${window.theme.g},${window.theme.b})`,
                maxPins: 300,
                maxMarkers: 100
                });
            } catch (error) {
                placeholder.textContent = "WORLD VIEW UNAVAILABLE";
                console.warn(error);
                return;
            }

            // Place Globe
            placeholder.remove();
            container.append(this.globe.domElement);

            this.globe.init(window.theme.colors.light_black, () => {
                this.startAnimation();
                window.audioManager.scan.play();
            });

            // resize handler
            this.resizeHandler = () => {
                let canvas = document.querySelector("div#mod_globe canvas");
                if (!canvas?.offsetWidth || !canvas.offsetHeight) return;
                if (this.globe instanceof CanvasGlobe) return this.globe.resize(canvas.offsetWidth, canvas.offsetHeight);
                window.mods.globe.globe.camera.aspect = canvas.offsetWidth / canvas.offsetHeight;
                window.mods.globe.globe.camera.updateProjectionMatrix();
                window.mods.globe.globe.renderer.setSize(canvas.offsetWidth, canvas.offsetHeight);
            };
            window.addEventListener("resize", this.resizeHandler);

            // Connections
            this.conns = [];
            this.addConn = (ip, geo) => {
                if (Number.isFinite(geo?.latitude) && Number.isFinite(geo.longitude)) {
                    const lat = Number(geo.latitude);
                    const lon = Number(geo.longitude);
                    this.conns.push({
                        ip,
                        pin: this.globe.addPin(lat, lon, "", 1.2),
                    });
                }
            };
            this.removeConn = ip => {
                let index = this.conns.findIndex(x => x.ip === ip);
                if (index < 0) return;
                this.conns[index].pin.remove();
                this.conns.splice(index, 1);
            };

            // Add random satellites
            let constellation = [];
            for(var i = 0; i< 2; i++){
                for(var j = 0; j< 3; j++){
                    constellation.push({
                        lat: 50 * i - 30 + 15 * Math.random(),
                        lon: 120 * j - 120 + 30 * i,
                        altitude: Math.random() * (1.7 - 1.3) + 1.3
                    });
                }
            }

            this.globe.addConstellation?.(constellation);
        }, 2000);

        // Init updaters when intro animation is done
        setTimeout(() => {
            if (!this.globe) return;
            this.updateLoc();
            this.locUpdater = setInterval(() => {
                this.updateLoc();
            }, 1000);

            this.updateConns();
            this.connsUpdater = setInterval(() => {
                this.updateConns();
            }, 3000);
        }, 4000);
    }

    applyTheme(color) {
        const globe = this.globe;
        if (!globe) return;
        const {base, marker, pin, satellite} = window.theme.globe;
        if (globe instanceof CanvasGlobe) {
            Object.assign(globe.options, {markerColor:marker || color, pinColor:pin || color});
            return;
        }
        if (globe.baseColor !== (base || color)) globe.setBaseColor(base || color);
        globe.setMarkerColor(marker || color);
        globe.setPinColor(pin || color);
        globe.satelliteColor = satellite || color;
        globe.font = window.theme.cssvars.font_main;
        globe.scene.fog?.color.set(window.theme.colors.light_black);
    }

    startAnimation() {
        // At 60 Hz on macOS the original loop normally draws every 50 ms.
        // Use the same wall-clock boundaries as the CPU charts (50 ms per
        // pixel, 500 ms delay). FLYNNCOMM advances by elapsed time, so a late
        // frame needs only one tick. Keep the independent timer elsewhere.
        const align = window.edex.platform === "darwin" && Math.round(window.profile.displayFrequency) === 60;
        let previous;
        const queue = () => {
            if (this._animate) requestAnimationFrame(this._animate);
        };
        this._animate = () => {
            if (align) {
                const bucket = Math.floor(Date.now() / 50);
                if (bucket !== previous) {
                    previous = bucket;
                    this.globe.tick();
                }
                queue();
            } else {
                this.globe.tick();
                setTimeout(queue, 1000 / 30);
            }
        };
        this._animate();
    }

    addRandomConnectedMarkers() {
        const randomLat = this.getRandomInRange(40, 90, 3);
        const randomLong = this.getRandomInRange(-180, 0, 3);
        this.globe.addMarker(randomLat, randomLong, '');
        this.globe.addMarker(randomLat - 20, randomLong + 150, '', true);
    }
    addTemporaryConnectedMarker(ip) {
        if (!this.globe || !window.profile.geoAvailable || window.mods.netstat.offline) return;
        // Bound both the queue and the short-lived cache (including misses).
        if (this.recent.has(ip) || this.recent.size + this.queued.size >= 256) return;
        this.queued.add(ip);
        this.scheduleLookup();
    }
    scheduleLookup() {
        if (this.lookupTimer || this.lookingUp || !this.queued.size) return;
        this.lookupTimer = setTimeout(() => {
            this.lookupTimer = undefined;
            this.flushMarkers();
        }, 50);
    }
    async flushMarkers() {
        const batch = [...this.queued];
        this.queued.clear();
        const epoch = this.locationEpoch;
        const stale = () => epoch !== this.locationEpoch || window.mods.netstat.offline ||
            !window.profile.geoAvailable || !window.settings.experimentalGlobeFeatures;
        if (stale() || !batch.length) return;
        this.lookingUp = true;
        for (const ip of batch) this.recent.add(ip);
        const points = [];
        const globe = this.globe;
        try {
            const locations = await window.edex.lookup(batch);
            if (stale()) return;
            for (const ip of batch) {
                if (globe.pins.length >= (globe.maxPins ?? globe.options.maxPins) ||
                    globe.markers.length >= (globe.maxMarkers ?? globe.options.maxMarkers)) break;
                const geo = locations[ip];
                if (!Number.isFinite(geo?.latitude) || !Number.isFinite(geo.longitude)) continue;
                points.push(globe.addPin(geo.latitude, geo.longitude, "", 1.2));
                points.push(globe.addMarker(geo.latitude, geo.longitude, "", true));
            }
        } catch (error) {
            console.warn(error);
        } finally {
            this.lookingUp = false;
            if (epoch === this.locationEpoch) setTimeout(() => {
                if (epoch !== this.locationEpoch) return;
                for (const ip of batch) this.recent.delete(ip);
                for (const item of points) if (!item.removed) item.remove();
            }, 3000);
            this.scheduleLookup();
        }
    }
    removeMarkers() {
        this.globe.markers.slice().forEach(marker => { marker.remove(); });
    }
    removePins() {
        this.globe.pins.slice().forEach(pin => {
            pin.remove();
        });
    }
    getRandomInRange(from, to, fixed) {
        return (Math.random() * (to - from) + from).toFixed(fixed) * 1;
    }
    updateLoc() {
        const {offline, ipinfo} = window.mods.netstat;
        const header = document.querySelector("i.mod_globe_headerInfo");
        document.getElementById("mod_globe").classList.toggle("offline", offline);
        if (offline) {
            this.locationEpoch++;
            this.queued?.clear();
            this.recent?.clear();
            clearTimeout(this.lookupTimer);
            this.lookupTimer = undefined;
            this.nextLookupIP = undefined;
            header.textContent = "(OFFLINE)";
            this.removePins();
            this.removeMarkers();
            this.conns = [];
            this.lastgeo = {};
            this._locPin = this._locMarker = null;
            return;
        }
        const geo = ipinfo?.geo;
        if (!Number.isFinite(geo?.latitude) || !Number.isFinite(geo.longitude)) {
            this._locPin?.remove();
            this._locMarker?.remove();
            this._locPin = this._locMarker = null;
            this.lastgeo = {};
            header.textContent = "UNKNOWN";
            return;
        }
        const latitude = Math.round(geo.latitude * 10000) / 10000;
        const longitude = Math.round(geo.longitude * 10000) / 10000;
        header.textContent = `${latitude}, ${longitude}`;
        if (latitude !== this.lastgeo.latitude || longitude !== this.lastgeo.longitude ||
            this._locPin?.removed || this._locMarker?.removed) {
            this._locPin?.remove();
            this._locMarker?.remove();
            this._locPin = this.globe.addPin(latitude, longitude, "", 1.2);
            this._locMarker = this.globe.addMarker(latitude, longitude, "", false, 1.2);
            this.lastgeo = {latitude, longitude};
        }
    }
    async updateConns() {
        if (this.updating || !window.profile.geoAvailable || !this.globe || window.mods.netstat.offline) return;
        this.updating = true;
        const epoch = this.locationEpoch;
        const stale = () => epoch !== this.locationEpoch || window.mods.netstat.offline;
        try {
            const connections = await window.si.networkConnections();
            if (stale()) return;
            const ips = new Set(connections.filter(c => c.state === "ESTABLISHED" && c.peerAddress)
                .map(c => c.peerAddress));
            for (const {ip, pin} of this.conns.slice()) {
                if (pin.removed || !ips.delete(ip)) this.removeConn(ip);
            }
            // Reserve the endpoint and any temporary markers. Keep existing
            // peers stable at capacity and refill newly available slots.
            const limit = this.globe.maxPins ?? this.globe.options.maxPins;
            if (ips.size && this.globe.pins.length < limit) {
                const pending = Array.from(ips);
                // Successful lookups disappear from the next pending list.
                // Resume at the first unqueried address, even if the list shrank.
                const start = Math.max(0, pending.indexOf(this.nextLookupIP));
                const batch = pending.slice(start, start + 256);
                const locations = await window.edex.lookup(batch);
                if (stale()) return;
                this.nextLookupIP = pending[start + batch.length];
                for (const [ip, geo] of Object.entries(locations)) {
                    if (this.globe.pins.length >= limit) break;
                    this.addConn(ip, geo);
                }
            }
        } catch (error) {
            console.warn(error);
        } finally {
            this.updating = false;
        }
    }
}

// Project the same FLYNNCOMM land tiles onto a 2D canvas on systems where
// Chromium cannot create a WebGL context. Keep the rotation and live pins.
class CanvasGlobe {
    constructor(width, height, options) {
        this.options = options;
        this.domElement = document.createElement("canvas");
        this.domElement.dataset.renderer = "2d";
        this.ctx = this.domElement.getContext("2d");
        this.pins = [];
        this.markers = [];
        this.points = options.tiles.map(({b}) => b[0]);
        this.started = performance.now();
        this.resize(width, height);
    }
    init(_background, ready) { ready(); }
    resize(width, height) {
        this.domElement.width = width;
        this.domElement.height = height;
        this.tick();
    }
    addPin(lat, lon) { return this.place(this.pins, lat, lon, this.options.maxPins); }
    addMarker(lat, lon) { return this.place(this.markers, lat, lon, this.options.maxMarkers); }
    place(list, lat, lon, limit) {
        const theta = (180 - lon) * Math.PI / 180;
        const phi = (90 - lat) * Math.PI / 180;
        const point = {
            x: 500 * Math.sin(phi) * Math.cos(theta), y: 500 * Math.cos(phi), z: 500 * Math.sin(phi) * Math.sin(theta),
            remove() {
                point.removed = true;
                const index = list.indexOf(point);
                if (index >= 0) list.splice(index, 1);
            }
        };
        list.push(point);
        if (list.length > limit) list[0].remove();
        return point;
    }
    tick() {
        const {width, height} = this.domElement;
        const {viewAngle, dayLength, markerColor, pinColor} = this.options;
        const angle = (performance.now() - this.started) * 2 * Math.PI / dayLength;
        const sin = Math.sin(angle), cos = Math.cos(angle);
        const tilt = Math.sin(viewAngle), up = Math.cos(viewAngle);
        const radius = Math.min(width, height) * 0.42;
        const scale = radius / 500;
        const ctx = this.ctx;
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = markerColor;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, radius, 0, 2 * Math.PI);
        ctx.stroke();
        const draw = (points, color, size) => {
            ctx.fillStyle = color;
            for (const {x,y,z} of points) {
                const depth = x * sin + z * cos;
                if (depth * up + y * tilt <= 0) continue;
                const px = width / 2 + (x * cos - z * sin) * scale;
                const py = height / 2 - (y * up - depth * tilt) * scale;
                ctx.fillRect(px - size / 2, py - size / 2, size, size);
            }
        };
        draw(this.points, markerColor, Math.max(1, radius / 75));
        ctx.globalAlpha = 1;
        draw(this.pins, pinColor, 3);
        draw(this.markers, markerColor, 5);
    }
}

module.exports = {
    LocationGlobe, CanvasGlobe
};
