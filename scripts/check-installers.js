// CI downloads contain the installers and verified.json, without the unpacked app.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {sha256} = require("./source");

function installerName(target) {
    assert.match(target, /^(darwin|linux|win32)-(arm64|x64)$/);
    const [platform, arch] = target.split("-");
    if (platform === "darwin") return `eDEX-UI-macOS-${arch}.dmg`;
    if (platform === "win32") return `eDEX-UI-Windows-${arch}.exe`;
    return `eDEX-UI-Linux-${arch === "x64" ? "x86_64" : arch}.AppImage`;
}

function checkInstallers(directory, record) {
    assert.ok(Array.isArray(record.targets) && record.targets.length, "Missing installer targets");
    const expected = record.targets.map(installerName).sort();
    const installers = names => names.filter(name => !name.includes("/") && /\.(AppImage|dmg|exe)$/i.test(name)).sort();
    assert.deepEqual(installers(Object.keys(record.hashes)), expected, "Installer records do not match targets");
    assert.deepEqual(installers(fs.readdirSync(directory)), expected, "Installer files do not match targets");
    for (const name of expected) {
        const file = path.join(directory, name);
        const stat = fs.lstatSync(file);
        assert.ok(stat.isFile(), `Expected a regular file: ${name}`);
        assert.ok(stat.size > 0, `Empty installer: ${name}`);
        assert.equal(sha256(file), record.hashes[name], `Installer changed: ${name}`);
    }
    return expected;
}

if (require.main === module) {
    const directory = process.argv[2];
    assert.ok(directory && process.argv.length === 3, "Usage: node scripts/check-installers.js <directory>");
    const record = JSON.parse(fs.readFileSync(path.join(directory, "verified.json")));
    for (const name of checkInstallers(directory, record)) console.log(`${name}: OK`);
}
module.exports = {checkInstallers};
