// Chromium writes session state after Electron's final quit event. Own and
// remove the disposable profile here, once the child has actually exited.
const {spawnSync} = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const args = process.argv.slice(2);
if (args.includes("--packaged")) {
    process.env.EDEX_TEST_ARCHIVE = require("./verify-package.cjs").archivePath(process.platform,process.arch);
}
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "edex-smoke-")));
try {
    const result = spawnSync(require("electron"), [
        path.join(__dirname, "smoke.cjs"), `--user-data-dir=${root}`, ...args
    ], {
        env: {...process.env, EDEX_SMOKE_ROOT: root}, stdio: "inherit",
        timeout: Number(process.env.EDEX_SMOKE_DEADLINE || 90000) + 30000
    });
    if (result.error) throw result.error;
    // An unexpected window close can terminate Electron with status 0
    // before the test has made its last assertion.
    if (result.status === 0 && !fs.existsSync(path.join(root, "smoke-complete"))) {
        throw Error("Electron exited before the smoke test finished.");
    }
    process.exitCode = result.status ?? 1;
} finally {
    fs.rmSync(root, {recursive: true, force: true, maxRetries: 5});
}
