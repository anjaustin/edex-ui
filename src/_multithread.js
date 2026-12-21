const { parentPort } = require("node:worker_threads");
const si = require("systeminformation");
const { processList } = require("./process-list");

// Avoid passing full process command lines, serial numbers or connection details to the UI.
const fields = {
    cpu: ["brand", "manufacturer", "cores", "speedMax"],
    cpuCurrentSpeed: ["avg", "max"],
    mem: ["total", "active", "available", "free", "swapused", "swaptotal"],
    fsSize: ["mount", "size", "used", "use"],
    networkStats: ["tx_sec", "rx_sec", "tx_bytes", "rx_bytes"],
    networkConnections: ["peerAddress", "state"],
    networkInterfaces: ["iface", "ip4", "internal", "operstate", "default"],
    blockDevices: ["mount", "type", "name", "label", "removable"],
    system: ["model", "manufacturer"], chassis: ["type"], battery: ["acConnected", "isCharging", "percent"]
};
parentPort.on("message", async ({ id, method, arg }) => {
    try {
        let data;
        if (method === "processes") {
            const sample = process.platform === "darwin"
                ? await require("./darwin-processes").darwinProcesses(si, arg)
                : await si.processes();
            data = processList(sample, arg);
        } else if (process.platform === "darwin" && method === "networkInterfaces") {
            data = await require("./darwin-interfaces").darwinInterfaces(si);
        } else {
            data = arg === undefined ? await si[method]() : await si[method](arg);
        }
        if (fields[method]) {
            const pick = row => Object.fromEntries(fields[method].map(field => [field, row[field]]));
            data = Array.isArray(data) ? data.map(pick) : pick(data);
        }
        parentPort.postMessage({ id, data });
    } catch (error) {
        parentPort.postMessage({ id, error: error.message });
    }
});
