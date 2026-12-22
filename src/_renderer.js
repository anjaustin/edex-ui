const profile = window.profile;
window.settings = profile.settings;
window.shortcuts = profile.shortcuts;
window.systemUptime = profile.uptime;
window.passwordMode = String(profile.restore?.passwordMode === true);
window._purifyCSS = value => String(value ?? "").replace(/</g, "");
window._delay = ms => {
    if (window.settings.nointro || profile.nointro) return Promise.resolve();
    return new Promise((resolve, reject) => {
        setTimeout(resolve, ms);
    });
};

window.onerror = (msg, path, line) => {
    const boot = document.getElementById("boot_screen");
    if (boot) boot.append(document.createTextNode(`${msg} at ${path}:${line}`));
};
// Load UI theme
window._loadTheme = theme => {

    if (document.querySelector("style.theming")) {
        document.querySelector("style.theming").remove();
    }

    // Load fonts
    for (const name of new Set([theme.cssvars.font_main, theme.cssvars.font_main_light, theme.terminal.fontFamily])) {
        const file = encodeURIComponent(name.toLowerCase().replace(/ /g, "_") + ".woff2");
        // Both faces use 1000 units/em. Match the original cap height (690)
        // and line box (760 above the baseline, 240 below) after scaling.
        const scale = 690 / 643;
        const options = /^Rajdhani (Light|Medium)$/.test(name) ? {
            sizeAdjust: `${100 * scale}%`, ascentOverride: `${76 / scale}%`, descentOverride: `${24 / scale}%`
        } : {};
        const face = new FontFace(name, `url("edex://ui/fonts/${file}")`, options);
        document.fonts.add(face);
        face.load().catch(console.warn);
    }
    const style = document.createElement("style");
    style.className = "theming";
    style.textContent = `
    :root {
        --font_main: "${window._purifyCSS(theme.cssvars.font_main)}";
        --font_main_light: "${window._purifyCSS(theme.cssvars.font_main_light)}";
        --font_mono: "${window._purifyCSS(theme.terminal.fontFamily)}";
        --color_r: ${window._purifyCSS(theme.colors.r)};
        --color_g: ${window._purifyCSS(theme.colors.g)};
        --color_b: ${window._purifyCSS(theme.colors.b)};
        --color_black: ${window._purifyCSS(theme.colors.black)};
        --color_light_black: ${window._purifyCSS(theme.colors.light_black)};
        --color_grey: ${window._purifyCSS(theme.colors.grey)};

        /* Used for error and warning modals */
        --color_red: ${window._purifyCSS(theme.colors.red) || "red"};
        --color_yellow: ${window._purifyCSS(theme.colors.yellow) || "yellow"};
    }

    body {
        font-family: var(--font_main), sans-serif;
        cursor: ${(profile.nocursor || window.settings.nocursor) ? "none" : "default"} !important;
    }

    * {
        ${(profile.nocursor || window.settings.nocursor) ? "cursor: none !important;" : ""}
	}

    ${window._purifyCSS(theme.injectCSS || "")}
    `;
    document.head.append(style);

    window.theme = theme;
    window.theme.r = theme.colors.r;
    window.theme.g = theme.colors.g;
    window.theme.b = theme.colors.b;
};

function initGraphicalErrorHandling() {
    window.onerror = (msg, path, line) => {
        new Modal({ type: "error", title: "eDEX-UI", message: `${msg} at ${path}:${line}` });
    };
}

window.si = new Proxy({}, {get: (_, name) => (...args) => window.edex.sample(name, ...args)});
window.audioManager = new AudioManager();
let i = 0;
window._loadTheme(profile.themes[window.settings.theme]);
if (window.settings.nointro || profile.nointro) {
    initGraphicalErrorHandling();
    document.getElementById("boot_screen").remove();
    document.body.className = "";
    document.fonts.ready.then(initUI).catch(console.error);
} else displayLine();

// Startup boot log
function displayLine() {
    let bootScreen = document.getElementById("boot_screen");
    const log = profile.log;
    if (typeof log[i] === "undefined") {
        setTimeout(displayTitleScreen, 300);
        return;
    }

    if (log[i] === "Boot Complete") {
        window.audioManager.granted.play();
    } else {
        window.audioManager.stdout.play();
    }
    bootScreen.append(log[i], document.createElement("br"));
    i++;

    switch(true) {
        case i === 2:
            bootScreen.innerHTML += `eDEX-UI Kernel version ${profile.version} boot at ${Date().toString()}; root:xnu-1699.22.73~1/RELEASE_X86_64`;
        case i === 4:
            setTimeout(displayLine, 500);
            break;
        case i > 4 && i < 25:
            setTimeout(displayLine, 30);
            break;
        case i === 25:
            setTimeout(displayLine, 400);
            break;
        case i === 42:
            setTimeout(displayLine, 300);
            break;
        case i > 42 && i < 82:
            setTimeout(displayLine, 25);
            break;
        case i === 83:
            if (profile.archLinux)
                bootScreen.innerHTML += "btw i use arch<br/>";
            setTimeout(displayLine, 25);
            break;
        case i >= log.length-2 && i < log.length:
            setTimeout(displayLine, 300);
            break;
        default:
            setTimeout(displayLine, Math.pow(1 - (i/1000), 3)*25);
    }
}

// Show "logo" and background grid
async function displayTitleScreen() {
    let bootScreen = document.getElementById("boot_screen");
    if (bootScreen === null) {
        bootScreen = document.createElement("section");
        bootScreen.setAttribute("id", "boot_screen");
        bootScreen.setAttribute("style", "z-index: 9999999");
        document.body.appendChild(bootScreen);
    }
    bootScreen.innerHTML = "";
    window.audioManager.theme.play();

    await _delay(400);

    document.body.setAttribute("class", "");
    bootScreen.setAttribute("class", "center");
    bootScreen.innerHTML = "<h1>eDEX-UI</h1>";
    let title = document.querySelector("section > h1");

    await _delay(200);

    document.body.setAttribute("class", "solidBackground");

    await _delay(100);

    title.setAttribute("style", `background-color: rgb(${window.theme.r}, ${window.theme.g}, ${window.theme.b});border-bottom: 5px solid rgb(${window.theme.r}, ${window.theme.g}, ${window.theme.b});`);

    await _delay(300);

    title.setAttribute("style", `border: 5px solid rgb(${window.theme.r}, ${window.theme.g}, ${window.theme.b});`);

    await _delay(100);

    title.setAttribute("style", "");
    title.setAttribute("class", "glitch");

    await _delay(500);

    document.body.setAttribute("class", "");
    title.setAttribute("class", "");
    title.setAttribute("style", `border: 5px solid rgb(${window.theme.r}, ${window.theme.g}, ${window.theme.b});`);

    await _delay(1000);
    if (window.term) {
        bootScreen.remove();
        return true;
    }
    initGraphicalErrorHandling();
    document.fonts.ready.then(() => {
        bootScreen.remove();
        initUI().catch(console.error);
    });
}

// Create the UI's html structure and initialize the terminal client and the keyboard
async function initUI() {
    document.body.innerHTML += `<section class="mod_column" id="mod_column_left">
        <h3 class="title"><p>PANEL</p><p>SYSTEM</p></h3>
    </section>
    <section id="main_shell" style="height:0%;width:0%;opacity:0;margin-bottom:30vh;" augmented-ui="bl-clip tr-clip exe">
        <h3 class="title" style="opacity:0;"><p>TERMINAL</p><p>MAIN SHELL</p></h3>
        <h1 id="main_shell_greeting"></h1>
    </section>
    <section class="mod_column" id="mod_column_right">
        <h3 class="title"><p>PANEL</p><p>NETWORK</p></h3>
    </section>`;

    await _delay(10);

    window.audioManager.expand.play();
    document.getElementById("main_shell").setAttribute("style", "height:0%;margin-bottom:30vh;");

    await _delay(500);

    document.getElementById("main_shell").setAttribute("style", "margin-bottom: 30vh;");
    document.querySelector("#main_shell > h3.title").setAttribute("style", "");

    await _delay(700);

    document.getElementById("main_shell").setAttribute("style", "opacity: 0;");
    document.body.innerHTML += `
    <section id="filesystem" style="width: 0px;" class="${window.settings.hideDotfiles ? "hideDotfiles" : ""} ${window.settings.fsListView ? "list-view" : ""}">
    </section>
    <section id="keyboard" style="opacity:0;">
    </section>`;
    window.keyboard = new Keyboard({
        layout: profile.layouts[window.settings.keyboard],
        container: "keyboard"
    });

    await _delay(10);

    document.getElementById("main_shell").setAttribute("style", "");

    await _delay(270);

    let greeter = document.getElementById("main_shell_greeting");

    const user = window.settings.username || profile.username;
    greeter.textContent = "Welcome back";
    if (user) {
        const name = document.createElement("em");
        name.textContent = user;
        greeter.append(", ", name);
    }
    greeter.setAttribute("style", "opacity: 1;");

    document.getElementById("filesystem").setAttribute("style", "");
    document.getElementById("keyboard").setAttribute("style", "");
    document.getElementById("keyboard").setAttribute("class", "animation_state_1");
    window.audioManager.keyboard.play();

    await _delay(100);

    document.getElementById("keyboard").setAttribute("class", "animation_state_1 animation_state_2");

    await _delay(1000);

    greeter.setAttribute("style", "opacity: 0;");

    await _delay(100);

    document.getElementById("keyboard").setAttribute("class", "");
    window.keyboard.fit();

    await _delay(400);

    greeter.remove();

    // Attach PTYs before the monitoring panels start their initial samples.
    window.mods = {};
    await initShell();

    // Left column
    window.mods.clock = new Clock("mod_column_left");
    window.mods.sysinfo = new Sysinfo("mod_column_left");
    window.mods.hardwareInspector = new HardwareInspector("mod_column_left");
    window.mods.cpuinfo = new Cpuinfo("mod_column_left");
    window.mods.ramwatcher = new RAMwatcher("mod_column_left");
    window.mods.toplist = new Toplist("mod_column_left", count => window.mods.cpuinfo.updateCPUtasks(count));

    // Right column
    window.mods.netstat = new Netstat("mod_column_right");
    window.mods.globe = new LocationGlobe("mod_column_right");
    window.mods.conninfo = new Conninfo("mod_column_right");

    // Fade-in animations
    document.querySelectorAll(".mod_column").forEach(e => {
        e.setAttribute("class", "mod_column activated");
    });
    let i = 0;
    let left = document.querySelectorAll("#mod_column_left > div");
    let right = document.querySelectorAll("#mod_column_right > div");
    let x = setInterval(() => {
        if (!left[i] && !right[i]) {
            clearInterval(x);
        } else {
            window.audioManager.panels.play();
            if (left[i]) {
                left[i].setAttribute("style", "animation-play-state: running;");
            }
            if (right[i]) {
                right[i].setAttribute("style", "animation-play-state: running;");
            }
            i++;
        }
    }, 500);

    window.dispatchEvent(new Event("edex-ready"));
}

async function initShell() {
    let shellContainer = document.getElementById("main_shell");
    shellContainer.innerHTML += `
        <ul id="main_shell_tabs">
            <li id="shell_tab0" class="active"><p>MAIN SHELL</p></li>
            <li id="shell_tab1"><p>EMPTY</p></li>
            <li id="shell_tab2"><p>EMPTY</p></li>
            <li id="shell_tab3"><p>EMPTY</p></li>
            <li id="shell_tab4"><p>EMPTY</p></li>
        </ul>
        <div id="main_shell_innercontainer">
            <pre id="terminal0" class="active"></pre>
            <pre id="terminal1"></pre>
            <pre id="terminal2"></pre>
            <pre id="terminal3"></pre>
            <pre id="terminal4"></pre>
        </div>`;
    for (const tab of document.querySelectorAll("#main_shell_tabs li")) {
        tab.tabIndex = 0;
        tab.setAttribute("role", "button");
        tab.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                if (!event.repeat) tab.click();
            }
        });
        tab.addEventListener("click", () => window.focusShellTab(Number(tab.id.slice(-1))));
    }
    window.term = {};
    window.currentTerm = profile.restore?.active ?? profile.sessions[0]?.slot ?? 0;
    window.fsDisp = new FilesystemDisplay({ parentId: "filesystem" });
    window.edex.output((id, type, data, receipt) => {
        const client = Object.values(window.term).find(t => t?.id === id);
        client?.receive(type, data, receipt);
    });
    for (const session of profile.sessions) {
        try { await connect(session); }
        catch (error) { console.warn(error); }
    }
    delete profile.restore;
    if (!window.term[window.currentTerm]) window.currentTerm = Object.values(window.term)[0]?.slot ?? 0;
    selectTab(window.currentTerm);
    window.onmouseup = event => {
        if (window.keyboard.linkedToTerm && !event.target.closest?.("[role=button]")) window.term[window.currentTerm]?.term.focus();
    };
    document.getElementById("filesystem").style.opacity = 1;
    window.updateCheck = new UpdateChecker();
    if (profile.warnings.length) new Modal({ type: "warning", title: "Configuration", message: profile.warnings.join("\n") });
}

const opening = new Map();
let requestedTab;

function tabLabel(slot, label) {
    const text = document.createElement("p");
    text.textContent = label;
    document.getElementById(`shell_tab${slot}`).replaceChildren(text);
}

function selectTab(slot) {
    const client = window.term[slot];
    if (!client && Object.keys(window.term).length) return;
    window.currentTerm = client ? slot : 0;
    for (let i = 0; i < 5; i++) {
        const active = !!client && i === slot;
        const tab = document.getElementById(`shell_tab${i}`);
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-pressed", String(active));
        document.getElementById(`terminal${i}`).classList.toggle("active", active);
    }
    if (!client) return;
    client.fit();
    if (window.keyboard.linkedToTerm) client.term.focus();
    window.fsDisp.followTab();
    client.resendCWD();
}

async function connect({id, slot}) {
    const client = new Terminal({id, slot});
    window.term[slot] = client;
    tabLabel(slot, slot ? `SHELL ${slot + 1}` : "MAIN SHELL");
    client.onprocesschange = name => tabLabel(slot, `#${slot + 1} - ${name}`);
    client.onclose = () => {
        if (window.term[slot] !== client) return;
        delete window.term[slot];
        client.term.dispose();
        document.getElementById(`terminal${slot}`).replaceChildren();
        tabLabel(slot, "EMPTY");
        if (window.currentTerm === slot) selectTab(Object.values(window.term)[0]?.slot);
    };
    try {
        if (client.restored) await client.restored;
        if (await window.edex.attach(id) === false) return client.onclose();
    }
    catch (error) {
        client.onclose();
        throw error;
    }
}

window.focusShellTab = async slot => {
    if (!Number.isInteger(slot) || slot < 0 || slot > 4 || !window.term) return;
    requestedTab = slot;
    window.audioManager.folder.play();
    if (opening.has(slot)) return opening.get(slot);
    if (window.term[slot]) return selectTab(slot);

    tabLabel(slot, "LOADING...");
    const task = window.edex.spawn(slot, window.term[window.currentTerm]?.id)
        .then(connect).then(() => {
            if (requestedTab === slot || !window.term[window.currentTerm]) selectTab(slot);
        }).catch(error => {
            tabLabel(slot, "RETRY");
            console.warn(error);
        }).finally(() => opening.delete(slot));
    opening.set(slot, task);
    return task;
};

window.addEventListener("resize", () => window.term?.[window.currentTerm]?.fit());
