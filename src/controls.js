const config = window.profile;
const warn = error => new Modal({type: "warning", title: "eDEX-UI", message: error.message});
let reloading = false;
async function action(name, theme) {
    if ((name === "reload" || name === "restart") && window.fsDisp?.dirty.size) {
        return warn(Error(`Save or close edited files before ${name === "restart" ? "restarting" : "reloading"}.`));
    }
    if (name !== "reload") return window.edex.action(name).catch(warn);
    if (reloading) return;
    reloading = true;
    try {
        await window.edex.action("pauseOutput");
        const buffers = {};
        for (const client of Object.values(window.term)) buffers[client.id] = await client.snapshot();
        if (window.fsDisp.dirty.size) throw Error("Save or close edited files before reloading.");
        const accepted = await window.edex.action("reload", {active: window.currentTerm, buffers, theme});
        if (accepted !== false) return;
    } catch (error) {
        warn(error);
    }
    // A shell can finish while disconnected. Remove that tab and reattach
    // the others, including any output queued during the native dialog.
    for (const client of Object.values(window.term)) {
        if (await window.edex.attach(client.id).catch(console.warn) === false) client.onclose();
    }
    reloading = false;
}

window.reloadUI = () => window.term ? action("reload") : window.location.reload();
window.edex.onReload(window.reloadUI);
window.themeChanger = theme => action("reload", theme);
window.remakeKeyboard = name => {
    if (!Object.hasOwn(config.layouts, name)) throw Error("Unknown keyboard");
    const detached = !window.keyboard.linkedToTerm;
    window.keyboard.dispose?.();
    document.getElementById("keyboard").replaceChildren();
    window.keyboard = new Keyboard({layout: config.layouts[name], container: "keyboard"});
    if (detached) window.keyboard.detach();
    window.settings.keyboard = name;
    window.edex.appearance("keyboard", name).catch(warn);
};

// Settings, search and editor dialogs can overlap. Only return input to the
// shell after the last dialog with editable fields has closed.
window.restoreInput = () => {
    const active = Object.values(window.modals).reverse().find(m => !m.closed && m.element.querySelector("input,textarea,select"));
    if (active) {
        active.focus();
        active.element.querySelector("input,textarea,select").focus();
    } else {
        window.keyboard.attach();
        window.term[window.currentTerm]?.term.focus();
    }
};

const fields = {
    shell: "Shell executable", shellArgs: "Arguments as a JSON array", cwd: "Initial working directory",
    env: "Environment variables as a JSON object", username: "Welcome screen name",
    keyboard: "Keyboard layout", theme: "Color theme", termFontSize: "Terminal font size",
    audio: "Enable audio", audioVolume: "Master volume (0–1)", disableFeedbackAudio: "Mute typing and feedback",
    clockHours: "Clock format", monitor: "Display number (starting at 0)", nointro: "Skip boot sequence",
    nocursor: "Hide cursor", allowWindowed: "Allow windowed mode (F11)", forceFullscreen: "Start fullscreen",
    keepGeometry: "Keep a 16:9 window", excludeThreadsFromToplist: "Group threads when identified by the OS",
    hideDotfiles: "Hide dotfiles", fsListView: "List files with details", iface: "Network interface",
    onlineServices: "Allow ping, public IP (myexternalip.com) and GitHub update checks",
    pingAddr: "IPv4 address for the connectivity check",
    experimentalGlobeFeatures: "Plot addresses from terminal output using local GeoIP data"
};
const numeric = new Set(["clockHours", "termFontSize", "audioVolume", "monitor"]);
const json = new Set(["shellArgs", "env"]);
window.openSettings = async () => {
    if (document.getElementById("settingsEditor")) return;
    window.keyboard.detach();
    const modal = new Modal({
        type: "custom", title: `eDEX-UI Settings (v${config.version})`,
        html: `<table id="settingsEditor"><tbody><tr><th>Setting</th><th>Description</th><th>Value</th></tr></tbody></table>
            <h6 id="settingsEditorStatus" role="status">Save changes before restarting.</h6><br>`,
        buttons: [
            {label: "Open in External Editor", action: () => window.edex.external(config.config).catch(warn)},
            {label: "Save to Disk", action: () => window.writeSettingsFile()},
            {label: "Reload UI", action: () => action("reload")},
            {label: "Restart eDEX", action: () => action("restart")}
        ]
    }, window.restoreInput);
    const interfaces = await window.si.networkInterfaces().catch(() => []);
    if (modal.closed) return;
    const table = modal.element.querySelector("tbody");
    const choices = {
        theme: Object.keys(config.themes), keyboard: Object.keys(config.layouts), clockHours: [12, 24],
        iface: ["", ...interfaces.map(n => n.iface)],
        monitor: ["", ...Array.from({length: config.monitors}, (_, i) => i)]
    };
    for (const [name, description] of Object.entries(fields)) {
        const row = table.insertRow();
        row.insertCell().textContent = name;
        row.insertCell().textContent = description;
        const value = window.settings[name];
        const opts = typeof value === "boolean" ? [true, false] : choices[name];
        const control = document.createElement(opts ? "select" : "input");
        control.id = `settingsEditor-${name}`;
        control.setAttribute("aria-label", name);
        if (opts) {
            for (const option of new Set([...opts, value ?? ""])) {
                control.add(new Option(option === "" ? "Automatic" : String(option), String(option)));
            }
        } else if (numeric.has(name)) {
            control.type = "number";
            control.step = "any";
        }
        control.value = value == null ? "" : json.has(name) ? JSON.stringify(value) : value;
        row.insertCell().append(control);
    }
};

window.writeSettingsFile = async () => {
    const status = document.getElementById("settingsEditorStatus");
    if (!status || status.ariaBusy === "true") return;
    status.ariaBusy = "true";
    try {
        const data = {...window.settings};
        for (const key of Object.keys(fields)) {
            const field = document.getElementById(`settingsEditor-${key}`);
            if (!field) throw Error("Wait for settings to load.");
            const value = field.value;
            if (value === "" && ["monitor", "env", "username", "iface"].includes(key)) delete data[key];
            else if (json.has(key)) data[key] = JSON.parse(value);
            else if (numeric.has(key)) data[key] = value === "" ? NaN : Number(value);
            else if (typeof data[key] === "boolean") data[key] = value === "true";
            else data[key] = value;
        }
        window.settings = await window.edex.settings(data);
        status.textContent = "Settings saved. Restart to apply all changes.";
    } catch (error) {
        status.textContent = "Could not save: " + error.message;
    } finally {
        status.ariaBusy = "false";
    }
};

window.openShortcutsHelp = () => {
    if (document.getElementById("shortcutsHelp")) return;
    const modal = new Modal({
        type: "custom", title: "Keyboard shortcuts",
        html: `<table class="shortcutsHelp" id="shortcutsHelp"><tbody>
            <tr><th>Enabled</th><th>Trigger</th><th>Action / command</th></tr></tbody></table>`,
        buttons: [
            {label: "Open Shortcuts File", action: () => window.edex.external(config.shortcutsFile).catch(warn)},
            {label: "Reload UI", action: () => action("reload")}
        ]
    });
    const table = modal.element.querySelector("tbody");
    for (const key of window.shortcuts) {
        const row = table.insertRow();
        row.insertCell().textContent = key.enabled ? "YES" : "NO";
        row.insertCell().textContent = key.trigger;
        row.insertCell().textContent = key.type === "shell" ? key.action + (key.linebreak ? " ↵" : "") :
            key.action === "TAB_X" ? "Open / select tab 1–5" : key.action.replaceAll("_", " ");
    }
};

window.useAppShortcut = name => {
    if (!window.term) return false;
    const current = window.term[window.currentTerm];
    if (/^TAB_[1-5]$/.test(name)) window.focusShellTab(Number(name.at(-1)) - 1);
    else switch (name) {
        case "COPY": current?.clipboard.copy(); break;
        case "PASTE": current?.clipboard.paste(); break;
        case "NEXT_TAB":
        case "PREVIOUS_TAB": {
            const step = name === "NEXT_TAB" ? 1 : -1;
            for (let i = 1; i <= 5; i++) {
                const slot = (window.currentTerm + step * i + 5) % 5;
                if (window.term[slot]) { window.focusShellTab(slot); break; }
            }
            break;
        }
        case "SETTINGS": window.openSettings(); break;
        case "SHORTCUTS": window.openShortcutsHelp(); break;
        case "FUZZY_SEARCH": window.activeFuzzyFinder ??= new FuzzyFinder(); break;
        case "FS_LIST_VIEW": window.fsDisp.toggleListview(); break;
        case "FS_DOTFILES": window.fsDisp.toggleHidedotfiles(); break;
        case "KB_PASSMODE": window.keyboard.togglePasswordMode(); break;
        case "DEV_DEBUG": action("debug"); break;
        case "DEV_RELOAD": action("reload"); break;
        default: return false;
    }
    return true;
};

// Intercept configured shortcuts before xterm consumes the event, only in this window.
document.addEventListener("keydown", e => {
    if (!window.term || e.isComposing) return;
    if (e.key === "F11") {
        e.preventDefault();
        if (!e.repeat) action("fullscreen");
        return;
    }
    if (!window.keyboard.linkedToTerm || e.metaKey) return;
    const mods = (e.ctrlKey ? "Ctrl" : "") + (e.altKey ? "Alt" : "") + (e.shiftKey ? "Shift" : "");
    const key = e.key === " " ? "space" : e.key.toLowerCase();
    const cut = window.keyboard._shortcuts[mods]?.find(c => c.enabled &&
        [key, e.code.toLowerCase().replace(/^(digit|key)/, "")].includes(c.trigger.toLowerCase()));
    if (!cut) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (cut.type === "app") window.useAppShortcut(cut.action);
    if (cut.type === "shell") window.term[window.currentTerm]?.[cut.linebreak ? "writelr" : "write"](cut.action);
}, true);
