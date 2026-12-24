class FilesystemDisplay {
    constructor(opts) {
        if (!opts.parentId) throw "Missing options";

        this.cwd = [];
        this.cwd_path = null;
        this.iconcolor = "currentColor";
        this._formatBytes = require("pretty-bytes").default;
        this.fileIconsMatcher = require("../assets/misc/file-icons-match.js");
        this.icons = require("../assets/icons/file-icons.json");
        this.edexIcons = {
            theme: {
                width: 24,
                height: 24,
                svg: '<path d="M 17.9994,3.99805L 17.9994,2.99805C 17.9994,2.44604 17.5514,1.99805 16.9994,1.99805L 4.9994,1.99805C 4.4474,1.99805 3.9994,2.44604 3.9994,2.99805L 3.9994,6.99805C 3.9994,7.55005 4.4474,7.99805 4.9994,7.99805L 16.9994,7.99805C 17.5514,7.99805 17.9994,7.55005 17.9994,6.99805L 17.9994,5.99805L 18.9994,5.99805L 18.9994,9.99805L 8.9994,9.99805L 8.9994,20.998C 8.9994,21.55 9.4474,21.998 9.9994,21.998L 11.9994,21.998C 12.5514,21.998 12.9994,21.55 12.9994,20.998L 12.9994,11.998L 20.9994,11.998L 20.9994,3.99805L 17.9994,3.99805 Z"/>'
            },
            themesDir: {
                width: 24,
                height: 24,
                svg: `<path d="m9.9994 3.9981h-6c-1.105 0-1.99 0.896-1.99 2l-0.01 12c0 1.104 0.895 2 2 2h16c1.104 0 2-0.896 2-2v-9.9999c0-1.104-0.896-2-2-2h-8l-1.9996-2z" stroke-width=".2"/><path stroke-linejoin="round" d="m18.8 9.3628v-0.43111c0-0.23797-0.19314-0.43111-0.43111-0.43111h-5.173c-0.23797 0-0.43111 0.19313-0.43111 0.43111v1.7244c0 0.23797 0.19314 0.43111 0.43111 0.43111h5.1733c0.23797 0 0.43111-0.19314 0.43111-0.43111v-0.43111h0.43111v1.7244h-4.3111v4.7422c0 0.23797 0.19314 0.43111 0.43111 0.43111h0.86221c0.23797 0 0.43111-0.19314 0.43111-0.43111v-3.879h3.449v-3.4492z" stroke-width=".086221" fill="var(--color_light_black)"/>`
            },
            kblayout: {
                width: 24,
                height: 24,
                svg: '<path d="M 18.9994,9.99807L 16.9994,9.99807L 16.9994,7.99807L 18.9994,7.99807M 18.9994,12.9981L 16.9994,12.9981L 16.9994,10.9981L 18.9994,10.9981M 15.9994,9.99807L 13.9994,9.99807L 13.9994,7.99807L 15.9994,7.99807M 15.9994,12.9981L 13.9994,12.9981L 13.9994,10.9981L 15.9994,10.9981M 15.9994,16.9981L 7.99941,16.9981L 7.99941,14.9981L 15.9994,14.9981M 6.99941,9.99807L 4.99941,9.99807L 4.99941,7.99807L 6.99941,7.99807M 6.99941,12.9981L 4.99941,12.9981L 4.99941,10.9981L 6.99941,10.9981M 7.99941,10.9981L 9.99941,10.9981L 9.99941,12.9981L 7.99941,12.9981M 7.99941,7.99807L 9.99941,7.99807L 9.99941,9.99807L 7.99941,9.99807M 10.9994,10.9981L 12.9994,10.9981L 12.9994,12.9981L 10.9994,12.9981M 10.9994,7.99807L 12.9994,7.99807L 12.9994,9.99807L 10.9994,9.99807M 19.9994,4.99807L 3.99941,4.99807C 2.89441,4.99807 2.0094,5.89406 2.0094,6.99807L 1.99941,16.9981C 1.99941,18.1021 2.89441,18.9981 3.99941,18.9981L 19.9994,18.9981C 21.1034,18.9981 21.9994,18.1021 21.9994,16.9981L 21.9994,6.99807C 21.9994,5.89406 21.1034,4.99807 19.9994,4.99807 Z"/>'
            },
            kblayoutsDir: {
                width: 24,
                height: 24,
                svg: `<path d="m9.9994 3.9981h-6c-1.105 0-1.99 0.896-1.99 2l-0.01 12c0 1.104 0.895 2 2 2h16c1.104 0 2-0.896 2-2v-9.9999c0-1.104-0.896-2-2-2h-8l-1.9996-2z" stroke-width=".2"/><path stroke-linejoin="round" d="m17.48 11.949h-1.14v-1.14h1.14m0 2.8499h-1.14v-1.14h1.14m-1.7099-0.56999h-1.14v-1.14h1.14m0 2.8499h-1.14v-1.14h1.14m0 3.4199h-4.56v-1.14h4.56m-5.13-2.85h-1.1399v-1.14h1.14m0 2.8499h-1.1399v-1.14h1.14m0.56998 0h1.14v1.14h-1.14m0-2.8499h1.14v1.14h-1.14m1.7099 0.56999h1.14v1.14h-1.14m0-2.8499h1.14v1.14h-1.14m5.13-2.8494h-9.1199c-0.62982 0-1.1343 0.51069-1.1343 1.14l-0.0057 5.6998c0 0.62925 0.51013 1.14 1.14 1.14h9.1196c0.62925 0 1.14-0.5107 1.14-1.14v-5.6998c0-0.62926-0.5107-1.14-1.14-1.14z" stroke-width="0.114" fill="var(--color_light_black)"/>`
            },
            settings: {
                width: 24,
                height: 24,
                svg: '<path d="M 11.9994,15.498C 10.0664,15.498 8.49939,13.931 8.49939,11.998C 8.49939,10.0651 10.0664,8.49805 11.9994,8.49805C 13.9324,8.49805 15.4994,10.0651 15.4994,11.998C 15.4994,13.931 13.9324,15.498 11.9994,15.498 Z M 19.4284,12.9741C 19.4704,12.6531 19.4984,12.329 19.4984,11.998C 19.4984,11.6671 19.4704,11.343 19.4284,11.022L 21.5414,9.36804C 21.7294,9.21606 21.7844,8.94604 21.6594,8.73004L 19.6594,5.26605C 19.5354,5.05005 19.2734,4.96204 19.0474,5.04907L 16.5584,6.05206C 16.0424,5.65607 15.4774,5.32104 14.8684,5.06903L 14.4934,2.41907C 14.4554,2.18103 14.2484,1.99805 13.9994,1.99805L 9.99939,1.99805C 9.74939,1.99805 9.5434,2.18103 9.5054,2.41907L 9.1304,5.06805C 8.52039,5.32104 7.95538,5.65607 7.43939,6.05206L 4.95139,5.04907C 4.7254,4.96204 4.46338,5.05005 4.33939,5.26605L 2.33939,8.73004C 2.21439,8.94604 2.26938,9.21606 2.4574,9.36804L 4.5694,11.022C 4.5274,11.342 4.49939,11.6671 4.49939,11.998C 4.49939,12.329 4.5274,12.6541 4.5694,12.9741L 2.4574,14.6271C 2.26938,14.78 2.21439,15.05 2.33939,15.2661L 4.33939,18.73C 4.46338,18.946 4.7254,19.0341 4.95139,18.947L 7.4404,17.944C 7.95639,18.34 8.52139,18.675 9.1304,18.9271L 9.5054,21.577C 9.5434,21.8151 9.74939,21.998 9.99939,21.998L 13.9994,21.998C 14.2484,21.998 14.4554,21.8151 14.4934,21.577L 14.8684,18.9271C 15.4764,18.6741 16.0414,18.34 16.5574,17.9431L 19.0474,18.947C 19.2734,19.0341 19.5354,18.946 19.6594,18.73L 21.6594,15.2661C 21.7844,15.05 21.7294,14.78 21.5414,14.6271L 19.4284,12.9741 Z"/>'
            }
        };

        const container = document.getElementById(opts.parentId);
        container.innerHTML = `
            <h3 class="title"><p>FILESYSTEM</p><p id="fs_disp_title_dir"></p></h3>
            <div id="fs_disp_container">
            </div>
            <div id="fs_space_bar">
                <h1>EXIT DISPLAY</h1>
                <h3>Calculating available space...</h3><progress value="100" max="100"></progress>
            </div>`;
        this.filesContainer = document.getElementById("fs_disp_container");
        this.space_bar = {
            text: document.querySelector("#fs_space_bar > h3"),
            bar: document.querySelector("#fs_space_bar > progress")
        };
        this.generation = 0;
        this.iconsByName = new Map();
        this.dirty = new Set();
        window.addEventListener("beforeunload", event => {
            if (!this.dirty.size) return;
            event.preventDefault();
            event.returnValue = false;
        });
        window.edex.changed(dir => {
            if (dir === this.dirpath && !this.loading && !this.disks) this.readFS(dir, true);
        });
        document.getElementById("fs_space_bar").addEventListener("click", () => {
            if (this.disks) this.readFS(this.dirpath || window.term?.cwd);
        });
        this.filesContainer.addEventListener("scroll", () => this.drawVisible());
        window.addEventListener("resize", () => this.drawVisible(true));
    }

    followShell() {
        const terminal = window.term;
        terminal.oncwdchange = (dir, detached) => {
            if (!dir || terminal !== window.term) return;
            this.detached = detached;
            document.querySelector("#filesystem .title p").textContent = detached ? "FILESYSTEM (DETACHED)" : "FILESYSTEM";
            if (dir !== this.dirpath || this.loading || this.disks || this.failed) this.readFS(dir);
        };
    }

    async readFS(dir, quiet = false) {
        const generation = ++this.generation;
        this.loading = true;
        try {
            const {entries, parent} = await window.edex.list(dir);
            if (generation !== this.generation) return;
            this.failed = false;
            this.parent = parent;
            if (this.dirpath !== dir) this.filesContainer.scrollTop = 0;
            this.dirpath = dir;
            this.cwd = entries.sort((a, b) => Number(b.category === "dir") - Number(a.category === "dir") ||
                a.name.localeCompare(b.name));
            this.render(this.cwd, false, quiet);
            this.reCalculateDiskUsage(dir, generation);
        } catch (error) {
            if (generation !== this.generation) return;
            this.failed = true;
            this.disks = false;
            this.cwd = [];
            this.rows = null;
            const hadFocus = this.filesContainer.contains(document.activeElement);
            this.filesContainer.classList.remove("disks");
            this.filesContainer.replaceChildren();
            const button = (label, action) => {
                const control = document.createElement("button");
                control.textContent = label;
                control.addEventListener("click", action);
                this.filesContainer.append(control);
            };
            button("Retry", () => this.readFS(dir));
            // The main process still recognizes the last successful directory
            // and its parent, even if this request lost a race with a rename.
            const back = this.dirpath === dir ? this.parent : this.dirpath;
            if (back && back !== dir) button("Back", () => this.readFS(back));
            button("Disks", () => this.readDevices());
            if (hadFocus) this.filesContainer.firstElementChild.focus();
            document.getElementById("fs_disp_title_dir").textContent = `Cannot read ${dir}`;
            this.space_bar.text.textContent = error.message;
            this.space_bar.bar.value = 0;
        } finally {
            if (generation === this.generation) {
                this.loading = false;
                window.activeFuzzyFinder?.refresh();
            }
        }
    }

    toggleListview() {
        window.settings.fsListView = document.getElementById("filesystem").classList.toggle("list-view");
        this.drawVisible(true);
    }
    toggleHidedotfiles() {
        window.settings.hideDotfiles = document.getElementById("filesystem").classList.toggle("hideDotfiles");
        if (!this.disks && !this.failed) this.render(this.cwd);
    }
    async readDevices() {
        const generation = ++this.generation;
        this.loading = true;
        try {
            const devices = await window.si.blockDevices();
            if (this.generation !== generation) return;
            this.failed = false;
            this.render(devices.filter(d => d.mount).map(d => ({
                name: d.label || d.mount, path: d.mount, category: "dir",
                type: d.removable ? "usb" : d.type === "rom" ? "rom" : "disk"
            })), true);
        } catch (error) {
            if (generation === this.generation) this.warning(error);
        } finally {
            if (generation === this.generation) {
                this.loading = false;
                window.activeFuzzyFinder?.refresh();
            }
        }
    }
    render(entries, disks = false, quiet = false) {
        this.disks = disks;
        document.getElementById("fs_disp_title_dir").textContent = disks ? "Showing available block devices" : this.dirpath;
        this.filesContainer.classList.toggle("disks", disks);
        this.rows = disks ? entries : [
            {name: "Disks", type: "showDisks"}, {name: "..", type: "up", path: this.parent},
            ...entries.filter(e => !e.hidden || !window.settings.hideDotfiles)
        ];
        this.drawVisible(true);
        if (!this.loading) window.activeFuzzyFinder?.refresh();
        if (!quiet) window.audioManager.folder.play();
    }

    // The first rendered item starts at its real grid row. An empty final cell
    // preserves scroll height without constructing every file's SVG.
    drawVisible(force = false) {
        if (!this.rows) return;
        const container = this.filesContainer;
        if (getComputedStyle(container.parentElement).display === "none") {
            container.replaceChildren();
            this.first = undefined;
            return;
        }
        // Rows from a wider layout can force extra implicit columns into
        // gridTemplateColumns. Keep only the last row positioned while we
        // measure, so Chromium retains the scroll range and focused element.
        if (force) {
            for (const child of container.children) {
                if (child !== container.lastElementChild) child.style.gridRowStart = "";
            }
        }
        const css = getComputedStyle(container);
        const pitch = parseFloat(css.gridAutoRows) + parseFloat(css.rowGap);
        const columns = Math.max(1, css.gridTemplateColumns.split(" ").length);
        const virtual = !this.disks && pitch > 0 && container.clientHeight > 0;
        const first = virtual ? Math.max(0, Math.min(Math.ceil(this.rows.length / columns) - 1,
            Math.floor(container.scrollTop / pitch) - 1)) : 0;
        const last = virtual ? first + Math.ceil(container.clientHeight / pitch) + 3 : Infinity;
        if (!force && this.first === first) return;
        this.first = first;
        const focused = document.activeElement;
        const restore = focused.parentElement === container;
        const previousIndex = Number(focused.dataset.rowIndex) || 0;
        let replacement;
        const nodes = document.createDocumentFragment();
        const end = Math.min(this.rows.length, last * columns);
        for (let index = first * columns; index < end; index++) {
            const row = this.rows[index];
            const block = document.createElement("div");
            if (virtual) block.style.gridRowStart = Math.floor(index / columns) + 1;
            block.className = `fs_disp_${row.type}` + (row.hidden ? " hidden" : "");
            let icon = this.edexIcons[row.type.replace(/^edex-/, "")] || this.icons[row.type];
            let label = row.type;
            if (row.type === "file" || row.type === "dir") {
                if (!this.iconsByName.has(row.name)) {
                    if (this.iconsByName.size >= 4096) this.iconsByName.delete(this.iconsByName.keys().next().value);
                    this.iconsByName.set(row.name, this.fileIconsMatcher(row.name));
                }
                const name = this.iconsByName.get(row.name);
                if (name && this.icons[name]) {
                    icon = this.icons[name];
                    label = row.type === "dir" ? "folder" : name.replace(/^icon-/, "");
                }
            }
            icon ||= this.icons.other;
            block.innerHTML = `<svg viewBox="0 0 ${icon.width} ${icon.height}" fill="${this.iconcolor}">${icon.svg}</svg>`;
            const details = [row.name, label, row.size == null ? "--" : this._formatBytes(row.size),
                row.lastAccessed == null ? "--" : new Date(row.lastAccessed).toLocaleString()];
            details.forEach((value, i) => {
                const heading = document.createElement(i === 0 ? "h3" : "h4");
                heading.textContent = value;
                block.append(heading);
            });
            block.title = row.name;
            block.dataset.rowKey = row.path ?? row.type;
            block.dataset.rowIndex = index;
            if (restore && block.dataset.rowKey === focused.dataset.rowKey) replacement = block;
            block.tabIndex = 0;
            block.setAttribute("role", "button");
            block.setAttribute("aria-label", row.name);
            block.addEventListener("keydown", e => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                if (!e.repeat) this.activate(row, e).catch(error => this.warning(error));
            });
            block.addEventListener("click", e => this.activate(row, e).catch(error => this.warning(error)));
            nodes.append(block);
        }
        if (end < this.rows.length) {
            const spacer = document.createElement("div");
            spacer.style.gridRowStart = Math.ceil(this.rows.length / columns);
            spacer.style.visibility = "hidden";
            nodes.append(spacer);
        }
        container.replaceChildren(nodes);
        if (restore && end > first * columns) {
            // Keep focus in the current viewport if the old entry disappeared.
            const index = Math.max(first * columns, Math.min(previousIndex, end - 1));
            (replacement || container.children[index - first * columns]).focus({preventScroll:true});
        }
    }

    quote(file) {
        if (/[\x00-\x1f\x7f]/.test(file)) throw Error("Cannot insert a path containing control characters.");
        const shell = (window.profile.shell || window.profile.settings.shell).split(/[/\\]/).pop().toLowerCase();
        if (/^(powershell|pwsh)(\.exe)?$/.test(shell)) return `'${file.replaceAll("'", "''")}'`;
        if (/^cmd(\.exe)?$/.test(shell)) {
            if (/[%!"]/.test(file)) throw Error("Cannot safely insert this path in cmd.");
            return `"${file}"`;
        }
        return "'" + file.replaceAll("'", "'\\''") + "'";
    }
    insertPath(file) {
        try { window.term?.write(this.quote(file)); }
        catch (error) { this.warning(error); }
    }
    async activate(row, event) {
        if (this.loading) return;
        if (row.type === "showDisks") return this.readDevices();
        if (!row.path) return;
        const mods = window.keyboard.container.dataset;
        if (row.type !== "up" && (event.ctrlKey || mods.isCtrlOn === "true")) return window.edex.external(row.path);
        if (event.shiftKey || mods.isShiftOn === "true") return this.insertPath(row.path);
        if (row.category === "dir" || row.type === "up") {
            // The foreground program may be reading a password, command or
            // confirmation. Browsing never writes to its input stream.
            return this.readFS(row.path);
        } else if (row.type === "edex-settings") return window.openSettings();
        else if (row.type === "edex-shortcuts") window.openShortcutsHelp();
        else if (row.type === "edex-theme") return window.themeChanger(row.name.slice(0, -5));
        else if (row.type === "edex-kblayout") window.remakeKeyboard(row.name.slice(0, -5));
        else if (row.category === "file") return this.openFile(row);
        else this.warning(new Error("Links and special files cannot be opened here. Shift+click to insert the path into the terminal."));
    }
    async reCalculateDiskUsage(dir, generation) {
        this.space_bar.bar.removeAttribute("value");
        this.space_bar.text.textContent = "Calculating available space...";
        const volumes = await window.si.fsSize().catch(() => []);
        if (generation !== this.generation) return;
        const sep = window.edex.platform === "win32" ? "\\" : "/";
        const matches = volumes.filter(({mount}) => mount && (dir === mount ||
            dir.startsWith(mount.endsWith(sep) ? mount : mount + sep)));
        this.renderDiskUsage(matches.sort((a, b) => b.mount.length - a.mount.length)[0]);
    }
    renderDiskUsage(volume) {
        const usage = Number.isFinite(volume?.use) ? volume.use :
            volume?.size > 0 ? volume.used * 100 / volume.size : NaN;
        if (!Number.isFinite(usage) || usage < 0 || usage > 100) {
            this.space_bar.text.textContent = "Usage unavailable.";
            this.space_bar.bar.value = 0;
            return;
        }
        const mount = volume.mount.length < 18 ? volume.mount : "…" + volume.mount.slice(-16);
        this.space_bar.text.textContent = `Mount ${mount} used ${Math.round(usage)}%`;
        this.space_bar.bar.value = Math.round(usage);
    }
    warning(error) {
        new Modal({type: "warning", title: "Filesystem", message: error.message});
    }
    async openFile(row) {
        let file;
        try {
            file = await window.edex.open(row.path);
            const release = () => window.edex.release(file.id);
            if (file.kind === "text") this.edit(row.name, file, release);
            else if (file.kind === "pdf") {
                window.pdfjsLib ??= await import("edex://ui/dist/pdf.mjs");
                let reader;
                const modal = new Modal({
                    type: "custom", title: row.name,
                    html: `<div><div class="pdf_options">
                        <button class="zoom_in">+</button><button class="zoom_out">−</button>
                        <button class="previous_page">‹</button>
                        <span>Page: <span class="page_num"></span> / <span class="page_count"></span></span>
                        <button class="next_page">›</button></div>
                        <div class="pdf_container fsDisp_mediaDisp"><canvas class="pdf_canvas"></canvas></div></div>`
                }, () => { reader?.dispose(); release(); });
                reader = new DocReader({modalId: modal.id, path: file.url});
            } else this.openMedia({...row, type: file.kind}, file.url, release);
        } catch (error) {
            if (file) window.edex.release(file.id);
            this.warning(error);
        }
    }
    edit(name, file, release) {
        let saving = false;
        const modal = new Modal({
            type: "custom", title: name,
            html: `<textarea rows="24" cols="90" spellcheck="false"></textarea><h5 role="status"></h5>`,
            beforeClose: () => !saving && (!changed() || window.confirm("Discard unsaved changes?")),
            buttons: [{label: "Save to Disk", action: save}]
        }, () => {
            this.dirty.delete(file.id);
            release();
        });
        const field = modal.element.querySelector("textarea");
        const status = modal.element.querySelector('[role="status"]');
        field.value = file.text;
        let original = field.value;
        const changed = () => field.value !== original;
        const track = () => {
            if (changed() || saving) this.dirty.add(file.id);
            else this.dirty.delete(file.id);
        };
        const newlines = new Set(file.text.match(/\r\n?|\n/g));
        const newline = newlines.values().next().value || "\n";
        field.addEventListener("input", () => {
            track();
            status.textContent = changed() ? "Unsaved changes" : "";
        });
        field.setAttribute("aria-label", name);
        field.focus();
        async function save() {
            if (saving) return;
            if (changed() && newlines.size > 1) {
                status.textContent = "Mixed line endings. Use an external editor to preserve them.";
                return;
            }
            saving = true;
            track();
            const snapshot = field.value;
            status.textContent = "Saving…";
            try {
                const text = changed() ? snapshot.replaceAll("\n", newline) : file.text;
                await window.edex.save(file.id, text);
                original = snapshot;
                file.text = text;
                status.textContent = changed() ? "Unsaved changes" : "File saved.";
            } catch (error) {
                status.textContent = `Save failed: ${error.message}`;
            } finally {
                saving = false;
                track();
            }
        }
    }
    openMedia(block, url, release) {
            let html;
            switch (block.type) {
                case "image":
                    html = `<img class="fsDisp_mediaDisp" draggable="false"><h5 role="status" hidden></h5>`;
                    break;
                case "audio":
                    html = `<div>
                                <div class="media_container" data-fullscreen="false">
                                    <audio class="media fsDisp_mediaDisp" preload="auto">
                                        <source src="${url}">
                                        Unsupported audio format!
                                    </audio>
                                    <div class="media_controls" data-state="hidden">
                                        <div class="playpause media_button" data-state="play">
                                            <svg viewBox="0 0 ${this.icons["play"].width} ${this.icons["play"].height}" fill="${this.iconcolor}">
                                                ${this.icons["play"].svg}
                                            </svg>
                                        </div>
                                        <div class="progress_container">
                                            <div class="progress">
                                                <span class="progress_bar"></span>
                                            </div>
                                        </div>
                                        <div class="media_time">00:00:00</div>
                                        <div class="volume_icon">
                                            <svg viewBox="0 0 ${this.icons["volume"].width} ${this.icons["volume"].height}" fill="${this.iconcolor}">
                                                ${this.icons["volume"].svg}
                                            </svg>
                                        </div>
                                        <div class="volume">
                                            <div class="volume_bkg"></div>
                                            <div class="volume_bar"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>`;
                    break;
                case "video":
                    html = `<div>
                                <div class="media_container" data-fullscreen="false">
                                    <video class="media fsDisp_mediaDisp" preload="auto">
                                        <source src="${url}">
                                        Unsupported video format!
                                    </video>
                                    <div class="media_controls" data-state="hidden">
                                        <div class="playpause media_button" data-state="play">
                                            <svg viewBox="0 0 ${this.icons["play"].width} ${this.icons["play"].height}" fill="${this.iconcolor}">
                                                ${this.icons["play"].svg}
                                            </svg>
                                        </div>
                                        <div class="progress_container">
                                            <div class="progress">
                                                <span class="progress_bar"></span>
                                            </div>
                                        </div>
                                        <div class="media_time">00:00:00</div>
                                        <div class="volume_icon">
                                            <svg viewBox="0 0 ${this.icons["volume"].width} ${this.icons["volume"].height}" fill="${this.iconcolor}">
                                                ${this.icons["volume"].svg}
                                            </svg>
                                        </div>
                                        <div class="volume">
                                            <div class="volume_bkg"></div>
                                            <div class="volume_bar"></div>
                                        </div>
                                        <div class="fs media_button" data-state="go-fullscreen">
                                            <svg viewBox="0 0 ${this.icons["fullscreen"].width} ${this.icons["fullscreen"].height}" fill="${this.iconcolor}">
                                                ${this.icons["fullscreen"].svg}
                                            </svg>
                                        </div>
                                    </div>
                                </div>
                            </div>`;
                    break;
                default:
                    throw new Error("Unknown media type " + block.type);
            }

            let player;
            const newModal = new Modal({
                type: "custom",
                title: block.name,
                html
            }, () => { player?.dispose(); release(); });
            if (block.type === "image") {
                const image = newModal.element.querySelector("img");
                image.alt = block.name;
                image.addEventListener("error", () => {
                    image.hidden = true;
                    const status = newModal.element.querySelector('[role="status"]');
                    status.hidden = false;
                    status.textContent = "Cannot display this image. The file may be damaged or unsupported.";
                }, {once:true});
                image.src = url;
            }
            if (block.type === "audio" || block.type === "video") {
                player = new MediaPlayer({
                    modalId: newModal.id,
                    path: block.path,
                    type: block.type
                });
            }
    }
}

module.exports = {
    FilesystemDisplay
};
