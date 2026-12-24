const {execFile} = require("node:child_process");
const {posix} = require("node:path");
const {promisify} = require("node:util");
const exec = promisify(execFile);

// Darwin ps prints one row per process unless asked for threads. Keep comm
// last: executable paths can contain spaces. Unlike command it omits arguments.
const compact = "pid=,pcpu=,pmem=,comm=";
const detailed = "pid=,pcpu=,pmem=,user=,etime=,state=,comm=";
const states = new Map([
    ["R","running"], ["S","sleeping"], ["T","stopped"], ["W","paging"],
    ["X","dead"], ["Z","zombie"], ["D","blocked"], ["U","blocked"]
]);

function startedAt(elapsed, now) {
    // ps etime: [[days-]hours:]minutes:seconds. The table displays local time.
    const match = /^(?:(?:(\d+)-)?(\d+):)?([0-5]?\d):([0-5]\d)$/.exec(elapsed);
    if (!match) throw Error("Unexpected process elapsed time");
    const [, days = 0, hours = 0, minutes, seconds] = match;
    const age = Number(days)*86400 + Number(hours)*3600 + Number(minutes)*60 + Number(seconds);
    return now - age*1000;
}

function parseProcesses(output, top, now = Date.now()) {
    const list = [];
    for (const line of output.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const row = /^\s*(\d+)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(.+)$/.exec(line);
        if (!row) throw Error("Unexpected process counters");
        const pid = Number(row[1]);
        if (!pid) continue; // systeminformation excludes PID 0
        const proc = {pid, cpu: Number(row[2].replace(",", ".")), mem: Number(row[3].replace(",", "."))};
        let command = row[4];
        if (!top) {
            const details = /^(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(command);
            if (!details) throw Error("Missing process details");
            proc.user = details[1];
            proc.startedMs = startedAt(details[2], now);
            const start = new Date(proc.startedMs);
            proc.started = new Date(proc.startedMs - start.getTimezoneOffset()*60000).toISOString().slice(0,19).replace("T"," ");
            proc.state = states.get(details[3][0]) || "unknown";
            command = details[4];
        }
        proc.name = posix.basename(command.trimEnd());
        if (!proc.name) throw Error("Missing process name");
        list.push(proc);
    }
    if (!list.length) throw Error("Empty process list");
    return {all: list.length, list};
}

async function darwinProcesses(si, view, read = exec) {
    const top = view === "top" || view === "topGrouped";
    try {
        const {stdout} = await read("/bin/ps", ["-axo", top ? compact : detailed, "-r"],
            {timeout: 2500, maxBuffer: 4 * 1024 * 1024});
        return parseProcesses(stdout, top);
    } catch {
        // Never display a partial sample if ps or its output format differs.
        return si.processes();
    }
}

module.exports = {darwinProcesses, parseProcesses};
