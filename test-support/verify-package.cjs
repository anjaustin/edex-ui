// Run after building. Compare the archive against this checkout, including
// the generated browser bundle and PDF resources used by the smoke test.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const asar = require("@electron/asar");
const pkg = require("../package.json");
const {sourceIdentity,candidate} = require("../scripts/source");

function archivePath(platform, arch, directory = candidate(platform,arch)) {
    const suffix = arch === "x64" ? "" : `-${arch}`;
    if (platform === "darwin") return path.resolve(directory,`mac${suffix}/eDEX-UI.app/Contents/Resources/app.asar`);
    const os = platform === "win32" ? "win" : "linux";
    return path.resolve(directory,`${os}${suffix}-unpacked/resources/app.asar`);
}

function executablePath(platform, arch, directory = candidate(platform,arch)) {
    const resources = path.dirname(archivePath(platform, arch, directory));
    if (platform === "darwin") return path.resolve(resources, "../MacOS/eDEX-UI");
    return path.resolve(resources, "..", platform === "win32" ? "eDEX-UI.exe" : "edex-ui");
}

function verify(platform, arch, file = archivePath(platform,arch)) {
    assert.ok(["darwin","win32","linux"].includes(platform));
    assert.ok(["arm64","x64"].includes(arch));
    const paths = new Set(asar.listPackage(file).map(name => name.replaceAll("\\","/").replace(/^\//,"")));
    assert.ok(paths.has("src/dist/source.json"),"Missing build identity. Rebuild from this checkout.");
    assert.deepEqual(JSON.parse(asar.extractFile(file,"src/dist/source.json")),sourceIdentity(),"Stale build");
    assert.deepEqual([...new Set([...paths].map(name => name.split("/")[0]))].sort(),
        ["LICENSE","node_modules","package.json","src"], "Unexpected archive contents");
    assert.ok(fs.readFileSync("LICENSE").equals(asar.extractFile(file,"LICENSE")));
    const notices = asar.extractFile(file,"src/dist/NOTICES.txt").toString();
    for (const name of ["color","color-convert","color-name","color-string","howler","pretty-bytes",
        "smoothie","@xterm/xterm","@xterm/addon-fit","@xterm/addon-webgl",
        "augmented-ui","pdfjs-dist"]) {
        const dir = `node_modules/${name}`;
        const info = JSON.parse(fs.readFileSync(`${dir}/package.json`));
        const license = fs.readdirSync(dir).find(f => /^licen[cs]e(\.(txt|md))?$/i.test(f));
        assert.ok(notices.includes(`${name}@${info.version} (${info.license})`),name);
        const source = `${dir}/${license}`;
        assert.ok(notices.includes(fs.readFileSync(source,"utf8").trim()),name);
    }
    assert.ok(notices.includes("Heather Arthur"));
    assert.ok(asar.extractFile(file,"src/assets/licenses/globe.txt").includes("Robert Scanlon"));
    assert.ok(asar.extractFile(file,"src/assets/licenses/OFL.txt").includes("SIL OPEN FONT LICENSE"));
    assert.ok(![...paths].some(name => /united_sans_.*\.woff2/i.test(name)));
    const lock = require("../package-lock.json").packages;
    // electron-builder can hoist a different copy of a nested dependency.
    // Check the complete name/version inventory and what each caller resolves.
    const expected = Object.entries(lock).filter(([key,info]) => key && !info.dev)
        .map(([key,info]) => key.split("node_modules/").at(-1) + "@" + info.version);
    const modules = new Map();
    for (const name of paths) {
        if (name.startsWith("src/")) assert.ok(fs.existsSync(name), `Unexpected application asset: ${name}`);
        if (!/^node_modules\/(?:.*\/node_modules\/)?(?:@[^/]+\/)?[^/]+\/package\.json$/.test(name)) continue;
        const dir = path.posix.dirname(name);
        const dep = JSON.parse(asar.extractFile(file,name));
        assert.equal(dep.name,dir.split("node_modules/").at(-1),name);
        modules.set(dir,dep);
    }
    assert.deepEqual([...modules.values()].map(dep => `${dep.name}@${dep.version}`).sort(),expected.sort());
    for (const [dir,dep] of modules) {
        const [installed] = Object.keys(lock).filter(key => key.split("node_modules/").at(-1) === dep.name &&
            !lock[key].dev && lock[key].version === dep.version);
        const licenses = fs.readdirSync(installed).filter(f => /^(licen[cs]e|copying)(\..*)?$/i.test(f));
        assert.ok(licenses.length,`No license for ${dir}`);
        for (const name of licenses) {
            assert.ok(asar.extractFile(file,`${dir}/${name}`).equals(fs.readFileSync(path.join(installed,name))),
                `Missing or modified runtime license: ${dir}/${name}`);
        }
        for (const [name,range] of Object.entries(dep.dependencies || {})) {
            let parent = dir;
            while (parent && !modules.has(`${parent}/node_modules/${name}`)) {
                parent = parent.split("/node_modules/").slice(0,-1).join("/node_modules/");
            }
            const resolved = modules.get(path.posix.join(parent,"node_modules",name));
            assert.ok(resolved && require("semver").satisfies(resolved.version,range),`${dir} requires ${name}@${range}`);
        }
    }
    const manifest = JSON.parse(asar.extractFile(file,"package.json"));
    for (const key of ["name","version","main","desktopName","dependencies","homepage"]) assert.deepEqual(manifest[key],pkg[key],key);
    for (const name of Object.keys(pkg.devDependencies)) assert.ok(!paths.has(`node_modules/${name}/package.json`),name);
    for (const [name,version] of Object.entries(pkg.dependencies)) {
        assert.equal(JSON.parse(asar.extractFile(file,`node_modules/${name}/package.json`)).version,version,name);
    }
    let count = 0;
    for (const name of fs.readdirSync("src",{recursive:true})) {
        const source = `src/${name.replaceAll("\\","/")}`;
        if (/(^|\/)(node_modules|\.DS_Store)(\/|$)|\.bak$/.test(source) || !fs.statSync(source).isFile()) continue;
        // The build checks that each literal exclusion contributes to renderer.js.
        if (pkg.build.files.includes("!" + source)) {
            assert.ok(!paths.has(source), `Duplicate renderer input: ${source}`);
            continue;
        }
        assert.ok(paths.has(source) && fs.readFileSync(source).equals(asar.extractFile(file,source)),source);
        count++;
    }
    const native = "node_modules/node-pty/";
    const dir = platform === "linux" ? "build/Release" : `prebuilds/${platform}-${arch}`;
    const binaries = ["pty.node"];
    if (platform === "darwin") binaries.push("spawn-helper");
    if (platform === "win32") binaries.push("conpty.node","conpty_console_list.node","conpty/conpty.dll",
        "conpty/OpenConsole.exe","winpty.dll","winpty-agent.exe");
    for (const name of paths) {
        if (name.startsWith(native+"prebuilds/")) assert.ok(name.startsWith(native+dir),name);
        assert.ok(!name.startsWith(native+"third_party/"),name);
    }
    const ffi = `node_modules/koffi/build/koffi/${platform}_${arch}/koffi.node`;
    assert.deepEqual([...paths].filter(name => name.startsWith("node_modules/koffi/") && name.endsWith(".node")), [ffi]);
    const expectedBinaries = [...binaries.map(name => `${native}${dir}/${name}`), ffi];
    for (const relative of expectedBinaries) {
        const unpacked = path.join(file+".unpacked",relative);
        assert.ok(paths.has(relative),relative);
        const bytes = fs.readFileSync(unpacked);
        assert.ok(bytes.equals(fs.readFileSync(relative)),relative);
        if (relative.endsWith("/spawn-helper")) fs.accessSync(unpacked,fs.constants.X_OK);
        if (platform === "darwin") {
            assert.equal(bytes.readUInt32LE(0),0xfeedfacf);
            assert.equal(bytes.readUInt32LE(4),arch === "arm64" ? 0x0100000c : 0x01000007);
        } else if (platform === "linux") {
            assert.equal(bytes.toString("hex",0,4),"7f454c46");
            assert.equal(bytes.readUInt16LE(18),arch === "arm64" ? 183 : 62);
        } else if (platform === "win32") {
            assert.equal(bytes.toString("ascii",0,2),"MZ");
            assert.equal(bytes.readUInt16LE(bytes.readUInt32LE(60)+4),arch === "arm64" ? 0xaa64 : 0x8664);
        }
    }
    console.log(`${platform}/${arch}: ${count} application files and ${expectedBinaries.length} native binaries match; ${modules.size} runtime dependencies and renderer notices verified.`);
    return expectedBinaries.map(name => path.join(file+".unpacked",name));
}
if (require.main === module) verify(process.argv[2] || process.platform, process.argv[3] || process.arch, process.argv[4]);
module.exports = {archivePath,executablePath,verify};
