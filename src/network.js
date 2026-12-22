const net = require("node:net");
const https = require("node:https");
const path = require("node:path");
const semver = require("semver");
// Set only when there is an approved release channel for this fork.
const releaseRepository = null;

function json(host, resource, localAddress) {
    return new Promise((resolve, reject) => {
        const req = https.get({host, path: resource, localAddress, signal: AbortSignal.timeout(8000),
            headers: {"User-Agent": "eDEX-UI"}}, res => {
            let text = "";
            res.setEncoding("utf8");
            res.on("error", reject);
            res.on("data", chunk => {
                text += chunk;
                if (text.length > 1024 * 1024) res.destroy(Error("Response too large"));
            });
            res.on("end", () => {
                try {
                    if (res.statusCode !== 200) throw Error(`HTTP ${res.statusCode}`);
                    resolve(JSON.parse(text));
                } catch (error) { reject(error); }
            });
        });
        req.on("error", reject);
    });
}

class Network {
    constructor(profile) {
        this.profile = profile;
        // Use the existing cache, or a user-supplied MaxMind city database.
        this.database = require("maxmind").open(path.join(profile.dir, "geoIPcache", "GeoLite2-City.mmdb"))
            .catch(() => null);
    }
    async lookup(ips) {
        if (!Array.isArray(ips) || ips.length > 512) throw Error("Invalid address list");
        const db = await this.database;
        if (!db) return {};
        return Object.fromEntries(ips.filter(ip => typeof ip === "string" && net.isIP(ip))
            .map(ip => [ip, db.get(ip)?.location || null]));
    }
    async check(kind, localAddress) {
        const settings = this.profile.settings;
        if (!settings.onlineServices) return null;
        if (kind === "update") {
            if (!releaseRepository) return null;
            const release = await json("api.github.com", `/repos/${releaseRepository}/releases/latest`);
            const next = semver.valid(release.tag_name);
            if (!next || !semver.gt(next, require("electron").app.getVersion())) return null;
            this.release = `https://github.com/${releaseRepository}/releases/latest`;
            return next;
        }
        if (!net.isIPv4(localAddress)) throw Error("No IPv4 address");
        if (kind === "ip") {
            const {ip} = await json("myexternalip.com", "/json", localAddress);
            if (!net.isIP(ip)) throw Error("No public address");
            return {ip, geo: (await this.lookup([ip]))[ip]};
        }
        if (kind !== "ping") throw Error("Unknown probe");
        return new Promise((resolve, reject) => {
            const start = performance.now();
            const socket = net.connect({host: settings.pingAddr, port: 80, localAddress, family: 4});
            socket.setTimeout(1900, () => socket.destroy(Error("Timeout")));
            socket.once("error", reject);
            socket.once("connect", () => { socket.destroy(); resolve(performance.now() - start); });
        });
    }
}
module.exports = { Network };
