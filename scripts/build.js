const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {archivePath,executablePath,verify} = require("../test-support/verify-package.cjs");
const {sourceIdentity,sha256} = require("./source");

const args = process.argv.slice(2);
for (const arg of args) {
    if (!["--mac","--linux","--win","--x64","--arm64","--dir"].includes(arg)) {
        throw Error(`Unsupported build option: ${arg}`);
    }
}
const source = sourceIdentity();
const base = `dist/builds/${source.commit.slice(0,12)}-${source.sourceSha256.slice(0,12)}-`;
fs.mkdirSync(path.dirname(base),{recursive:true});
const directory = fs.mkdtempSync(base);
const save = (name, obj) => fs.writeFileSync(name, JSON.stringify(obj,null,2)+"\n");
console.log("Building",directory,source);
require("../prebuild-minify");
save("src/dist/source.json",source);
execFileSync(process.execPath,[require.resolve("electron-builder/cli.js"),"--publish","never",
    `--config.directories.output=${directory}`,...args],{stdio:"inherit"});

const targets = [], hashes = {};
const installers = {darwin:"dmg", linux:"AppImage", win32:"exe"};
const platforms = {darwin:"--mac", linux:"--linux", win32:"--win"};
const requested = Object.keys(platforms).filter(p => args.includes(platforms[p]));
const architectures = ["arm64","x64"].filter(arch => args.includes(`--${arch}`));
if (!requested.length) requested.push(process.platform);
for (const platform of ["darwin","linux","win32"]) {
    for (const arch of ["arm64","x64"]) {
        const file = archivePath(platform,arch,directory);
        if (!fs.existsSync(file)) continue;
        const native = verify(platform,arch,file);
        targets.push(`${platform}-${arch}`);
        for (const artifact of [file,executablePath(platform,arch,directory),...native]) {
            hashes[path.relative(directory,artifact).replaceAll("\\","/")] = sha256(artifact);
        }
    }
}
for (const name of fs.readdirSync(directory)) {
    if (/\.(AppImage|exe|dmg|blockmap)$/.test(name)) hashes[name] = sha256(path.join(directory,name));
}
for (const platform of requested) {
    const built = targets.filter(name => name.startsWith(`${platform}-`));
    if (!built.length) throw Error(`No ${platform} archive was verified.`);
    for (const arch of architectures) {
        if (!built.includes(`${platform}-${arch}`)) throw Error(`Missing ${platform}-${arch} build.`);
    }
    if (!args.includes("--dir") &&
        Object.keys(hashes).filter(name => !name.includes("/") && name.endsWith(`.${installers[platform]}`)).length !== built.length) {
        throw Error(`Expected one ${installers[platform]} installer per ${platform} architecture.`);
    }
}
const manifest = {source,directory,targets,hashes};
save(path.join(directory,"verified.json"),manifest);
for (const target of targets) save(`dist/verified-${target}.json`,manifest);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT,`directory=${directory}\n`);
console.log("Verified build:",directory);
