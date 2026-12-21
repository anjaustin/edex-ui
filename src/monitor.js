const path = require("node:path");
const { Worker } = require("node:worker_threads");
const methods = new Set(["cpu", "cpuCurrentSpeed", "currentLoad", "cpuTemperature", "system", "chassis", "battery",
    "mem", "processes", "networkInterfaces", "networkConnections", "networkStats", "blockDevices", "fsSize"]);
const processViews = new Set([undefined, "grouped", "top", "topGrouped"]);

// systeminformation computes deltas from process-local samples. Keep each
// measurement on the same worker and share overlapping requests.
class Monitor {
    constructor(factory = () => new Worker(path.join(__dirname, "_multithread.js")), timeout = 15000, startupTimeout = 0) {
        this.factory = factory;
        this.timeout = timeout;
        this.startupTimeout = startupTimeout;
        this.pending = new Map();
        this.interfaces = new Set();
        this.sequence = 0;
    }
    start() {
        // Give concurrent cold queries one shared deadline. New requests cannot
        // extend it, and every query still has its normal timeout after startup.
        if (this.startupTimeout) this.startupDeadline = performance.now() + this.startupTimeout;
        const worker = this.worker = this.factory();
        worker.on("message", ({id, data, error}) => {
            const request = this.pending.get(id);
            if (!request || worker !== this.worker) return;
            if (request.method === "networkInterfaces" && data) this.interfaces = new Set(data.map(n => n.iface));
            if (error) request.reject(Error(error));
            else request.resolve(data);
            clearTimeout(request.timer);
            this.pending.delete(id);
        });
        worker.on("error", error => this.stop(worker, error));
        worker.on("exit", () => this.stop(worker, Error("Monitor stopped")));
    }
    stop(worker = this.worker, error = Error("Monitor closed")) {
        if (!worker || worker !== this.worker) return;
        this.worker = null;
        for (const request of this.pending.values()) {
            clearTimeout(request.timer);
            request.reject(error);
        }
        this.pending.clear();
        worker.terminate();
    }
    async query(method, arg) {
        const validArg = method === "networkStats" ? this.interfaces.has(arg) :
            method === "processes" ? processViews.has(arg) : arg === undefined;
        if (!methods.has(method) || !validArg) {
            throw Error("Invalid monitoring request");
        }
        for (const request of this.pending.values()) {
            if (request.method === method && request.arg === arg) return request.promise;
        }
        if (!this.worker) this.start();
        const id = ++this.sequence;
        const worker = this.worker;
        const request = { method, arg };
        request.promise = new Promise((resolve,reject) => Object.assign(request, {resolve, reject}));
        const timeout = this.startupTimeout ?
            Math.max(this.timeout, Math.ceil(this.startupDeadline - performance.now())) : this.timeout;
        request.timer = setTimeout(() => this.stop(worker, Error(`Timed out: ${method}`)), timeout);
        this.pending.set(id, request);
        try { worker.postMessage({id, method, arg}); }
        catch (error) { this.stop(worker, error); }
        return request.promise;
    }
}
module.exports = { Monitor };
