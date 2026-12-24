// Run the bundled UI and the native PTY in a disposable Electron profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {app,Menu,dialog,BrowserWindow} = require("electron");
const root = process.env.EDEX_SMOKE_ROOT;
assert.ok(root && path.basename(root).startsWith("edex-smoke-"), "Use npm run smoke");
const cwd = path.join(root, "work");
app.setPath("userData", root);
app.setPath("sessionData", root);
app.commandLine.appendSwitch("mute-audio");
const archive = process.env.EDEX_TEST_ARCHIVE && path.resolve(process.env.EDEX_TEST_ARCHIVE);
if (archive) console.log("Testing packaged application:", archive);
const {start} = require(archive ? path.join(archive, "src/_boot.js") : "../src/_boot");
const windows = process.platform === "win32";
const dash = process.argv.includes("--dash");
const shell = dash ? "/bin/dash" : windows ? "powershell.exe" : "/bin/bash";
const shellArgs = dash ? [] : windows ? ["-NoLogo", "-NoProfile"] : ["--noprofile", "--norc", "-i"];
const native = require(archive ? path.join(archive, "node_modules/node-pty") : "node-pty");
const spawn = native.spawn;
let startedShells = 0, liveShells = 0;
const exited = Promise.withResolvers();
native.spawn = (file,args,opts) => {
    assert.equal(++startedShells,1);
    assert.deepEqual(args,shellArgs);
    assert.ok(opts.cols > 0 && opts.rows > 0);
    const tty = spawn(file,args,opts);
    liveShells++;
    tty.onExit(event => { liveShells--; exited.resolve(event); });
    return tty;
};
const immediateExit = process.argv.includes("--immediate-exit");
const failedExit = process.argv.includes("--failed-exit");
if (immediateExit || failedExit) {
    const status = failedExit ? 23 : 0;
    shellArgs.splice(0, shellArgs.length, ...(windows ?
        ["-NoProfile", "-Command", `'done' | Set-Content completed; exit ${status}`] :
        ["--noprofile", "--norc", "-c", `printf done > completed; exit ${status}`]));
}
fs.mkdirSync(cwd);
const write = (name, data) => fs.writeFileSync(path.join(cwd, name), data);
write("A.txt", "original A");
write("B.txt", "\r\n&amp; original B\r\n");
// A minimal one-page document exercises the real pdf.js module, worker,
// resource protocol and canvas renderer without depending on any user files.
function documentFixture() {
    let body = "%PDF-1.4\n";
    const offsets = [];
    for (const data of [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 128 96] /Resources <<>> /Contents 4 0 R >>",
        "<< /Length 16 >>\nstream\n0 0 20 20 re f\n\nendstream"
    ]) {
        offsets.push(body.length);
        body += `${offsets.length} 0 obj\n${data}\nendobj\n`;
    }
    const xref = body.length;
    body += "xref\n0 5\n0000000000 65535 f \n";
    for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
    return `${body}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
fs.writeFileSync(path.join(root, "settings.json"), JSON.stringify({
    cwd, shell, shellArgs, nointro: !process.argv.includes("--intro"), audioVolume: 0,
    env: {EDEX_SMOKE: "ready"}, onlineServices: false, forceFullscreen: false, allowWindowed: true
}));

const errors = [];
const started = performance.now();
const deadline = Number(process.env.EDEX_SMOKE_DEADLINE || 90000);
const timing = phase => {
    if (process.env.EDEX_SMOKE_TIMINGS) console.log(`${phase}: ${Math.round(performance.now() - started)} ms`);
};
const outbound = [];
app.on("web-contents-created", (_, contents) => {
    timing("Web contents created");
    contents.once("dom-ready", () => {
        assert.equal(startedShells,0,"shell started before the document was ready");
        console.log("PTYs at DOM ready:", liveShells);
    });
    for (const event of ["dom-ready", "did-start-navigation", "will-prevent-unload", "did-finish-load", "render-process-gone", "unresponsive"]) {
        contents.on(event, () => timing(event));
    }
    contents.on("console-message", ({level, message, lineNumber, sourceId}) => {
        if (["warning","error"].includes(level)) console.log(`renderer ${level}: ${message} (${sourceId}:${lineNumber})`);
        if (level === "error") errors.push(message);
    });
    contents.on("preload-error", (_event, _file, error) => errors.push(error.message));
    contents.session.webRequest.onBeforeRequest((details, callback) => {
        const cancel = /^(https?|wss?):/.test(details.url);
        if (cancel) outbound.push(new URL(details.url).origin);
        callback({cancel});
    });
});
let win;
async function run() {
    const env = {HOME: root, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LANG: "en_US.UTF-8",
        HISTFILE: path.join(root, "history"), PS1: "edex$ "};
    if (process.argv.includes("--invalid-profile")) {
        const config = path.join(root, "settings.json");
        const original = fs.readFileSync(config, "utf8");
        const missing = path.join(root,"absent");
        for (const change of [{shell:missing}, {cwd:missing}, {cwd:config}]) {
            const value = JSON.stringify({...JSON.parse(original), ...change});
            fs.writeFileSync(config,value);
            await assert.rejects(start({show:false,env}), error => error.message.includes(change.shell || change.cwd));
            assert.equal(fs.readFileSync(config,"utf8"),value);
            assert.equal(BrowserWindow.getAllWindows().length,0);
        }
        fs.writeFileSync(config,original);
        console.log("Unavailable shell, missing directory and regular file in place of a directory preserved the profile; retrying with corrected paths");
    }
    const before = performance.now();
    const closed = immediateExit && new Promise(resolve => app.once("window-all-closed", resolve));
    win = await start({show: false, env: windows ? {...process.env, USERPROFILE: root} : env,
        webgl: !process.argv.includes("--disable-webgl")});
    if (immediateExit) {
        await closed;
        assert.equal(fs.readFileSync(path.join(cwd, "completed"), "utf8").trim(), "done");
        assert.deepEqual(errors, []);
        console.log("Shell exited during startup; window closed without an error.");
        return;
    }
    const wc = win.webContents;
    const js = code => wc.executeJavaScript(code);
    const wait = async condition => {
        await js(`new Promise((resolve,reject) => {
            const start = performance.now();
            const check = () => {
                if (${condition}) resolve(true);
                else if (performance.now() - start > ${process.env.EDEX_SMOKE_DEADLINE ? deadline / 2 : 20000}) reject(Error("UI condition timed out"));
                else setTimeout(check, 50);
            };
            check();
        })`).catch(async error => {
            console.error("Condition:", condition, await js(`document.getElementById("boot_screen")?.innerText.slice(-160)
                || Array.from(document.querySelectorAll(".error,.warning"), el => el.innerText)`).catch(() => "Frame closed"));
            throw error;
        });
    };
    timing("Start complete");
    if (failedExit) {
        assert.equal((await exited.promise).exitCode,23);
        await wait(`document.getElementById("terminal")?.textContent.includes("status 23")`);
        assert.deepEqual(await js(`[window.term,document.querySelectorAll(".xterm,.xterm-helper-textarea").length]`),[null,0]);
        assert.match(await js(`edex.terminalReady(80,24).catch(e => e.message)`),/Terminal unavailable/);
        assert.deepEqual([startedShells,liveShells],[1,0]);
        console.log("Nonzero shell exit displayed status 23, disposed xterm and rejected a second start");
        return;
    }
    await wait("window.term?.cwd && window.fsDisp?.cwd.length === 2");
    console.log(`Electron ${process.versions.electron} ${process.platform}/${process.arch}${app.runningUnderARM64Translation ? " translated" : ""}: ready in ${Math.round(performance.now() - before)} ms`);
    assert.deepEqual(await js(`[typeof require,typeof process,typeof window.edex,window.isSecureContext]`),
        ["undefined","undefined","object",true]);
    assert.equal(wc.getLastWebPreferences().sandbox, true);
    assert.equal(wc.getLastWebPreferences().contextIsolation, true);
    assert.equal(await js("Object.keys(profile.layouts).length"), 19);
    assert.equal(await js("Object.keys(profile.themes).length"), 21);
    assert.equal(await js("document.querySelectorAll('#keyboard .keyboard_key').length"), 65);
    assert.equal(await js("document.querySelectorAll('link[rel=stylesheet]:not([disabled])').length === [...document.querySelectorAll('link[rel=stylesheet]')].filter(l => l.sheet).length"), true);
    assert.equal(await js("[...document.fonts].filter(f => f.status !== 'loaded').length"), 0);
    assert.ok(await js(`document.querySelectorAll("#fs_disp_container [role=button][tabindex='0']").length`));
    await js("window.firstView = term.term; void 0");
    async function checkShell() {
        assert.deepEqual([startedShells,liveShells],[1,1]);
        const counts = await js(`[document.querySelectorAll("#main_shell pre").length,
            document.querySelectorAll(".xterm").length,document.querySelectorAll(".xterm-helper-textarea").length,
            document.querySelectorAll("#main_shell_tabs,[id^=shell_tab]").length,firstView === term.term,
            term.term.element.checkVisibility({opacityProperty:true,visibilityProperty:true}),
            typeof edex.spawn,typeof edex.attach,typeof window.focusShellTab]`);
        assert.deepEqual(counts,[1,1,1,0,true,true,"undefined","undefined","undefined"]);
    }
    await checkShell();
    console.log("Mounted: one native PTY, one visible xterm, one textarea, zero tabs");
    if (process.argv.includes("--crash") || process.argv.includes("--replace-document")) {
        app.once("window-all-closed", () => {});
        if (process.argv.includes("--crash")) wc.forcefullyCrashRenderer();
        else wc.reload();
        await exited.promise;
        assert.equal(win.isDestroyed(),true);
        assert.equal(liveShells,0);
        console.log("Document teardown destroyed the window and reaped the native PTY");
        return;
    }
    const fits = await js(`(() => {
        const pre = document.querySelector("#terminal");
        const screen = pre.querySelector(".xterm-screen");
        return [screen.clientWidth, screen.clientHeight, pre.clientWidth, pre.clientHeight];
    })()`);
    assert.ok(fits[0] && fits[1] && fits[0] <= fits[2] && fits[1] <= fits[3], `Terminal does not fit: ${fits}`);
    const screen = `Array.from({length:term.term.buffer.active.length},(_,n) =>
        term.term.buffer.active.getLine(n).translateToString(true)).join("\\n")`;
    const marker = windows ? `Write-Output ('IPC-' + $env:EDEX_SMOKE)` : `printf 'IPC-%s\\n' "$EDEX_SMOKE"`;
    if (process.argv.includes("--ignore-hup")) {
        await js(`term.writelr("trap '' HUP; printf 'TRAP-%s\\\\n' READY; read -r answer")`);
        await wait(`${screen}.includes("TRAP-READY")`);
        app.once("window-all-closed", () => {});
        win.destroy();
        const exit = await exited.promise;
        assert.equal(exit.signal,9);
        console.log("Shell ignoring HUP was reaped after window destruction:",exit);
        return;
    }
    if (process.argv.includes("--audit")) {
        wc.setBackgroundThrottling(false);
        await require("./ui-regressions.cjs")({wc,js,wait,screen,cwd,root,checkShell});
        return;
    }
    if (dash) {
        await js(`term.writelr(${JSON.stringify(marker)})`);
        await wait(`${screen}.includes("IPC-ready")`);
        console.log("Dash with explicit [] responded to a native PTY round trip");
        return;
    }
    if (!windows) {
        const burst = `head -c 2097152 /dev/zero | tr '\\000' x; printf '\\nFLOW-%s\\n' "$EDEX_SMOKE"`;
        await js(`term.writelr(${JSON.stringify(burst)})`);
        await wait(`${screen}.includes("FLOW-ready")`);
        console.log("Native PTY produced 2 MiB and the final marker reached xterm");
    }
    await js(`term.writelr(${JSON.stringify(marker)})`);
    await wait(`${screen}.includes("IPC-ready")`);
    if (!windows) {
        await js(`term.writelr("printf 'ROW-%04d\\\\n' {1..128}")`);
        await wait(`${screen}.includes("ROW-0128")`);
    }
    console.log("Native PTY input and output passed");
    await js(`(async () => {
        for (const row of fsDisp.cwd) await fsDisp.openFile(row);
        const editors = document.querySelectorAll(".modal_popup textarea");
        editors[1].value += "edited\\n";
        editors[1].dispatchEvent(new Event("input"));
    })()`);
    const menu = Menu.getApplicationMenu();
    if (process.platform === "darwin") menu.getMenuItemById("edex-reload").click();
    else {
        assert.equal(menu,null);
        await js("void reloadUI()");
    }
    await wait(`document.querySelector(".warning")?.textContent.includes("before reloading")`);
    assert.equal(await js("fsDisp.dirty.size"),1);
    await js(`document.querySelectorAll(".modal_popup textarea")[1].parentElement.querySelector("button").click()`);
    await wait(`Array.from(document.querySelectorAll('[role="status"]')).some(el => el.textContent === "File saved.")`);
    assert.equal(fs.readFileSync(path.join(cwd, "A.txt"), "utf8"), "original A");
    assert.equal(fs.readFileSync(path.join(cwd, "B.txt"), "utf8"), "\r\n&amp; original B\r\nedited\r\n");
    if (process.argv.includes("--cancel-reload")) {
        assert.equal(await js("keyboard.togglePasswordMode()"),"true");
        // Exercise native cancellation of a close during a pending edit.
        const prompt = dialog.showMessageBoxSync;
        let options;
        dialog.showMessageBoxSync = (_win, config) => { options = config; return 0; };
        try {
            const decision = new Promise(resolve => wc.once("will-prevent-unload",resolve));
            await wc.executeJavaScript(`(() => {
                const field = document.querySelector(".modal_popup textarea");
                field.value = "late edit";
                field.dispatchEvent(new Event("input"));
            })()`,true);
            win.close();
            await decision;
            assert.equal(options.buttons[0],"Keep editing");
        } finally {
            dialog.showMessageBoxSync = prompt;
        }
        assert.equal(await js("document.querySelector('.modal_popup textarea').value"),"late edit");
        assert.equal(await js("keyboard.container.dataset.passwordMode"),"true");
        await js(`document.querySelector(".modal_popup textarea").parentElement.querySelector("button").click()`);
        await wait("!fsDisp.dirty.size");
        assert.equal(fs.readFileSync(path.join(cwd,"A.txt"),"utf8"),"late edit");
        await js(`term.writelr(${JSON.stringify(marker.replace("IPC-","CANCEL-"))})`);
        await wait(`${screen}.includes("CANCEL-ready")`);
        await js("reloadUI()");
        await checkShell();
        assert.equal(await js("settings.theme"),"tron");
        assert.equal(await js("keyboard.container.dataset.passwordMode"),"true");
        assert.equal(await js("keyboard.togglePasswordMode()"),"false");
        await wait(`${screen}.includes("CANCEL-ready")`);
        console.log("Cancelled close preserved the editor, password mode and live output across refresh");
    }
    await js("Object.values(modals).forEach(m => m.close())");
    const folder = "test with ' and $";
    fs.mkdirSync(path.join(cwd, folder));
    if (!windows) fs.symlinkSync(folder, path.join(cwd,"linked folder"));
    write(`${folder}/inside.txt`, "inside");
    await wait(`fsDisp.cwd.some(row => row.name === ${JSON.stringify(folder)})`);
    if (!windows) {
        const prompt = String.raw`printf 'READ-%s\n' READY; IFS= read -r answer; printf 'ANSWER-%s\n' "$answer"`;
        await js(`term.writelr(${JSON.stringify(prompt)})`);
        await wait(`${screen}.includes("READ-READY")`);
    }
    await js(`fsDisp.activate(fsDisp.cwd.find(row => row.name === ${JSON.stringify(folder)}), {})`);
    await wait(`fsDisp.cwd.length === 1 && fsDisp.cwd[0].name === "inside.txt"`);
    assert.equal(await js("fsDisp.dirpath"), path.join(cwd,folder));
    await js(`fsDisp.activate(fsDisp.rows.find(row => row.type === "up"), {})`);
    await wait(`fsDisp.dirpath === ${JSON.stringify(cwd)} && !fsDisp.loading`);
    if (!windows) {
        await js(`document.querySelector(".fs_disp_symlink").click()`);
        assert.match(await js(`document.querySelector(".warning.focus")?.textContent || ""`),/Shift\+click/);
        await js(`Modal.active.close()`);
        await js("term.writelr('explicit-input')");
        await wait(`${screen}.includes("ANSWER-explicit-input")`);
        assert.equal(await js("term.cwd"),cwd);
        console.log("Only explicit input reached the waiting foreground reader during directory, parent and symlink clicks");
    } else {
        const drive = path.parse(cwd).root;
        await js("fsDisp.readDevices()");
        const mounts = await js("fsDisp.rows.map(row=>row.path)");
        assert.ok(mounts.includes(drive), JSON.stringify(mounts));
        await js(`fsDisp.activate(fsDisp.rows.find(row=>row.path===${JSON.stringify(drive)}),{})`);
        assert.equal(await js("fsDisp.dirpath"),drive);
        assert.equal(await js("fsDisp.failed"),false);
        await js(`fsDisp.readFS(${JSON.stringify(cwd)})`);
        assert.equal(await js("fsDisp.dirpath"),cwd);
        console.log("Disks opened the absolute drive root and returned to the shell directory");
    }
    const audio = fs.readFileSync(path.resolve("src/assets/audio/theme.wav"));
    write("sound #1.wav",audio);
    write("icon #1.png",fs.readFileSync(path.resolve("media/linuxIcons/32x32.png")));
    await js(`(async () => {
        await fsDisp.readFS(fsDisp.dirpath);
        for (const name of ["sound #1.wav", "icon #1.png"]) await fsDisp.openFile(fsDisp.cwd.find(row => row.name === name));
    })()`);
    await wait(`document.querySelector(".modal_popup img")?.naturalWidth === 32 &&
        document.querySelector(".modal_popup audio")?.duration > 0`);
    await wc.executeJavaScript(`document.querySelector(".playpause").click()`, true);
    await wait(`document.querySelector(".modal_popup audio").currentTime > 0`);
    const [paused, fraction, volume, muted] = await js(`(() => {
        const a = document.querySelector(".modal_popup audio");
        a.pause();
        const hit = (selector,event,fraction) => {
            const element = document.querySelector(selector);
            const {left,width} = element.getBoundingClientRect();
            element.dispatchEvent(new MouseEvent(event, {clientX:left + width * fraction,bubbles:true}));
        };
        hit(".progress","click",0.5);
        hit(".volume","mousedown",0.25);
        hit(".volume","mouseup",0.25);
        document.querySelector(".volume_icon").click();
        return [a.paused, a.currentTime/a.duration, a.volume, a.muted];
    })()`);
    assert.ok(paused && muted && Math.abs(fraction-0.5) < 0.02 && Math.abs(volume-0.25) < 0.04,
        `Playback controls: ${[paused, fraction, volume, muted]}`);
    const mediaURL = await js(`document.querySelector(".modal_popup audio").currentSrc`);
    const range = await js(`(async () => {
        const result = await fetch(${JSON.stringify(mediaURL)},{headers: {Range: "bytes=10-19"}});
        return [result.status, result.headers.get("content-range"), Array.from(new Uint8Array(await result.arrayBuffer()))];
    })()`);
    assert.deepEqual(range,[206,`bytes 10-19/${audio.length}`,Array.from(audio.subarray(10,20))]);
    await js("Object.values(modals).forEach(m => m.close())");
    assert.equal(await js(`fetch(${JSON.stringify(mediaURL)}).then(r => r.status)`),404);
    console.log("Image, audio playback, seeking, volume, byte-range and closed-view checks passed");
    if (process.argv.includes("--video")) {
        // Use Chromium's own codec to make a tiny local test pattern.
        const bytes = await js(`(async () => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 64;
            const ctx = canvas.getContext("2d");
            const stream = canvas.captureStream(10);
            const recorder = new MediaRecorder(stream, {mimeType:"video/webm;codecs=vp8"});
            const data = new Promise(resolve => recorder.ondataavailable = e => resolve(e.data));
            recorder.start();
            for (const color of ["red", "green", "blue"]) {
                ctx.fillStyle = color;
                ctx.fillRect(0,0,64,64);
                await new Promise(resolve => setTimeout(resolve,150));
            }
            recorder.stop();
            stream.getTracks().forEach(t => t.stop());
            return Array.from(new Uint8Array(await (await data).arrayBuffer()));
        })()`);
        assert.ok(bytes.length > 0);
        write("test.webm", Buffer.from(bytes));
        write("broken.webm", "invalid data");
        await js(`(async () => {
            await fsDisp.readFS(fsDisp.dirpath);
            await fsDisp.openFile(fsDisp.cwd.find(row => row.name === "test.webm"));
        })()`);
        await wait(`document.querySelector("video")?.videoWidth === 64`);
        const click = selector => wc.executeJavaScript(`document.querySelector(${JSON.stringify(selector)}).click()`, true);
        await click("video + .media_controls .playpause");
        await wait(`document.querySelector("video").currentTime > 0`);
        await click("video + .media_controls .fs");
        await wait(`document.fullscreenElement?.dataset.fullscreen === "true"`);
        await click("video + .media_controls .fs");
        await wait(`!document.fullscreenElement && document.querySelector(".fs").dataset.state === "go-fullscreen"`);
        await js("Object.values(modals).forEach(m => m.close())");
        await wait(`!document.querySelector("video")`);
        await js(`fsDisp.openFile(fsDisp.cwd.find(row => row.name === "broken.webm"))`);
        await wait(`document.querySelector('.media_container [role="status"]')?.textContent.includes("Cannot play")`);
        await js("Object.values(modals).forEach(m => m.close())");
        console.log("VP8 decoding, playback, fullscreen entry and exit, and invalid video handling passed");
    }
    write("sample.pdf", documentFixture());
    await js(`(async () => {
        await fsDisp.readFS(fsDisp.dirpath);
        await fsDisp.openFile(fsDisp.cwd.find(row => row.name === "sample.pdf"));
    })()`);
    await wait(`document.querySelector(".pdf_canvas")?.width === 128 &&
        document.querySelector(".pdf_canvas").getAttribute("aria-label") === "Page 1 of 1"`);
    assert.deepEqual(await js(`Array.from(document.querySelector(".pdf_canvas").getContext("2d").getImageData(2,94,1,1).data)`),
        [0,0,0,255]);
    await js("Object.values(modals).forEach(m => m.close())");
    console.log("Local document loaded and rendered");
    await js("openSettings().then(() => writeSettingsFile())");
    assert.equal(await js(`document.activeElement.closest('[role=dialog]')?.contains(document.querySelector("#settingsEditor"))
        && !keyboard.linkedToTerm`),true);
    const saved = JSON.parse(fs.readFileSync(path.join(root, "settings.json")));
    assert.equal(saved.audioVolume, 0);
    assert.deepEqual(saved.env, {EDEX_SMOKE: "ready"});
    assert.deepEqual(saved.shellArgs, shellArgs);
    await js("Object.values(modals).forEach(m => m.close())");
    await wait(`document.querySelector('#mod_cpuinfo_usagecounter0')?.innerText.match(/\\d+%/) &&
        Number(document.querySelector("#mod_cpuinfo_tasks")?.textContent) > 0 &&
        document.querySelectorAll("#mod_toplist_table tr").length && mods.globe.globe`);
    assert.equal(await js(`document.querySelectorAll("#mod_toplist_table tr").length <= 5`), true);
    assert.equal(await js("typeof window.FLYNNCOMM?.Globe"), "function");
    const renderer = await js(`(() => {
        const canvas = mods.globe.globe.domElement;
        if (!canvas.width || !canvas.height) return null;
        if (canvas.dataset.renderer !== "2d") return canvas.getContext("webgl") ? "WebGL" : null;
        const pixels = canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
        return pixels.some((value,index) => index % 4 === 3 && value > 0) ? "Canvas 2D" : null;
    })()`);
    assert.ok(renderer, "World view failed to render");
    if (process.argv.includes("--disable-webgl")) assert.equal(renderer, "Canvas 2D");
    if (process.argv.includes("--require-webgl")) assert.equal(renderer, "WebGL");
    if (renderer === "WebGL") {
        assert.equal(await js("mods.globe.globe instanceof window.FLYNNCOMM.Globe"), true);
        assert.equal(await js(`(() => {
            const globe = mods.globe.globe;
            const color = globe.markerColor;
            const first = globe.addMarker(0, 0, "");
            const second = globe.addMarker(0, 30, "", true);
            // Actually draw the labels and links. With a zero-width label,
            // THREE's sprite renderer initializes its shared fallback texture.
            globe.tick();
            globe.setMarkerColor("#ff0088");
            const third = globe.addMarker(0, 60, "");
            globe.tick();
            globe.setMarkerColor(color);
            for (const marker of [first, second, third]) marker.remove();
            const texture = first.marker.material.map;
            return !!texture && texture === second.marker.material.map && texture !== third.marker.material.map &&
                !texture.__webglInit && !third.marker.material.map.__webglInit && !second.lines.length;
        })()`), true, "FLYNNCOMM markers must share a texture until their color changes");
        const resources = await js(`(() => {
            const globe = mods.globe.globe;
            globe.tick();
            const state = () => [globe.pins.length, globe.quadtree.getCount(),
                globe.renderer.info.memory.geometries, globe.renderer.info.memory.textures];
            const readings = [state()];
            for (let i=0; i<3; i++) {
                const batch = Array.from({length:100}, (_,k) => globe.addPin(k-50,k,""));
                globe.tick();
                if (globe.quadtree.getCount() !== 100 || globe.renderer.info.memory.geometries !== readings[0][2]+100)
                    throw Error("The test pins were not rendered and indexed");
                for (const pin of batch) { pin.remove(); pin.remove(); }
                globe.tick();
                readings.push(state());
            }
            return readings;
        })()`);
        console.log("WebGL pins, indexed objects, geometries and textures:",resources);
        for (const counts of resources) assert.deepEqual(counts,resources[0]);
    }
    await js(`document.getElementById("mod_toplist").click()`);
    await wait(`document.querySelectorAll("#processList tr").length > 0`);
    assert.equal(await js(`Array.from(document.querySelectorAll("#processList tr")).every(row =>
        row.cells.length === 8 && !row.textContent.includes("NaN%") && !row.textContent.includes("undefined%"))`), true);
    assert.equal(await js(`(() => {
        const rows = document.querySelectorAll("#processList tr");
        const top = document.querySelectorAll("#mod_toplist_table tr");
        return rows.length <= Number(document.querySelector("#mod_cpuinfo_tasks").textContent) &&
            top.length === Math.min(5,rows.length) && Array.from(top).every((row,i) =>
                [0,1,3,4].every((field,k) => row.cells[k].textContent === rows[i].cells[field].textContent));
    })()`), true);
    await js(`document.querySelector("#processContainer .pid.header").click()`);
    await wait(`(() => {
        const ids = Array.from(document.querySelectorAll("#processList .pid"), cell => Number(cell.textContent));
        return ids.length > 0 && ids.every((pid,i) => i === 0 || pid <= ids[i-1]);
    })()`);
    await js("Object.values(modals).forEach(m => m.close())");
    await wait(`!document.getElementById("processList")`);
    await wait(`!mods.toplist.currentlyUpdating && !mods.toplist.details && document.querySelector("#mod_toplist_table tr")`);
    console.log("Task count and top rows matched the full process table; PID sort and dashboard return passed");
    console.log(`Editor, settings, CPU, process list and FLYNNCOMM Globe (${renderer}) passed`);
    const large = path.join(cwd, "large");
    fs.mkdirSync(large);
    for (let i = 0; i < 1000; i++) write(`large/item-${String(i).padStart(4, "0")}.unknown`, "");
    await js(`fsDisp.readFS(fsDisp.dirpath)`);
    const measurement = await js(`(async () => {
        const start = performance.now();
        await fsDisp.readFS(fsDisp.cwd.find(row => row.name === 'large').path);
        const {filesContainer: list} = fsDisp;
        return [fsDisp.cwd.length, list.childElementCount, list.scrollHeight, Math.round(performance.now() - start)];
    })()`);
    assert.equal(measurement[0], 1000);
    assert.ok(measurement[1] > 0 && measurement[1] < 1000);
    console.log(`1,000 files: ${measurement[1]} initial DOM children, ${measurement[3]} ms through first layout`);
    await js("fsDisp.filesContainer.scrollTop = fsDisp.filesContainer.scrollHeight");
    await wait(`fsDisp.filesContainer.textContent.includes("item-0999.unknown")`);
    await js("fsDisp.toggleListview(); fsDisp.filesContainer.scrollTop = fsDisp.filesContainer.scrollHeight");
    await wait(`fsDisp.filesContainer.textContent.includes("item-0999.unknown")`);
    if (process.argv.includes("--themes")) {
        wc.setBackgroundThrottling(false);
        assert.equal(await js(`getComputedStyle(fsDisp.filesContainer).gridTemplateColumns.split(" ").length`),1);
        await js("fsDisp.filesContainer.scrollTop = 0");
        await wait("fsDisp.first === 0");
        const row = `fsDisp.filesContainer.querySelector('[aria-label="item-0011.unknown"]')`;
        const scroll = await js(`(() => {
            const list = fsDisp.filesContainer;
            const item = ${row};
            item.focus({preventScroll:true});
            list.scrollTop = item.offsetTop - list.clientHeight / 2;
            return [list.scrollTop,item.offsetTop,list.clientHeight,document.activeElement === item];
        })()`);
        assert.ok(scroll[0] > 0 && scroll[3],`Scroll and focus: ${scroll}`);
        await js("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
        await wait("fsDisp.first > 0");
        assert.ok(await js(`document.activeElement === ${row}`));
        await js("fsDisp.readFS(fsDisp.dirpath,true)");
        assert.ok(await js(`document.activeElement === ${row}`));
        await js("term.term.focus()");
    }
    await js(`fsDisp.readFS(${JSON.stringify(cwd)})`);
    // Keep a real program waiting for input on the alternate screen across
    // a theme change. Check both buffers, including the original scrollback.
    const alternate = `term.term.buffer.active.type === "alternate" && ${screen}.includes("ALT-ready")`;
    if (!windows) {
        const command = String.raw`stty -echo -icanon; printf '\033[?1049h\033[2J\033[?25l\033[3;8r\033[3;1HALT-%s\033[8;1HBOTTOM\033[3' "$EDEX_SMOKE"; IFS= read -r answer; printf '1mRED\033[0m\r\nAFTER\033[6n'; IFS= read -r -t 10 -d R row; printf '%sR' "$row" > position; IFS= read -r done; printf '\033[?1049l\033[?25hKEYS-%s\n' "$answer"; stty sane`;
        await js(`term.writelr(${JSON.stringify(command)})`);
        await wait(`${alternate} && ${screen}.includes("BOTTOM")`);
    }
    await js("keyboard.togglePasswordMode()");
    await js('themeChanger("nord")');
    assert.equal(await js("settings.theme"),"nord");
    await checkShell();
    assert.equal(await js("keyboard.container.dataset.passwordMode"),"true");
    await js("keyboard.togglePasswordMode()");
    if (!windows) {
        await wait(alternate);
        assert.equal(await js("term.term._core.coreService.isCursorHidden"),true);
        await js(`for (const key of [document.querySelector('#keyboard [data-cmd="o"]'),
                    document.querySelector('#keyboard [data-cmd="k"]'), document.querySelector(".keyboard_enter")]) {
            key.dispatchEvent(new MouseEvent("mousedown", {bubbles:true, cancelable:true}));
            key.dispatchEvent(new MouseEvent("mouseup", {bubbles:true}));
        }`);
        await wait(`${screen}.includes("BOTTOMRED") && ${screen}.includes("AFTER") &&
            fsDisp.cwd.some(row => row.name === "position" && row.size > 0)`);
        assert.equal(fs.readFileSync(path.join(cwd,"position"),"utf8"),"\x1b[8;6R");
        await js(`term.writelr("finish")`);
        await wait(`term.term.buffer.active.type === "normal" && ${screen}.includes("KEYS-ok")`);
        console.log("Live alternate screen retained split SGR; on-screen input reached the waiting shell");
        await wait(`${screen}.includes("FLOW-ready")`);
        assert.deepEqual(await js(`${screen}.match(/ROW-\\d{4}/g)`),
            Array.from({length:128}, (_,n) => `ROW-${String(n+1).padStart(4,"0")}`));
    }
    await wait(`${screen}.includes("IPC-ready")`);
    await js(`term.writelr(${JSON.stringify(marker.replace('IPC-', 'RELOAD-'))})`);
    await wait(`${screen}.includes("RELOAD-ready")`);
    console.log("Theme change retained the original terminal, input route and scrollback");
    if (process.argv.includes("--themes")) {
        win.setAspectRatio(0);
        // The new viewport is readable before Chromium delivers the resize
        // event. Sample the next rendered frame after the fit handlers run.
        const resize = async (width,height) => {
            await js(`window.smokeSized = new Promise(resolve => {
                if (innerWidth === ${width} && innerHeight === ${height}) resolve();
                else window.addEventListener("resize", () => requestAnimationFrame(() => resolve()), {once:true});
            }); void 0`);
            win.setContentSize(width,height);
            await js("window.smokeSized");
        };
        await resize(1280,720);
        const checkBounds = async (width,height) => {
            await wait(`innerWidth === ${width} && innerHeight === ${height} && document.fonts.status === "loaded" &&
                getComputedStyle(document.querySelector("#keyboard")).opacity === "1"`);
            const misses = await js(`(() => {
                const panel = document.querySelector("#main_shell_innercontainer").getBoundingClientRect();
                const view = document.querySelector("#terminal .xterm-screen").getBoundingClientRect();
                const errors = [];
                if (view.top < panel.top || view.bottom > panel.bottom || view.left < panel.left || view.right > panel.right)
                    errors.push("terminal overflow");
                const info = document.querySelector("#mod_sysinfo");
                const clock = document.querySelector("#mod_clock_text");
                const clockBounds = clock.parentElement.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(clock);
                const time = range.getBoundingClientRect();
                if (time.left < clockBounds.left || time.right > clockBounds.right ||
                    clock.lastElementChild.getBoundingClientRect().top >= clock.firstElementChild.getBoundingClientRect().bottom)
                    errors.push("clock overflow");
                const bounds = info.getBoundingClientRect();
                for (const field of info.querySelectorAll("h1, h2")) {
                    range.selectNodeContents(field);
                    const text = range.getBoundingClientRect();
                    const lines = new Set(Array.from(range.getClientRects(), rect => rect.top));
                    if (text.left < bounds.left || text.right > bounds.right ||
                        text.top < bounds.top || text.bottom > bounds.bottom ||
                        lines.size > 1)
                        errors.push("system info overflow: " + field.textContent);
                }
                for (const key of document.querySelectorAll("#keyboard .keyboard_key")) {
                    const r = key.getBoundingClientRect();
                    if (r.width && r.height && !key.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
                        errors.push(key.dataset.cmd);
                }
                return errors;
            })()`);
            assert.deepEqual(misses,[],`${await js("settings.theme + ' ' + settings.keyboard")} ${width}×${height}: ${JSON.stringify(misses)}`);
        };
        const themes = await js("Object.keys(profile.themes).filter(name => name !== 'tron').concat('tron')");
        for (const name of themes) {
            await js(`themeChanger(${JSON.stringify(name)})`);
            await checkShell();
            assert.equal(await js("settings.theme"),name);
            assert.equal(await js(`term.term.options.fontFamily === theme.terminal.fontFamily &&
                term.term.options.theme.foreground === theme.terminal.foreground &&
                document.querySelector("#terminal .xterm-screen")?.clientHeight > 0 &&
                [...document.fonts].every(face => face.status === "loaded")`),true,name);
            await wait(`${screen}.includes("RELOAD-ready")`);
            if (name === "tron-fulltype") assert.equal(await js("fsDisp.filesContainer.childElementCount"),0);
            await checkBounds(1280,720);
            if (name === "tron-typeleft") {
                await resize(1024,768);
                await checkBounds(1024,768);
                await resize(1280,720);
            }
        }
        assert.equal(await js("settings.theme"),"tron");
        // Long values must not leave POWER alone on the second row.
        assert.deepEqual(await js(`(() => {
            const info = document.querySelector("#mod_sysinfo");
            const width = info.style.width;
            const values = Array.from(info.querySelectorAll("h2"));
            const saved = values.map(el => [...el.childNodes]);
            const rowSizes = size => {
                info.style.width = size;
                const rows = Map.groupBy(info.children, cell => cell.offsetTop);
                return Array.from(rows.values(), row => row.length);
            };
            try {
                ["MAY 28", "8888d08:08", "macOS", "CHARGE"].forEach((text,i) => values[i].textContent = text);
                return [rowSizes("18.2vh"), rowSizes("16vh"), rowSizes("7vh")];
            } finally {
                info.style.width = width;
                values.forEach((el,i) => el.replaceChildren(...saved[i]));
            }
        })()`),[[4],[2,2],[2,2]],"System info rows");
        assert.equal(await js(`(() => {
            const hardware = document.querySelector("#mod_hardwareInspector");
            const width = hardware.style.width;
            try {
                hardware.style.width = "7vh";
                const panel = hardware.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(hardware.querySelector("h1"));
                const title = range.getBoundingClientRect();
                return title.left >= panel.left && title.right <= panel.right;
            } finally {
                hardware.style.width = width;
            }
        })()`),true,"Manufacturer heading in a narrow sidebar");
        const layouts = await js("Object.keys(profile.layouts)");
        for (const [width,height] of [[1024,768],[1024,767],[1280,1023],[1280,720]]) {
            await resize(width,height);
            await checkBounds(width,height);
            assert.ok(await js("fsDisp.filesContainer.clientWidth && fsDisp.filesContainer.childElementCount"));
            for (const name of layouts) {
                assert.equal(await js(`(() => {
                    const name = ${JSON.stringify(name)};
                    remakeKeyboard(name);
                    return document.querySelectorAll('#keyboard .keyboard_key').length === Object.values(profile.layouts[name]).flat().length;
                })()`),true,name);
                await checkBounds(width,height);
            }
            assert.equal(await js(`(() => {
                const title = document.querySelector("#mod_conninfo h1"), value = title.querySelector("i");
                value.textContent = "UP 12.00 DOWN 3.00 MB/s";
                if (getComputedStyle(value).opacity === "0") return innerWidth * 3 === innerHeight * 4;
                const range = document.createRange();
                range.selectNodeContents(title.firstChild);
                const a = range.getBoundingClientRect(), b = value.getBoundingClientRect();
                return a.width > 0 && b.width > 0 && (a.right <= b.left || a.bottom <= b.top);
            })()`),true,`Traffic title and rate at ${width}×${height}`);
        }
        console.log(`Loaded ${themes.length} themes and rebuilt ${layouts.length} keyboards in Chromium`);
        await js(`fsDisp.openFile(fsDisp.cwd.find(row => row.name === "A.txt"))`);
        for (const [width,height] of [[540,960],[720,960],[1000,800],[1280,720]]) {
            await resize(width,height);
            const inside = await js(`(() => {
                const pane = Modal.active.element;
                const controls = [pane,pane.querySelector("textarea"),...pane.querySelectorAll("button")];
                return fsDisp.filesContainer.clientWidth > 0 && controls.every(control => {
                    const r = control.getBoundingClientRect();
                    return r.width && r.height && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
                });
            })()`);
            assert.ok(inside,`Filesystem and editor at ${width}×${height}`);
        }
        await js("Modal.active.close()");
        await wait(`!document.querySelector(".modal_popup textarea")`);
    }
    if (process.argv.includes("--cancel-reload")) {
        // Also test the window manager's close path. Exercise Chromium's
        // native edit operation and both responses to the actual unload event.
        await wait(`fsDisp.cwd.some(row => row.name === "A.txt")`);
        await js(`fsDisp.openFile(fsDisp.cwd.find(row => row.name === "A.txt"))`);
        await wc.executeJavaScript(`document.querySelector(".modal_popup textarea").select()`, true);
        await wc.insertText("close pending");
        await wait("fsDisp.dirty.size === 1");
        const prompt = dialog.showMessageBoxSync;
        const choices = [];
        dialog.showMessageBoxSync = (_win, config) => {
            choices.push(config);
            return choices.length === 1 ? 0 : 1;
        };
        const closed = new Promise(resolve => win.once("closed", () => resolve("closed")));
        // Keep Electron alive long enough to check the file after closing.
        app.once("window-all-closed", () => {});
        try {
            const kept = new Promise(resolve => wc.once("will-prevent-unload", () => resolve("kept")));
            win.close();
            assert.equal(await Promise.race([closed, kept]), "kept");
            assert.equal(await js(`document.querySelector(".modal_popup textarea").value`), "close pending");
            assert.equal(await js("fsDisp.dirty.size"), 1);
            // Race another editor with the real OS exchange. Hold verification
            // until close has been requested; Discard must wait for rollback.
            const exchange = require(archive ? path.join(archive, "src/file-exchange") : "../src/file-exchange");
            const publish = exchange.publish;
            const swapped = Promise.withResolvers(), resume = Promise.withResolvers();
            const file = path.join(cwd,"B.txt");
            let exchanges = 0;
            exchange.publish = async (...args) => {
                if (args[1] !== file || ++exchanges > 1) return publish(...args);
                fs.writeFileSync(file,"outside edit");
                await publish(...args);
                swapped.resolve();
                await resume.promise;
            };
            try {
                await js(`(async () => {
                    await fsDisp.openFile(fsDisp.cwd.find(row => row.name === "B.txt"));
                    const pane = Modal.active.element, field = pane.querySelector("textarea");
                    field.value = "local edit";
                    field.dispatchEvent(new Event("input"));
                    pane.querySelector("button").click();
                })()`);
                await swapped.promise;
                win.close();
                assert.equal(win.isDestroyed(),false);
                resume.resolve();
                await closed;
            } finally {
                resume.resolve();
                exchange.publish = publish;
            }
            assert.equal(exchanges,2);
            assert.equal(fs.readFileSync(file,"utf8"),"outside edit");
            assert.ok(!fs.readdirSync(cwd).some(name=>name.startsWith(".edex-")));
            assert.equal(choices.length, 2);
            for (const choice of choices) {
                assert.deepEqual(choice.buttons, ["Keep editing", "Discard"]);
                assert.equal(choice.defaultId, 0);
                assert.equal(choice.cancelId, 0);
            }
            assert.equal(fs.readFileSync(path.join(cwd, "A.txt"), "utf8"), "late edit");
        } finally {
            dialog.showMessageBoxSync = prompt;
        }
        console.log("Window close preserved the pending edit, waited for rollback and discarded drafts only on confirmation");
    }
}

async function finish(code) {
    if (win && !win.isDestroyed()) win.destroy();
    if (code === 0) {
        await exited.promise;
        assert.deepEqual([startedShells,liveShells],[1,0]);
        console.log("Shutdown: one shell started, zero live native PTYs");
        fs.writeFileSync(path.join(root, "smoke-complete"), "ok", {flag: "wx"});
    }
    if (code === 0) app.quit();
    else app.exit(code);
}
setTimeout(() => { console.error("Smoke test deadline exceeded"); finish(1); }, deadline).unref();
run().then(async () => {
    assert.deepEqual(outbound, []);
    assert.deepEqual(errors, []);
    console.log("PASS: no renderer errors or outbound web requests");
    await finish(0);
}).catch(error => { console.error(error); finish(1); });
