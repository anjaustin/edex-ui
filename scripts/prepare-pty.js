// node-pty 1.1.0 ships both Darwin spawn helpers as 0644. posix_spawn
// requires execute permission, including in the unpacked part of an ASAR.
if (process.platform === "darwin") {
    const fs = require("node:fs");
    const path = require("node:path");
    const root = path.dirname(require.resolve("node-pty/package.json"));
    for (const arch of ["arm64", "x64"]) {
        const helper = path.join(root, "prebuilds", `darwin-${arch}`, "spawn-helper");
        if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755);
    }
}
