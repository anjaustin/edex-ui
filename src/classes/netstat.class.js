class Netstat {
    constructor(parentId) {
        document.getElementById(parentId).insertAdjacentHTML("beforeend", `<div id="mod_netstat">
            <div id="mod_netstat_inner">
                <h1>NETWORK STATUS<i id="mod_netstat_iname"></i></h1>
                <div id="mod_netstat_innercontainer">
                    <div><h1>STATE</h1><h2>UNKNOWN</h2></div>
                    <div><h1>IPv4</h1><h2>--.--.--.--</h2></div>
                    <div><h1>PING</h1><h2>--ms</h2></div>
                </div>
            </div>
        </div>`);
        this.offline = true;
        this.iface = null;
        this.updateInfo();
        this.infoUpdater = setInterval(() => this.updateInfo(), 2000);
    }
    async updateInfo() {
        if (this.updating) return;
        this.updating = true;
        try {
            const data = await window.si.networkInterfaces();
            const available = data.filter(n => n.operstate === "up" && !n.internal && n.ip4 && n.ip4 !== "127.0.0.1");
            const net = available.find(n => n.iface === window.settings.iface) || available.find(n => n.default) || available[0];
            const [status, address, latency] = document.querySelectorAll("#mod_netstat_innercontainer h2");
            this.iface = net?.iface || null;
            this.offline = !net;
            document.getElementById("mod_netstat_iname").textContent = "Interface: " + (this.iface || "(offline)");
            if (!net) {
                this.ipinfo = null;
                this.internalIPv4 = null;
                status.textContent = "OFFLINE";
                address.textContent = "--.--.--.--";
                latency.textContent = "--ms";
                return;
            }
            if (this.internalIPv4 !== net.ip4 || !window.settings.onlineServices) {
                this.ipinfo = null;
                this.nextLookup = 0;
            }
            this.internalIPv4 = net.ip4;
            status.textContent = "LOCAL";
            address.textContent = this.ipinfo?.ip || net.ip4;
            latency.textContent = "--ms";
            if (!window.settings.onlineServices) return;
            if (!this.nextLookup || Date.now() >= this.nextLookup) {
                this.nextLookup = Date.now() + 60000;
                window.edex.network("ip", net.ip4).then(info => {
                    if (window.settings.onlineServices && net.ip4 === this.internalIPv4) this.ipinfo = info;
                }).catch(console.warn);
            }
            const duration = await window.edex.network("ping", net.ip4).catch(() => null);
            if (Number.isFinite(duration)) {
                status.textContent = "ONLINE";
                latency.textContent = Math.round(duration) + "ms";
            }
        } catch (error) {
            console.warn(error);
        } finally {
            this.updating = false;
        }
    }
}
module.exports = { Netstat };
