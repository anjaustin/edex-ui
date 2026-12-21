// Keep the existing panel API; no CommonJS loader is exposed to the page.
Object.assign(window,
    require("./classes/audiofx.class"), require("./classes/clock.class"),
    require("./classes/conninfo.class"), require("./classes/cpuinfo.class"),
    require("./classes/docReader.class"), require("./classes/filesystem.class"),
    require("./classes/fuzzyFinder.class"), require("./classes/hardwareInspector.class"),
    require("./classes/keyboard.class"), require("./classes/locationGlobe.class"),
    require("./classes/mediaPlayer.class"), require("./classes/modal.class"),
    require("./classes/netstat.class"), require("./classes/ramwatcher.class"),
    require("./classes/sysinfo.class"), require("./classes/terminal.class"),
    require("./classes/toplist.class"), require("./classes/updateChecker.class"));

window.edex.init().then(profile => {
    profile.log = require("./assets/misc/boot_log.txt").split(/\r?\n/);
    window.profile = profile;
    require("./controls");
    require("./_renderer");
}).catch(error => {
    document.getElementById("boot_screen").textContent = error.message;
    console.error(error);
});
