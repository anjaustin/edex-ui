const { contextBridge, ipcRenderer, webFrame } = require("electron");

webFrame.setVisualZoomLevelLimits(1, 1);
const invoke = channel => (...args) => ipcRenderer.invoke(channel, ...args);
const subscribe = channel => listener => {
    const forward = (_event, ...args) => listener(...args);
    ipcRenderer.on(channel, forward);
    return () => ipcRenderer.off(channel, forward);
};
contextBridge.exposeInMainWorld("edex", {
    platform: process.platform,
    init: invoke("init"), settings: invoke("settings"), refresh: invoke("refresh"),
    action: invoke("action"), sample: invoke("sample"), network: invoke("network"), lookup: invoke("lookup"),
    list: invoke("list"), open: invoke("open"), save: invoke("save"), release: invoke("release"),
    external: invoke("external"), changed: subscribe("directory-changed"), onReload: subscribe("reload-ui"),
    terminalReady: invoke("terminal-ready"), output: subscribe("output"),
    parsed: receipt => ipcRenderer.send("parsed", receipt),
    input: (data, binary) => ipcRenderer.send("input", data, binary),
    resize: (cols, rows) => ipcRenderer.send("resize", cols, rows),
    copy: invoke("copy"), paste: invoke("paste")
});
