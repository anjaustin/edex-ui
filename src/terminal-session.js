const { randomUUID } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { readlink } = require("node:fs/promises");
const exec = promisify(execFile);
const outputWindow = 1024 * 1024;

async function cwdFor(pid) {
    if (process.platform === "linux") return readlink(`/proc/${pid}/cwd`);
    if (process.platform === "darwin") {
        const {stdout} = await exec("/usr/sbin/lsof", ["-a", "-d", "cwd", "-p", String(pid), "-Fn0"], {timeout: 2500});
        const dir = stdout.split("\0").find(field => field.startsWith("n/"));
        if (dir) return dir.slice(1);
    }
    throw Error("Working directory unavailable");
}

class TerminalSession {
    constructor(slot, options, onExit, spawn = require("node-pty").spawn) {
        this.id = randomUUID();
        this.slot = slot;
        this.cwd = options.cwd;
        this.pending = "";
        this.sent = 0;
        this.receipt = 0;
        this.closed = false;
        this.detached = process.platform === "win32";
        this.tty = spawn(options.shell, options.args, {
            name: "xterm-256color", cols: 80, rows: 24, cwd: options.cwd, env: options.env
        });
        this.onExit = onExit;
        this.subscriptions = [
            this.tty.onData(data => {
                if (this.closed) return;
                if (this.send) this.forward(data);
                else {
                    this.pending += data;
                    if (this.pending.length >= outputWindow) this.pause();
                }
                if (this.checking) this.changed = true;
                else if (!this.timer && !this.detached) this.timer = setTimeout(() => this.update(), 750);
            }),
            this.tty.onExit(event => this.dispose(event))
        ];
    }
    pause() {
        if (this.paused) return;
        this.paused = true;
        this.tty.pause();
    }
    resume() {
        if (!this.paused || this.closed) return;
        this.paused = false;
        this.tty.resume();
    }
    forward(data) {
        // Bound the IPC queue as well as the initial buffer. Have xterm
        // acknowledge parsing once per window, not on every keystroke.
        this.sent += data.length;
        if (this.sent < outputWindow) return this.send("data", data);
        this.pause();
        this.send("data", data, ++this.receipt);
    }
    acknowledge(receipt) {
        if (!this.send || this.sent < outputWindow || receipt !== this.receipt) return;
        this.sent = 0;
        this.resume();
    }
    async update() {
        this.checking = true;
        this.changed = false;
        try {
            const dir = await cwdFor(this.tty.pid);
            if (this.closed) return;
            if (this.cwd !== dir || this.fallback) {
                this.cwd = dir;
                this.fallback = false;
                this.send?.("cwd", dir);
            }
            const name = this.tty.process;
            if (name !== this.process) {
                this.process = name;
                this.send?.("process", name);
            }
        } catch {
            if (!this.closed && !this.fallback) {
                this.fallback = true;
                this.send?.("fallback", this.cwd);
            }
        } finally {
            this.checking = false;
            this.timer = !this.closed && this.changed ? setTimeout(() => this.update(), 750) : null;
        }
    }
    describe() { return {id: this.id, slot: this.slot}; }
    attach(send) {
        if (this.closed) throw Error("Terminal exited");
        this.send = send;
        send(this.detached || this.fallback ? "fallback" : "cwd", this.cwd);
        if (this.process) send("process", this.process);
        if (this.pending) this.forward(this.pending);
        this.pending = "";
        if (this.sent < outputWindow) this.resume();
    }
    detach() {
        this.send = null;
        this.sent = 0;
        if (this.pending.length < outputWindow) this.resume();
    }
    write(data, binary) {
        if (typeof data === "string" && !this.closed) this.tty.write(binary ? Buffer.from(data, "latin1") : data);
    }
    resize(cols, rows) {
        if (this.closed || ![cols,rows].every(n => Number.isInteger(n) && n > 0 && n <= 4096)) return;
        this.tty.resize(cols, rows);
    }
    dispose(event) {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.timer);
        this.subscriptions.forEach(s => s.dispose());
        this.pending = "";
        this.send?.("exit", event);
        this.detach();
        if (!event) {
            try { this.tty.kill(); } catch (error) { console.warn(error.message); }
        }
        this.onExit(this);
    }
}

// Disposing a tab releases the UI immediately. The native PTY can still
// deliver its final callback while Electron is tearing down the Node runtime.
// Only defer a quit once the window has actually closed (after beforeunload).
async function closeTerminals(app, sessions) {
    const active = Array.from(sessions).filter(session => !session.closed);
    if (!active.length) return;
    let quitRequested = false;
    const deferQuit = event => {
        event.preventDefault();
        quitRequested = true;
    };
    app.on("will-quit", deferQuit);
    const subscriptions = [];
    let deadline;
    try {
        const exits = active.map(session => new Promise(resolve => {
            subscriptions.push(session.tty.onExit(resolve));
        }));
        const timeout = new Promise(resolve => {
            deadline = setTimeout(() => {
                console.warn("Timed out waiting for terminal shutdown");
                resolve();
            }, 2000);
        });
        for (const session of active) session.dispose();
        await Promise.race([Promise.all(exits), timeout]);
    } finally {
        clearTimeout(deadline);
        for (const sub of subscriptions) sub.dispose();
        app.off("will-quit", deferQuit);
        if (quitRequested) app.quit();
    }
}
module.exports = { TerminalSession, cwdFor, closeTerminals };
