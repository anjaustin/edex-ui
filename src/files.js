const fs = require("node:fs/promises");
const path = require("node:path");
const { Readable } = require("node:stream");
const { randomUUID } = require("node:crypto");
const mime = require("mime-types");
const maxTextBytes = 8 * 1024 * 1024;

function sameRevision(current, previous) {
    return current.isFile() && current.ino === previous.ino && current.dev === previous.dev &&
        current.ctimeMs === previous.ctimeMs && current.mtimeMs === previous.mtimeMs && current.size === previous.size;
}

function byteRange(header, size) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header);
    if (!match || !(match[1] || match[2]) || !size) return;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    if (start <= end) return {start, end};
}

// Commit only a complete, synced file. A plain rename without checking the old
// file would silently break links and replace edits made in another editor.
const writing = new Set();
const temporary = new Set();
async function atomicWrite(file, text, previous, original) {
    if (writing.has(file)) throw Error("Another save is in progress for this file.");
    writing.add(file);
    try {
        return await replaceFile(file, text, previous, original);
    } finally {
        writing.delete(file);
    }
}

const readFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
const conflict = "File changed on disk or has multiple links. Reopen it before saving.";

// Rename can change ctime. Check identity, length, mtime and every byte,
// requiring a stable revision throughout the read and at the pathname.
async function verify(file, expected, bytes) {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== expected.dev || stat.ino !== expected.ino ||
        stat.size !== bytes.length || stat.mtimeMs !== expected.mtimeMs || stat.mode !== expected.mode ||
        stat.uid !== expected.uid || stat.gid !== expected.gid) return;
    const reader = await fs.open(file, readFlags);
    try {
        if (!sameRevision(await reader.stat(), stat)) return;
        const chunk = Buffer.alloc(65536);
        for (let offset = 0; offset < bytes.length;) {
            const {bytesRead} = await reader.read(chunk, 0, Math.min(chunk.length, bytes.length - offset));
            if (!bytesRead || !bytes.subarray(offset, offset + bytesRead).equals(chunk.subarray(0, bytesRead))) return;
            offset += bytesRead;
        }
        if (sameRevision(await fs.lstat(file), stat)) return stat;
    } finally {
        await reader.close();
    }
}

async function replaceFile(file, text, previous, original) {
    const temp = path.join(path.dirname(file), `.edex-${randomUUID()}.tmp`);
    const backup = process.platform === "win32" ? temp + ".previous" : temp;
    const bytes = Buffer.from(text);
    const handle = await fs.open(temp, "wx", 0o600);
    temporary.add(temp);
    let next, cleanup = temp;
    try {
        try {
            await handle.writeFile(bytes);
            if (previous) {
                if (process.getuid && previous.uid !== process.getuid()) throw Error("File belongs to another user.");
                if (process.getgid && previous.gid !== (await handle.stat()).gid) {
                    await handle.chown(previous.uid, previous.gid);
                }
                await handle.chmod(previous.mode & 0o777);
                if (!sameRevision(await fs.lstat(file), previous)) throw Error(conflict);
                const source = await fs.open(file, readFlags);
                try {
                    if (!sameRevision(await source.stat(), previous) || previous.nlink !== 1) throw Error(conflict);
                    original = Buffer.from(original);
                    await require("./file-exchange").metadata?.(source.fd, handle.fd);
                } finally {
                    await source.close();
                }
            }
            await handle.sync();
            next = await handle.stat();
            if (!next.isFile() || next.size !== bytes.length) throw Error("Incomplete write");
        } finally {
            await handle.close();
        }
        if (!sameRevision(await fs.lstat(temp), next)) throw Error(conflict);
        if (!previous) {
            await fs.link(temp, file);
            await fs.unlink(temp);
            cleanup = null;
        } else {
            const exchange = require("./file-exchange");
            if (!sameRevision(await fs.lstat(file), previous)) throw Error(conflict);
            await exchange.publish(temp, file, backup);
            // From here the backup may be another writer's only copy.
            cleanup = null;
            let recovery = backup;
            try {
                const displaced = await verify(backup, previous, original);
                if (!displaced) {
                    if (await verify(file, next, bytes)) {
                        await exchange.publish(backup, file, temp);
                        recovery = temp;
                        if (await verify(temp, next, bytes)) cleanup = temp;
                    }
                    throw Error(conflict);
                }
                const published = await verify(file, next, bytes);
                // A writer with the old file open can still change the
                // displaced inode while we read the newly published file.
                if (!sameRevision(await fs.lstat(backup), displaced)) throw Error(conflict);
                cleanup = backup;
                if (!published) throw Error(conflict);
                return published;
            } catch (error) {
                if (cleanup) throw error;
                throw Error(`File changed while saving. Check the recovery copy at ${recovery}.`, {cause: error});
            }
        }
        const result = await verify(file, next, bytes);
        if (!result) throw Error(conflict);
        return result;
    } finally {
        try {
            if (cleanup) await fs.rm(cleanup, { force: true });
        } finally {
            temporary.delete(temp);
        }
    }
}

async function listDirectory(dir, io = fs, cancelled = () => false) {
    const names = await io.readdir(dir);
    const entries = new Array(names.length);
    let next = 0;
    async function read() {
        while (next < names.length && !cancelled()) {
            const i = next++;
            const name = names[i], file = path.join(dir, name);
            try {
                const stat = await io.lstat(file);
                const category = stat.isDirectory() ? "dir" : stat.isFile() ? "file" :
                    stat.isSymbolicLink() ? "symlink" : "other";
                entries[i] = { name, path: file, category, type: category, hidden: name.startsWith("."),
                    lastAccessed: stat.mtimeMs, size: stat.isFile() ? stat.size : undefined };
            } catch (error) {
                if (error.code !== "ENOENT") entries[i] = { name, category: "other", type: "system", hidden: true };
            }
        }
    }
    await Promise.all(Array.from({length: Math.min(names.length, 16)}, read));
    return entries.filter(Boolean);
}

function normalizeMounts(devices, platform = process.platform) {
    if (platform !== "win32") return devices;
    // Win32_LogicalDisk.Caption is "D:", a drive-relative path. Register
    // the very same absolute root that the picker will request.
    return devices.map(d => /^[a-z]:$/i.test(d.mount) ? {...d, mount: d.mount + "\\"} : d);
}

class Files {
    constructor(profile, notify) {
        this.profile = profile;
        this.notify = notify;
        this.editors = new Map();
        this.media = new Map();
        this.entries = new Map();
        this.mounts = new Set();
        this.generation = 0;
        this.epoch = 0;
    }

    reset() {
        this.generation++;
        this.epoch++;
        this.watcher?.close();
        this.watcher = null;
        clearTimeout(this.refresh);
        this.entries.clear();
        this.editors.clear();
        for (const id of this.media.keys()) this.close(id);
        this.mounts.clear();
        this.directory = null;
    }

    async list(dir, shellCwd) {
        if (typeof dir !== "string" || !path.isAbsolute(dir)) throw Error("Invalid directory");
        const current = this.directory;
        if (dir !== this.profile && dir !== shellCwd && !this.mounts.has(dir) &&
            !(current && (dir === current || dir === path.dirname(current))) &&
            this.entries.get(dir)?.category !== "dir") throw Error("Directory is no longer selected");
        const generation = ++this.generation;
        const stale = () => generation !== this.generation;
        // Begin watching before enumerating. A rename after readdir but
        // before the last lstat must still trigger one follow-up refresh.
        this.watcher?.close();
        this.watcher = null;
        clearTimeout(this.refresh);
        let listing = true, dirty = false;
        const refresh = () => {
            if (stale()) return;
            if (listing) { dirty = true; return; }
            clearTimeout(this.refresh);
            this.refresh = setTimeout(() => { if (!stale()) this.notify(dir); }, 200);
        };
        try {
            const watcher = require("node:fs").watch(dir, (_type, name) => {
                if (!name || !temporary.has(path.join(dir, name))) refresh();
            });
            watcher.on("error", () => watcher.close());
            this.watcher = watcher;
        } catch (error) {
            // Network volumes and some virtual filesystems do not support watches.
            if (error.code !== "ENOENT") console.warn("Cannot watch directory:", error.message);
        }
        let rows;
        try {
            rows = await listDirectory(dir, fs, stale);
        } catch (error) {
            if (!stale()) this.watcher?.close();
            throw error;
        }
        if (stale()) return [];
        listing = false;
        if (dirty) refresh();
        for (const row of rows) {
            if (dir === this.profile) {
                const special = { "settings.json": "settings", "shortcuts.json": "shortcuts",
                    themes: "themesDir", keyboards: "kblayoutsDir" };
                if (Object.hasOwn(special, row.name)) row.type = "edex-" + special[row.name];
            } else if (row.category === "file" && row.name.endsWith(".json")) {
                if (dir === path.join(this.profile, "themes")) row.type = "edex-theme";
                if (dir === path.join(this.profile, "keyboards")) row.type = "edex-kblayout";
            }
        }
        this.directory = dir;
        this.entries = new Map(rows.filter(row => row.path).map(row => [row.path, row]));
        return rows;
    }

    async open(file) {
        const epoch = this.epoch;
        if (this.entries.get(file)?.category !== "file") throw Error("Select a regular file first");
        const stat = await fs.lstat(file);
        if (!stat.isFile() || epoch !== this.epoch) throw Error("File replaced. Refresh the directory.");
        const type = mime.lookup(file);
        const id = randomUUID();
        if (type === "application/pdf" || /^(image|audio|video)\//.test(type)) {
            this.media.set(id, { file, type, stat, streams: new Set() });
            return { id, kind: type === "application/pdf" ? "pdf" : type.split("/")[0], url: `edex://ui/media/${id}` };
        }
        if (type && mime.charset(type) !== "UTF-8" && !type.startsWith("text/")) throw Error("Use Ctrl+click to open this file externally.");
        if (stat.size > maxTextBytes) throw Error("Files over 8 MiB require an external editor.");
        const data = Buffer.alloc(stat.size + 1);
        const handle = await fs.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        try {
            if (!sameRevision(await handle.stat(), stat)) throw Error("File changed while opening. Please retry.");
            // Read at most one byte past the original length even if the file grows.
            let offset = 0;
            while (offset < data.length) {
                const {bytesRead} = await handle.read(data, offset, data.length - offset);
                if (!bytesRead) break;
                offset += bytesRead;
            }
            if (offset !== stat.size || !sameRevision(await handle.stat(), stat)) {
                throw Error("File changed while opening. Please retry.");
            }
        } finally {
            await handle.close();
        }
        if (epoch !== this.epoch) throw Error("Editor closed.");
        const bytes = data.subarray(0, stat.size);
        if (bytes.includes(0)) throw Error("Binary file. Use Ctrl+click to open externally.");
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        this.editors.set(id, { file, stat, text, saving: false });
        return { id, kind: "text", text };
    }

    async mediaResponse(id, range) {
        const entry = this.media.get(id);
        if (!entry) return new Response(null, {status: 404});
        const {size} = entry.stat;
        const headers = {
            "Content-Type": entry.type,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox"
        };
        const span = range == null ? {start: 0, end: size - 1} : byteRange(range, size);
        if (!span) {
            headers["Content-Range"] = `bytes */${size}`;
            return new Response(null, {status: 416, headers});
        }
        const {start, end} = span;
        headers["Content-Length"] = String(end - start + 1);
        if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
        // Use the same descriptor for validation and streaming. Reopening
        // through file:// loses range status and could read a replacement file.
        const handle = await fs.open(entry.file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        let stream;
        try {
            if (!sameRevision(await handle.stat(), entry.stat) || !this.media.has(id)) return new Response(null, {status: 404});
            if (!size) return new Response(null, {headers});
            stream = handle.createReadStream({start, end, highWaterMark: 65536});
            entry.streams.add(stream);
            stream.once("close", () => entry.streams.delete(stream));
            const body = Readable.toWeb(stream, {strategy: {highWaterMark: 65536, size: chunk => chunk.byteLength}});
            return new Response(body, {status: range ? 206 : 200, headers});
        } finally {
            if (!stream) await handle.close();
        }
    }

    async save(id, text) {
        const entry = this.editors.get(id);
        if (!entry || entry.saving || typeof text !== "string") throw Error("Editor unavailable");
        if (Buffer.byteLength(text) > maxTextBytes) throw Error("File exceeds the editor size limit.");
        if (text.includes("\0")) throw Error("Binary data cannot be saved by the text editor.");
        if (!text.isWellFormed()) throw Error("Invalid Unicode cannot be saved as UTF-8.");
        entry.saving = true;
        try {
            if (entry.text === text) {
                if (!sameRevision(await fs.lstat(entry.file), entry.stat) ||
                    !await verify(entry.file, entry.stat, Buffer.from(text))) throw Error(conflict);
                return;
            }
            await fs.access(entry.file, fs.constants.W_OK);
            entry.stat = await atomicWrite(entry.file, text, entry.stat, entry.text);
            entry.text = text;
        } finally {
            entry.saving = false;
        }
    }

    close(id) {
        this.editors.delete(id);
        this.media.get(id)?.streams.forEach(stream => stream.destroy());
        this.media.delete(id);
    }
}

module.exports = { Files, atomicWrite, listDirectory, normalizeMounts };
