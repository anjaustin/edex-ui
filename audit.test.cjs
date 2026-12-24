// Regression cases from the 04a00c4 audit.
// Renderer fixtures use the actual classes and mock the preload bridge. Profile
// and worker tests exercise the real services in temporary directories.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const {listDirectory, Files} = require('./src/files');

const src = process.env.EDEX_SRC || path.join(__dirname, 'src');
const source = file => readFileSync(path.join(src, file), 'utf8');
const layouts = new Map(readdirSync(path.join(src, 'assets/kb_layouts'))
    .filter(f => f.endsWith('.json')).map(f => [f, source(`assets/kb_layouts/${f}`)]));
const icons = JSON.parse(source('assets/icons/file-icons.json'));
const matcherModule = {};
const iconRules = vm.runInNewContext(source('assets/misc/file-icons-match.js') + '\nrules', { module: matcherModule });
test('Icons: all generated file rules select bundled geometry with positive dimensions', () => {
    const rules = Array.from(iconRules, ([, icon]) => icon);
    assert.equal(rules.length, 2408);
    assert.deepEqual([...new Set(rules.filter(name => !Object.hasOwn(icons,name)))], []);
    const direct = ['showDisks','up','dir','symlink','file','other','disk','rom','usb',
        'audio','play','pause','volume','mute','fullscreen','fullscreen-exit'];
    assert.deepEqual(new Set(Object.keys(icons)), new Set([...rules,...direct]));
    for (const [name, icon] of Object.entries(icons)) {
        assert.ok(Number.isFinite(icon.width) && icon.width > 0 && Number.isFinite(icon.height) && icon.height > 0, name);
        assert.match(icon.svg, /<(path|polygon|circle|rect|ellipse)\b/,name);
        assert.doesNotMatch(icon.svg, /<(style|script)\b|\son\w+=|url\(/i,name);
    }
    for (const [filename, name] of Object.entries({
        'file.ts':'typescript-alt', 'main.cpp':'c++', Makefile:'checklist', 'main.f90':'fortran',
        'a.js':'js', 'sample.pdf':'icon-file-pdf', 'index.py':'python'
    })) assert.equal(matcherModule.exports(filename), name);
});
test('Icons: indexed extensions respect pattern precedence and repeated lookups', () => {
    const names = new Set(['.editorconfig','x.config','foo.mirah','foo.druby','foo.K','x.js\n','x.js','js','README']);
    const reference = Array.from(iconRules, ([rule, icon]) => {
        if (typeof rule === 'string') {
            names.add(`file.${rule.toUpperCase()}`);
            return [new RegExp(`\\.${rule}$`, 'i'), icon];
        }
        assert.equal(rule.global, false);
        return [new RegExp(rule.source,rule.flags), icon];
    });
    for (const name of names) {
        const expected = reference.find(([pattern]) => pattern.test(name))?.[1];
        assert.equal(matcherModule.exports(name), expected, name);
        assert.equal(matcherModule.exports(name), expected, name);
    }
});
const tick = () => new Promise(resolve => setImmediate(resolve));
const noop = () => {};
function pending() {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return { promise, release };
}
function clock() {
    const jobs = new Map();
    let id = 0;
    const add = (fn, ms) => { jobs.set(++id, { fn, ms }); return id; };
    const remove = key => jobs.delete(key);
    return { jobs, setTimeout: add, setInterval: add, clearTimeout: remove, clearInterval: remove };
}

// Use the original classes and renderer in a fresh DOM per test. No automatic
// scripts or external resources. The boot animation stops on its first timer.
function ui(t, settings = {}) {
    const dom = new JSDOM(`<body><section id="boot_screen"></section>
        <section id="filesystem"></section><section id="keyboard"></section>
        <div id="panel"></div><section id="main_shell"><h3 class="title"><p></p></h3></section></body>`, { runScripts: 'outside-only' });
    // jsdom reports exceptions from event handlers without failing the
    // dispatching test. A later listener can still satisfy its assertions.
    const errors = [];
    dom.virtualConsole.on('jsdomError', error => errors.push(error));
    t.after(() => {
        dom.window.close();
        if (errors.length) throw new AggregateError(errors, `${errors.length} jsdom error(s) in renderer fixture`);
    });
    const w = dom.window, doc = w.document, context = dom.getInternalVMContext();
    const run = (code, filename) => vm.runInContext(code, context, { filename });
    const load = name => {
        const file = `classes/${name}.class.js`;
        run(source(file), file);
        return w.module.exports;
    };
    const input = [], writes = [], timers = clock();
    const profile = {
        settings: { ...require('./src/profile').validateSettings({}, process.cwd()), ...settings },
        themes: {tron: JSON.parse(source('assets/themes/tron.json'))},
        layouts: Object.fromEntries([...layouts].map(([name, text]) => [name.slice(0,-5),JSON.parse(text)])),
        shortcuts: [], monitors: 1, log: ['boot'], warnings: [], revision: 1
    };
    const io = { readdir: async () => [] };
    const bridge = {
        platform: 'linux', changed: noop, onReload: handler => { bridge.reload = handler; },
        refresh: async () => structuredClone({...profile,revision:profile.revision+1}),
        list: async dir => ({entries: await listDirectory(dir, io), parent: path.dirname(dir)}),
        open: async file => ({id: file, kind: 'text', text: `contents of ${file}`}),
        release: noop, save: async (file, text) => writes.push([file, text]),
        settings: async (value,revision) => {
            assert.equal(revision,profile.revision);
            writes.push(['/profile/settings.json', JSON.stringify(value)]);
            return {settings:value,revision:revision+1};
        },
        output: fn => { bridge.receive = fn; return () => { delete bridge.receive; }; },
        terminalReady: async () => {}
    };
    const deps = {
        'pretty-bytes': require('pretty-bytes'),
        '../assets/misc/file-icons-match.js': matcherModule.exports,
        '../assets/icons/file-icons.json': icons
    };
    class Client {
        constructor(host) {
            this.term = { focus: noop, dispose: noop, cols:80, rows:24 };
            if (host) host.append(doc.createElement('textarea'));
            this.oncwdchange = noop;
        }
        write(s) { input.push(s); }
        writelr(s) { this.write(s + '\r'); }
        applyTheme() {}
        receive(type,data) {
            if (type === 'exit') this.onclose(data);
            else if (type === 'cwd') this.oncwdchange(data);
        }
        fit() {}
    }
    Object.assign(w, timers, {
        edex: bridge, profile, structuredClone, module: {},
        FontFace: class { async load() {} },
        console: { warn: noop, log: noop, info: noop },
        require: key => { if (!Object.hasOwn(deps,key)) throw Error(`Unexpected dependency: ${key}`); return deps[key]; },
        AudioManager: class { constructor() { return new Proxy({}, { get: (_,name) => name === 'dispose' ? noop : { play: noop } }); } },
        Terminal: Client, UpdateChecker: class {}, confirm: () => true
    });
    doc.fonts = new Set();
    w.Modal = load('modal').Modal;
    const { FilesystemDisplay } = load('filesystem');
    load('keyboard');
    load('fuzzyFinder');
    run(source('controls.js'), 'controls.js');
    run(source('_renderer.js'), '_renderer.js');
    w._delay = async () => {};
    w.theme = { colors: {}, r: 1, g: 2, b: 3 };
    w.term = new Client();
    w.keyboard = {
        linkedToTerm: true,
        attach() { this.linkedToTerm = true; },
        detach() { this.linkedToTerm = false; }
    };
    w.si = { networkInterfaces: async () => [{ iface: 'en0' }], fsSize: async () => [] };
    w.mods = { netstat: { iface: 'en0' } };
    const display = w.fsDisp = new FilesystemDisplay({ parentId: 'filesystem' });
    display.reCalculateDiskUsage = noop;
    display.followShell();
    const open = name => display.openFile({ name, path: `/work/${name}`, type: 'file' });
    const save = async index => {
        const button = Array.from(doc.querySelectorAll('.modal_popup button'))
            .filter(b => b.textContent === 'Save to Disk')[index];
        button.click();
        await tick();
    };
    return { w, doc, display, load, bridge, io, open, save, writes, input, timers, deps };
}

test('Control: a single editor writes its own plain-text buffer', async t => {
    const { open, save, doc, writes } = ui(t);
    await open('A.txt');
    doc.querySelector('textarea').value = 'new A';
    await save(0);
    assert.deepEqual(writes, [['/work/A.txt', 'new A']]);
});

test('Editor: Save in B uses B’s buffer while A stays open', async t => {
    const { open, save, doc, writes } = ui(t);
    await open('A.txt');
    await open('B.txt');
    const fields = doc.querySelectorAll('textarea');
    assert.equal(fields.length, 2);
    fields[1].value = 'new B';
    await save(1);
    assert.deepEqual(writes, [['/work/B.txt', 'new B']]);
});

test('Editor: failed writes do not display a success message', async t => {
    const { open, save, doc, bridge } = ui(t);
    bridge.save = async () => { throw Error('Disk full'); };
    await open('A.txt');
    doc.querySelector('textarea').value = 'unsaved';
    await save(0);
    assert.match(doc.body.textContent, /Disk full/);
    assert.doesNotMatch(doc.body.textContent, /File saved\./);
});

test('Editor: failed reads do not create a writable buffer', async t => {
    const { open, doc, bridge } = ui(t);
    bridge.open = async () => { throw Error('Read failed'); };
    await open('A.txt');
    assert.match(doc.body.textContent, /Read failed/);
    assert.equal(doc.querySelectorAll('textarea').length, 0);
});

test('Editor: an unchanged text file round-trips literal entities and leading newlines', async t => {
    const { open, save, writes, bridge, doc } = ui(t);
    const text = '\nUse &amp; for an ampersand.\n';
    bridge.open = async file => ({id: file, kind: 'text', text});
    await open('A.txt');
    assert.equal(doc.querySelector('textarea').value, text);
    await save(0);
    assert.equal(writes[0][1], text);
});

test('Settings: an unrelated save retains the environment object', async t => {
    const env = { LANG: 'en_US.UTF-8' };
    const { w, writes } = ui(t, { env });
    await w.openSettings();
    await w.writeSettingsFile();
    assert.deepEqual(JSON.parse(writes.at(-1)[1]).env, env);
});

test('Settings: zero volume survives opening and saving', async t => {
    const { w, writes } = ui(t, { audioVolume: 0 });
    await w.openSettings();
    await w.writeSettingsFile();
    assert.equal(JSON.parse(writes.at(-1)[1]).audioVolume, 0);
});

test('Dialog: Settings owns focus through loading, nested warnings, Tab and both Escape keys', async t => {
    const {w,doc,input} = ui(t);
    w.remakeKeyboard('en-US');
    const shell = doc.createElement('textarea');
    doc.body.append(shell);
    w.term.term.focus = () => shell.focus();
    shell.focus();
    const hold = pending();
    w.si.networkInterfaces = () => hold.promise;
    const loading = w.openSettings();
    const dialog = doc.querySelector('.modal_popup');
    assert.equal(dialog.getAttribute('role'),'dialog');
    assert.equal(doc.activeElement,dialog);
    shell.focus();
    assert.equal(doc.activeElement,dialog);
    tapA(w);
    assert.equal(shell.value,'');
    hold.release([]);
    await loading;
    const field = doc.getElementById('settingsEditor-username');
    field.focus();
    tapA(w);
    assert.equal(field.value,'a');
    const warning = new w.Modal({type:'warning',message:'test'});
    const key = (key,shiftKey=false) => doc.activeElement.dispatchEvent(
        new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,shiftKey}));
    key('Tab',true);
    assert.equal(doc.activeElement,warning.element.querySelector('button'));
    key('Escape');
    assert.equal(doc.activeElement,field);
    w.keyboard.pressKey([...doc.querySelectorAll('.keyboard_key')].find(k => k.dataset.cmd === '\x1b'));
    assert.equal(doc.activeElement,shell);
    assert.deepEqual(input,[]);
    tapA(w);
    assert.deepEqual(input,['a']);
});
test('Keyboard: all layouts leave retired tab shortcuts unbound', t => {
    const {w,doc} = ui(t);
    const actions = [];
    w.useAppShortcut = name => actions.push(name);
    for (const layout of Object.keys(w.profile.layouts)) {
        w.remakeKeyboard(layout);
        w.keyboard.container.dataset.isCtrlOn = 'true';
        for (const digit of '12345') {
            const key = doc.querySelector('[data-cmd="'+digit+'"],[data-shift_cmd="'+digit+'"]');
            w.keyboard.pressKey(key);
        }
    }
    assert.deepEqual(actions,[]);
    assert.equal(w.focusShellTab,undefined);
});
test('Keyboard: Shift and Caps Lock preserve acute accents on Spanish and Bépo layouts', t => {
    const {w,doc,input} = ui(t);
    for (const layout of ['es-ES','es-LAT','fr-BEPO']) {
        w.remakeKeyboard(layout);
        const find = selector => doc.querySelector('#keyboard ' + selector);
        const accent = find('[data-cmd$=" ACUTE"],[data-alt_cmd$=" ACUTE"]');
        const alt = find('[data-cmd="ESCAPED|-- ALT: RIGHT"]');
        const shift = find('[data-cmd="ESCAPED|-- SHIFT: LEFT"]');
        const caps = find('[data-cmd="ESCAPED|-- CAPSLCK: ON"]');
        const e = find('[data-cmd="e"]');
        const send = (key,type) => key.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true}));
        const tap = key => { send(key,'mousedown'); send(key,'mouseup'); };
        for (const mode of ['lower','shift','caps-first','caps-after']) {
            if (mode === 'caps-first') tap(caps);
            if (layout === 'fr-BEPO') send(alt,'mousedown');
            tap(accent);
            if (layout === 'fr-BEPO') send(alt,'mouseup');
            if (mode === 'shift') send(shift,'mousedown');
            if (mode === 'caps-after') tap(caps);
            assert.equal(w.keyboard.container.dataset.isNextAcute,'true',layout + ' ' + mode);
            tap(e);
            if (mode === 'shift') send(shift,'mouseup');
            if (mode.startsWith('caps')) tap(caps);
            assert.equal(w.keyboard.container.dataset.isNextAcute,'false');
        }
        tap(e);
        assert.deepEqual(input.splice(0),['é','É','É','É','e'],layout);
    }
});

test('Keyboard: switching layouts clears a pending accent and keeps password mode', t => {
    const {w,doc,input} = ui(t);
    w.remakeKeyboard('es-ES');
    w.keyboard.togglePasswordMode();
    w.keyboard.pressKey(doc.querySelector('[data-cmd$=" ACUTE"]'));
    assert.equal(w.keyboard.container.dataset.isNextAcute,'true');
    w.remakeKeyboard('en-US');
    assert.equal(w.keyboard.container.dataset.passwordMode,'true');
    w.keyboard.pressKey(doc.querySelector('[data-cmd="e"]'));
    assert.deepEqual(input,['e']);
});
test('Reload: refresh and theme changes preserve keyboard privacy and the live terminal', async t => {
    const {w,bridge} = ui(t);
    w.profile.themes.navy = JSON.parse(source('assets/themes/nord.json'));
    w.remakeKeyboard('en-US');
    w.keyboard.togglePasswordMode();
    const original = w.term;
    await bridge.reload();
    await w.themeChanger('navy');
    assert.equal(w.passwordMode,'true');
    assert.equal(w.keyboard.container.dataset.passwordMode,'true');
    assert.equal(w.settings.theme,'navy');
    assert.equal(w.term,original);
    assert.equal(w.profile.revision,3);
});
test('Terminal: subscribe and focus before startup, remove the view on exit', async t => {
    const {w,doc,bridge,input} = ui(t);
    w.remakeKeyboard('en-US');
    const ready = t.mock.fn(async (cols,rows) => {
        assert.deepEqual([cols,rows],[80,24]);
        assert.equal(doc.querySelectorAll('#terminal textarea').length,1);
        assert.equal(doc.querySelector('#main_shell_tabs'),null);
        bridge.receive('cwd','/B');
    });
    bridge.terminalReady = ready;
    await w.initShell();
    await tick();
    assert.equal(w.fsDisp.dirpath,'/B');
    assert.equal(ready.mock.callCount(),1);
    const dispose = t.mock.method(w.term.term,'dispose');
    bridge.receive('exit',{exitCode:2});
    w.dispatchEvent(new w.Event('pagehide'));
    assert.equal(dispose.mock.callCount(),1);
    assert.equal(doc.querySelector('#terminal textarea'),null);
    assert.match(doc.querySelector('#terminal').textContent,/status 2/);
    assert.equal(bridge.receive,undefined);
    assert.equal(w.term,null);
    tapA(w);
    assert.deepEqual(input,[]);
});
test('Media: image failure explains the problem, audio controls accept keyboard input', t => {
    const {w,doc,display,load,input} = ui(t);
    w.remakeKeyboard('en-US');
    display.openMedia({type:'image',name:'broken.png'},'edex://ui/media/a',noop);
    const image = doc.querySelector('img');
    image.dispatchEvent(new w.Event('error'));
    assert.match(doc.body.textContent,/cannot display/i);
    assert.equal(image.alt,'broken.png');
    load('mediaPlayer');
    display.openMedia({type:'audio',name:'clip'},'edex://ui/media/b',noop);
    const media = doc.querySelector('audio');
    assert.equal(w.keyboard.linkedToTerm,false);
    Object.defineProperty(media,'duration',{value:40});
    const controls = ['.playpause','.volume_icon','.volume','.progress'].map(c => doc.querySelector(c));
    assert.deepEqual(controls.map(c=>c.getAttribute('role')),['button','button','slider','slider']);
    assert.ok(controls.every(c => c.tabIndex === 0 && c.ariaLabel));
    const press = (el,key) => el.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}));
    press(controls[1],' ');
    assert.equal(media.muted,true);
    press(controls[2],'Home');
    assert.equal(media.volume,0);
    press(controls[3],'End');
    assert.equal(media.currentTime,40);
    assert.deepEqual(input,[]);
});

test('Settings: an argument vector survives a save on Unix', async t => {
    const args = ['--noprofile', '--norc'];
    const { w, writes } = ui(t, { shellArgs: args });
    await w.openSettings();
    await w.writeSettingsFile();
    assert.deepEqual(JSON.parse(writes.at(-1)[1]).shellArgs, args);
});

test('Terminal: a spawn failure removes the only input target and reports the reason', async t => {
    const {w,doc,bridge} = ui(t);
    bridge.terminalReady = async () => { throw Error('unavailable executable'); };
    await w.initShell();
    assert.equal(w.term,null);
    assert.equal(bridge.receive,undefined);
    assert.equal(doc.querySelector('#terminal textarea'),null);
    assert.match(doc.body.textContent,/unavailable executable/);
});
test('Keyboard: entering password mode clears pending feedback and suppresses physical, touch and mouse labels', t => {
    const {w,doc,input} = ui(t);
    w.remakeKeyboard('en-US');
    const a = doc.querySelector('[data-cmd="a"]');
    const enter = doc.querySelector('.keyboard_enter');
    const physical = (type,key,code) => doc.dispatchEvent(new w.KeyboardEvent(type,{key,code}));
    const feedback = () => doc.querySelectorAll('#keyboard .active,#keyboard .blink').length;
    physical('keydown','a','KeyA');
    assert.equal(feedback(),1);
    physical('keyup','a','KeyA');
    assert.equal(feedback(),1);
    w.keyboard.togglePasswordMode();
    assert.equal(feedback(),0);
    for (const type of ['keydown','keyup']) {
        physical(type,'a','KeyA');
        physical(type,'Enter','Enter');
        physical(type,'Shift','ShiftLeft');
        assert.equal(w.keyboard.container.dataset.isShiftOn,String(type==='keydown'));
        assert.equal(feedback(),0);
    }
    for (const target of [a,enter]) {
        for (const type of ['mousedown','mouseup','touchstart','touchend']) {
            const event = new w.Event(type,{bubbles:true,cancelable:true});
            event.changedTouches = [{target}];
            target.dispatchEvent(event);
            assert.equal(feedback(),0);
        }
    }
    assert.deepEqual(input,['a','a','\r','\r']);
});
test('File list: browsing folders, parents and disks never submits terminal input', async t => {
    const {w,display,input} = ui(t);
    w.remakeKeyboard('en-US');
    const visits = [];
    display.readFS = dir => visits.push(dir);
    for (const type of ['dir','up','disk','rom','usb']) {
        await display.activate({category:'dir',type,path:'/'+type},{});
    }
    assert.deepEqual(visits,['/dir','/up','/disk','/rom','/usb']);
    assert.deepEqual(input,[]);
    await display.activate({type:'dir',category:'dir',path:'/a b'},{shiftKey:true});
    assert.deepEqual(input,["'/a b'"]);
});
test('File list: links and special entries wait for explicit path insertion', async t => {
    const {w,doc,display,input,io} = ui(t);
    w.remakeKeyboard('en-US');
    io.readdir = async () => ['linked folder','pipe'];
    io.lstat = async file => ({
        isDirectory:()=>false, isFile:()=>false, isSymbolicLink:()=>file.endsWith('linked folder')
    });
    await display.readFS('/work');
    const link = doc.querySelector('.fs_disp_symlink');
    link.click();
    assert.deepEqual(input,[]);
    assert.match(w.Modal.active.element.textContent,/Shift\+click/);
    w.Modal.active.close();
    doc.querySelector('.fs_disp_other').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.deepEqual(input,[]);
    w.Modal.active.close();
    link.dispatchEvent(new w.MouseEvent('click',{shiftKey:true}));
    assert.deepEqual(input,[`'${path.join('/work','linked folder')}'`]);
});
test('Search: choosing a result waits for the explicit Insert path action', t => {
    const {w,doc,display,input} = ui(t);
    display.cwd = [{name:'folder',path:'/work/folder'}];
    w.useAppShortcut('FUZZY_SEARCH');
    doc.querySelector('#fuzzyFinder-results li').click();
    assert.deepEqual(input,[]);
    const action = w.Modal.active.element.querySelector('button');
    assert.equal(action.textContent,'Insert path');
    action.click();
    assert.deepEqual(input,["'/work/folder'"]);
});
test('Search: reopening during the exit animation binds only the new input', t => {
    const {w,doc,display,input} = ui(t);
    display.cwd = [{name:'apple',path:'/apple'},{name:'pear',path:'/pear'}];
    w.useAppShortcut('FUZZY_SEARCH');
    const old = w.activeFuzzyFinder;
    old.disp.close();
    w.useAppShortcut('FUZZY_SEARCH');
    const fresh = w.activeFuzzyFinder;
    assert.ok(old.input.isConnected);
    assert.equal(doc.querySelectorAll('#fuzzyFinder').length,1);
    assert.equal(doc.querySelector('#fuzzyFinder'),fresh.input);
    assert.equal(doc.querySelector('#fuzzyFinder-results'),fresh.results);
    assert.equal(doc.activeElement,fresh.input);
    old.submit();
    fresh.input.value = 'pear';
    fresh.input.dispatchEvent(new w.Event('input'));
    fresh.submit();
    assert.deepEqual(input,["'/pear'"]);
});
test('Search: a pending navigation, changed directory and hidden selection cannot insert stale paths', async t => {
    const {w,display,input,bridge} = ui(t);
    const read = pending();
    display.cwd = [{name:'apple',path:'/a/apple'}];
    w.useAppShortcut('FUZZY_SEARCH');
    const finder = w.activeFuzzyFinder;
    bridge.list = () => read.promise;
    const loading = display.readFS('/b');
    finder.submit();
    read.release({parent:'/',entries:[{name:'berry',path:'/b/berry',type:'file',hidden:true}]});
    await loading;
    assert.equal(finder.matches[0].name,'berry');
    assert.equal(finder.selected,-1);
    finder.submit();
    finder.select(0);
    display.toggleHidedotfiles();
    finder.submit();
    assert.equal(finder.matches.length,0);
    assert.deepEqual(input,[]);
    display.toggleHidedotfiles();
    finder.input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowDown'}));
    await display.readFS('/b',true);
    finder.submit();
    assert.deepEqual(input,[]);
    finder.input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowUp'}));
    finder.submit();
    assert.deepEqual(input,["'/b/berry'"]);
});
test('Settings: newer edits remain dirty after a deferred save; reload, restart and close are guarded', async t => {
    const {w,doc,bridge} = ui(t);
    const hold = pending(), called = [];
    bridge.refresh = bridge.action = async name => called.push(name);
    bridge.settings = async (data,revision) => {
        assert.equal(data.username,'one');
        assert.equal(revision,1);
        await hold.promise;
        return {settings:data,revision:2};
    };
    w.confirm = () => false;
    await w.openSettings();
    const field = doc.querySelector('#settingsEditor-username');
    const status = doc.querySelector('#settingsEditorStatus');
    const modal = w.Modal.active;
    const blocked = () => !w.dispatchEvent(new w.Event('beforeunload',{cancelable:true}));
    assert.equal(blocked(),false);
    field.value = 'one';
    const save = w.writeSettingsFile();
    assert.equal(blocked(),true);
    modal.close();
    assert.ok(!modal.closed);
    await w.reloadUI();
    field.value = 'two';
    hold.release();
    await save;
    assert.equal(w.settings.username,'one');
    assert.equal(field.value,'two');
    assert.match(status.textContent,/unsaved/i);
    assert.equal(blocked(),true);
    await w.reloadUI();
    [...modal.element.querySelectorAll('button')].find(b => b.textContent === 'Restart eDEX').click();
    assert.deepEqual(called,[]);
    modal.close();
    assert.ok(!modal.closed);
    bridge.settings = async (data,revision) => {
        assert.equal(revision,2);
        return {settings:data,revision:3};
    };
    await w.writeSettingsFile();
    assert.equal(w.settings.username,'two');
    assert.equal(blocked(),false);
    assert.match(status.textContent,/Settings saved/);
});
test('Settings: an edit made during an unchanged refresh can be saved to the same disk revision', async t => {
    const {w,doc,bridge} = ui(t);
    const p = await profile(t);
    const hold = pending();
    bridge.refresh = () => hold.promise;
    bridge.settings = async (data,revision) => ({
        settings:await p.save({...data,shell:process.execPath},revision),revision:p.revision
    });
    await w.openSettings();
    const refresh = w.reloadUI();
    const field = doc.querySelector('#settingsEditor-username');
    field.value = 'typed during reload';
    await p.load();
    hold.release({...w.profile,revision:p.revision});
    await refresh;
    assert.equal(p.revision,1);
    w.Modal.active.close();
    await w.writeSettingsFile();
    assert.match(doc.querySelector('#settingsEditorStatus').textContent,/Settings saved/);
    assert.equal(JSON.parse(readFileSync(p.config)).username,field.value);
    const revision = p.revision;
    await p.load();
    assert.equal(p.revision,revision);
});
test('Settings: editing during an external change keeps the original revision until an explicit merge', async t => {
    const {w,doc,bridge} = ui(t);
    await w.openSettings();
    const hold = pending();
    bridge.refresh = () => hold.promise;
    const refresh = w.reloadUI();
    const field = doc.querySelector('#settingsEditor-username');
    field.value = 'late';
    hold.release({...w.profile,revision:2,settings:{...w.settings,username:'outside',audioVolume:0.25,custom:'retain'}});
    await refresh;
    assert.ok(field.isConnected);
    assert.equal(field.value,'late');
    assert.equal(w.profile.revision,1);
    assert.match(doc.body.textContent,/draft is still open/);
    w.Modal.active.close();
    const changes = [];
    bridge.settings = async (data,revision) => {
        changes.push([data.username,data.audioVolume,data.custom,revision]);
        return {settings:data,revision:3};
    };
    await w.writeSettingsFile();
    assert.deepEqual(changes,[]);
    const merge = [...w.Modal.active.element.querySelectorAll('button')].find(b=>b.textContent==='Merge disk changes');
    merge.click();
    assert.equal(field.value,'late');
    assert.equal(doc.querySelector('#settingsEditor-audioVolume').value,'0.25');
    assert.match(doc.querySelector('#settingsEditorStatus').textContent,/username/);
    assert.deepEqual(changes,[]);
    await w.writeSettingsFile();
    assert.deepEqual(changes,[['late',0.25,'retain',2]]);
    assert.equal(w.profile.revision,3);
});
test('Settings: discarding an interrupted draft opens the new disk revision, with or without a merge', async t => {
    for (const merge of [false,true]) {
        const {w,doc,bridge,timers} = ui(t);
        bridge.refresh = async () => ({...w.profile,revision:2,settings:{...w.settings,username:'on disk',custom:'retained'}});
        const writes = [];
        bridge.settings = async (data,revision) => {
            writes.push([data.username,data.custom,revision]);
            return {settings:data,revision:3};
        };
        await w.openSettings();
        const refresh = w.reloadUI();
        doc.querySelector('#settingsEditor-username').value = 'discard this';
        await refresh;
        w.Modal.active.close();
        if (merge) w.Modal.active.element.querySelector('button').click();
        w.Modal.active.close();
        for (const job of [...timers.jobs.values()]) if (job.ms === 100) job.fn();
        await w.openSettings();
        const field = doc.querySelector('#settingsEditor-username');
        assert.equal(field.value,'on disk');
        assert.deepEqual(writes,[]);
        field.value = 'new draft';
        await w.writeSettingsFile();
        assert.deepEqual(writes,[['new draft','retained',2]]);
    }
});

const stat = { mtime: new Date(), size: 1, isFile: () => true,
    isDirectory: () => false, isSymbolicLink: () => false };
test('Control: a normal read lists and sorts both files', async t => {
    const { display, io } = ui(t);
    Object.assign(io, { readdir: async () => ['B.txt','A.txt'], lstat: async () => stat });
    await display.readFS('/work');
    await tick();
    assert.deepEqual(Array.from(display.cwd, row => row.path).filter(Boolean),
        ['A.txt', 'B.txt'].map(file => path.join('/work', file)));
    assert.deepEqual(Array.from(display.filesContainer.querySelectorAll('h3'), el => el.textContent).slice(-2),
        ['A.txt','B.txt']);
});

test('File list: all metadata is ready even when the last name finishes first', async t => {
    const { display, io } = ui(t);
    const slow = pending(), snapshots = [];
    Object.assign(io, {
        readdir: async () => ['A.txt', 'B.txt'],
        lstat: async p => p.endsWith('A.txt') ? slow.promise : stat
    });
    display.render = rows => snapshots.push(Array.from(rows, row => row.path).filter(Boolean));
    const read = display.readFS('/work');
    await tick();
    assert.equal(snapshots.length, 0);
    slow.release(stat);
    await read;
    await tick();
    assert.deepEqual(snapshots.at(-1), ['A.txt', 'B.txt'].map(file => path.join('/work', file)));
});

test('File list: switching to B during a read of A eventually shows B', async t => {
    const { display, w, io } = ui(t);
    const slow = pending();
    io.readdir = async p => p === '/A' ? slow.promise : [];
    w.term.oncwdchange('/A');
    w.term.oncwdchange('/B');
    slow.release([]);
    await tick();
    assert.equal(display.dirpath, '/B');
});

test('File list: a transient directory failure allows the next read', async t => {
    const { display, io } = ui(t);
    io.readdir = async () => { throw Error('Volume gone'); };
    await display.readFS('/gone').catch(noop);
    assert.equal(display.failed, true);
    io.readdir = async () => [];
    await display.readFS('/ok');
    assert.equal(display.dirpath, '/ok');
});
test('File list: a missing child allows Back and Disks even while detached', async t => {
    const {display,io,w} = ui(t);
    display.detached = true;
    io.readdir = async dir => {
        if (dir === '/ok') return [];
        throw Error('gone');
    };
    await display.readFS('/ok');
    await display.readFS('/ok/gone');
    display.toggleHidedotfiles();
    const buttons = () => [...display.filesContainer.querySelectorAll('button')];
    assert.deepEqual(buttons().map(b=>b.textContent),['Retry','Back','Disks']);
    buttons()[1].click();
    await tick();
    assert.equal(display.failed,false);
    assert.equal(display.dirpath,'/ok');
    await display.readFS('/ok/gone');
    w.si.blockDevices = async () => [{mount:'/disk'}];
    buttons()[2].click();
    await tick();
    assert.equal(display.failed,false);
    assert.equal(display.rows[0].path,'/disk');
});
test('File list: focus follows a path through resort, removal and unrelated refreshes', async t => {
    const {display,doc,io} = ui(t);
    const names = ['b.txt','c.txt'];
    Object.assign(io,{readdir:async()=>names,lstat:async()=>stat});
    await display.readFS('/work');
    doc.querySelector('[aria-label="b.txt"]').focus();
    names.unshift('a.txt');
    await display.readFS('/work',true);
    assert.equal(doc.activeElement.title,'b.txt');
    names.splice(1,1);
    await display.readFS('/work',true);
    assert.equal(doc.activeElement.title,'c.txt');
    const other = doc.createElement('input');
    doc.body.append(other);
    other.focus();
    await display.readFS('/work',true);
    assert.equal(doc.activeElement,other);
});

test('Disk usage: fallback displays used divided by size', async t => {
    const { display } = ui(t);
    await display.renderDiskUsage({ mount: '/', size: 100, used: 25 });
    assert.match(display.space_bar.text.textContent, /25%/);
});

test('Search: empty results are selectable without an exception', t => {
    const { w } = ui(t);
    w.useAppShortcut('FUZZY_SEARCH');
    w.activeFuzzyFinder.search('nothing');
    assert.doesNotThrow(() => w.activeFuzzyFinder.submit());
});

test('Layouts: all bundled layouts parse and contain rows', () => {
    const broken = [];
    for (const [file,text] of layouts) {
        try { assert.ok(Object.values(JSON.parse(text)).every(Array.isArray)); }
        catch { broken.push(file); }
    }
    assert.deepEqual(broken, []);
});

test('Control: the bundled themes parse and reference installed fonts', () => {
    const fonts = readdirSync(path.join(src, 'assets/fonts'));
    const themes = readdirSync(path.join(src, 'assets/themes')).filter(f => f.endsWith('.json'));
    assert.ok(themes.length);
    for (const file of themes) {
        const theme = JSON.parse(source(`assets/themes/${file}`));
        require('./src/profile').resolveFonts(theme,new Set(fonts));
        for (const font of [theme.cssvars.font_main, theme.cssvars.font_main_light, theme.terminal.fontFamily]) {
            assert.ok(fonts.includes(font.toLowerCase().replaceAll(' ', '_') + '.woff2'), `${file}: ${font}`);
        }
    }
});

test('Keyboard: Ctrl+E, Ctrl+G and Ctrl+I send their control bytes', t => {
    const { w, doc, input } = ui(t);
    w.remakeKeyboard('en-US');
    w.keyboard.container.dataset.isCtrlOn = 'true';
    for (const key of ['e','g','i']) w.keyboard.pressKey(doc.querySelector(`[data-cmd="${key}"]`));
    assert.deepEqual(input.map(s => s.charCodeAt(0)), [5, 7, 9]);
});

function tapA(w) {
    const key = w.document.querySelector('[data-cmd="a"]');
    for (const type of ['touchstart', 'touchend']) {
        const e = new w.Event(type, { bubbles: true, cancelable: true });
        e.changedTouches = [{target: key}];
        key.dispatchEvent(e);
    }
}
test('Control: one touch before a layout switch sends one character', t => {
    const { w, input } = ui(t);
    w.remakeKeyboard('en-US');
    tapA(w);
    assert.deepEqual(input, ['a']);
});

test('Keyboard: one touch after a layout switch sends one character', t => {
    const { w, input } = ui(t);
    w.remakeKeyboard('en-US');
    w.remakeKeyboard('en-GB');
    tapA(w);
    assert.deepEqual(input, ['a']);
});

test('Keyboard: an enabled touch shortcut dispatches exactly once', t => {
    const { w, doc, input } = ui(t);
    w.shortcuts = [{ enabled: true, type: 'shell', trigger: 'Ctrl+Q', action: 'sample', linebreak: false }];
    w.remakeKeyboard('en-US');
    w.keyboard.container.dataset.isCtrlOn = 'true';
    w.keyboard.pressKey(doc.querySelector('[data-cmd="q"]'));
    assert.deepEqual(input, ['sample']);
});

test('CPU chart: a missing sample permits another poll', async t => {
    const { w, load } = ui(t);
    const { Cpuinfo } = load('cpuinfo');
    const chart = Object.create(Cpuinfo.prototype);
    let requests = 0;
    w.si.currentLoad = async () => { requests++; return {}; };
    chart.updateCPUload();
    await tick();
    chart.updateCPUload();
    assert.equal(requests, 2);
});

test('Processes: same name under distinct users does not imply one process', async t => {
    const { w, load, doc } = ui(t, { excludeThreadsFromToplist: true });
    const { Toplist } = load('toplist');
    w.si.processes = async () => ({ list: [
        { pid: 10, user: 'one', name: 'editor', cpu: 20, mem: 2 },
        { pid: 27, user: 'two', name: 'editor', cpu: 10, mem: 1 }
    ] });
    new Toplist('panel');
    await tick();
    assert.deepEqual(Array.from(doc.querySelectorAll('#mod_toplist_table tr'), row => row.textContent.trim().split(/\s+/)),
        [['10','editor','20%','2%'],['27','editor','10%','1%']]);
});

test('Date: at 23:59:30 refresh once in 30 seconds', t => {
    const { w, load, timers } = ui(t);
    const { Sysinfo } = load('sysinfo');
    w.Date = class extends Date { constructor() { super(2026, 11, 19, 23, 59, 30); } };
    w.si.battery = async () => ({ hasBattery: false });
    timers.jobs.clear();
    new Sysinfo('panel');
    assert.equal([...timers.jobs.values()][0].ms, 30000);
});

test('Network chart: a million bytes per second reads as 1 MB/s', async t => {
    const { w, load, deps } = ui(t);
    const { Conninfo } = load('conninfo');
    const plotted = [];
    deps['pretty-bytes'] = {default: String};
    deps.smoothie = {
        TimeSeries: class { append(time, value) { plotted.push(value); } },
        SmoothieChart: class { streamTo() {} addTimeSeries() {} }
    };
    w.si.networkStats = async () => [{ tx_bytes: 1e6, rx_bytes: 1e6, tx_sec: 1e6, rx_sec: 1e6 }];
    const chart = new Conninfo('panel');
    await tick();
    assert.deepEqual(plotted, [1, -1]);
    assert.match(chart.current.innerText,/1\.00/);
    const delayed = pending();
    w.si.networkStats = () => delayed.promise;
    chart.updateInfo();
    w.mods.netstat.offline = true;
    chart.updateInfo();
    assert.doesNotMatch(chart.current.innerText,/\d/);
    w.mods.netstat.offline = false;
    delayed.release([{tx_sec:5e6,rx_sec:5e6,tx_bytes:5e6,rx_bytes:5e6}]);
    await tick();
    assert.deepEqual(plotted,[1,-1,0,0]);
    assert.doesNotMatch(chart.current.innerText,/\d/);
});

test('Network: reconnecting at the same local address discards the earlier public lookup', async t => {
    const {w,load,bridge} = ui(t,{onlineServices:true});
    const {Netstat} = load('netstat');
    const slow = pending();
    const fresh = {ip:'203.0.113.7'};
    const online = [{iface:'en0',operstate:'up',ip4:'192.0.2.7'}];
    let links = online, queries = 0;
    w.si.networkInterfaces = async () => links;
    bridge.network = async kind => kind === 'ping' ? 14 : queries++ ? fresh : slow.promise;
    const panel = new Netstat('panel');
    await tick();
    links = [];
    await panel.updateInfo();
    links = online;
    await panel.updateInfo();
    assert.equal(panel.ipinfo,fresh);
    slow.release({ip:'203.0.113.9'});
    await tick();
    assert.equal(panel.ipinfo,fresh);
});

test('Network: a down interface does not replace the offline state', async t => {
    const { w, load, doc } = ui(t);
    const { Netstat } = load('netstat');
    const panel = Object.create(Netstat.prototype);
    Object.assign(panel, { lastconn: { finished: false }, ping: async () => 0, iface: null });
    doc.body.insertAdjacentHTML('beforeend', '<i id="mod_netstat_iname"></i><div id="mod_netstat_innercontainer">' +
        '<div><h2></h2></div>'.repeat(3) + '</div>');
    w.si.networkInterfaces = async () => [{ iface: 'en0', ip4: '', mac: '', operstate: 'down' }];
    panel.updateInfo();
    await tick();
    assert.deepEqual([panel.iface, panel.offline], [null, true]);
});

test('PDF viewer: next page requested during rendering is drawn when ready', t => {
    const { w, load, doc } = ui(t);
    const { DocReader } = load('docReader');
    doc.body.insertAdjacentHTML('beforeend', '<div id="modal_demo"><canvas class="pdf_canvas"></canvas>' +
        ['page_num','page_count','previous_page','next_page','zoom_in','zoom_out']
            .map(cls => `<button class="${cls}"></button>`).join('') + '</div>');
    doc.querySelector('canvas').getContext = () => ({});
    const immediate = value => ({ then: f => f(value) });
    const pages = [];
    let finish;
    const pdf = { numPages: 3, getPage(n) {
        pages.push(n);
        return immediate({ getViewport: () => ({height: 20, width: 10}),
            render: () => ({ promise: { then: f => { finish = f; } } }) });
    }};
    w.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: immediate(pdf) }) };
    const reader = new DocReader({ modalId: 'demo', path: '/fixture' });
    reader.onNextPage();
    finish();
    assert.deepEqual(pages, [1, 2]);
});
test('PDF viewer: a page failure leaves the canvas usable and services queued navigation', async t => {
    const {w,load,doc} = ui(t);
    const {DocReader} = load('docReader');
    doc.body.insertAdjacentHTML('beforeend','<div id="modal_test"><div class="pdf_container"><canvas class="pdf_canvas"></canvas></div>'+
        ['page_num','page_count','previous_page','next_page','zoom_in','zoom_out']
            .map(cls=>`<button class="${cls}"></button>`).join('')+'</div>');
    const canvas = doc.querySelector('canvas');
    canvas.getContext = () => ({});
    const rendered = [];
    const pdf = {numPages:3,async getPage(n) {
        if (n===2) throw Error('damaged page');
        return {getViewport:()=>({height:20,width:10}),render() {
            rendered.push(n);
            return {promise:Promise.resolve()};
        }};
    }};
    w.pdfjsLib = {GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve(pdf),destroy:async()=>{}})};
    const reader = new DocReader({modalId:'test',path:'/fixture'});
    await tick();
    reader.onNextPage();
    await tick();
    assert.equal(doc.querySelector('.pdf_container').textContent,'damaged page');
    assert.ok(canvas.isConnected && canvas.hidden);
    reader.onNextPage();
    await tick();
    reader.onPrevPage();
    reader.onPrevPage();
    await tick();
    assert.deepEqual(rendered,[1,3,1]);
    assert.ok(canvas.isConnected && !canvas.hidden);
    assert.equal(canvas.getAttribute('aria-label'),'Page 1 of 3');
    assert.equal(doc.querySelector('.pdf_container').textContent,'');
    reader.dispose();
});

// The replacement transport uses a per-session subscription, no network socket.
const { TerminalSession, closeTerminal } = require('./src/terminal-session');
const { Monitor } = require('./src/monitor');
const { Profile } = require('./src/profile');
const fsPromises = require('node:fs/promises');
const { tmpdir } = require('node:os');
test('Packaging: electron-builder can write and read application metadata with the plist override', async t => {
    const builder = path.dirname(require.resolve('app-builder-lib'));
    const {savePlistFile, parsePlistFile} = require(path.join(builder,'util/plist.js'));
    const dir = await fsPromises.mkdtemp(path.join(tmpdir(),'edex-plist-'));
    t.after(() => fsPromises.rm(dir,{recursive:true,force:true}));
    const file = path.join(dir,'Info.plist');
    const input = {CFBundleName:'eDEX-UI & tools', LSUIElement:false, NSHighResolutionCapable:true,
        CFBundleVersion:'2.2.8', CFBundleURLTypes:[{CFBundleURLSchemes:['edex']}],
        ElectronAsarIntegrity:{'Resources/app.asar':{algorithm:'SHA256', hash:'example'}}};
    await savePlistFile(file, input);
    assert.deepEqual(await parsePlistFile(file), input);
});
test('Packaging: temporary directory cleanup treats bracketed paths literally', async t => {
    // electron-builder installs Squirrel as a peer, even for NSIS builds.
    const temp = require(require.resolve('temp', {paths:[require.resolve('electron-winstaller')]})).track();
    const root = await fsPromises.mkdtemp(path.join(tmpdir(),'edex-cleanup-'));
    t.after(() => fsPromises.rm(root,{recursive:true,force:true}));
    for (const sync of [false,true]) {
        const make = () => temp.mkdir({dir:root,prefix:'[abcd]-'});
        const dir = await make(), missing = await make();
        const neighbor = path.join(root,path.basename(missing).replace('[abcd]','a'));
        await fsPromises.writeFile(path.join(dir,'test'),'test');
        await fsPromises.rmdir(missing);
        await fsPromises.mkdir(neighbor);
        const result = sync ? temp.cleanupSync() : await temp.cleanup();
        assert.equal(result.dirs,2);
        await assert.rejects(fsPromises.stat(dir), {code:'ENOENT'});
        assert.ok((await fsPromises.stat(neighbor)).isDirectory());
    }
});
function backend() {
    function spawn() {
        const events = new EventEmitter();
        const on = key => fn => {
            events.on(key, fn);
            return { dispose: () => events.off(key, fn) };
        };
        return { events, kill: noop, pause: noop, resume: noop, onData: on('data'), onExit: on('exit') };
    }
    return { create: (send=noop,exit=noop) => new TerminalSession({ shell: 'bash', args: [], env: {}, cwd: '/work', cols:80, rows:24 }, send, exit, spawn) };
}
test('Terminal: quit waits for native exit and resumes once after repeated requests', async t => {
    const app = new EventEmitter();
    const quit = t.mock.fn();
    app.quit = quit;
    const {create} = backend();
    const terminal = create();
    const pending = closeTerminal(app,terminal);
    assert.ok(terminal.closed);
    const preventDefault = t.mock.fn();
    app.emit('will-quit',{preventDefault});
    await tick();
    assert.equal(quit.mock.callCount(),0);
    app.emit('will-quit',{preventDefault});
    terminal.tty.events.emit('exit',{exitCode:0});
    await pending;
    assert.equal(preventDefault.mock.callCount(),2);
    assert.equal(quit.mock.callCount(),1);
    assert.equal(app.listenerCount('will-quit'),0);
    assert.equal(terminal.tty.events.eventNames().length,0);
});
test('Terminal: natural exit and closing without a quit request do not initiate quit', async () => {
    const app = new EventEmitter();
    app.quit = assert.fail;
    const terminal = backend().create();
    await closeTerminal(app);
    const closed = closeTerminal(app,terminal);
    terminal.tty.events.emit('exit',{exitCode:0});
    await closed;
    await closeTerminal(app,terminal);
    assert.equal(app.listenerCount('will-quit'),0);
});
test('Terminal: a missing native exit callback cannot keep the quit guard installed', async t => {
    const timers = clock(), app = new EventEmitter();
    t.mock.method(global,'setTimeout',timers.setTimeout);
    t.mock.method(global,'clearTimeout',timers.clearTimeout);
    const warning = t.mock.method(console,'warn',noop);
    app.quit = t.mock.fn();
    const terminal = backend().create();
    const pending = closeTerminal(app,terminal);
    app.emit('will-quit',{preventDefault:noop});
    assert.equal(timers.jobs.size,1);
    const [timer] = timers.jobs.values();
    assert.equal(timer.ms,2000);
    timer.fn();
    await pending;
    assert.equal(app.quit.mock.callCount(),1);
    assert.equal(warning.mock.callCount(),1);
    assert.equal(app.listenerCount('will-quit'),0);
    assert.equal(terminal.tty.events.eventNames().length,0);
    assert.equal(timers.jobs.size,0);
});
test('Terminal: ten disposed sessions leave no timers or subscriptions', t => {
    const { create } = backend();
    const timers = clock();
    t.mock.method(global, 'setTimeout', timers.setTimeout);
    t.mock.method(global, 'clearTimeout', timers.clearTimeout);
    for (let i = 0; i < 10; i++) {
        const terminal = create();
        terminal.tty.events.emit('data', 'ready');
        terminal.dispose();
        terminal.tty.events.emit('exit', { exitCode: 0 });
        assert.equal(terminal.tty.events.eventNames().length, 0);
        assert.equal(terminal.send, null);
    }
    assert.equal(timers.jobs.size, 0);
});
if (['linux','darwin'].includes(process.platform)) {
    test('Terminal: native cwd sampling sends changes once and stops after disposal', async () => {
        const events = [];
        const terminal = backend().create((...args) => events.push(args));
        Object.assign(terminal.tty,{pid:process.pid,process:'node'});
        await terminal.update();
        await terminal.update();
        assert.deepEqual(events,[['cwd','/work'],['cwd',process.cwd()],['process','node']]);
        const update = terminal.update();
        terminal.dispose();
        await update;
        assert.equal(events.length,3);
        assert.equal(terminal.timer,null);
    });
}
test('Terminal: resize rejects invalid dimensions, forwards real changes and stops on exit', () => {
    const terminal = backend().create();
    const sizes = [];
    terminal.tty.resize = (...size) => sizes.push(size);
    for (const size of [[0,25],[80,Infinity],['80',25],[4097,25],[80,1.2],[120,30]]) terminal.resize(...size);
    terminal.tty.events.emit('exit',{exitCode:23});
    terminal.resize(80,25);
    assert.deepEqual(sizes,[[120,30]]);
});
test('Terminal: exactly one subscription until native exit, no input after exit', t => {
    const exit = t.mock.fn(), terminal = backend().create(noop,exit);
    const write = terminal.tty.write = t.mock.fn();
    assert.equal(terminal.tty.events.listenerCount('data'), 1);
    terminal.tty.events.emit('exit',{exitCode:1});
    terminal.write('ignored');
    terminal.dispose();
    assert.equal(write.mock.callCount(),0);
    assert.equal(exit.mock.callCount(),1);
    assert.equal(terminal.tty.events.listenerCount('data'),0);
});
test('Terminal: initial output reaches the subscribed view in order', () => {
    const output = [];
    const terminal = backend().create((type,data) => { if (type === 'data') output.push(data); });
    terminal.tty.events.emit('data','startup');
    terminal.tty.events.emit('data', 'ready');
    terminal.dispose();
    assert.deepEqual(output, ['startup','ready']);
});
test('Control: a live worker receives the monitoring request', async t => {
    const monitor = new Monitor();
    t.after(() => monitor.stop());
    assert.ok((await monitor.query('mem')).total > 0);
});
test('Monitoring: losing a worker rejects in-flight work and recovers on the next request', async t => {
    const monitor = new Monitor();
    t.after(() => monitor.stop());
    const request = monitor.query('mem');
    const old = monitor.worker;
    old.emit('exit', 1);
    await assert.rejects(request, /stopped/);
    assert.ok((await monitor.query('mem')).total > 0);
    assert.notEqual(old, monitor.worker);
    assert.equal(monitor.pending.size, 0);
});

async function profile(t) {
    const dir = await fsPromises.mkdtemp(path.join(tmpdir(), 'edex-test-'));
    t.after(() => fsPromises.rm(dir, {recursive:true,force:true}));
    await fsPromises.mkdir(path.join(dir,'themes'));
    await fsPromises.writeFile(path.join(dir,'themes','tron.json'), 'user changes');
    await fsPromises.writeFile(path.join(dir,'themes','personal.json'), 'custom theme');
    return new Profile(dir).load();
}
test('Control: startup preserves an independently named theme and creates settings', async t => {
    const p = await profile(t);
    assert.equal(readFileSync(path.join(p.dir,'themes','personal.json'),'utf8'), 'custom theme');
    assert.equal(JSON.parse(readFileSync(p.config)).keyboard, 'en-US');
});
test('Profile: original licensed fonts take precedence without modifying a legacy theme', async t => {
    const p = await profile(t);
    const file = path.join(p.dir,'themes','navy.json');
    const original = readFileSync(file);
    assert.equal(p.themes.navy.cssvars.font_main,'Rajdhani Medium');
    await fsPromises.writeFile(path.join(p.dir,'fonts','united_sans_medium.woff2'),'user-owned');
    await p.load();
    assert.equal(p.themes.navy.cssvars.font_main,'United Sans Medium');
    assert.equal(p.themes.navy.cssvars.font_main_light,'Rajdhani Light');
    assert.deepEqual(readFileSync(file),original);
});
test('Startup: a user-edited copy of a bundled theme survives a restart', async t => {
    const p = await profile(t);
    assert.equal(readFileSync(path.join(p.dir,'themes','tron.json'),'utf8'), 'user changes');
    assert.ok(p.themes.tron.colors);
});
test('Startup: recognize stock v2.2.8 Shift+Z errors without changing user layout files', async t => {
    const p = await profile(t);
    for (const name of ['da-DK','sv-SE']) {
        const layout = p.layouts[name];
        const z = data => Object.values(data).flat().find(key => key.cmd === 'z');
        z(layout).shift_cmd = 'Y';
        const file = path.join(p.dir,'keyboards',name+'.json');
        await fsPromises.writeFile(file, JSON.stringify(layout));
        await p.load();
        assert.equal(z(p.layouts[name]).shift_cmd, 'Z');
        assert.equal(readFileSync(file,'utf8'),JSON.stringify(layout));
        z(layout).name = 'custom';
        await fsPromises.writeFile(file, JSON.stringify(layout));
        await p.load();
        assert.equal(z(p.layouts[name]).shift_cmd, 'Y');
    }
});
test('Startup: a truncated WORKMAN keyboard uses the bundled layout and keeps the damaged original', async t => {
    const p = await profile(t);
    const file = path.join(p.dir,'keyboards','en-WORKMAN.json');
    const damaged = layouts.get('en-WORKMAN.json').trimEnd().slice(0,-1);
    await fsPromises.writeFile(file,damaged);
    await fsPromises.writeFile(p.config,JSON.stringify({keyboard:'en-WORKMAN'}));
    await p.load();
    assert.equal(p.settings.keyboard,'en-WORKMAN');
    assert.deepEqual(p.layouts[p.settings.keyboard],JSON.parse(layouts.get('en-WORKMAN.json')));
    assert.ok(p.warnings.some(text => text.includes('en-WORKMAN.json')));
    assert.equal(readFileSync(file,'utf8'),damaged);
});

// Additional regression coverage for the replacement boundaries.
test('Keyboard: control A through Z produce their exact bytes in every layout', t => {
    const {w, input} = ui(t);
    for (const name of Object.keys(w.profile.layouts)) {
        w.remakeKeyboard(name);
        const keyboard = w.keyboard;
        keyboard.container.dataset.isCtrlOn = 'true';
        const keys = Array.from(keyboard.container.querySelectorAll('.keyboard_key'));
        for (let i = 1; i <= 26; i++) {
            const letter = String.fromCharCode(96 + i);
            const key = keys.find(k => k.dataset.cmd === letter);
            assert.ok(key, `${name} ${letter} missing`);
            keyboard.pressKey(key);
            assert.deepEqual(input.splice(0), [String.fromCharCode(i)], `${name} Ctrl+${letter}`);
        }
    }
});
test('Keyboard: Caps Lock affects letters, Shift reverses it, Ctrl+Space sends NUL', t => {
    const {w, doc, input} = ui(t);
    w.remakeKeyboard('en-US');
    const press = cmd => w.keyboard.pressKey(doc.querySelector(`[data-cmd="${cmd}"]`));
    press('ESCAPED|-- CAPSLCK: ON');
    press('a');
    press('1');
    w.keyboard.container.dataset.isShiftOn = 'true';
    press('a');
    w.keyboard.container.dataset.isShiftOn = 'false';
    w.keyboard.container.dataset.isCtrlOn = 'true';
    press(' ');
    assert.deepEqual(input, ['A', '1', 'a', '\0']);
});
test('Keyboard: held input stops on blur and a held shortcut runs once', t => {
    const {w, doc, timers, input} = ui(t);
    w.shortcuts = [{type:'shell',trigger:'Ctrl+Q',enabled:true,action:'once',linebreak:true}];
    w.remakeKeyboard('en-US');
    timers.jobs.clear();
    w.keyboard.container.dataset.isCtrlOn = 'true';
    doc.querySelector('[data-cmd="q"]').onmousedown({preventDefault:noop});
    assert.equal(timers.jobs.size, 0);
    assert.deepEqual(input, ['once\r']);
    w.keyboard.container.dataset.isCtrlOn = 'false';
    doc.querySelector('[data-cmd="a"]').onmousedown({preventDefault:noop});
    assert.equal(timers.jobs.size, 1);
    w.dispatchEvent(new w.Event('blur'));
    assert.equal(timers.jobs.size, 0);
});
test('Keyboard: physical shortcuts match the logical key before code in both orders', async t => {
    const {w,doc} = ui(t);
    const dir = await fsPromises.mkdtemp(path.join(require('node:os').tmpdir(),'edex-keys-'));
    t.after(() => fsPromises.rm(dir,{recursive:true,force:true}));
    const {shortcuts} = await new (require('./src/profile').Profile)(dir).load();
    const seen = [];
    w.useAppShortcut = name => seen.push(name);
    for (const order of [shortcuts,shortcuts.toReversed()]) {
        w.shortcuts = order;
        w.remakeKeyboard('en-DVORAK');
        for (const {trigger,action,enabled,type} of order.filter(c=>c.type==='app')) {
            const key = trigger.split('+').at(-1);
            const code = key === 'V' ? 'KeyK' : 'KeyV';
            for (const repeat of [false,true]) {
                const e = new w.KeyboardEvent('keydown',{ctrlKey:true,shiftKey:true,key,code,cancelable:true,repeat});
                doc.dispatchEvent(e);
                assert.equal(e.defaultPrevented,enabled,key);
            }
            assert.deepEqual(seen.splice(0),enabled ? [action] : [],key);
        }
        doc.dispatchEvent(new w.KeyboardEvent('keydown',{ctrlKey:true,shiftKey:true,key:'Unidentified',code:'KeyK'}));
        assert.deepEqual(seen.splice(0),['SHORTCUTS']);
    }
});
test('Editor: typing during an in-flight save leaves the new text dirty', async t => {
    const {w, open, doc, save, bridge, display} = ui(t);
    const pendingSave = pending();
    bridge.save = () => pendingSave.promise;
    await open('A.txt');
    const field = doc.querySelector('textarea');
    field.value = 'one';
    await save(0);
    field.value = 'two';
    pendingSave.release();
    await tick();
    assert.equal(display.dirty.size, 1);
    const event = new w.Event('beforeunload', {cancelable:true});
    w.dispatchEvent(event);
    assert.ok(event.defaultPrevented);
    assert.match(doc.body.textContent, /Unsaved changes/);
    w.confirm = () => false;
    Object.values(w.modals)[0].close();
    assert.equal(field.value, 'two');
    assert.equal(Object.values(w.modals)[0].closed, undefined);
});
test('Editor: independent buffers keep virtual input off the terminal until both close', async t => {
    const {w, doc, open, input} = ui(t);
    w.remakeKeyboard('en-US');
    await open('A.txt');
    await open('B.txt');
    const [first, second] = Object.values(w.modals);
    second.close();
    const field = first.element.querySelector('textarea');
    assert.equal(doc.activeElement, field);
    field.setSelectionRange(0, 0);
    tapA(w);
    assert.match(field.value, /^acontents/);
    assert.deepEqual(input, []);
    w.confirm = () => true;
    first.close();
    tapA(w);
    assert.deepEqual(input, ['a']);
});
test('Editor: preserve CRLF, refuse silent mixed-ending conversion', async t => {
    const {open, doc, save, writes, bridge} = ui(t);
    bridge.open = async id => ({id,kind:'text', text:'A\r\nB\r\n'});
    await open('A.txt');
    doc.querySelector('textarea').value += 'C\n';
    await save(0);
    assert.deepEqual(writes, [['/work/A.txt', 'A\r\nB\r\nC\r\n']]);
    bridge.open = async id => ({id,kind:'text',text:'A\r\nB\n'});
    await open('B.txt');
    doc.querySelectorAll('textarea')[1].value += 'C';
    await save(1);
    assert.equal(writes.length,1);
    assert.match(doc.body.textContent,/Mixed line endings/);
});
test('Settings: invalid JSON does not persist and unknown keys survive correction', async t => {
    const {w, doc, writes} = ui(t,{custom:{value:7}});
    await w.openSettings();
    const env = doc.getElementById('settingsEditor-env');
    env.value = '{';
    await w.writeSettingsFile();
    assert.equal(writes.length,0);
    assert.match(doc.getElementById('settingsEditorStatus').textContent,/Could not save/);
    env.value = '{"LANG":"C"}';
    await w.writeSettingsFile();
    assert.equal(JSON.parse(writes[0][1]).custom.value,7);
});
test('File list: literal names render as text and paths with control characters are not sent', async t => {
    const {display, doc, io, input} = ui(t);
    io.readdir = async () => ['<label>&.txt'];
    io.lstat = async () => stat;
    await display.readFS('/work');
    assert.equal(doc.querySelector('.fs_disp_file h3').textContent, '<label>&.txt');
    assert.equal(doc.querySelector('.fs_disp_file label'), null);
    display.insertPath('line\nbreak');
    assert.deepEqual(input, []);
});
test('File list: Enter and Space open the focused file and restore focus on close', async t => {
    const {w,doc,display,io} = ui(t);
    w.remakeKeyboard('en-US');
    io.readdir = async () => ['example.txt'];
    io.lstat = async () => stat;
    await display.readFS('/work');
    const file = doc.querySelector('.fs_disp_file');
    assert.equal(file.tabIndex,0);
    assert.equal(file.getAttribute('aria-label'),'example.txt');
    for (const key of ['Enter',' ']) {
        file.focus();
        file.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
        await tick();
        const editor = w.Modal.active;
        assert.match(editor.element.querySelector('textarea').value,/example\.txt/);
        editor.close();
        assert.equal(doc.activeElement,file);
    }
});
test('Files: a large listing bounds concurrent metadata operations and tolerates deletions', async () => {
    let running = 0, high = 0;
    const rows = await listDirectory('/work', {
        readdir: async () => Array.from({length:1000}, (_,i) => String(i)),
        lstat: async file => {
            high = Math.max(++running, high);
            await tick();
            running--;
            if (path.basename(file) === '19') throw Object.assign(Error(), {code:'ENOENT'});
            return stat;
        }
    });
    assert.equal(high, 16);
    assert.equal(rows.length, 999);
    assert.equal(rows[19].name,'20');
});
test('Files: two sessions editing the same file cannot both replace the same revision', async t => {
    const {files, file} = await textFixture(t, 'old');
    const a = await files.open(file), b = await files.open(file);
    const results = await Promise.allSettled([files.save(a.id, 'alpha'),files.save(b.id, 'beta')]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const index = results.findIndex(r => r.status === 'fulfilled');
    assert.equal(readFileSync(file,'utf8'), ['alpha','beta'][index]);
    assert.deepEqual(readdirSync(path.dirname(file)), ['sample.txt']);
    await assert.rejects(files.save([b,a][index].id, 'late'), /changed/);
});
async function textFixture(t, data) {
    const dir = await fsPromises.mkdtemp(path.join(tmpdir(), 'edex-file-'));
    const file = path.join(dir, 'sample.txt');
    const files = new Files(dir, noop);
    t.after(async () => { files.reset(); await fsPromises.rm(dir, {recursive:true,force:true}); });
    await fsPromises.writeFile(file,data,{mode:0o640});
    await files.list(dir);
    return {files,file,dir};
}
test('Files: external edits are retained without leaking temporary files', async t => {
    const {files,file,dir} = await textFixture(t,'original');
    const {id} = await files.open(file);
    await fsPromises.writeFile(file,'externally modified');
    await assert.rejects(files.save(id, 'replaced'), /changed/);
    assert.equal(readFileSync(file,'utf8'), 'externally modified');
    assert.deepEqual(readdirSync(dir),['sample.txt']);
});

// Put a real second write immediately on each side of publication. Leave the
// operating system's file identities, timestamps and contents intact.
for (const kind of ['editor','settings']) {
    for (const timing of ['before','replace','after']) {
        test(`Publication: ${kind} preserves an independent ${timing} write`, async t => {
            const {file,files,dir} = await textFixture(t,'original');
            const p = await profile(t);
            const {id} = await files.open(file);
            const settings = kind === 'settings';
            const target = settings ? p.config : file;
            const other = settings ? JSON.stringify({...p.settings,username:'outside'}) : 'outside!';
            const save = text => settings ? p.save({...p.settings,username:text}) : files.save(id,text);
            const exchange = require('./src/file-exchange');
            const publish = exchange.publish;
            let calls = 0;
            t.mock.method(exchange,'publish',async (candidate,destination,...args) => {
                if (destination !== target || calls++) return publish(candidate,destination,...args);
                if (timing === 'replace') {
                    await fsPromises.writeFile(target+'.new',other);
                    await fsPromises.rename(target+'.new',target);
                } else if (timing === 'before') await fsPromises.writeFile(target,other);
                const result = await publish(candidate,destination,...args);
                if (timing === 'after') await fsPromises.writeFile(target,other);
                return result;
            });
            await assert.rejects(save('local'), /changed/i);
            assert.ok(calls);
            assert.equal(readFileSync(target,'utf8'),other);
            await assert.rejects(save('second'), /changed/i);
            assert.equal(readFileSync(target,'utf8'),other);
            assert.deepEqual(readdirSync(dir),['sample.txt']);
            assert.ok(!readdirSync(p.dir).some(name => name.startsWith('.edex-')));
        });
    }
}
test('Publication: a second competing edit during rollback leaves both external revisions recoverable', async t => {
    const {files,file,dir} = await textFixture(t,'base');
    const {id} = await files.open(file);
    const exchange = require('./src/file-exchange');
    const publish = exchange.publish;
    let attempt = 0;
    t.mock.method(exchange,'publish',async (source,target,backup) => {
        await fsPromises.writeFile(target,++attempt === 1 ? 'first outside write' : 'second outside write');
        await publish(source,target,backup);
    });
    await assert.rejects(files.save(id,'mine'),error => {
        const other = readdirSync(dir).find(name => name.startsWith('.edex-'));
        assert.ok(other && error.message.includes(path.join(dir,other)));
        assert.equal(readFileSync(path.join(dir,other),'utf8'),'second outside write');
        return true;
    });
    assert.equal(attempt,2);
    assert.equal(readFileSync(file,'utf8'),'first outside write');
    await assert.rejects(files.save(id,'again'),/changed/);
});
if (process.platform !== 'win32') test('Publication: an old handle writing during the final read leaves a recovery copy', async t => {
    const {files,file,dir} = await textFixture(t,'base');
    const {id} = await files.open(file);
    const writer = await fsPromises.open(file,'r+');
    const open = fsPromises.open;
    let reads = 0;
    try {
        t.mock.method(fsPromises,'open',async (name,...args) => {
            const reader = await open(name,...args);
            if (name === file && ++reads === 2) await writer.writeFile('late outside write');
            return reader;
        });
        await assert.rejects(files.save(id,'mine'),/recovery copy/);
        const other = readdirSync(dir).find(name => name.startsWith('.edex-'));
        assert.equal(readFileSync(path.join(dir,other),'utf8'),'late outside write');
        assert.equal(readFileSync(file,'utf8'),'mine');
    } finally { await writer.close(); }
});
if (process.platform === 'darwin') test('Publication: edited files keep Finder tags and binary attributes', async t => {
    const {file,files} = await textFixture(t,'original');
    const attr = (...args) => require('node:child_process').execFileSync('/usr/bin/xattr',[...args,file]);
    const tag = 'com.apple.metadata:_kMDItemUserTags';
    const plist = require('node:child_process').execFileSync('/usr/bin/plutil',
        ['-convert','binary1','-o','-','-'],{input:'<plist version="1.0"><array><string>Fixture\n4</string></array></plist>'});
    attr('-wx',tag,plist.toString('hex'));
    attr('-wx','org.example.edex','000102FF');
    const {id} = await files.open(file);
    for (const value of ['original','first','second']) {
        await files.save(id,value);
        assert.equal(readFileSync(file,'utf8'),value);
        assert.equal(attr('-px',tag).toString().replace(/\s/g,'').toLowerCase(),plist.toString('hex'));
        assert.equal(attr('-px','org.example.edex').toString().trim().toLowerCase(),'00 01 02 ff');
    }
});
if (process.platform === 'linux') test('Publication: binary user attributes and a named Linux ACL survive an edit', async t => {
    const {file,files} = await textFixture(t,'original');
    // Read the attributes independently of Koffi. Linux stores access ACLs
    // as a little-endian version followed by (tag, permissions, id) entries.
    const attrs = script => require('node:child_process').execFileSync('python3',
        ['-c','import os,struct,sys\np=sys.argv[1]\n'+script, file], {encoding:'utf8'}).trim();
    attrs(`entries=[(1,6,-1),(2,4,65534),(4,0,-1),(16,4,-1),(32,0,-1)]
os.setxattr(p,'system.posix_acl_access',struct.pack('<I',2)+b''.join(struct.pack('<HHi',*e) for e in entries))
os.setxattr(p,'user.edex',bytes.fromhex('000102ff'))`);
    const get = name => attrs(`print(os.getxattr(p,'${name}').hex())`);
    const acl = get('system.posix_acl_access');
    const {id} = await files.open(file);
    await files.save(id,'changed');
    assert.equal(readFileSync(file,'utf8'),'changed');
    assert.equal(get('user.edex'),'000102ff');
    assert.equal(get('system.posix_acl_access'),acl);
});
test('Files: an ordinary .edex- name still schedules a directory refresh', async t => {
    const {dir,files} = await textFixture(t,'initial');
    let event;
    t.mock.method(require('node:fs'),'watch',(_,listener) => {
        event = listener;
        return Object.assign(new EventEmitter(),{close:noop});
    });
    const calls = [];
    files.notify = path => calls.push(path);
    await files.list(dir);
    event('rename','.edex-notes');
    await new Promise(resolve => setTimeout(resolve,300));
    assert.deepEqual(calls,[dir]);
});
test('Files: UTF-8 BOM and file permissions survive repeated saves; release revokes the buffer', async t => {
    const {files,file} = await textFixture(t, '\ufeffa');
    const mode = (await fsPromises.stat(file)).mode;
    const {id,text} = await files.open(file);
    assert.equal(text,'\ufeffa');
    await files.save(id, text + 'b');
    await files.save(id, text + 'bc');
    assert.equal(readFileSync(file, 'utf8'),'\ufeffabc');
    assert.equal((await fsPromises.stat(file)).mode,mode);
    files.close(id);
    await assert.rejects(files.save(id, 'no'), /unavailable/);
});
test('Files: binary data, invalid UTF-8 and hard-linked files cannot be silently overwritten', async t => {
    const {files,file,dir} = await textFixture(t,Buffer.from([0,1]));
    await assert.rejects(files.open(file), /Binary/);
    await fsPromises.writeFile(file,Buffer.from([0xff]));
    await assert.rejects(files.open(file), /encoded|encoding/i);
    await fsPromises.writeFile(file,'linked');
    await fsPromises.link(file,path.join(dir,'also.txt'));
    const {id} = await files.open(file);
    await assert.rejects(files.save(id,'overwritten'), /links/);
    assert.equal(readFileSync(file,'utf8'),'linked');
});
test('Settings: migrate quoted legacy arguments on Unix and reject non-string environment values', () => {
    const {validateSettings} = require('./src/profile');
    const root = process.cwd();
    if (process.platform !== 'win32') {
        const settings = validateSettings({shellArgs:`-c "two words"`, env:'{"A":"1"}'},root);
        assert.deepEqual(settings.shellArgs,['-c','two words']);
        assert.deepEqual(settings.env,{A:'1'});
    }
    assert.throws(() => validateSettings({env:{A:123}},root),/Environment/);
    assert.throws(() => validateSettings({audioVolume:1.1},root),/volume/);
    assert.throws(() => validateSettings({shellArgs:[{}]},root),/arguments/);
});
test('Terminal: initial output applies backpressure until the latest receipt', t => {
    const read = [];
    let receipt;
    const session = backend().create((type,data,token) => {
        if (type === 'data') { read.push(data); receipt = token; }
    });
    t.after(() => session.dispose());
    const pause = t.mock.method(session.tty, 'pause');
    const resume = t.mock.method(session.tty, 'resume');
    const chunk = 'A'.repeat(1024*1024);
    session.tty.events.emit('data',chunk);
    session.tty.events.emit('data','tail');
    assert.equal(pause.mock.callCount(),1);
    assert.equal(resume.mock.callCount(),0);
    session.acknowledge(receipt);
    assert.equal(resume.mock.callCount(),1);
    assert.deepEqual(read,[chunk,'tail']);
});
test('Monitoring: overlap shares a single call and a timed-out worker is retired', async () => {
    const worker = new EventEmitter();
    let requests = 0;
    worker.postMessage = () => {requests++;};
    worker.terminate = noop;
    const monitor = new Monitor(() => worker, 10);
    const result = await Promise.allSettled([monitor.query('cpu'), monitor.query('cpu')]);
    assert.equal(requests,1);
    assert.ok(result.every(item => item.status === 'rejected' && /Timed out/.test(item.reason.message)));
    assert.equal(monitor.pending.size,0);
    assert.equal(monitor.worker,null);
    await assert.rejects(monitor.query('unknown'), /Invalid/);
    await assert.rejects(monitor.query('networkStats','no-such-interface'), /Invalid/);
});
test('Network: defaults make no public IP, connectivity or release requests', async t => {
    const p = await profile(t);
    const {Network} = require('./src/network');
    const network = new Network(p);
    const get = t.mock.method(require('node:https'), 'get', () => {throw Error('Unexpected request');});
    const connect = t.mock.method(require('node:net'), 'connect', () => {throw Error('Unexpected probe');});
    for (const kind of ['update','ping','ip']) assert.equal(await network.check(kind,'127.0.0.1'), null);
    assert.equal(get.mock.callCount(),0);
    assert.equal(connect.mock.callCount(),0);
    assert.deepEqual(await network.lookup(['127.0.0.1']), {});
});
test('Network: opt-in public address and connectivity checks use the selected interface and stop on opt-out', async t => {
    const p = await profile(t);
    const {Network} = require('./src/network');
    const network = new Network(p);
    const local = '192.0.2.1', external = '203.0.113.5';
    const location = {latitude:0, longitude:12};
    network.database = Promise.resolve({get:ip => ip === external ? {location} : null});
    const request = t.mock.method(require('node:https'),'get',(opts,callback) => {
        const stream = require('node:stream').Readable.from([JSON.stringify({ip:external})]);
        stream.statusCode = 200;
        callback(stream);
        return new EventEmitter();
    });
    const connect = t.mock.method(require('node:net'),'connect',() => {
        const socket = new EventEmitter();
        socket.setTimeout = noop;
        socket.destroy = t.mock.fn();
        queueMicrotask(() => socket.emit('connect'));
        return socket;
    });
    p.settings.onlineServices = true;
    assert.equal(await network.check('update',local),null);
    assert.equal(request.mock.callCount(),0);
    assert.deepEqual(await network.check('ip',local),{ip:external,geo:location});
    const [opts] = request.mock.calls[0].arguments;
    assert.equal(opts.host,'myexternalip.com');
    assert.equal(opts.localAddress,local);
    assert.ok(Number.isFinite(await network.check('ping',local)));
    assert.deepEqual(connect.mock.calls[0].arguments[0],{host:p.settings.pingAddr,port:80,localAddress:local,family:4});
    assert.equal(connect.mock.calls[0].result.destroy.mock.callCount(),1);
    p.settings.onlineServices = false;
    for (const kind of ['ip','ping','update']) assert.equal(await network.check(kind,local),null);
    assert.equal(request.mock.callCount(),1);
    assert.equal(connect.mock.callCount(),1);
});

test('Files: saving an unchanged buffer also detects a changed or missing original', async t => {
    const {files,file} = await textFixture(t,'before');
    const {id} = await files.open(file);
    await fsPromises.writeFile(file,'after');
    await assert.rejects(files.save(id,'before'), /changed/);
    await fsPromises.unlink(file);
    await assert.rejects(files.save(id,'before'), {code:'ENOENT'});
});
test('Files: replacing a selection with a symbolic link never changes its target', async t => {
    const {files,file,dir} = await textFixture(t,'original');
    const {id} = await files.open(file);
    const target = path.join(dir,'target.txt');
    await fsPromises.rename(file,target);
    try { await fsPromises.symlink(target,file); }
    catch (error) {
        if (process.platform === 'win32' && error.code === 'EPERM') {
            // Creating file symlinks can require administrator rights on Windows.
            return t.skip('Windows did not grant permission to create a file symlink.');
        } else throw error;
    }
    await assert.rejects(files.open(file),/replaced/);
    await assert.rejects(files.save(id,'edited'), /changed/);
    assert.equal(readFileSync(target,'utf8'),'original');
});
test('Files: limit is eight MiB of UTF-8 bytes and invalid text cannot replace a file', async t => {
    const {files,file} = await textFixture(t, 'sample');
    const {id} = await files.open(file);
    await assert.rejects(files.save(id,'\ud800'), /UTF-8/);
    await assert.rejects(files.save(id,'a\0b'), /Binary/);
    await assert.rejects(files.save(id,'π'.repeat(4194305)), /size/);
    assert.equal(readFileSync(file,'utf8'),'sample');
    await fsPromises.truncate(file, 8 * 1024 * 1024 + 1);
    await assert.rejects(files.open(file), /8 MiB/);
});
test('Files: refreshing or resetting revokes stale listings and editor handles', async t => {
    const {files,dir,file} = await textFixture(t,'before');
    const {id} = await files.open(file);
    const list = files.list(dir);
    files.reset();
    assert.deepEqual(await list,[]);
    assert.equal(files.entries.size,0);
    await assert.rejects(files.open(file), /Select/);
    await assert.rejects(files.save(id,'after'), /unavailable/);
    assert.equal(readFileSync(file,'utf8'),'before');
});
test('Files: changes during enumeration are delivered after the list, stale watches stay silent', async t => {
    const {files, dir} = await textFixture(t,'before');
    const watches = [];
    t.mock.method(require('node:fs'),'watch',(_dir, listener) => {
        const watcher = Object.assign(new EventEmitter(),{listener,close: t.mock.fn()});
        watches.push(watcher);
        return watcher;
    });
    const calls = [];
    files.notify = name => calls.push(name);
    const {readdir} = fsPromises;
    t.mock.method(fsPromises, 'readdir', async directory => {
        const names = await readdir(directory);
        watches.at(-1)?.listener('rename','new.txt');
        return names;
    });
    await files.list(dir);
    assert.deepEqual(calls,[]);
    await new Promise(resolve => setTimeout(resolve,250));
    assert.deepEqual(calls,[dir]);
    await files.list(dir);
    assert.equal(watches[0].close.mock.callCount(),1);
    watches[0].listener('rename','late.txt');
    files.reset();
    await new Promise(resolve => setTimeout(resolve,250));
    assert.deepEqual(calls,[dir]);
});
test('Settings: preserve invalid originals across unrelated saves, accept a corrected file after reload', async t => {
    const p = await profile(t);
    for (const invalid of ['{"unfinished":', '{"env":{"A":42}}']) {
        await fsPromises.writeFile(p.config,invalid);
        await p.load();
        await assert.rejects(p.save({...p.settings, audioVolume:0.3}), /settings.json/);
        assert.equal(readFileSync(p.config,'utf8'),invalid);
    }
    await fsPromises.writeFile(p.config,'{"custom":true}');
    await p.load();
    await p.save({...p.settings, audioVolume:0.3});
    assert.equal(JSON.parse(readFileSync(p.config)).custom,true);
});
test('Settings: invalid shortcut flags cannot turn a disabled command on', async t => {
    const p = await profile(t);
    const valid = {type:'app',trigger:'Ctrl+Shift+S',action:'SETTINGS',enabled:true};
    const invalid = {type:'shell',trigger:'Ctrl+Q',action:'echo',enabled:'false'};
    await fsPromises.writeFile(p.shortcutsFile, JSON.stringify([valid,invalid]));
    await p.load();
    assert.deepEqual(p.shortcuts,[valid]);
    assert.ok(p.warnings.some(warning=>warning.includes('shortcuts.json')));
});
test('Settings: external changes while the rest of the profile loads cannot be overwritten', async t => {
    const p = await profile(t);
    // Each refresh stages the new snapshot on its own Profile.
    const prototype = Object.getPrototypeOf(p);
    const read = prototype.read;
    const replacement = '{"username":"changed in another editor"}';
    t.mock.method(prototype, 'read', async function (file, fallback) {
        const result = await read.call(this, file, fallback);
        if (file === p.config) await fsPromises.writeFile(file, replacement);
        return result;
    });
    await p.load();
    await assert.rejects(p.save({...p.settings, audio:false}), /changed on disk/);
    assert.equal(readFileSync(p.config,'utf8'),replacement);
});
test('Settings: malformed UTF-8 is preserved; a corrected UTF-8 profile with BOM loads normally', async t => {
    const p = await profile(t);
    const damaged = Buffer.concat([Buffer.from('{"username":"'),Buffer.from([0xff]),Buffer.from('"}')]);
    await fsPromises.writeFile(p.config,damaged);
    await p.load();
    await assert.rejects(p.save({...p.settings, audio:false}), /settings.json/);
    assert.deepEqual(readFileSync(p.config),damaged);
    await fsPromises.writeFile(p.config,'\ufeff{"username":"Óscar"}');
    await p.load();
    assert.equal(p.settings.username,'Óscar');
    assert.equal(p.invalidSettings,false);
});
test('Keyboard: all stock layouts follow terminal erase and cursor modes; literal mappings are preserved', t => {
    const {w,doc,input} = ui(t);
    for (const name of Object.keys(w.profile.layouts)) {
        w.remakeKeyboard(name);
        const keys = [...doc.querySelectorAll('.keyboard_key')];
        const arrows = keys.filter(k=>/^\x1bO[ABCD]$/.test(k.dataset.cmd));
        assert.equal(arrows.length,4,name);
        const back = keys.filter(k=>k.dataset.cmd==='\b');
        assert.ok(back.length,name);
        const state = w.keyboard.container.dataset;
        for (const key of back) {
            w.keyboard.pressKey(key);
            state.isCtrlOn = 'true';
            w.keyboard.pressKey(key);
            state.isCtrlOn = 'false';
            assert.deepEqual(input.splice(0),['\x7f','\b'],name);
        }
        for (const applicationCursorKeysMode of [false,true]) {
            w.term.term.modes = {applicationCursorKeysMode};
            for (const key of arrows) {
                const direction = key.dataset.cmd.at(-1);
                w.keyboard.pressKey(key);
                state.isCtrlOn = state.isShiftOn = 'true';
                w.keyboard.pressKey(key);
                state.isCtrlOn = state.isShiftOn = 'false';
                assert.deepEqual(input.splice(0),[(applicationCursorKeysMode ? '\x1bO' : '\x1b[')+direction,
                    '\x1b[1;6'+direction],name);
            }
        }
    }
    w.remakeKeyboard('en-US');
    w.keyboard.container.dataset.isCtrlOn = 'true';
    w.keyboard.pressKey(doc.querySelector('[data-cmd="h"]'));
    w.keyboard.container.dataset.isCtrlOn = 'false';
    w.keyboard.pressKey({dataset:{cmd:'\b'}});
    assert.deepEqual(input,['\b','\b']);
});
test('Keyboard: pending and repeating keys stop across shell, dialog, field and touch handoffs', async t => {
    const {w,doc,input,timers,open} = ui(t);
    w.remakeKeyboard('en-US');
    const key = doc.querySelector('[data-cmd="a"]');
    const down = () => key.onmousedown({preventDefault:noop});
    const repeat = () => {
        timers.jobs.get(key.holdTimeout).fn();
        assert.ok(timers.jobs.has(key.holdInterval));
    };
    down();
    w.useAppShortcut('FUZZY_SEARCH');
    assert.ok(!timers.jobs.has(key.holdTimeout));
    down();
    repeat();
    w.Modal.active.close();
    assert.ok(!timers.jobs.has(key.holdInterval));
    assert.deepEqual(input,['a']);
    await open('first.txt');
    down();
    repeat();
    await open('second.txt');
    assert.ok(!timers.jobs.has(key.holdInterval));
    down();
    w.Modal.active.element.querySelector('button').focus();
    assert.ok(!timers.jobs.has(key.holdTimeout));
    const touch = type => key.dispatchEvent(Object.assign(new w.Event(type,{bubbles:true}),{changedTouches:[{target:key}]}));
    touch('touchstart');
    repeat();
    touch('touchcancel');
    assert.ok(!timers.jobs.has(key.holdInterval));
    assert.deepEqual(input,['a']);
    const state = w.keyboard.container.dataset;
    state.isAltOn = state.isShiftOn = 'true';
    down();
    w.dispatchEvent(new w.Event('blur'));
    assert.equal(state.isAltOn,'false');
    assert.equal(state.isShiftOn,'false');
    assert.ok(!timers.jobs.has(key.holdTimeout));
});
test('Keyboard: virtual editing preserves surrogate pairs, bounds the caret and excludes control bytes', async t => {
    const {w,open,doc,input} = ui(t);
    w.remakeKeyboard('en-US');
    await open('A.txt');
    const field = doc.querySelector('textarea');
    const press = cmd => w.keyboard.pressKey({dataset:{cmd}});
    field.value = 'a🌍b';
    field.setSelectionRange(0,0);
    press('\x1bOD');
    assert.equal(field.selectionStart,0);
    press('\x1bOC');
    press('\x1bOC');
    assert.equal(field.selectionStart,3);
    press('\b');
    assert.equal(field.value,'ab');
    w.keyboard.container.dataset.isCtrlOn = 'true';
    press('g');
    press(' ');
    assert.equal(field.value,'ab');
    assert.deepEqual(input,[]);
});
test('Keyboard: holding an Alt shortcut fires once; a disabled command passes through', t => {
    const {w,doc,input,timers} = ui(t);
    w.shortcuts = [{type:'shell',trigger:'Alt+Q',enabled:true,action:'once'}];
    w.remakeKeyboard('en-US');
    timers.jobs.clear();
    w.keyboard.container.dataset.isAltOn = 'true';
    const key = doc.querySelector('[data-cmd="q"]');
    key.onmousedown({preventDefault: noop});
    assert.deepEqual(input,['once']);
    assert.equal(timers.jobs.size,0);
    w.keyboard._shortcuts.Alt[0].enabled = false;
    w.keyboard.pressKey(key);
    assert.equal(input[1],key.dataset.alt_cmd);
});
test('Keyboard: existing custom Ctrl, Caps Lock and Shift mappings take precedence', t => {
    const {w,doc,input} = ui(t);
    const layout = structuredClone(w.profile.layouts['en-US']);
    const key = Object.values(layout).flat().find(k=>k.cmd === 'q');
    Object.assign(key,{ctrl_cmd:'custom',capslck_cmd:'X',shift_cmd:'Y'});
    w.profile.layouts.mine = layout;
    w.remakeKeyboard('mine');
    const press = () => w.keyboard.pressKey(doc.querySelector('[data-cmd="q"]'));
    const state = w.keyboard.container.dataset;
    state.isCtrlOn = 'true';
    press();
    state.isCtrlOn = 'false';
    state.isCapsLckOn = 'true';
    press();
    state.isShiftOn = 'true';
    press();
    assert.deepEqual(input,['custom','X','q']);
});

test('Terminal: stale and duplicate receipts cannot release backpressure', t => {
    const receipts = [];
    const session = backend().create((type,data,receipt) => { if (receipt) receipts.push(receipt); });
    t.after(() => session.dispose());
    const resume = t.mock.method(session.tty, 'resume');
    const fill = () => session.tty.events.emit('data','x'.repeat(1024 * 1024));
    fill();
    assert.equal(session.paused,true);
    session.acknowledge(receipts[0]);
    fill();
    assert.equal(receipts.length,2);
    session.acknowledge(receipts[0]);
    assert.equal(session.paused,true);
    session.acknowledge(receipts[1]);
    session.acknowledge(receipts[1]);
    assert.equal(session.paused,false);
    assert.equal(resume.mock.callCount(),2);
});
test('Terminal: preserve high bytes from binary mouse input without changing UTF-8 text', t => {
    const session = backend().create();
    t.after(() => session.dispose());
    const writes = [];
    session.tty.write = data => writes.push(data);
    session.write('\x1b[M\x80\xff',true);
    session.write('Καλημέρα');
    assert.deepEqual(writes,[Buffer.from([27,91,77,128,255]),'Καλημέρα']);
});
test('Editor: dirty text blocks a theme change before altering the active profile or pausing output', async t => {
    const {w,open,doc,bridge} = ui(t);
    const actions = [];
    bridge.action = bridge.appearance = async name => actions.push(name);
    await open('A.txt');
    const field = doc.querySelector('textarea');
    field.value = 'still here';
    field.dispatchEvent(new w.Event('input'));
    await w.themeChanger('nord');
    assert.deepEqual(actions,[]);
    assert.equal(field.value,'still here');
    assert.match(doc.body.textContent,/before reloading/);
});
test('Reload: error dialog and menu refresh the same document without pausing output', async t => {
    const {w,bridge} = ui(t);
    w.remakeKeyboard('en-US');
    const original = w.term;
    const modal = new w.Modal({type:'error',message:'test'});
    modal.element.querySelectorAll('button')[1].click();
    await tick();
    assert.equal(modal.closed,true);
    await bridge.reload();
    assert.equal(w.profile.revision,3);
    assert.equal(w.term,original);
});
test('Reload: edits during a refresh keep the editor open and permit retry', async t => {
    const {w,open,doc,bridge} = ui(t);
    await open('A.txt');
    const field = doc.querySelector('textarea');
    const hold = pending();
    const refresh = bridge.refresh;
    bridge.refresh = () => hold.promise;
    const reload = w.reloadUI();
    field.value = 'new text';
    field.dispatchEvent(new w.Event('input'));
    hold.release(await refresh());
    await reload;
    assert.equal(field.value,'new text');
    assert.equal(w.profile.revision,1);
    Object.values(w.modals).forEach(m => m.close());
    bridge.refresh = refresh;
    await w.reloadUI();
    assert.equal(w.profile.revision,2);
});
test('Reload: simultaneous requests share a single in-place transition', async t => {
    const {w,bridge} = ui(t);
    const refresh = t.mock.method(bridge,'refresh');
    await Promise.all([w.reloadUI(),w.reloadUI()]);
    assert.equal(refresh.mock.callCount(),1);
    assert.equal(w.profile.revision,2);
});

for (const initial of ['Fira Mono', 'Fira Code']) {
    test(`Terminal: register ligatures only for Fira Code, starting in ${initial}`, t => {
        const {w,load,deps} = ui(t);
        const joiners = new Map();
        let nextId = 0;
        class XTerm {
            constructor(options) { this.options = options; }
            open() { this.opened = true; }
            registerCharacterJoiner(handler) {
                assert.ok(this.opened);
                joiners.set(nextId,handler);
                return nextId++;
            }
            deregisterCharacterJoiner(id) { assert.ok(joiners.delete(id)); }
            loadAddon() {}
            writeln() {}
            onData() {}
            onBinary() {}
            onResize() {}
        }
        deps['@xterm/xterm'] = {Terminal:XTerm};
        deps['@xterm/addon-fit'] = {FitAddon:class { fit() {} }};
        deps['@xterm/addon-webgl'] = {WebglAddon:class { onContextLoss() {} }};
        deps.color = require('color');
        w.theme.terminal = {fontFamily:initial};
        const {Terminal} = load('terminal');
        const client = new Terminal(w.document.getElementById('main_shell'));
        assert.equal(joiners.size,Number(initial === 'Fira Code'));
        for (const font of ['Fira Code','Fira Code','Fira Mono','Other','Fira Code','Fira Mono']) {
            w.theme.terminal.fontFamily = font;
            client.applyTheme();
            assert.equal(joiners.size,Number(font === 'Fira Code'));
            if (joiners.size) {
                const [join] = joiners.values();
                assert.deepEqual(structuredClone(join('😃 === !== => -> <= >= :: && || == != !')),
                    [[3,6],[7,10],[11,13],[14,16],[17,19],[20,22],[23,25],[26,28],[29,31],[32,34],[35,37]]);
            }
        }
        assert.equal(nextId,2); // Includes ID zero; no duplicate on same-font refresh.
    });
}

test('Themes: reject invalid terminal options before preview and roll back an unexpected renderer failure', async t => {
    const {w,bridge} = ui(t);
    const {validTheme} = require('./src/profile');
    const theme = w.profile.themes.tron;
    for (const bad of [{lineHeight:0.9},{lineHeight:'2'},{cursorStyle:'bad'},{fontSize:-1},{cursorBlink:1}]) {
        assert.equal(validTheme({...theme,terminal:{...theme.terminal,...bad}}),false);
    }
    assert.ok(validTheme({...theme,terminal:{...theme.terminal,lineHeight:1.25}}));
    const refresh = bridge.refresh;
    bridge.refresh = async () => {
        const next = await refresh();
        next.themes.custom = JSON.parse(source('assets/themes/cyborg.json'));
        return next;
    };
    w.term.applyTheme = () => { if (w.settings.theme === 'custom') throw Error('failed preview'); };
    await w.themeChanger('custom');
    assert.equal(w.settings.theme,'tron');
    assert.equal(w.theme.terminal.fontFamily,theme.terminal.fontFamily);
    assert.equal(w.Modal.active.message,'failed preview');
    w.Modal.active.close();
    await w.reloadUI();
    assert.equal(w.settings.theme,'tron');
    assert.equal(w.Modal.active,undefined);
});

// Drive the actual renderer refresh and terminal appearance implementation with
// an xterm parser. Chromium smoke tests also exercise sizing and the native PTY.
const firstLine = term => term.buffer.active.getLine(0).translateToString(true);
const foreground = term => term.buffer.active.getLine(0).getCell(0).getFgColor();
for (const [name, before, after, read, expected] of [
    ['ASCII', 'a', 'b', firstLine, 'ab'],
    ['DEC line drawing', '\x1b(0lq', 'qk', firstLine, '┌──┐'],
    ['custom tab stops', 'abc\x1bH\r', '\tX', firstLine, 'abcX'],
    ['saved attributes', '\x1b[31m\x1b7\x1b[32mX', '\x1b8R', foreground, 1],
    ['alternate screen return color', '\x1b[34m\x1b[?1049h\x1b[32malt', '\x1b[?1049lX', foreground, 4],
    ['scrollback viewport', '0\r\n1\r\n2\r\n3\r\n4\r\n5', '', term => term.buffer.active.viewportY, 0],
    ['split SGR', '\x1b[?1049h\x1b[?25l\x1b[?1000h\x1b[?1006h\x1b[3;8r\x1b[8;1HBOTTOM\x1b[3',
        '1mRED\x1b[0m\r\nAFTER\x1b[6n', term => term.buffer.active.getLine(6).translateToString(true),'BOTTOMRED']
]) {
    test('Reload: live xterm preserves '+name, async t => {
        const {w,load,deps} = ui(t);
        for (const key of ['@xterm/xterm','color']) deps[key] = require(key);
        deps['@xterm/addon-fit'] = deps['@xterm/addon-webgl'] = {};
        const {Terminal} = load('terminal');
        const term = new deps['@xterm/xterm'].Terminal({cols:22,rows:name==='split SGR'?20:4});
        t.after(() => term.dispose());
        const replies = [];
        term.onData(data => replies.push(data));
        const write = text => new Promise(resolve => term.write(text,resolve));
        const client = w.term = Object.assign(Object.create(Terminal.prototype),{term,fit:noop});
        await write(before);
        if (name === 'scrollback viewport') term.scrollToTop();
        await w.reloadUI();
        assert.equal(w.profile.revision,2);
        assert.equal(w.term,client);
        assert.equal(term.options.fontFamily,w.theme.terminal.fontFamily);
        assert.equal(w.Modal.active,undefined);
        await write(after);
        assert.equal(read(term),expected);
        if (name === 'split SGR') {
            assert.equal(term.buffer.active.getLine(6).getCell(6).getFgColor(),1);
            assert.equal(term._core.coreService.isCursorHidden,true);
            assert.equal(term._core.coreMouseService.activeEncoding,'SGR');
            assert.deepEqual(replies,['\x1b[8;6R']);
            const titles = [];
            term.onTitleChange(title => titles.push(title));
            await write('\x1b[?1049l\x1b]0;partial');
            await w.reloadUI();
            await write(' title\x07');
            assert.deepEqual(titles,['partial title']);
        }
    });
}

test('Media: ranges, end-of-file, replacements and revoked views use the selected revision', async t => {
    const {files,dir} = await textFixture(t,'old');
    const file = path.join(dir,'sample.wav');
    await fsPromises.writeFile(file,'0123456789');
    await files.list(dir);
    const {id} = await files.open(file);
    for (const [header,expected] of [[null,'0123456789'],['bytes=2-4','234'],['bytes=7-','789'],
        ['bytes=-2','89'],['bytes=8-20','89'],['bytes=-12','0123456789']]) {
        const res = await files.mediaResponse(id, header);
        assert.equal(res.status,header ? 206 : 200);
        assert.equal(res.headers.get('Content-Length'),String(expected.length));
        assert.equal(await res.text(),expected);
    }
    for (const header of ['bytes=','bytes=-','bytes=-0','bytes=10-','bytes=4-1','bytes=0-1,5-6']) {
        const res = await files.mediaResponse(id, header);
        assert.equal(res.status,416);
        assert.equal(res.headers.get('Content-Range'),'bytes */10');
    }
    await fsPromises.writeFile(file,'new');
    assert.equal((await files.mediaResponse(id)).status,404);
    const replacement = await files.open(file);
    files.close(replacement.id);
    assert.equal((await files.mediaResponse(replacement.id)).status,404);
});
test('Media: closing a view releases an unread stream and limits read-ahead', async t => {
    const {files,dir} = await textFixture(t,'old');
    const file = path.join(dir,'movie.webm');
    await fsPromises.writeFile(file, Buffer.alloc(4 * 1024 * 1024));
    await files.list(dir);
    const {id} = await files.open(file);
    const response = await files.mediaResponse(id);
    const stream = [...files.media.get(id).streams][0];
    await response.body.getReader().read();
    await new Promise(resolve => setTimeout(resolve,50));
    assert.ok(stream.bytesRead <= 4 * 65536, `Read ${stream.bytesRead} bytes`);
    const closed = new Promise(resolve => stream.once('close',resolve));
    files.close(id);
    await closed;
    assert.ok(stream.closed);
});
test('Media: dragging a modal preserves seek and volume coordinates, including before metadata', t => {
    const {doc,w,load,display} = ui(t);
    load('mediaPlayer');
    w.HTMLMediaElement.prototype.pause = w.HTMLMediaElement.prototype.load = noop;
    display.openMedia({type:'audio',name:'a.wav'},'edex://ui/media/ab',noop);
    const media = doc.querySelector('audio');
    const progress = doc.querySelector('.progress'), volume = doc.querySelector('.volume');
    const hit = (target,event,x) => target.dispatchEvent(new w.MouseEvent(event,{clientX:x}));
    progress.getBoundingClientRect = volume.getBoundingClientRect = () => ({left:120, width:100});
    hit(progress,'click',170);
    assert.equal(media.currentTime,0);
    Object.defineProperty(media,'duration',{value:20});
    hit(progress,'click',170);
    assert.equal(media.currentTime,10);
    hit(progress,'click',250);
    assert.equal(media.currentTime,20);
    hit(volume,'mousedown',145);
    assert.equal(media.volume,0.25);
    hit(doc,'mouseup',270);
    assert.equal(media.volume,1);
    hit(doc,'mousemove',130);
    assert.equal(media.volume,1);
});
test('Media: a rejected fullscreen request keeps video controls usable', async t => {
    const {doc,w,load,display} = ui(t);
    load('mediaPlayer');
    display.openMedia({type:'video',name:'a.webm'},'edex://ui/media/ab',noop);
    const container = doc.querySelector('.media_container');
    container.requestFullscreen = async () => { throw Error('Permission denied'); };
    doc.querySelector('.fs').click();
    await tick();
    assert.equal(container.dataset.fullscreen,'false');
    assert.equal(doc.querySelector('.fs').dataset.state,'go-fullscreen');
    assert.equal(doc.querySelector('.media_controls').classList.contains('fullscreen_hidden'),false);
    assert.match(container.textContent,/Permission denied/);
    w.HTMLMediaElement.prototype.pause = w.HTMLMediaElement.prototype.load = noop;
    Object.values(w.modals).forEach(modal => modal.close());
});

const {darwinInterfaces, parseInterfaces} = require('./src/darwin-interfaces');
const interfaces = `lo0: flags=8049<UP,LOOPBACK,RUNNING,MULTICAST> mtu 16384
    inet 127.0.0.1 netmask 0xff000000
en8: flags=8863<UP,BROADCAST,RUNNING,SIMPLEX,MULTICAST> mtu 1500
    ether 00:11:22:33:44:55
    status: inactive
en0: flags=8a63<UP,BROADCAST,RUNNING,SIMPLEX,MULTICAST> mtu 1500
    inet 192.0.2.11 netmask 0xffffff00
    status: active
utun0: flags=8051<UP,POINTOPOINT,RUNNING,MULTICAST> mtu 1400
    inet6 fe80::1%utun0 prefixlen 64 scopeid 0x7
p2p0: flags=0<> mtu 1500
    status: inactive
`;
const addresses = {
    en0: [{family:6,address:'::1'}, {family:'IPv4',address:'192.0.2.11'}, {family:4,address:'192.0.2.12'}],
    lo0: [{family:4,address:'127.0.0.1'}]
};
test('Darwin: keep interface order, MAC-only, IPv6-only, loopback and first IPv4 alias', () => {
    const rows = parseInterfaces(interfaces, addresses, 'en0');
    assert.deepEqual(rows, [
        {iface:'lo0', ip4:'127.0.0.1', internal:true, operstate:'unknown', default:false},
        {iface:'en8', ip4:'', internal:false, operstate:'down', default:false},
        {iface:'en0', ip4:'192.0.2.11', internal:false, operstate:'up', default:true},
        {iface:'utun0', ip4:'', internal:false, operstate:'unknown', default:false}
    ]);
    const inherited = Object.assign(Object.create({en8: addresses.en0}), addresses);
    assert.deepEqual(parseInterfaces(interfaces.replaceAll('\n','\r\n'), inherited, 'en0'), rows);
});
test('Darwin: a route and link-state change is visible without an address change', async () => {
    let stdout = interfaces, route = 'en0', calls = 0;
    const read = async (exe, args, opts) => {
        assert.equal(exe, '/sbin/ifconfig');
        assert.deepEqual(args, ['-v']);
        assert.ok(opts.timeout > 0 && opts.maxBuffer > 0);
        calls++;
        return {stdout};
    };
    const si = {networkInterfaceDefault: async () => route};
    const readAll = () => darwinInterfaces(si, read, () => addresses);
    assert.equal((await readAll())[2].operstate, 'up');
    stdout = interfaces.replace('status: active','status: inactive');
    route = 'utun0';
    const fresh = await readAll();
    assert.equal(fresh[2].operstate, 'down');
    assert.equal(fresh[2].default, false);
    assert.equal(fresh[3].default, true);
    assert.equal(calls, 2);
});
test('Darwin: address changes, loss of IPv4, no route and removed interfaces are reflected', () => {
    const next = {...addresses, en0:[{family:4, address:'192.0.2.33'}]};
    assert.equal(parseInterfaces(interfaces, next, '')[2].ip4, '192.0.2.33');
    const rows = parseInterfaces(interfaces.split('utun0:')[0], {}, '');
    assert.equal(rows.length, 3);
    assert.ok(!rows.some(n => n.default || n.ip4));
});
test('Darwin: fall back on malformed output or errors; retry the live provider next time', async () => {
    const fallback = [{iface:'fallback'}];
    const si = {networkInterfaces: async () => fallback, networkInterfaceDefault: async () => 'en0'};
    for (const stdout of ['', 'invalid', interfaces+'unrecognized\n', 'en0: flags=0<>']) {
        assert.equal(await darwinInterfaces(si, async () => ({stdout}), () => addresses), fallback);
    }
    const fail = () => { throw Error('read failed'); };
    const read = async () => ({stdout:interfaces});
    assert.equal(await darwinInterfaces(si, fail, () => addresses), fallback);
    assert.equal(await darwinInterfaces(si, read, fail), fallback);
    assert.equal(await darwinInterfaces({...si,networkInterfaceDefault:fail}, read, () => addresses), fallback);
    assert.equal((await darwinInterfaces(si, read, () => addresses))[2].iface, 'en0');
    await assert.rejects(darwinInterfaces({...si,networkInterfaces:fail}, fail, () => addresses), /read failed/);
});
test('Network: explicit selection, failover and disconnect update the chart source', async t => {
    const {w, doc, load, timers} = ui(t, {iface:'en8'});
    const {Netstat} = load('netstat');
    let links = interfaces, live = {...addresses, en8:[{family:'IPv4',address:'192.0.2.21'}]};
    w.si.networkInterfaces = async () => parseInterfaces(links, live, 'en0');
    const panel = new Netstat('panel');
    await tick();
    assert.equal(timers.jobs.get(panel.infoUpdater).ms, 2000);
    assert.equal(panel.iface, 'en0');
    links = links.replace('status: inactive','status: active');
    await panel.updateInfo();
    assert.equal(panel.iface, 'en8');
    assert.equal(panel.internalIPv4, '192.0.2.21');
    live = {};
    await panel.updateInfo();
    assert.equal(panel.iface, null);
    assert.equal(panel.offline, true);
    assert.equal(doc.querySelector('#mod_netstat_innercontainer h2').textContent, 'OFFLINE');
});

const {processList} = require('./src/process-list');
const {parseProcesses, darwinProcesses} = require('./src/darwin-processes');
test('macOS processes: keep complete executable names, task counts, decimal commas and tied rankings', () => {
    const sample = parseProcesses([
        '    0   0.0  0.0 kernel_task',
        '    1 120.5  0.2 /some path/Editor.app/Contents/MacOS/Editor Helper (GPU)',
        '   10 120,5  0,4 /Applications/Editor',
        '   11   8.1  0.7 (worker)',
        '   12   1.0  0.3 /a/Editor',
        '   13   0.5  0.2 /b/Editor',
        '   14   0.1  0.2 /bin/ps', ''
    ].join('\r\n'), true);
    assert.equal(sample.all, 6);
    assert.deepEqual(sample.list[0], {pid:1, cpu:120.5, mem:0.2, name:'Editor Helper (GPU)'});
    assert.equal(sample.list[2].name, '(worker)');
    for (const view of ['top','topGrouped']) {
        const top = processList(sample, view);
        assert.equal(top.all, 6);
        assert.deepEqual(top.list.map(p => p.pid), [10,1,11,12,13]);
    }
});
test('macOS processes: map BSD states and elapsed times to local dialog timestamps', () => {
    const now = new Date(2026, 0, 8, 12, 30, 15, 123).getTime();
    const rows = ['R+', 'Ss', 'T', 'W', 'X', 'Z', 'D', 'U', 'I'].map((state, i) =>
        `${i+1} 0.0 0.1 _user ${['00:05','01:02:03','06-13:08:51'][i%3]} ${state} /bin/app name`);
    const {list, all} = parseProcesses(rows.join('\n'), false, now);
    assert.equal(all, rows.length);
    assert.deepEqual(list[0], {pid:1, cpu:0, mem:0.1, name:'app name', user:'_user',
        state:'running', started:'2026-01-08 12:30:10', startedMs:now-5000});
    assert.equal(list[1].started, '2026-01-08 11:28:12');
    assert.equal(list[2].started, '2026-01-01 23:21:24');
    assert.deepEqual(list.map(p => p.state),
        ['running','sleeping','stopped','paging','dead','zombie','blocked','blocked','unknown']);
});
test('Process table: the repeated fall-back hour preserves elapsed time through worker projection', async t => {
    const {w,doc,load} = ui(t);
    const {Toplist} = load('toplist');
    w.si.processes = async () => ({list:[],all:0});
    const panel = new Toplist('panel');
    await tick();
    panel.processList();
    await tick();
    for (const suffix of ['-04:00','-05:00']) {
        const now = Date.parse(`2026-11-01T01:35:00${suffix}`);
        const sample = processList(parseProcesses('17 1.0 1.0 user 05:00 S /bin/app',false,now),'grouped');
        assert.equal(sample.list[0].startedMs,now-300000);
        // Force an ambiguous wall-clock label on hosts in any timezone.
        sample.list[0].started = '2026-11-01 01:30:00';
        w.Date.now = () => now;
        panel.details(sample.list);
        assert.equal(doc.querySelector('#processList .runtime').textContent,'00:00:05:00');
    }
});
test('macOS processes: request only displayed fields without a shell or command arguments', async () => {
    for (const view of ['top', 'topGrouped', undefined, 'grouped']) {
        const top = view === 'top' || view === 'topGrouped';
        const sample = await darwinProcesses({processes:assert.fail}, view, async (file, args, options) => {
            assert.equal(file, '/bin/ps');
            assert.equal(options.shell, undefined);
            assert.ok(options.timeout > 0 && options.maxBuffer > 0);
            assert.deepEqual(args, ['-axo', top ? 'pid=,pcpu=,pmem=,comm=' :
                'pid=,pcpu=,pmem=,user=,etime=,state=,comm=', '-r']);
            return {stdout: `23 2.0 0.1 ${top ? '' : 'worker 02:11 S '}/usr/bin/app\n`};
        });
        assert.equal(sample.list[0].name, 'app');
        assert.equal(sample.list[0].user, top ? undefined : 'worker');
    }
});
test('macOS processes: discard the entire sample on read or parse failure', async () => {
    const fallback = {all:1, list:[{pid:42, name:'fallback'}]};
    let calls = 0;
    const si = {processes: () => { calls++; return fallback; }};
    const valid = '1 0.1 0.2 root 00:04 R /bin/test\n';
    for (const stdout of ['', '0 0 0 kernel_task', valid+'invalid', valid+'2 0.0 0.0 root 04:99 R /bin/app',
        valid+'2 0 0 root 00:05 R /', valid+'2 0 0 /app', null]) {
        const sample = await darwinProcesses(si, 'grouped', async () => {
            if (stdout === null) throw Error('timeout');
            return {stdout};
        });
        assert.equal(sample, fallback);
    }
    assert.equal(calls, 7);
    await assert.rejects(darwinProcesses({processes:async () => { throw Error('offline'); }},
        'top', async () => ({stdout:''})), /offline/);
});
if (process.platform === 'darwin') {
    test('macOS processes: native ps returns the current process without its arguments', async () => {
        for (const view of ['top', 'grouped']) {
            const sample = await darwinProcesses({processes:assert.fail}, view);
            const current = sample.list.filter(p => p.pid === process.pid);
            assert.equal(current.length, 1);
            assert.equal(current[0].name, path.basename(process.execPath));
            assert.equal(sample.all, new Set(sample.list.map(p => p.pid)).size);
            if (view === 'grouped') assert.ok(Number.isFinite(Date.parse(current[0].started)));
        }
    });
}
test('Processes: group by explicit thread ID before ranking and project only visible columns', () => {
    const list = [9,8,7,6,5,4,3].map((cpu,i) => Object.freeze({
        pid:i+1, name:'editor', cpu, mem:i, command:'private', params:'private', user:`u${i}`
    }));
    list.unshift(Object.freeze({pid:81,tgid:7,name:'thread',cpu:5,mem:1}));
    const data = {all:8, list:Object.freeze(list)};
    const top = processList(data,'topGrouped');
    assert.equal(top.all,8);
    assert.deepEqual(top.list.map(p => p.pid),[1,7,2,3,4]);
    assert.deepEqual(top.list[1], {pid:7,name:'editor',cpu:8,mem:7});
    assert.deepEqual(processList(data,'top').list.map(p => p.pid),[1,2,3,4,5]);
    const grouped = processList(data,'grouped');
    assert.equal(grouped.all,8);
    assert.equal(grouped.list.length,7);
    assert.equal(grouped.list[0].user,'u6');
    assert.equal(processList(data).list.length,8);
    assert.ok(!JSON.stringify([top,grouped,processList(data)]).includes('private'));
});
test('Processes: reject unknown views before starting the worker', async () => {
    const monitor = new Monitor(() => { throw Error('worker started'); });
    for (const view of ['full', '__proto__', 0, null, {}, ['top']]) {
        await assert.rejects(monitor.query('processes', view), /Invalid monitoring request/);
    }
    await assert.rejects(monitor.query('mem','top'), /Invalid monitoring request/);
});
test('Processes: one poll updates both panels, including a count that arrives before CPU metadata', async t => {
    const {w, doc, deps, timers, load} = ui(t);
    const {Cpuinfo} = load('cpuinfo');
    const {Toplist} = load('toplist');
    const meta = pending();
    const requests = [];
    deps.smoothie = {
        TimeSeries:class { append() {} },
        SmoothieChart:class { addTimeSeries() {} streamTo() {} }
    };
    Object.assign(w.si, {
        cpu: () => meta.promise, cpuTemperature: async () => ({}), currentLoad: async () => ({}),
        cpuCurrentSpeed: async () => ({}), processes: async view => {
            requests.push(view);
            return {all:100+requests.length,list:[]};
        }
    });
    timers.jobs.clear();
    const cpu = new Cpuinfo('panel');
    const panel = new Toplist('panel', count => cpu.updateCPUtasks(count));
    await tick();
    meta.release({cores:2,manufacturer:'Test',brand:'CPU'});
    await tick();
    const count = doc.getElementById('mod_cpuinfo_tasks');
    assert.equal(count.textContent,'101');
    assert.ok(![...timers.jobs.values()].some(job => job.ms === 5000));
    const job = timers.jobs.get(panel.listUpdater);
    assert.equal(job.ms,2000);
    w.settings.excludeThreadsFromToplist = false;
    await job.fn();
    assert.deepEqual(requests,['topGrouped','top']);
    assert.equal(count.textContent,'102');
});
test('Processes: changing views during a read discards late rows and maintains one timer', async t => {
    const {w, doc, load, timers} = ui(t);
    const {Toplist} = load('toplist');
    const readings = [], counts = [];
    w.si.processes = view => {
        const read = pending();
        readings.push({view,...read});
        return read.promise;
    };
    timers.jobs.clear();
    const panel = new Toplist('panel', count => counts.push(count));
    panel.processList();
    await panel.updateList();
    assert.equal(readings.length,1);
    assert.deepEqual([...timers.jobs.values()].map(job => job.ms), [1000]);
    readings[0].release({all:1,list:[]});
    await tick();
    assert.equal(readings[1].view,'grouped');
    Object.values(w.modals)[0].close();
    readings[1].release({all:2,list:[]});
    await tick();
    assert.equal(readings[2].view,'topGrouped');
    readings[2].release({all:3,list:[]});
    await tick();
    assert.deepEqual(counts,[3]);
    assert.equal(doc.querySelectorAll('#processList tr').length,0);
    assert.equal([...timers.jobs.values()].filter(job => job.ms >= 1000).length,1);
    assert.equal(timers.jobs.get(panel.listUpdater).ms,2000);
});
test('Processes: full table sorts without changing the top five, reuses rows and recovers after failure', async t => {
    const {w, doc, load} = ui(t, {excludeThreadsFromToplist:false});
    const {Toplist} = load('toplist');
    const list = Array.from({length:7}, (_,i) => ({pid:i+1, name:'<img>', cpu:10-i, mem:i, user:'<b>',
        state:'sleeping', started:'2026-01-01 00:00:00'}));
    let fail = true;
    w.si.processes = async view => {
        if (fail) { fail = false; throw Error('temporary failure'); }
        return processList({all:list.length,list},view);
    };
    const panel = new Toplist('panel');
    await tick();
    assert.equal(panel.currentlyUpdating,false);
    panel.processList();
    await tick();
    const first = doc.querySelector('#processList tr');
    assert.equal(doc.querySelectorAll('#processList tr').length,7);
    assert.equal(doc.querySelectorAll('#mod_toplist_table tr').length,5);
    assert.equal(first.querySelector('.name').textContent,'<img>');
    assert.equal(first.querySelector('img,b'),null);
    const pid = doc.querySelector('#processContainer .pid.header');
    for (const id of ['7','1','1']) {
        pid.click();
        await panel.updateList();
        assert.equal(doc.querySelector('#processList tr'),first);
        assert.equal(first.cells[0].textContent,id);
        assert.equal(doc.querySelector('#mod_toplist_table td').textContent,'1');
    }
    list.length = 2;
    await panel.updateList();
    assert.equal(doc.querySelectorAll('#processList tr').length,2);
    assert.equal(doc.querySelectorAll('#mod_toplist_table tr').length,2);
});

test('Globe: unknown and restored coordinates, evictions, and a lookup spanning offline', async t => {
    const {w,doc,load,bridge} = ui(t);
    const {LocationGlobe} = load('locationGlobe');
    const panel = Object.create(LocationGlobe.prototype);
    const header = doc.createElement('i');
    header.className = 'mod_globe_headerInfo';
    header.id = 'mod_globe';
    doc.body.append(header);
    const pins = [], markers = [];
    const place = list => () => {
        const item = {remove() {
            if (!item.removed) list.splice(list.indexOf(item),1);
            item.removed = true;
        }};
        list.push(item);
        return item;
    };
    Object.assign(panel,{globe:{pins,markers,maxPins:2,addPin:place(pins),addMarker:place(markers)},
        conns:[],lastgeo:{},locationEpoch:0,
        addConn(ip) { this.conns.push({ip,pin:this.globe.addPin()}); },
        removeConn(ip) { const i=this.conns.findIndex(c=>c.ip===ip);this.conns.splice(i,1)[0].pin.remove(); }});
    const geo = {latitude:0,longitude:-22};
    const net = w.mods.netstat;
    Object.assign(net,{ipinfo:{geo},offline:false});
    panel.updateLoc();
    net.ipinfo = null;
    panel.updateLoc();
    assert.deepEqual([header.textContent,pins.length,markers.length],['UNKNOWN',0,0]);
    net.ipinfo = {geo};
    panel.updateLoc();
    assert.deepEqual([header.textContent,pins.length,markers.length],['0, -22',1,1]);
    w.profile.geoAvailable = true;
    let peers = Array.from({length:257},(_,i)=>`2001:db8::${i+1}`);
    w.si.networkConnections = async () => peers.map(peerAddress=>({state:'ESTABLISHED',peerAddress}));
    const last = peers.at(-1);
    bridge.lookup = async ips => ips.includes(last) ? {[last]:geo} : {};
    await panel.updateConns();
    await panel.updateConns();
    assert.equal(panel.conns[0].ip,last);
    panel.conns[0].pin.remove();
    peers = [last];
    await panel.updateConns();
    assert.equal(pins.length,2);
    assert.equal(panel.conns.length,1);
    const slow = pending();
    bridge.lookup = () => slow.promise;
    peers = ['192.0.2.1'];
    const work = panel.updateConns();
    await tick();
    net.offline = true;
    panel.updateLoc();
    net.offline = false;
    slow.release({[peers[0]]:geo});
    await work;
    assert.deepEqual([pins.length,markers.length,panel.conns.length],[0,0,0]);
});
test('Globe: two lookups fill all 300 available pins from 301 known locations', async t => {
    const {w,load,bridge} = ui(t);
    const panel = Object.create(load('locationGlobe').LocationGlobe.prototype);
    const peers = Array.from({length:301},(_,i)=>`2001:db8::${i+1}`);
    w.mods.netstat.offline = false;
    w.profile.geoAvailable = true;
    w.si.networkConnections = async () => peers.map(peerAddress=>({state:'ESTABLISHED',peerAddress}));
    const batches = [];
    bridge.lookup = async ips => {
        batches.push(Array.from(ips));
        return Object.fromEntries(ips.map(ip=>[ip,{latitude:1,longitude:2}]));
    };
    const pins = [];
    Object.assign(panel,{globe:{pins,maxPins:300},conns:[],addConn(ip) {
        const pin = {ip};
        pins.push(pin);
        this.conns.push({ip,pin});
    }});
    await panel.updateConns();
    await panel.updateConns();
    assert.equal(pins.length,300);
    assert.deepEqual(batches.flat(),peers);
    await panel.updateConns();
    assert.equal(batches.length,2);
});
test('Globe: batch output across chunks, bound pending work and expire points without evicting the endpoint', async t => {
    const {w,load,bridge,timers} = ui(t,{experimentalGlobeFeatures:true});
    const {LocationGlobe,CanvasGlobe} = load('locationGlobe');
    const globe = Object.assign(Object.create(CanvasGlobe.prototype),{pins:[],markers:[],options:{maxPins:4,maxMarkers:3}});
    const panel = Object.assign(Object.create(LocationGlobe.prototype),{globe,queued:new Set(),recent:new Set(),locationEpoch:0});
    w.mods.netstat.offline = false;
    const endpoint = globe.addMarker(0,0);
    const batch = pending(), calls = [];
    bridge.lookup = async ips => { calls.push([...ips]); return batch.promise; };
    timers.jobs.clear();
    panel.addTemporaryConnectedMarker('192.0.2.1');
    assert.equal(timers.jobs.size,0);
    w.profile.geoAvailable = true;
    const burst = () => {
        for (let i=0;i<384;i++) panel.addTemporaryConnectedMarker(`192.0.2.${1+i%32}`);
    };
    burst();
    assert.equal(timers.jobs.size,1);
    timers.jobs.get(panel.lookupTimer).fn();
    burst();
    assert.equal(panel.queued.size,0);
    for (let i=0;i<500;i++) panel.addTemporaryConnectedMarker(`198.51.${i>>8}.${i%256}`);
    assert.equal(panel.queued.size+panel.recent.size,256);
    assert.equal(calls.length,1);
    assert.equal(calls[0].length,32);
    batch.release(Object.fromEntries(calls[0].map(ip=>[ip,{latitude:0,longitude:0}])));
    await tick();
    assert.deepEqual([globe.pins.length,globe.markers.length],[2,3]);
    assert.equal(globe.markers[0],endpoint);
    [...timers.jobs.values()].find(job=>job.ms===3000).fn();
    assert.deepEqual([globe.pins.length,globe.markers.length],[0,1]);
    for (let i=0;i<10;i++) {
        globe.addPin(0,i);
        globe.addMarker(0,i);
    }
    assert.deepEqual([globe.pins.length,globe.markers.length],[4,3]);
    assert.ok(endpoint.removed);
});
test('Globe: an offline transition invalidates an in-flight batch and permits the next lookup', async t => {
    const {w,load,doc,bridge,timers} = ui(t,{experimentalGlobeFeatures:true});
    const {LocationGlobe,CanvasGlobe} = load('locationGlobe');
    const globe = Object.assign(Object.create(CanvasGlobe.prototype),{pins:[],markers:[],options:{maxPins:4,maxMarkers:3}});
    const panel = Object.assign(Object.create(LocationGlobe.prototype),{globe,queued:new Set(),recent:new Set(),locationEpoch:0});
    doc.body.insertAdjacentHTML('beforeend','<div id="mod_globe"><i class="mod_globe_headerInfo"></i></div>');
    w.profile.geoAvailable = true;
    w.mods.netstat.offline = false;
    const first = pending(), ip = '192.0.2.1', locations = {[ip]:{latitude:2,longitude:4}};
    bridge.lookup = () => first.promise;
    panel.addTemporaryConnectedMarker(ip);
    timers.jobs.get(panel.lookupTimer).fn();
    w.mods.netstat.offline = true;
    panel.updateLoc();
    w.mods.netstat.offline = false;
    panel.addTemporaryConnectedMarker(ip);
    first.release(locations);
    await tick();
    assert.deepEqual([globe.markers.length,globe.pins.length],[0,0]);
    bridge.lookup = async () => locations;
    timers.jobs.get(panel.lookupTimer).fn();
    await tick();
    assert.deepEqual([globe.markers.length,globe.pins.length],[1,1]);
});
test('Globe: on 60 Hz macOS, draw once per CPU chart time step and skip missed frames', t => {
    const {w,load,timers} = ui(t);
    const {LocationGlobe} = load('locationGlobe');
    const panel = Object.create(LocationGlobe.prototype);
    w.edex.platform = 'darwin';
    w.profile.displayFrequency = 60.0024;
    const frames = [], calls = [];
    let now = 1025;
    w.Date.now = () => now;
    w.requestAnimationFrame = fn => frames.push(fn);
    panel.globe = {tick: () => calls.push(now)};
    timers.jobs.clear();
    panel.startAnimation();
    for (now of [1042,1059,1075,1092,1109,32109,32125,900]) {
        assert.equal(frames.length,1);
        frames.shift()();
    }
    assert.deepEqual(calls,[1025,1059,1109,32109,900]);
    assert.equal(timers.jobs.size,0);
});
test('Globe: preserve the timer at other refresh rates, on other platforms and with unknown display data', t => {
    const {w,load,timers} = ui(t);
    const {LocationGlobe} = load('locationGlobe');
    for (const [os,hz] of [['darwin',120],['darwin',0],['darwin',undefined],['linux',60],['win32',60]]) {
        w.edex.platform = os;
        w.profile.displayFrequency = hz;
        const panel = Object.create(LocationGlobe.prototype);
        let draws = 0;
        const frames = [];
        w.requestAnimationFrame = fn => frames.push(fn);
        panel.globe = {tick: () => draws++};
        timers.jobs.clear();
        panel.startAnimation();
        assert.equal(draws,1);
        const [timer] = timers.jobs.values();
        assert.equal(timer.ms,1000/30);
        assert.equal(frames.length,0);
        timer.fn();
        frames.shift()();
        assert.equal(draws,2);
        panel._animate = null;
        timer.fn();
        assert.equal(frames.length,0);
    }
});

function timedMonitor(t, ...limits) {
    const timers = clock();
    let now = 1000;
    t.mock.method(global, 'setTimeout', timers.setTimeout);
    t.mock.method(global, 'clearTimeout', timers.clearTimeout);
    t.mock.method(performance, 'now', () => now);
    const factory = () => Object.assign(new EventEmitter(), {postMessage: noop, terminate: t.mock.fn()});
    const monitor = new Monitor(factory, ...limits);
    return {monitor, jobs: timers.jobs, advance: ms => { now += ms; }};
}
test('Monitoring: concurrent cold requests share a deadline without extending it', async t => {
    const {monitor, jobs, advance} = timedMonitor(t, 60000, 120000);
    const cpu = monitor.query('cpu');
    advance(21000);
    const mem = monitor.query('mem');
    advance(30000);
    const duplicate = monitor.query('cpu');
    assert.deepEqual(Array.from(jobs.values(), job => job.ms), [120000, 99000]);
    advance(17000);
    monitor.worker.emit('message', {id: 1, data: 'cpu'});
    monitor.worker.emit('message', {id: 2, data: 'mem'});
    assert.deepEqual(await Promise.all([cpu, mem, duplicate]), ['cpu', 'mem', 'cpu']);
    const next = monitor.query('battery');
    assert.deepEqual(Array.from(jobs.values(), job => job.ms), [60000]);
    monitor.worker.emit('message', {id: 3, data: 'power'});
    assert.equal(await next, 'power');
    assert.equal(jobs.size, 0);
    monitor.stop();
});
test('Monitoring: a stuck startup is retired and its replacement gets a fresh allowance', async t => {
    const {monitor, jobs, advance} = timedMonitor(t, 60000, 120000);
    const samples = Promise.allSettled([monitor.query('processes'), monitor.query('cpu')]);
    const first = monitor.worker;
    advance(120000);
    jobs.get(1).fn();
    assert.ok((await samples).every(r => r.status === 'rejected' && /Timed out: processes/.test(r.reason.message)));
    assert.equal(first.terminate.mock.callCount(), 1);
    assert.equal(jobs.size, 0);
    const next = monitor.query('mem');
    first.emit('exit', 1);
    first.emit('message', {id: 3, data: 'stale'});
    assert.notEqual(monitor.worker, first);
    assert.deepEqual(Array.from(jobs.values(), job => job.ms), [120000]);
    monitor.worker.emit('message', {id: 3, data: 'fresh'});
    assert.equal(await next, 'fresh');
    monitor.stop();
});
test('Monitoring: the default watchdog stays at 15 seconds from the first query', async t => {
    const {monitor, jobs, advance} = timedMonitor(t);
    const samples = [monitor.query('cpu')];
    advance(8000);
    samples.push(monitor.query('mem'));
    assert.deepEqual(Array.from(jobs.values(), job => job.ms), [15000, 15000]);
    monitor.stop();
    assert.ok((await Promise.allSettled(samples)).every(r => r.status === 'rejected'));
    assert.equal(jobs.size, 0);
});
