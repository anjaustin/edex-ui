const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {Profile,validateSettings} = require("../src/profile");
const {Files, normalizeMounts} = require("../src/files");
const {checkInstallers} = require("../scripts/check-installers");
const {sha256} = require("../scripts/source");

async function fixture(t) {
    const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"edex-data-")));
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    return dir;
}

test("Packaging: the installer set must match the recorded architectures and bytes", async t => {
    const dir = await fixture(t);
    const record = {targets:["darwin-arm64","darwin-x64","linux-arm64","linux-x64","win32-x64"], hashes:{}};
    const names = ["eDEX-UI-macOS-arm64.dmg","eDEX-UI-macOS-x64.dmg","eDEX-UI-Linux-arm64.AppImage",
        "eDEX-UI-Linux-x86_64.AppImage","eDEX-UI-Windows-x64.exe"];
    for (const name of names) {
        const file = path.join(dir,name);
        await fs.writeFile(file,name);
        record.hashes[name] = sha256(file);
    }
    record.hashes["win-unpacked/eDEX-UI.exe"] = "unpacked";
    assert.deepEqual(checkInstallers(dir,record),[...names].sort());
    const file = path.join(dir,names[0]);
    await fs.rename(file,file+".old");
    assert.throws(() => checkInstallers(dir,record),/files do not match/);
    await fs.rename(file+".old",file);
    const wrong = {...record.hashes,"eDEX-UI-macOS-other.dmg":record.hashes[names[0]]};
    delete wrong[names[0]];
    assert.throws(() => checkInstallers(dir,{...record,hashes:wrong}),/records do not match/);
    await fs.writeFile(file,"different bytes");
    assert.throws(() => checkInstallers(dir,record),/Installer changed/);
    await fs.writeFile(file,"");
    record.hashes[names[0]] = sha256(file);
    assert.throws(() => checkInstallers(dir,record),/Empty installer/);
});

test("Settings: a load during validation invalidates the draft, even on a shared profile", async t => {
    const dir = await fixture(t);
    const p = await new Profile(dir).load();
    const draft = {...p.settings, shell:process.execPath, username:"draft"};
    const external = JSON.stringify({...draft,username:"external",audioVolume:0.25});
    const started = Promise.withResolvers(), resume = Promise.withResolvers();
    const stat = fs.stat;
    const hook = t.mock.method(fs,"stat",async (file,...args) => {
        if (file===dir) {
            hook.mock.restore();
            started.resolve();
            await resume.promise;
        }
        return stat(file,...args);
    });
    const saving = p.save(draft);
    await started.promise;
    try {
        await fs.writeFile(p.config,external);
        await p.load();
    } finally { resume.resolve(); }
    await assert.rejects(saving,/changed|reload/i);
    assert.equal(await fs.readFile(p.config,"utf8"),external);
    assert.deepEqual([p.settings.username,p.settings.audioVolume],["external",0.25]);
});
test("Settings: two drafts of one revision cannot both publish", async t => {
    const p = await new Profile(await fixture(t)).load(), revision = p.revision;
    const submit = username => p.save({...p.settings,username,shell:process.execPath}, revision);
    await submit("first");
    await assert.rejects(submit("old"), /changed|reload/i);
    assert.equal(JSON.parse(await fs.readFile(p.config)).username,"first");
});
test("Settings: a failed refresh cannot associate old values with a new file identity", async t => {
    const p = await new Profile(await fixture(t)).load();
    const {revision,stat,settings,original} = p;
    const external = JSON.stringify({...settings,username:"external"});
    await fs.writeFile(p.config,external);
    const read = Profile.prototype.read;
    const hook = t.mock.method(Profile.prototype,"read",function(file,...args) {
        if (file === p.shortcutsFile) throw Error("read interrupted");
        return read.call(this,file,...args);
    });
    await assert.rejects(p.load(),/read interrupted/);
    hook.mock.restore();
    assert.equal(p.revision,revision);
    assert.equal(p.stat,stat);
    assert.equal(p.original,original);
    assert.equal(p.settings,settings);
    await assert.rejects(p.save({...settings,shell:process.execPath},revision),/changed/);
    assert.equal(await fs.readFile(p.config,"utf8"),external);
    await p.load();
    assert.equal(p.revision,revision+1);
    assert.equal(p.settings.username,"external");
});
test("Settings: an identical replacement during validation requires retry but keeps the draft revision", async t => {
    const p = await new Profile(await fixture(t)).load();
    const revision = p.revision;
    const started = Promise.withResolvers(), resume = Promise.withResolvers();
    const stat = fs.stat;
    const hook = t.mock.method(fs,"stat",async (file,...args) => {
        if (file===p.dir) {
            hook.mock.restore();
            started.resolve();
            await resume.promise;
        }
        return stat(file,...args);
    });
    const draft = {...p.settings,shell:process.execPath,username:"retry"};
    const saving = p.save(draft,revision);
    await started.promise;
    try {
        await fs.copyFile(p.config,p.config+".new");
        await fs.rename(p.config+".new",p.config);
        await p.load();
    } finally { resume.resolve(); }
    await assert.rejects(saving,/reloaded during validation/);
    assert.equal(p.revision,revision);
    await p.save(draft,revision);
    assert.equal(JSON.parse(await fs.readFile(p.config)).username,"retry");
});
test("Settings: defaults never assign a login argument to an unrelated shell", () => {
    const select = data => validateSettings(data,process.cwd()).shellArgs;
    assert.deepEqual(select({shell:"dash"}),[]);
    assert.deepEqual(select({shell:"bash",shellArgs:[]}),[]);
    assert.deepEqual(select({shell:"bash",shellArgs:["-i"]}),["-i"]);
    if (process.platform!=="win32") assert.deepEqual(select({}),["--login"]);
});
test("Shortcuts: legacy tab commands retire without modifying custom bindings or the file", async t=>{
    const p = await new Profile(await fixture(t)).load();
    const custom = {type:"shell",trigger:"Ctrl+1",action:"TAB_X",enabled:true};
    const text = JSON.stringify([...["TAB_X","TAB_1","NEXT_TAB","PREVIOUS_TAB"].map(action=>({
        type:"app",trigger:"Ctrl+X",action,enabled:true
    })),custom]);
    await fs.writeFile(p.shortcutsFile,text);
    await p.load();
    assert.deepEqual(p.shortcuts,[custom]);
    assert.equal(await fs.readFile(p.shortcutsFile,"utf8"),text);
});
test("Windows disks: normalize the pinned provider's captions before registration and selection", () => {
    const {parseBlockDevices} = require("../node_modules/systeminformation/dist/windows/block-devices.js");
    const {matchDevicesWin} = require("../node_modules/systeminformation/dist/common/filesys.js");
    const raw = matchDevicesWin(parseBlockDevices([{Caption:"D:",DriveType:3,Name:"D:",VolumeName:"Data"}],[]),[]);
    raw.push({mount:"Z:\\"},{mount:"\\\\server\\share\\"},{mount:""},{mount:"C:relative"});
    const mounts = normalizeMounts(raw,"win32");
    assert.deepEqual(mounts.map(d=>d.mount),["D:\\","Z:\\","\\\\server\\share\\","","C:relative"]);
    assert.equal(mounts[0].label,"Data");
    assert.equal(path.win32.isAbsolute(mounts[0].mount),true);
    assert.equal(path.win32.isAbsolute(mounts[4].mount),false);
    assert.equal(normalizeMounts(raw,"linux")[0].mount,"D:");
});
if (process.platform==="darwin") {
    test("Finder: immutable files stay intact and no intermediate copy remains", async t=>{
        const dir = await fixture(t), file = path.join(dir,"original.txt");
        await fs.writeFile(file,"original");
        execFileSync("/usr/bin/chflags",["uchg",file]);
        try {
            const before = await fs.stat(file);
            await assert.rejects(require("../src/files").atomicWrite(file,"edit",before,"original"),/Unsupported macOS file flags/);
            assert.equal(await fs.readFile(file,"utf8"),"original");
            assert.equal((await fs.stat(file)).ino,before.ino);
            assert.deepEqual(await fs.readdir(dir),["original.txt"]);
        } finally {
            execFileSync("/usr/bin/chflags",["nouchg",file]);
        }
    });
    test("Finder: hidden and nodump flags survive repeated text replacement", async t=>{
        const dir = await fixture(t), file=path.join(dir,"flags.txt");
        await fs.writeFile(file,"one");
        execFileSync("/usr/bin/chflags",["hidden,nodump",file]);
        const flags=()=>execFileSync("/usr/bin/stat",["-f","%Sf",file],{encoding:"utf8"}).trim();
        const original=flags();
        assert.match(original,/hidden/);
        assert.match(original,/nodump/);
        const files=new Files(dir,()=>{});
        t.after(()=>files.reset());
        await files.list(dir);
        const {id}=await files.open(file);
        for(const text of ["two","three"]) {
            await files.save(id,text);
            assert.equal(await fs.readFile(file,"utf8"),text);
            assert.equal(flags(),original);
        }
    });
}
