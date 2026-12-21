class UpdateChecker {
    constructor() {
        if (!window.settings.onlineServices) return;
        window.edex.network("update").then(version => {
            if (version) new Modal({
                type: "custom", title: `eDEX-UI ${version} is available`, html: "",
                buttons: [{label: "Open GitHub releases", action: () => window.edex.action("release")}]
            });
        }).catch(console.warn);
    }
}
module.exports = { UpdateChecker };
