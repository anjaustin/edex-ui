const config = window.profile;
const warn = error => new Modal({type: "warning", title: "eDEX-UI", message: error.message});
let reloading = false;
let form;
const overrides = {};
const unsaved = () => form && (form.saving || form.dirty());
window.addEventListener("beforeunload", event => {
    if (unsaved()) {
        event.preventDefault();
        event.returnValue = false;
    }
});
async function action(name, theme) {
    if ((name === "reload" || name === "restart") && (window.fsDisp?.dirty.size || unsaved())) {
        return warn(Error(`Save or close edited files and settings before ${name === "restart" ? "restarting" : "reloading"}.`));
    }
    if (name !== "reload") return window.edex.action(name).catch(warn);
    if (reloading || !window.fsDisp) return;
    reloading = true;
    try {
        const next = await window.edex.refresh();
        if (unsaved() || window.fsDisp.dirty.size) throw Error("Changes arrived during reload. Your draft is still open.");
        if (theme !== undefined) {
            if (!Object.hasOwn(next.themes, theme)) throw Error("Unknown theme");
            overrides.theme = theme;
        }
        for (const [key, value] of Object.entries(overrides)) {
            if (Object.hasOwn(key === "theme" ? next.themes : next.layouts, value)) next.settings[key] = value;
            else delete overrides[key];
        }
        form?.modal.close();
        for (const modal of Object.values(window.modals)) {
            if (modal.type === "error" || modal.element.querySelector("#shortcutsHelp")) modal.close();
        }
        Object.assign(config, next);
        window.settings = config.settings;
        window.shortcuts = config.shortcuts;
        await window.applyAppearance();
    } catch (error) {
        warn(error);
    } finally {
        reloading = false;
    }
}

window.reloadUI = () => action("reload");
window.edex.onReload(window.reloadUI);
window.themeChanger = theme => action("reload", theme);
window.remakeKeyboard = (name, remember = true) => {
    if (!Object.hasOwn(config.layouts, name)) throw Error("Unknown keyboard");
    const detached = !window.keyboard.linkedToTerm;
    window.keyboard.dispose?.();
    document.getElementById("keyboard").replaceChildren();
    window.keyboard = new Keyboard({layout: config.layouts[name], container: "keyboard"});
    if (detached) window.keyboard.detach();
    window.settings.keyboard = name;
    if (remember) overrides.keyboard = name;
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
    onlineServices: "Allow ping and public IP lookup (myexternalip.com)",
    pingAddr: "IPv4 address for the connectivity check",
    experimentalGlobeFeatures: "Plot addresses from terminal output using local GeoIP data"
};
const numeric = new Set(["clockHours", "termFontSize", "audioVolume", "monitor"]);
const json = new Set(["shellArgs", "env"]);
window.openSettings = async () => {
    if (reloading || document.getElementById("settingsEditor")) return;
    const controls = new Map();
    const values = () => JSON.stringify(Array.from(controls.values(), field => field.value));
    const draft = {revision: config.revision, dirty: () => draft.saved !== undefined && values() !== draft.saved};
    const modal = new Modal({
        type: "custom", title: `eDEX-UI Settings (v${config.version})`,
        html: `<table id="settingsEditor"><tbody><tr><th>Setting</th><th>Description</th><th>Value</th></tr></tbody></table>
            <h6 id="settingsEditorStatus" role="status">Save changes before restarting.</h6><br>`,
        beforeClose: () => !draft.saving && (!draft.dirty() || window.confirm("Discard unsaved settings?")),
        buttons: [
            {label: "Open in External Editor", action: () => window.edex.external(config.config).catch(warn)},
            {label: "Save to Disk", action: () => window.writeSettingsFile()},
            {label: "Reload UI", action: () => action("reload")},
            {label: "Restart eDEX", action: () => action("restart")}
        ]
    }, () => { form = undefined; });
    form = draft;
    draft.modal = modal;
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
        controls.set(name, control);
        row.insertCell().append(control);
    }
    draft.saved = values();
    draft.values = values;
    draft.controls = controls;
    draft.status = modal.element.querySelector("#settingsEditorStatus");
    const edited = () => {
        if (!draft.saving) draft.status.textContent = draft.dirty() ? "Unsaved settings." : "No pending changes.";
    };
    table.addEventListener("input", edited, true);
    table.addEventListener("change", edited, true);
};

window.writeSettingsFile = async () => {
    const draft = form;
    if (!draft?.controls || draft.saving || reloading) return;
    const {status} = draft;
    const submitted = draft.values();
    draft.saving = true;
    status.ariaBusy = "true";
    status.textContent = "Saving settings…";
    try {
        const data = {...window.settings};
        for (const key of Object.keys(fields)) {
            const field = draft.controls.get(key);
            const value = field.value;
            if (value === "" && ["monitor", "env", "username", "iface"].includes(key)) delete data[key];
            else if (json.has(key)) data[key] = JSON.parse(value);
            else if (numeric.has(key)) data[key] = value === "" ? NaN : Number(value);
            else if (typeof data[key] === "boolean") data[key] = value === "true";
            else data[key] = value;
        }
        const saved = await window.edex.settings(data, draft.revision);
        window.settings = config.settings = saved.settings;
        config.revision = draft.revision = saved.revision;
        delete overrides.keyboard;
        delete overrides.theme;
        draft.saved = submitted;
        status.textContent = draft.dirty() ? "Newer settings are unsaved." : "Settings saved. Restart to apply all changes.";
    } catch (error) {
        status.textContent = "Could not save: " + error.message;
    } finally {
        draft.saving = false;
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
            key.action.replaceAll("_", " ");
    }
};

window.useAppShortcut = name => {
    const current = window.term;
    switch (name) {
        case "COPY": current?.clipboard.copy(); break;
        case "PASTE": current?.clipboard.paste(); break;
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
    if (!window.fsDisp || e.isComposing) return;
    if (e.key === "F11") {
        e.preventDefault();
        if (!e.repeat) action("fullscreen");
        return;
    }
    if (!window.keyboard.linkedToTerm || e.metaKey || e.getModifierState("AltGraph")) return;
    const mods = (e.ctrlKey ? "Ctrl" : "") + (e.altKey ? "Alt" : "") + (e.shiftKey ? "Shift" : "");
    // A physical KeyV can mean K on Dvorak. Never reinterpret a printable
    // logical key as a different shortcut, even if the logical action is disabled.
    const key = e.key === " " ? "space" : !e.key || e.key === "Unidentified" ?
        e.code.toLowerCase().replace(/^(digit|key)/, "") : e.key.toLowerCase();
    const cut = window.keyboard._shortcuts[mods]?.find(c => c.enabled && c.trigger.toLowerCase() === key);
    if (!cut) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (cut.type === "app") window.useAppShortcut(cut.action);
    if (cut.type === "shell") window.term?.[cut.linebreak ? "writelr" : "write"](cut.action);
}, true);
