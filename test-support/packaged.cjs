// Exercise the real entry point, including the single-instance lock. A VT
// cursor-position report must travel from the shell through xterm and back.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {spawnSync} = require("node:child_process");
const source = process.argv[2] === "--source";
const arch = source ? process.arch : process.argv[2] || os.arch();
assert.ok(["arm64", "x64"].includes(arch));
const linux = process.platform === "linux";
const translated = !linux && os.arch() === "arm64" && arch === "x64";
const app = source ? require("electron") : process.argv[3] ? path.resolve(process.argv[3]) :
    require("./verify-package.cjs").executablePath(process.platform,arch);
fs.accessSync(app, fs.constants.X_OK);
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "edex-launch-")));
try {
    const command = String.raw`stty -echo -icanon
printf 'ready' > shell-started
printf '\033[6n'
IFS= read -r -d R -t ${translated ? 150 : 35} answer || exit 1
printf '%sR' "$answer" > reply`;
    fs.writeFileSync(path.join(root, "settings.json"), JSON.stringify({
        cwd: root, shell: "/bin/bash", shellArgs: ["--noprofile", "--norc", "-c", command],
        forceFullscreen: false, allowWindowed: true, audio: false, onlineServices: false, nointro: true
    }));
    const started = performance.now();
    const args = ["--nointro", `--user-data-dir=${root}`, "--enable-logging=stderr", "--log-level=2"];
    if (source) args.unshift(".");
    if (app.endsWith(".AppImage")) args.unshift("--appimage-extract-and-run");
    const result = spawnSync(app, args, {
        cwd: source ? process.cwd() : root, stdio: "inherit", timeout: translated ? 240000 : 90000,
        env: {HOME: root, CFFIXED_USER_HOME: root, TMPDIR: root, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LANG: "en_US.UTF-8",
            DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY, WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY,
            XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR}
    });
    if (!fs.existsSync(path.join(root, "reply"))) {
        console.error("Profile initialized:", fs.existsSync(path.join(root, "shortcuts.json")),
            "PTY script started:", fs.existsSync(path.join(root, "shell-started")));
    }
    if (result.error) throw result.error;
    assert.equal(result.status, 0);
    const reply = fs.readFileSync(path.join(root, "reply"), "utf8");
    assert.match(reply, /^\x1b\[\d+;\d+R$/);
    console.log(`${source ? "Source" : "Packaged"} ${linux ? "Linux" : "macOS"} ${arch}${translated ? " translated" : ""}: xterm replied ${JSON.stringify(reply)}; shell and application exited cleanly in ${Math.round(performance.now()-started)} ms.`);
} finally {
    fs.rmSync(root, {recursive: true, force: true, maxRetries: 5});
}
