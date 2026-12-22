// Electron's development launcher imports this entry without setting
// require.main to it. Tests that manage their own window import _boot directly.
const { app, dialog } = require("electron");
const { start } = require("./_boot");

if (!app.requestSingleInstanceLock()) app.quit();
else {
    app.on("window-all-closed", () => app.quit());
    start().catch(error => {
        console.error(error);
        dialog.showErrorBox("eDEX-UI could not start", `${error.message}\nSettings: ${app.getPath("userData")}`);
        app.quit();
    });
}
