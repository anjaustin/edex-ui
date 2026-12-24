const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, screen, shell, session } = require("electron");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Profile } = require("./profile");
const { Files, normalizeMounts } = require("./files");
const { TerminalSession, closeTerminal } = require("./terminal-session");
const { Monitor } = require("./monitor");
const { Network } = require("./network");

const ui = "edex://ui/ui.html";
protocol.registerSchemesAsPrivileged([{ scheme: "edex", privileges: {
    standard: true, secure: true, supportFetchAPI: true, stream: true
} }]);

function serve(files) {
    protocol.handle("edex", async request => {
        const url = new URL(request.url);
        const missing = () => new Response("Unavailable", { status: 404 });
        if (url.host !== "ui" || request.method !== "GET") return missing();
        try {
            const resource = decodeURIComponent(url.pathname.slice(1));
            let file;
            if (/^media\/[a-f0-9-]+$/.test(resource)) {
                return await files.mediaResponse(resource.slice(6), request.headers.get("range"));
            } else if (/^fonts\/[\w .-]+\.woff2$/.test(resource)) {
                file = path.join(files.profile, resource);
            } else if (resource === "ui.html" ||
                /^(dist|assets\/(audio|vendor|css))\/[\w./-]+$/.test(resource) && !resource.split("/").includes("..")) {
                file = path.join(__dirname, resource);
            } else return missing();
            const headers = {};
            if (request.headers.has("range")) headers.Range = request.headers.get("range");
            const response = await net.fetch(pathToFileURL(file).href, { headers });
            const security = new Headers(response.headers);
            security.set("X-Content-Type-Options", "nosniff");
            if (resource.endsWith(".mjs")) security.set("Content-Type", "text/javascript");
            return new Response(response.body, { status: response.status, headers: security });
        } catch { return missing(); }
    });
}

async function start({ show = true, env, webgl = true } = {}) {
    await app.whenReady();
    const userData = app.getPath("userData");
    await fs.mkdir(userData, {recursive: true});
    const profile = await new Profile(await fs.realpath(userData)).load();
    const settings = profile.settings;
    const executable = await require("which")(settings.shell);
    if (!(await fs.stat(settings.cwd)).isDirectory()) throw Error(`Invalid working directory: ${settings.cwd}`);
    const initialCwd = await fs.realpath(settings.cwd);
    const options = {
        shell: executable, cwd: initialCwd, args: settings.shellArgs,
        env: { ...(env || process.env), TERM: "xterm-256color", COLORTERM: "truecolor",
            TERM_PROGRAM: "eDEX-UI", TERM_PROGRAM_VERSION: app.getVersion(), ...settings.env }
    };
    // Under Rosetta, the first batch of macOS samples can take over a minute.
    const monitor = app.runningUnderARM64Translation ?
        new Monitor(undefined, 60000, process.platform === "darwin" ? 120000 : 0) : new Monitor();
    const network = new Network(profile);
    let terminal, lastCwd, terminalRequested = false;
    let closing = false, restarting = false, saving = false;
    const display = screen.getAllDisplays()[settings.monitor] || screen.getPrimaryDisplay();
    const win = new BrowserWindow({
        title: "eDEX-UI", ...display.bounds, show: false, backgroundColor: "#000000",
        resizable: settings.allowWindowed, movable: settings.allowWindowed, frame: settings.allowWindowed,
        fullscreen: show && settings.forceFullscreen && (!settings.allowWindowed || profile.fullscreen),
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"), sandbox: true, contextIsolation: true,
            nodeIntegration: false, webSecurity: true, webviewTag: false, backgroundThrottling: true, webgl
        }
    });
    if (settings.allowWindowed && settings.keepGeometry) win.setAspectRatio(16/9);
    const contents = win.webContents;
    const send = (channel, ...args) => {
        if (!contents.isDestroyed() && contents.getURL() === ui) contents.send(channel, ...args);
    };
    // Refresh the profile in the live document. Leave Ctrl+R and Ctrl+C with the shell.
    Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([
        {role: "appMenu"}, {role: "editMenu"},
        {label: "View", submenu: [
            {id: "edex-reload", label: "Reload UI", accelerator: "Cmd+R", click: () => send("reload-ui")}
        ]},
        {role: "windowMenu"}
    ]) : null);
    const files = new Files(profile.dir, dir => send("directory-changed", dir));
    serve(files);
    // A file exchange can still need verification, rollback and cleanup after
    // the new contents become visible. Cover the whole operation, including
    // simultaneous saves from different editors.
    const pending = new Set();
    const track = promise => {
        pending.add(promise);
        return promise.finally(() => pending.delete(promise));
    };
    let waiting = false, quitRequested = false;
    const waitForWrites = quit => {
        if (!waiting && !pending.size) return false;
        quitRequested ||= quit;
        if (!waiting) {
            waiting = true;
            Promise.allSettled(pending).then(() => setImmediate(() => {
                waiting = false;
                const quit = quitRequested;
                quitRequested = false;
                // Re-enter the normal close path: newer edits and failed
                // saves must still get the renderer's unsaved-changes check.
                if (quit) app.quit();
                else if (!win.isDestroyed()) win.close();
            }));
        }
        return true;
    };
    win.on("close", event => { if (waitForWrites(false)) event.preventDefault(); });
    const deferQuit = event => { if (waitForWrites(true)) event.preventDefault(); };
    app.on("before-quit", deferQuit);
    // A renderer crash or forced window destruction bypasses "close".
    app.on("will-quit", deferQuit);
    contents.setWindowOpenHandler(() => ({action: "deny"}));
    contents.on("will-navigate", event => event.preventDefault());
    contents.on("will-prevent-unload", event => {
        if (waitForWrites(false)) return;
        restarting = false;
        const answer = dialog.showMessageBoxSync(win, {
            type: "warning", message: "Discard unsaved changes?", buttons: ["Keep editing", "Discard"],
            defaultId: 0, cancelId: 0
        });
        if (answer === 1) return event.preventDefault();
    });
    const allow = (web, permission) => permission === "fullscreen" && web === contents && web.getURL() === ui;
    session.defaultSession.setPermissionRequestHandler((web, permission, callback) => callback(allow(web, permission)));
    session.defaultSession.setPermissionCheckHandler(allow);
    const trusted = event => !closing && !contents.isDestroyed() && event.sender === contents &&
        event.senderFrame === contents.mainFrame && event.senderFrame.url === ui;
    const handle = (name, action) => ipcMain.handle(name, (event, ...args) => {
        if (!trusted(event)) throw Error("Unexpected frame");
        return action(...args);
    });
    const shutdown = () => {
        if (closing) return;
        closing = true;
        files.reset();
        monitor.stop();
        closeTerminal(app, terminal).catch(error => console.error(error));
        if (restarting) app.relaunch();
    };
    win.once("closed", shutdown);
    // A native PTY belongs to exactly one document. Never leave a shell
    // available to a replacement frame, including after a renderer crash.
    const retire = () => {
        shutdown();
        if (!win.isDestroyed()) win.destroy();
    };
    contents.on("render-process-gone", retire);
    let initialized = false;
    contents.on("did-start-navigation", event => {
        if (initialized && event.isMainFrame && !event.isSameDocument) retire();
    });
    handle("terminal-ready", (cols, rows) => {
        if (!initialized || terminalRequested || ![cols, rows].every(n => Number.isInteger(n) && n > 0 && n <= 4096)) {
            throw Error("Terminal unavailable");
        }
        terminalRequested = true;
        terminal = new TerminalSession({...options, cols, rows}, (...args) => send("output", ...args), event => {
            // A dirty editor can keep the window open after the shell exits.
            // Retain the last directory, release the entire terminal session.
            lastCwd = terminal.cwd;
            terminal = undefined;
            if (!closing && event?.exitCode === 0 && !event.signal) win.close();
        });
    });
    ipcMain.on("parsed", (event, receipt) => {
        if (trusted(event)) terminal?.acknowledge(receipt);
    });
    ipcMain.on("input", (event, data, binary) => {
        if (trusted(event)) terminal?.write(data, binary === true);
    });
    ipcMain.on("resize", (event, cols, rows) => {
        if (trusted(event)) terminal?.resize(cols, rows);
    });
    handle("copy", text => { if (win.isFocused() && typeof text === "string") clipboard.writeText(text); });
    handle("paste", () => win.isFocused() ? clipboard.readText() : "");
    handle("sample", async (method, arg) => {
        let data;
        try {
            data = await monitor.query(method, arg);
        } catch (error) {
            if (closing || contents.isDestroyed()) return;
            throw error;
        }
        if (method === "blockDevices" || method === "fsSize") data = normalizeMounts(data);
        if (method === "blockDevices") files.mounts = new Set(data.map(d => d.mount).filter(Boolean));
        return data;
    });
    handle("network", (kind, addr) => network.check(kind, addr));
    handle("lookup", ips => network.lookup(ips));
    handle("list", async dir => ({
        // The initial directory event can reach the view after a one-shot
        // command has exited. Its last directory stays valid until shutdown.
        entries: await files.list(dir, terminal?.cwd ?? lastCwd), parent: path.dirname(dir)
    }));
    handle("open", file => files.open(file));
    handle("save", (id, text) => track(files.save(id, text)));
    handle("release", id => files.close(id));
    handle("external", async file => {
        if (!files.entries.has(file) && file !== profile.config && file !== profile.shortcutsFile) throw Error("Invalid selection");
        if (file !== profile.config && file !== profile.shortcutsFile) {
            const choice = await dialog.showMessageBox(win, {
                type: "question", buttons: ["Cancel", "Open externally"], defaultId: 0, cancelId: 0,
                message: "Open with the system default application?", detail: file
            });
            if (choice.response !== 1) return;
        }
        const error = await shell.openPath(file);
        if (error) throw Error(error);
        win.minimize();
    });
    handle("settings", async (data, revision) => {
        if (saving || !Number.isSafeInteger(revision)) throw Error("Settings unavailable");
        saving = true;
        try {
            const value = await track(profile.save(data, revision));
            return {settings:value, revision:profile.revision};
        } finally {
            saving = false;
        }
    });
    handle("action", async action => {
        switch (action) {
            case "fullscreen":
                if (!settings.allowWindowed) return;
                profile.fullscreen = !win.isFullScreen();
                win.setFullScreen(profile.fullscreen);
                await track(profile.saveWindowState());
                return;
            case "debug": contents.toggleDevTools(); return;
            case "restart":
                if (saving) throw Error("Wait for settings to finish saving.");
                restarting = true; win.close(); return;
            case "release":
                if (network.release && profile.settings.onlineServices) await shell.openExternal(network.release);
                return;
            case "quit": win.close(); return;
            default: throw Error("Unknown action");
        }
    });
    const configuration = () => ({
        settings:profile.settings, revision:profile.revision, layouts:profile.layouts, themes:profile.themes,
        shortcuts:profile.shortcuts, warnings:profile.warnings.splice(0), monitors:screen.getAllDisplays().length
    });
    handle("refresh", async () => {
        if (saving) throw Error("Wait for settings to finish saving.");
        await track(profile.load());
        return configuration();
    });
    handle("init", async () => {
        if (initialized) throw Error("Already initialized");
        initialized = true;
        return {
            version: app.getVersion(), electron: process.versions.electron, uptime: os.uptime(),
            geoAvailable: Boolean(await network.database),
            archLinux: process.platform === "linux" && require("node:fs").existsSync("/etc/arch-release"),
            username: os.userInfo().username, platform: process.platform, ...configuration(),
            config: profile.config, shortcutsFile: profile.shortcutsFile,
            displayFrequency: win.isDestroyed() ? 0 : screen.getDisplayMatching(win.getBounds()).displayFrequency,
            nointro: process.argv.includes("--nointro"), nocursor: process.argv.includes("--nocursor"), shell: executable
        };
    });
    try {
        await win.loadURL(ui);
    } catch (error) {
        if (!closing) { retire(); throw error; }
    }
    if (show && !win.isDestroyed()) win.show();
    return win;
}

module.exports = { start };
