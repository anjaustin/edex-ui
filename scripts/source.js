// Build identity covers the working files, including edits not yet committed.
// Record the commit separately so two dirty checkouts cannot impersonate it.
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {createHash} = require("node:crypto");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");

function sourceIdentity() {
    const git = (...args) => execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
    const commit = git("rev-parse","--verify","HEAD");
    const inputs = ["LICENSE","package.json","package-lock.json","prebuild-minify.js",
        "file-icons-generator.js","scripts","src","media","test-support/verify-package.cjs"];
    const files = [];
    function add(relative) {
        if (relative === "src/dist" || relative === "src/node_modules" || relative.endsWith("/.DS_Store")) return;
        const file = path.join(root,relative);
        if (fs.statSync(file).isDirectory()) {
            for (const name of fs.readdirSync(file).sort()) add(`${relative}/${name}`);
        } else {
            files.push([relative,sha256(file)]);
        }
    }
    for (const input of inputs) add(input);
    const dirty = !!git("status","--porcelain","--untracked-files=all","--",...inputs);
    const sourceSha256 = createHash("sha256").update(JSON.stringify(files)).digest("hex");
    return {commit,dirty,sourceSha256};
}

function sha256(file) {
    const hash = createHash("sha256");
    const fd = fs.openSync(file,"r");
    try {
        const buffer = Buffer.allocUnsafe(1024*1024);
        for (let n; (n = fs.readSync(fd,buffer)) > 0;) hash.update(buffer.subarray(0,n));
        return hash.digest("hex");
    } finally { fs.closeSync(fd); }
}

function candidate(platform, arch) {
    const target = `${platform}-${arch}`;
    const record = JSON.parse(fs.readFileSync(path.join(root, `dist/verified-${target}.json`), "utf8"));
    assert.ok(record.targets.includes(target), `Build does not include ${target}`);
    assert.deepEqual(record.source, sourceIdentity(), "Build inputs changed. Rebuild before testing.");
    const directory = path.resolve(root, record.directory);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, "verified.json"))), record,
        "Build record differs from the selected candidate.");
    for (const [name, digest] of Object.entries(record.hashes)) {
        assert.equal(sha256(path.join(directory, name)), digest, `Build output changed: ${name}`);
    }
    return directory;
}
module.exports = {sourceIdentity, sha256, candidate};
