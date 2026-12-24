const fs = require("node:fs/promises");
const path = require("node:path");
const net = require("node:net");
const { isDeepStrictEqual } = require("node:util");
const { parse } = require("shell-quote");
const { atomicWrite } = require("./files");

// Decode strictly so an unrelated edit cannot persist replacement characters
// in place of damaged bytes. TextDecoder also accepts a leading UTF-8 BOM.
const parseJSON = bytes => JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));

const shortcuts = [
    ["Ctrl+Shift+C", "COPY"], ["Ctrl+Shift+V", "PASTE"], ["Ctrl+Shift+S", "SETTINGS"],
    ["Ctrl+Shift+K", "SHORTCUTS"], ["Ctrl+Shift+F", "FUZZY_SEARCH"], ["Ctrl+Shift+L", "FS_LIST_VIEW"],
    ["Ctrl+Shift+H", "FS_DOTFILES"], ["Ctrl+Shift+P", "KB_PASSMODE"], ["Ctrl+Shift+I", "DEV_DEBUG"],
    ["Ctrl+Shift+F5", "DEV_RELOAD"]
].map(([trigger, action]) => ({ type: "app", trigger, action, enabled: action !== "DEV_DEBUG" }));
shortcuts.push({ type: "shell", trigger: "Ctrl+Shift+Alt+Space", action: "neofetch", linebreak: true, enabled: false });

function defaults(dir) {
    return {
        shell: process.platform === "win32" ? "powershell.exe" : "bash",
        shellArgs: process.platform === "win32" ? [] : ["--login"], cwd: dir,
        keyboard: "en-US", theme: "tron", termFontSize: 15, audio: true, audioVolume: 1,
        disableFeedbackAudio: false, clockHours: 24, pingAddr: "1.1.1.1", nointro: false,
        nocursor: false, forceFullscreen: true, allowWindowed: false, keepGeometry: true,
        excludeThreadsFromToplist: true, hideDotfiles: false, fsListView: false,
        experimentalGlobeFeatures: false, onlineServices: false
    };
}

function validateSettings(settings, dir) {
    if (!settings || Array.isArray(settings) || typeof settings !== "object") throw Error("Invalid settings");
    const base = defaults(dir);
    const value = { ...base, ...settings };
    if (!Object.hasOwn(settings, "shellArgs") && value.shell !== base.shell) value.shellArgs = [];
    // Migrate legacy text fields without executing a shell or expanding variables.
    if (typeof value.shellArgs === "string" && process.platform !== "win32") {
        value.shellArgs = parse(value.shellArgs, key => "$" + key);
    }
    if (!(Array.isArray(value.shellArgs) && value.shellArgs.every(arg => typeof arg === "string" && !arg.includes("\0"))) &&
        !(process.platform === "win32" && typeof value.shellArgs === "string" && !value.shellArgs.includes("\0"))) {
        throw Error("Use a JSON array of shell arguments.");
    }
    if (value.env === "" || value.env === "[object Object]") delete value.env;
    if (typeof value.env === "string") value.env = JSON.parse(value.env);
    if (value.env !== undefined && (!value.env || typeof value.env !== "object" || Array.isArray(value.env) ||
        Object.entries(value.env).some(([k,v]) => !k || /[=\0]/.test(k) || typeof v !== "string" || v.includes("\0")))) {
        throw Error("Environment must be an object of string values.");
    }
    for (const key of Object.keys(base)) {
        if (key !== "shellArgs" && typeof value[key] !== typeof base[key]) throw Error(`Invalid ${key}`);
    }
    if (!value.shell.trim() || value.shell.includes("\0") || value.cwd.includes("\0") || !path.isAbsolute(value.cwd)) {
        throw Error("Set a shell and an absolute working directory.");
    }
    if (!Number.isFinite(value.termFontSize) || value.termFontSize < 1 ||
        !(value.audioVolume >= 0 && value.audioVolume <= 1) || ![12,24].includes(value.clockHours) ||
        !net.isIPv4(value.pingAddr)) throw Error("Check font size, volume, clock format and ping address.");
    if (value.monitor !== undefined && (!Number.isInteger(value.monitor) || value.monitor < 0)) throw Error("Invalid monitor.");
    for (const key of ["keyboard", "theme"]) {
        if (!value[key] || /[\\/\0]/.test(value[key])) throw Error(`Invalid ${key} name`);
    }
    for (const key of ["nointroOverride","nocursorOverride"]) delete value[key];
    return value;
}

function validLayout(layout) {
    return layout && Object.values(layout).length && Object.values(layout).every(row =>
        Array.isArray(row) && row.length && row.every(key => typeof key?.name === "string" && typeof key.cmd === "string" &&
            Object.values(key).every(v => typeof v === "string")));
}

function validTheme(theme) {
    const style = theme?.terminal;
    if (!style || ![undefined, "block", "bar", "underline"].includes(style.cursorStyle)) return false;
    for (const key of ["lineHeight", "fontSize", "letterSpacing"]) {
        if (style[key] !== undefined && (!Number.isFinite(style[key]) || (key !== "letterSpacing" && style[key] < 1))) return false;
    }
    for (const key of ["cursorBlink", "allowTransparency"]) {
        if (style[key] !== undefined && typeof style[key] !== "boolean") return false;
    }
    return theme.colors && ["r", "g", "b"].every(key => {
        const value = theme.colors[key];
        return Number.isFinite(value) && value >= 0 && value <= 255;
    }) && typeof theme.colors.light_black === "string" && !/["<>&]/.test(theme.colors.light_black) &&
        (!theme.terminal?.colorFilter || (Array.isArray(theme.terminal.colorFilter) &&
            theme.terminal.colorFilter.every(step => typeof step === "string"))) &&
        theme.globe && [theme.cssvars?.font_main, theme.cssvars?.font_main_light, theme.terminal?.fontFamily]
            .every(font => typeof font === "string" && font.length > 0);
}

// Retain the user's font choices and legacy theme files. New installations
// supply open fonts for the two display faces formerly bundled by upstream.
function resolveFonts(theme, fonts) {
    for (const key of ["font_main", "font_main_light"]) {
        const name = theme.cssvars[key];
        if (/^United Sans (Light|Medium)$/.test(name) && !fonts.has(name.toLowerCase().replaceAll(" ", "_") + ".woff2")) {
            theme.cssvars[key] = name.replace("United Sans", "Rajdhani");
        }
    }
}

class Profile {
    constructor(dir) {
        this.dir = dir;
        this.config = path.join(dir, "settings.json");
        this.shortcutsFile = path.join(dir, "shortcuts.json");
        this.state = path.join(dir, "lastWindowState.json");
        this.warnings = [];
        this.revision = 0;
    }
    async read(file, fallback) {
        let handle;
        try {
            handle = await fs.open(file, "r");
        } catch (error) {
            if (error.code !== "ENOENT") throw error;
            await atomicWrite(file, JSON.stringify(fallback, null, 4));
            handle = await fs.open(file, "r");
        }
        try {
            // Keep the revision of the file we actually read, before an
            // external editor can replace it during the rest of startup.
            if (file === this.config) this.stat = await handle.stat();
            if (file === this.state) this.stateStat = await handle.stat();
            const bytes = await handle.readFile();
            if (file === this.config) this.original = bytes;
            if (file === this.state) this.stateBytes = bytes;
            return parseJSON(bytes);
        } catch (error) {
            if (!(error instanceof SyntaxError) && error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
            if (file === this.config) this.invalidSettings = true;
            this.warnings.push(`Invalid ${path.basename(file)}. Loaded defaults, original preserved.`);
            return fallback;
        } finally {
            await handle.close();
        }
    }
    async assets(folder, valid) {
        const target = path.join(this.dir, folder);
        const source = path.join(__dirname, "assets", folder === "keyboards" ? "kb_layouts" : folder);
        await fs.mkdir(target, {recursive: true});
        const present = new Set(await fs.readdir(target));
        await Promise.all((await fs.readdir(source)).filter(name => !present.has(name)).map(async name => {
            try {
                await fs.copyFile(path.join(source, name), path.join(target, name), fs.constants.COPYFILE_EXCL);
            } catch (error) {
                if (error.code !== "EEXIST") throw error;
            }
        }));
        if (!valid) return new Set(await fs.readdir(target));
        const values = Object.create(null);
        for (const file of await fs.readdir(target)) {
            if (!file.endsWith(".json")) continue;
            const name = file.slice(0, -5);
            try {
                const data = parseJSON(await fs.readFile(path.join(target, file)));
                if (!valid(data)) throw Error("Invalid format");
                // v2.2.8 copied a mislabelled Shift+Z into every profile. Use
                // the correction in memory only for an otherwise stock layout.
                if (folder === "keyboards" && ["da-DK","sv-SE"].includes(name)) {
                    const z = Object.values(data).flat().find(key => key.cmd === "z");
                    if (z?.shift_cmd === "Y") {
                        const bundled = JSON.parse(await fs.readFile(path.join(source, file), "utf8"));
                        z.shift_cmd = "Z";
                        if (!isDeepStrictEqual(data, bundled)) z.shift_cmd = "Y";
                    }
                }
                values[name] = data;
            } catch {
                this.warnings.push(`Invalid ${folder}/${file}. Original preserved.`);
                try { values[name] = JSON.parse(await fs.readFile(path.join(source, file), "utf8")); }
                catch { /* No bundled version for this custom file. */ }
            }
        }
        return values;
    }
    async load() {
        if (this.loading || this.publishing) throw Error("Settings are busy. Retry reload.");
        // Read into a separate profile so a failed refresh cannot change the
        // file identity or bytes associated with a live settings draft.
        this.loading = true;
        try {
            const next = await new Profile(this.dir).readProfile();
            const unchanged = !this.invalidSettings && !next.invalidSettings &&
                this.original !== undefined && next.original.equals(Buffer.from(this.original)) &&
                isDeepStrictEqual(this.settings, next.settings);
            next.revision = this.revision + (unchanged ? 0 : 1);
            return Object.assign(this, next);
        } finally {
            this.loading = false;
        }
    }
    async readProfile() {
        await fs.mkdir(this.dir, {recursive: true});
        const [layouts, themes, fonts] = await Promise.all([
            this.assets("keyboards", validLayout), this.assets("themes", validTheme), this.assets("fonts")
        ]);
        this.layouts = layouts;
        this.themes = themes;
        for (const theme of Object.values(themes)) resolveFonts(theme, fonts);
        this.invalidSettings = false;
        const settings = await this.read(this.config, defaults(this.dir));
        try { this.settings = validateSettings(settings, this.dir); }
        catch (error) {
            this.invalidSettings = true;
            this.warnings.push(`${error.message} Loaded defaults, original preserved.`);
            this.settings = defaults(this.dir);
        }
        const keys = await this.read(this.shortcutsFile, shortcuts);
        this.shortcuts = Array.isArray(keys) ? keys.filter(key =>
            ["app", "shell"].includes(key?.type) && typeof key.trigger === "string" && typeof key.action === "string" &&
            typeof key.enabled === "boolean" && (key.linebreak == null || typeof key.linebreak === "boolean")) : shortcuts;
        if (!Array.isArray(keys) || keys.length !== this.shortcuts.length) this.warnings.push("Invalid entries in shortcuts.json were ignored.");
        this.shortcuts = this.shortcuts.filter(key => key.type !== "app" || !/^(?:TAB_[X1-5]|NEXT_TAB|PREVIOUS_TAB)$/.test(key.action));
        this.fullscreen = (await this.read(this.state, {useFullscreen: true}))?.useFullscreen !== false;
        if (!this.layouts[this.settings.keyboard]) this.settings.keyboard = "en-US";
        if (!this.themes[this.settings.theme]) this.settings.theme = "tron";
        return this;
    }
    async saveWindowState() {
        const text = JSON.stringify({useFullscreen: this.fullscreen});
        this.stateStat = await atomicWrite(this.state, text, this.stateStat, this.stateBytes);
        this.stateBytes = text;
    }
    async save(settings, revision = this.revision) {
        const check = () => {
            if (this.loading || this.publishing || revision !== this.revision) {
                throw Error("Settings changed. Reload before saving.");
            }
        };
        check();
        if (this.invalidSettings) throw Error("Correct settings.json in an external editor and reload before saving.");
        const {stat, original} = this;
        const value = validateSettings(structuredClone(settings), this.dir);
        if (!this.layouts[value.keyboard] || !this.themes[value.theme]) throw Error("Unknown theme or layout");
        if (!(await fs.stat(value.cwd)).isDirectory()) throw Error("Choose an existing directory");
        await require("which")(value.shell);
        const text = JSON.stringify(value, null, 4);
        check();
        if (this.stat !== stat) throw Error("Settings reloaded during validation. Retry saving.");
        this.publishing = true;
        try {
            this.stat = await atomicWrite(this.config, text, stat, original);
            this.original = text;
            this.settings = value;
            this.revision++;
            return value;
        } finally {
            this.publishing = false;
        }
    }
}

module.exports = { Profile, validateSettings, validLayout, validTheme, resolveFonts };
