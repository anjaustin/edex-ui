const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, screen, shell, session } = require("electron");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { Profile } = require("./profile");
const { Files, atomicWrite } = require("./files");
const { TerminalSession, closeTerminals } = require("./terminal-session");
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
    const loginEnv = env || await require("shell-env").shellEnv(executable).catch(() => process.env);
    const options = {
        shell: executable,
        args: settings.shellArgs.length ? settings.shellArgs : process.platform === "win32" ? [] : ["--login"],
        env: { ...loginEnv, TERM: "xterm-256color", COLORTERM: "truecolor",
            TERM_PROGRAM: "eDEX-UI", TERM_PROGRAM_VERSION: app.getVersion(), ...settings.env }
    };
    // Under Rosetta, the first batch of macOS samples can take over a minute.
    const monitor = app.runningUnderARM64Translation ?
        new Monitor(undefined, 60000, process.platform === "darwin" ? 120000 : 0) : new Monitor();
    const network = new Network(profile);
    const sessions = new Map();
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
    // Electron's default reload bypasses the terminal snapshot. Leave Ctrl+R,
    // Ctrl+C, etc. with the shell, and retain native Mac editing commands.
    Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([
        {role: "appMenu"}, {role: "editMenu"},
        {label: "View", submenu: [
            {id: "edex-reload", label: "Reload UI", accelerator: "Cmd+R", click: () => send("reload-ui")}
        ]},
        {role: "windowMenu"}
    ]) : null);
    const files = new Files(profile.dir, dir => send("directory-changed", dir));
    serve(files);
    contents.setWindowOpenHandler(() => ({action: "deny"}));
    contents.on("will-navigate", event => event.preventDefault());
    let pendingReload, restore, restarting = false;
    contents.on("will-prevent-unload", event => {
        const answer = dialog.showMessageBoxSync(win, {
            type: "warning", message: "Discard unsaved file edits?", buttons: ["Keep editing", "Discard"],
            defaultId: 0, cancelId: 0
        });
        if (answer === 1) return event.preventDefault();
        restarting = false;
        pendingReload?.resolve(false);
        pendingReload = undefined;
    });
    const allow = (web, permission) => permission === "fullscreen" && web === contents && web.getURL() === ui;
    session.defaultSession.setPermissionRequestHandler((web, permission, callback) => callback(allow(web, permission)));
    session.defaultSession.setPermissionCheckHandler(allow);
    const detach = () => {
        for (const terminal of sessions.values()) terminal.detach();
        files.reset();
    };
    contents.on("did-start-navigation", event => {
        if (!event.isMainFrame || event.isSameDocument) return;
        // Only commit the snapshot and theme after beforeunload has allowed
        // navigation. A cancelled reload keeps the old editor handles alive.
        if (pendingReload) {
            restore = pendingReload.state;
            pendingReload.resolve(true);
            pendingReload = undefined;
        }
        detach();
    });
    contents.on("render-process-gone", detach);
    const trusted = event => !contents.isDestroyed() && event.sender === contents &&
        event.senderFrame === contents.mainFrame && event.senderFrame.url === ui;
    const handle = (name, action) => ipcMain.handle(name, (event, ...args) => {
        if (!trusted(event)) throw Error("Unexpected frame");
        return action(...args);
    });
    const sessionFor = id => Array.from(sessions.values()).find(s => s.id === id);
    let closing = false;
    function spawn(slot, parent) {
        if (!Number.isInteger(slot) || slot < 0 || slot > 4 || closing) throw Error("Invalid terminal slot");
        if (sessions.has(slot)) return sessions.get(slot).describe();
        const cwd = sessionFor(parent)?.cwd || initialCwd;
        const terminal = new TerminalSession(slot, {...options, cwd}, ended => {
            sessions.delete(ended.slot);
            if (!closing && !sessions.size) win.close();
        });
        sessions.set(slot, terminal);
        return terminal.describe();
    }
    const shutdown = () => {
        if (closing) return;
        closing = true;
        detach();
        monitor.stop();
        closeTerminals(app, sessions.values()).catch(error => console.error(error));
        if (restarting) app.relaunch();
    };
    win.once("closed", shutdown);
    handle("spawn", spawn);
    handle("attach", id => {
        const terminal = sessionFor(id);
        if (!terminal) return false;
        terminal.attach((type, data, receipt) => send("output", id, type, data, receipt));
        return true;
    });
    ipcMain.on("parsed", (event, id, receipt) => {
        if (trusted(event)) sessionFor(id)?.acknowledge(receipt);
    });
    ipcMain.on("input", (event, id, data, binary) => {
        if (trusted(event)) sessionFor(id)?.write(data, binary === true);
    });
    ipcMain.on("resize", (event, id, cols, rows) => {
        if (trusted(event)) sessionFor(id)?.resize(cols, rows);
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
        if (method === "blockDevices") files.mounts = new Set(data.map(d => d.mount).filter(Boolean));
        return data;
    });
    handle("network", (kind, addr) => network.check(kind, addr));
    handle("lookup", ips => network.lookup(ips));
    handle("list", async (dir, id) => ({
        entries: await files.list(dir, Array.from(sessions.values()), id), parent: path.dirname(dir)
    }));
    handle("open", file => files.open(file));
    handle("save", (id, text) => files.save(id, text));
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
    let override = {};
    handle("appearance", (key, value) => {
        if (key !== "keyboard" || typeof value !== "string" || !Object.hasOwn(profile.layouts, value)) {
            throw Error("Unknown keyboard");
        }
        override.keyboard = value;
    });
    handle("settings", async data => {
        const value = await profile.save(data);
        override = {};
        return value;
    });
    handle("action", async (action, state) => {
        switch (action) {
            case "fullscreen":
                if (!settings.allowWindowed) return;
                profile.fullscreen = !win.isFullScreen();
                win.setFullScreen(profile.fullscreen);
                await atomicWrite(profile.state, JSON.stringify({useFullscreen: profile.fullscreen}), await fs.lstat(profile.state));
                return;
            case "debug": contents.toggleDevTools(); return;
            case "restart": restarting = true; win.close(); return;
            case "release": await shell.openExternal("https://github.com/GitSquared/edex-ui/releases/latest"); return;
            case "pauseOutput":
                for (const terminal of sessions.values()) terminal.detach();
                return;
            case "reload": {
                if (pendingReload) throw Error("Reload already in progress");
                if (state.theme !== undefined && (typeof state.theme !== "string" || !Object.hasOwn(profile.themes,state.theme))) {
                    throw Error("Unknown theme");
                }
                const {promise, resolve} = Promise.withResolvers();
                pendingReload = {state, resolve};
                try { contents.reload(); }
                catch (error) { pendingReload = undefined; throw error; }
                return promise;
            }
            case "quit": win.close(); return;
            default: throw Error("Unknown action");
        }
    });
    let first = true;
    handle("init", async () => {
        if (!first) await profile.load();
        if (restore?.theme) override.theme = restore.theme;
        for (const [key, name] of Object.entries(override)) {
            if (!Object.hasOwn(key === "theme" ? profile.themes : profile.layouts, name)) delete override[key];
        }
        const data = {
            version: app.getVersion(), electron: process.versions.electron, uptime: os.uptime(),
            geoAvailable: Boolean(await network.database),
            archLinux: process.platform === "linux" && require("node:fs").existsSync("/etc/arch-release"),
            username: os.userInfo().username, platform: process.platform, settings: {...profile.settings, ...override},
            layouts: profile.layouts, themes: profile.themes, shortcuts: profile.shortcuts,
            config: profile.config, shortcutsFile: profile.shortcutsFile, warnings: profile.warnings.splice(0),
            displayFrequency: win.isDestroyed() ? 0 : screen.getDisplayMatching(win.getBounds()).displayFrequency,
            monitors: screen.getAllDisplays().length, sessions: Array.from(sessions.values(), s => s.describe()),
            nointro: !first || process.argv.includes("--nointro"), nocursor: process.argv.includes("--nocursor"),
            restore, shell: executable
        };
        restore = undefined;
        first = false;
        return data;
    });
    spawn(0);
    try {
        await win.loadURL(ui);
    } catch (error) {
        // A one-shot shell may finish and close the window before Chromium
        // commits the page. A load failure in a live window still matters.
        if (sessions.size && !closing) throw error;
    }
    if (show && sessions.size && !win.isDestroyed()) win.show();
    return win;
}

if (require.main === module) {
    if (!app.requestSingleInstanceLock()) app.quit();
    else {
        app.on("window-all-closed", () => app.quit());
        start().catch(error => {
            console.error(error);
            dialog.showErrorBox("eDEX-UI could not start", `${error.message}\nSettings: ${app.getPath("userData")}`);
            app.quit();
        });
    }
}
module.exports = { start };
