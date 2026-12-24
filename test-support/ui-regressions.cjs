// Run inside the isolated Electron smoke profile. Never inspect the system
// clipboard or store screenshots. The positive control uses a synthetic key.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

module.exports = async ({wc,js,wait,screen,cwd,root,checkShell}) => {
    const key = (type,keyCode,modifiers=[]) => wc.sendInputEvent({type,keyCode,modifiers});
    const press = (code,mods) => { key("keyDown",code,mods); key("keyUp",code,mods); };
    await js('themeChanger("cyborg-focus")');
    await checkShell();
    assert.equal(await js("settings.theme"),"cyborg-focus");
    await js(`window.sentKeys = []; window.sendOriginal = term.write;
        term.write = data => sentKeys.push(data); term.term.focus()`);
    press("Left");
    await wait("sentKeys.length === 1");
    assert.match(await js("sentKeys[0]"),/^\x1b(?:\[|O)D$/);
    assert.equal(await js("document.activeElement.closest('pre').id"),"terminal");
    const selectors = await js(`(() => {
        const actions = [], original = window.useAppShortcut;
        remakeKeyboard("en-DVORAK");
        try {
            window.useAppShortcut = action => actions.push(action);
            for (const code of ["KeyK","KeyV"]) term.term.textarea.dispatchEvent(new KeyboardEvent("keydown",
                {code,key:"K",ctrlKey:true,shiftKey:true,cancelable:true,bubbles:true}));
        } finally {
            window.useAppShortcut = original;
            remakeKeyboard("en-US");
        }
        return actions;
    })()`);
    assert.deepEqual(selectors,["SHORTCUTS","SHORTCUTS"]);
    console.log("Physical Left went to the visible textarea; Ctrl+Shift+K actions:",selectors);
    // Locate the real label with privacy off. Capture the same pixels with
    // privacy on, even when the key's own layout rectangle no longer exists.
    const label = `document.querySelector('.keyboard_key[data-cmd="a"]')`;
    // xterm can consume keydown before it bubbles to the document. Dispatch
    // the control directly to the keyboard's document listener.
    await js(`document.dispatchEvent(new KeyboardEvent("keydown",{key:"a",code:"KeyA"}))`);
    assert.equal(await js(`${label}.classList.contains("active")`),true);
    const region = await js(`(() => {
        const r = ${label}.getBoundingClientRect();
        return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)};
    })()`);
    assert.ok(region.width && region.height);
    async function pixels() {
        await js("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))");
        return (await wc.capturePage(region,{stayHidden:true})).toBitmap();
    }
    function changes(a,b) {
        assert.equal(a.length,b.length);
        assert.ok(a.length);
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if (a.readUInt32LE(i) !== b.readUInt32LE(i)) n++;
        return n;
    }
    const shown = await pixels();
    await js(`document.dispatchEvent(new KeyboardEvent("keyup",{key:"a",code:"KeyA"}))`);
    await wait(`!${label}.matches(".active,.blink")`);
    const positive = changes(shown,await pixels());
    assert.ok(positive > 0);
    await js(`keyboard.togglePasswordMode(); window.keyChanges = [];
        for (const type of ["keydown","keyup"]) window.addEventListener(type, () => {
            keyChanges.push([type,${label}.offsetWidth,document.querySelectorAll("#keyboard .active,#keyboard .blink").length]);
        },{once:true,capture:true})`);
    const idle = await pixels();
    const noise = changes(idle,await pixels());
    key("keyDown","A");
    await wait("keyChanges.length === 1");
    const down = changes(idle,await pixels());
    key("keyUp","A");
    await wait("keyChanges.length === 2");
    const up = changes(idle,await pixels());
    console.log("Changed pixels in cyborg-focus key region:",{positive,noise,down,up});
    assert.deepEqual([noise,down,up],[0,0,0]);
    assert.deepEqual(await js("keyChanges"),[["keydown",0,0],["keyup",0,0]]);
    await js("term.write = sendOriginal; keyboard.togglePasswordMode()");

    const config = path.join(root,"settings.json");
    const disk = async () => JSON.parse(await fs.readFile(config,"utf8"));
    await js(`(async () => {
        await openSettings();
        const loading = reloadUI();
        const user = document.getElementById("settingsEditor-username");
        user.value = "typed during reload";
        user.dispatchEvent(new Event("input",{bubbles:true}));
        await loading;
        Modal.active.close();
        await writeSettingsFile();
    })()`);
    assert.equal((await disk()).username,"typed during reload");
    await js("Modal.active.close()");
    await wait("!document.getElementById('settingsEditor')");
    await js("openSettings()");
    const external = {...await disk(),username:"other editor",audioVolume:0.5,extraField:"keep"};
    await fs.writeFile(config,JSON.stringify(external));
    await js(`(async () => {
        const loading = reloadUI();
        document.getElementById("settingsEditor-username").value = "merged";
        await loading;
        Modal.active.close();
        await writeSettingsFile();
        const merge = [...Modal.active.element.querySelectorAll("button")].find(b => b.textContent === "Merge disk changes");
        merge.click();
    })()`);
    assert.deepEqual(await disk(),external);
    assert.match(await js("document.getElementById('settingsEditorStatus').textContent"),/username/);
    await js("writeSettingsFile()");
    assert.deepEqual(await disk(),{...external,username:"merged"});
    await js("Modal.active.close()");
    await wait("!document.getElementById('settingsEditor')");
    console.log("Reload retained the late edit; explicit merge preserved the other editor's unchanged fields");
    const edits = await js(`(async () => {
        await openSettings();
        const user=document.getElementById("settingsEditor-username");
        user.value="first";
        const saving=writeSettingsFile();
        user.value="second";
        user.dispatchEvent(new Event("input",{bubbles:true}));
        await saving;
        const e=new Event("beforeunload",{cancelable:true});
        window.dispatchEvent(e);
        const result=[user.value,document.getElementById("settingsEditorStatus").textContent,e.defaultPrevented];
        user.value="first";
        Modal.active.close();
        return result;
    })()`);
    assert.equal(edits[0],"second");
    assert.match(edits[1],/unsaved/i);
    assert.equal(edits[2],true);
    assert.equal((await disk()).username,"first");
    console.log("Post-submit edit:",edits);
    await wait("!document.getElementById('settingsEditor')");

    // Release validation only after the external file and the reload request
    // have arrived. A pending save blocks refresh; the disk revision wins.
    const stat = fs.stat, started = Promise.withResolvers(), resume = Promise.withResolvers();
    await js("openSettings()");
    try {
        fs.stat = async (file,...args) => {
            if (file === cwd) {
                fs.stat = stat;
                started.resolve();
                await resume.promise;
            }
            return stat(file,...args);
        };
        await js(`document.getElementById("settingsEditor-username").value="draft";
            window.saveResult=writeSettingsFile(); void 0`);
        await started.promise;
        await fs.writeFile(config,JSON.stringify({...await disk(),username:"outside",audioVolume:0.25,
            clockHours:12,fsListView:true,hideDotfiles:true,disableFeedbackAudio:true}));
        await js("void reloadUI()");
        await wait(`document.querySelector(".warning")?.textContent.includes("before reloading")`);
    } finally {
        fs.stat = stat;
        resume.resolve();
    }
    await js("saveResult");
    assert.match(await js("document.getElementById('settingsEditorStatus').textContent"),/Could not save:.*changed/);
    await js(`document.getElementById("settingsEditor-username").value="first";
        Object.values(modals).forEach(m=>m.close())`);
    await js("reloadUI()");
    const loaded = await js("[settings.username,settings.audioVolume]");
    const saved = await disk();
    assert.deepEqual(loaded,["outside",0.25]);
    assert.deepEqual([saved.username,saved.audioVolume],loaded);
    console.log("Delayed validation: UI and disk agree:",loaded);
    assert.deepEqual(await js(`[mods.clock.twelveHours,document.getElementById("mod_clock").classList.contains("mod_clock_twelve"),
        /[AP]M$/.test(document.getElementById("mod_clock_text").textContent),
        document.getElementById("filesystem").matches(".list-view.hideDotfiles"),Object.hasOwn(audioManager,"stdin")]`),
        [true,true,true,true,false]);
    console.log("Clock, file layout, dotfile visibility and audio feedback refreshed in place");
    const marker = "printf 'REFRESH-%s\\\\n' READY";
    const duplicate = await js(`term.writelr("${marker}"); window.refreshResult=reloadUI();
        edex.terminalReady(80,24).catch(e => e.message)`);
    assert.match(duplicate,/Terminal unavailable/);
    await wait(`${screen}.includes("REFRESH-READY")`);
    await js("refreshResult");
    assert.equal(await js(`${screen}.match(/REFRESH-READY/g)?.length`),1);
    await checkShell();
    console.log("Second terminal request refused; one refresh marker, same xterm and PTY");
};
