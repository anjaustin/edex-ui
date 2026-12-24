class Keyboard {
    constructor(opts) {
        if (!opts.layout || !opts.container) throw "Missing options";

        const layout = structuredClone(opts.layout);
        this.ctrlseq = ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""];
        this.container = document.getElementById(opts.container);
        const listeners = new AbortController();
        const touches = new Set();
        const highlight = (key, pressed) => {
            clearTimeout(key.blinkTimeout);
            key.classList.remove("active", "blink");
            if (window.passwordMode === "true") return;
            key.classList.add(pressed ? "active" : "blink");
            if (!pressed) key.blinkTimeout = setTimeout(() => key.classList.remove("blink"), 100);
        };
        const releaseKeys = () => {
            touches.clear();
            this.container.querySelectorAll(".keyboard_key").forEach(key => {
                clearTimeout(key.blinkTimeout);
                clearTimeout(key.holdTimeout);
                clearInterval(key.holdInterval);
                key.classList.remove("active", "blink");
            });
            for (const mod of ["isCtrlOn", "isAltOn", "isShiftOn"]) this.container.dataset[mod] = false;
            for (const name of Object.keys(this.container.dataset)) {
                if (name.startsWith("isNext")) delete this.container.dataset[name];
            }
        };
        this.dispose = () => {
            listeners.abort();
            releaseKeys();
        };

        this.linkedToTerm = true;
        const target = () => this.linkedToTerm ? window.term : document.activeElement;
        this.detach = () => {
            releaseKeys();
            this.linkedToTerm = false;
        };
        this.attach = () => {
            releaseKeys();
            this.linkedToTerm = true;
        };

        // Set default keyboard properties
        for (const name of Object.keys(this.container.dataset)) {
            if (name.startsWith("isNext")) delete this.container.dataset[name];
        }
        this.container.dataset.isShiftOn = false;
        this.container.dataset.isCapsLckOn = false;
        this.container.dataset.isAltOn = false;
        this.container.dataset.isCtrlOn = false;
        this.container.dataset.isFnOn = false;

        this.container.dataset.passwordMode = window.passwordMode || "false";

        // Build arrays for enabling keyboard shortcuts
        this._shortcuts = {
            CtrlAltShift: [],
            CtrlAlt: [],
            CtrlShift: [],
            AltShift: [],
            Ctrl: [],
            Alt: [],
            Shift: []
        };
        window.shortcuts.forEach(scut => {
            let cut = Object.assign({}, scut);
            let mods = cut.trigger.split("+");
            cut.trigger = mods.pop();

            let order = ["Ctrl", "Alt", "Shift"];
            mods.sort((a, b) => {
                return order.indexOf(a) - order.indexOf(b);
            });

            let cat = mods.join("");
            if (!Array.isArray(this._shortcuts[cat])) return;
            this._shortcuts[cat].push(cut);
        });

        // Parse keymap and create DOM
        Object.keys(layout).forEach(row => {
            const rowElement = document.createElement("div");
            rowElement.className = "keyboard_row";
            rowElement.id = row;
            this.container.append(rowElement);
            layout[row].forEach(keyObj => {

                let key = document.createElement("div");
                key.setAttribute("class", "keyboard_key");

                if (keyObj.cmd === " ") {
                    key.setAttribute("id", "keyboard_spacebar");
                } else if (keyObj.cmd === "\r") {
                    key.setAttribute("class", "keyboard_key keyboard_enter");
                    key.append(document.createElement("h1"));
                    key.firstChild.textContent = keyObj.name;
                } else {
                    ["altshift_name", "fn_name", "alt_name", "shift_name", "name"].forEach((name, i) => {
                        const label = document.createElement(`h${5-i}`);
                        label.textContent = keyObj[name] || "";
                        key.append(label);
                    });
                }

                // Icon support, overrides previously defined innerHTML
                // Arrow and other icons
                let icon = null;
                if (keyObj.name.startsWith("ESCAPED|-- ICON: ")) {
                    keyObj.name = keyObj.name.substr(17);
                    switch(keyObj.name) {
                        case "ARROW_UP":
                            icon = `<svg viewBox="0 0 24.00 24.00"><path fill-opacity="1" d="m12.00004 7.99999 4.99996 5h-2.99996v4.00001h-4v-4.00001h-3z"/><path stroke-linejoin="round" fill-opacity="0.65" d="m4 3h16c1.1046 0 1-0.10457 1 1v16c0 1.1046 0.1046 1-1 1h-16c-1.10457 0-1 0.1046-1-1v-16c0-1.10457-0.10457-1 1-1zm0 1v16h16v-16z"/></svg>`;
                            break;
                        case "ARROW_LEFT":
                            icon = `<svg viewBox="0 0 24.00 24.00"><path fill-opacity="1" d="m7.500015 12.499975 5-4.99996v2.99996h4.00001v4h-4.00001v3z"/><path stroke-linejoin="round" fill-opacity="0.65" d="m4 3h16c1.1046 0 1-0.10457 1 1v16c0 1.1046 0.1046 1-1 1h-16c-1.10457 0-1 0.1046-1-1v-16c0-1.10457-0.10457-1 1-1zm0 1v16h16v-16z"/></svg>`;
                            break;
                        case "ARROW_DOWN":
                            icon = `<svg viewBox="0 0 24.00 24.00"><path fill-opacity="1" d="m12 17-4.99996-5h2.99996v-4.00001h4v4.00001h3z"/><path stroke-linejoin="round" fill-opacity="0.65" d="m4 3h16c1.1046 0 1-0.10457 1 1v16c0 1.1046 0.1046 1-1 1h-16c-1.10457 0-1 0.1046-1-1v-16c0-1.10457-0.10457-1 1-1zm0 1v16h16v-16z"/></svg>`;
                            break;
                        case "ARROW_RIGHT":
                            icon = `<svg viewBox="0 0 24.00 24.00"><path fill-opacity="1" d="m16.500025 12.500015-5 4.99996v-2.99996h-4.00001v-4h4.00001v-3z"/><path stroke-linejoin="round" fill-opacity="0.65" d="m4 3h16c1.1046 0 1-0.10457 1 1v16c0 1.1046 0.1046 1-1 1h-16c-1.10457 0-1 0.1046-1-1v-16c0-1.10457-0.10457-1 1-1zm0 1v16h16v-16z"/></svg>`;
                            break;
                        default:
                            icon = `<svg viewBox="0 0 24.00 24.00"><path fill="#ff0000" fill-opacity="1" d="M 8.27125,2.9978L 2.9975,8.27125L 2.9975,15.7275L 8.27125,21.0012L 15.7275,21.0012C 17.485,19.2437 21.0013,15.7275 21.0013,15.7275L 21.0013,8.27125L 15.7275,2.9978M 9.10125,5L 14.9025,5L 18.9988,9.10125L 18.9988,14.9025L 14.9025,18.9988L 9.10125,18.9988L 5,14.9025L 5,9.10125M 9.11625,7.705L 7.705,9.11625L 10.5912,12.0025L 7.705,14.8825L 9.11625,16.2937L 12.0025,13.4088L 14.8825,16.2937L 16.2938,14.8825L 13.4087,12.0025L 16.2938,9.11625L 14.8825,7.705L 12.0025,10.5913"/></svg>`;
                    }

                    key.innerHTML = icon;
                }

                // Legacy layouts assign control tokens by physical position.
                // Keep literal mappings supplied by custom layouts.
                if (/^[a-z]$/i.test(keyObj.cmd) && /^(?:~~~CTRLSEQ\d+~~~|\r)$/.test(keyObj.ctrl_cmd)) {
                    delete keyObj.ctrl_cmd;
                }
                Object.keys(keyObj).forEach(property => {
                    for (let i = 1; i < this.ctrlseq.length; i++) {
                        keyObj[property] = keyObj[property].replace("~~~CTRLSEQ"+i+"~~~", this.ctrlseq[i]);
                    }
                    if (property.endsWith("cmd")) {
                        key.dataset[property] = keyObj[property];
                    }
                });

                // Only translate the conventional layout keys. Literal Ctrl+H
                // and custom sequences on other keys keep their original bytes.
                if (keyObj.name === "BACK" && keyObj.cmd === "\b") key.dataset.special = "backspace";
                if (keyObj.name.startsWith("ARROW_") && /^\x1bO[ABCD]$/.test(key.dataset.cmd)) {
                    key.dataset.special = "arrow";
                }
                rowElement.appendChild(key);
            });
        });

        this.container.childNodes.forEach(row => {
            row.childNodes.forEach(key => {

                let enterElements = document.querySelectorAll(".keyboard_enter");

                if (key.attributes["class"].value.endsWith("keyboard_enter")) {
                    // The enter key is divided in two dom elements, so we bind their animations here

                    key.onmousedown = e => {
                        this.pressKey(key);
                        enterElements.forEach(key => highlight(key, true));

                        // Keep focus on the terminal
                        if (window.keyboard.linkedToTerm) window.term?.term.focus();
                        if (this.container.dataset.passwordMode == "false")
                            window.audioManager.granted.play();
                        e.preventDefault();
                    };
                    key.onmouseup = () => {
                        clearTimeout(key.holdTimeout);
                        clearInterval(key.holdInterval);

                        enterElements.forEach(key => highlight(key, false));
                    };
                } else {
                    key.onmousedown = e => {
                        if (/^ESCAPED\|-- (CTRL|SHIFT|ALT){1}.*/.test(key.dataset.cmd)) {
                            let cmd = key.dataset.cmd.substr(11);
                            if (cmd.startsWith("CTRL")) {
                                this.container.dataset.isCtrlOn = "true";
                            }
                            if (cmd.startsWith("SHIFT")) {
                                this.container.dataset.isShiftOn = "true";
                            }
                            if (cmd.startsWith("ALT")) {
                                this.container.dataset.isAltOn = "true";
                            }
                        } else {
                            const owner = target();
                            const repeat = this.pressKey(key);
                            if (owner && owner === target() && repeat !== false &&
                                this.container.dataset.isCtrlOn !== "true" && !key.dataset.cmd.startsWith("ESCAPED|-- ")) {
                                clearTimeout(key.holdTimeout);
                                clearInterval(key.holdInterval);
                                key.holdTimeout = setTimeout(() => {
                                    key.holdInterval = setInterval(() => {
                                        if (owner !== target() || this.pressKey(key) === false) clearInterval(key.holdInterval);
                                    }, 70);
                                }, 400);
                            }
                        }

                        // Keep focus on the terminal
                        if (window.keyboard.linkedToTerm) window.term?.term.focus();
                        if(this.container.dataset.passwordMode == "false")
                            window.audioManager.stdin.play();
                        e.preventDefault();
                    };
                    key.onmouseup = e => {
                        if (/^ESCAPED\|-- (CTRL|SHIFT|ALT){1}.*/.test(key.dataset.cmd)) {
                            let cmd = key.dataset.cmd.substr(11);
                            if (cmd.startsWith("CTRL")) {
                                this.container.dataset.isCtrlOn = "false";
                            }
                            if (cmd.startsWith("SHIFT")) {
                                this.container.dataset.isShiftOn = "false";
                            }
                            if (cmd.startsWith("ALT")) {
                                this.container.dataset.isAltOn = "false";
                            }
                        } else {
                            clearTimeout(key.holdTimeout);
                            clearInterval(key.holdInterval);
                        }

                        highlight(key, false);
                    };
                }

                // See #229
                key.onmouseleave = () => {
                    clearTimeout(key.holdTimeout);
                    clearInterval(key.holdInterval);
                    if (key.dataset.cmd.startsWith("ESCAPED|-- ")) key.onmouseup();
                };
            });
        });

        // Tactile multi-touch support (#100)
        this.container.addEventListener("touchstart", e => {
            e.preventDefault();
            for (let i = 0; i < e.changedTouches.length; i++) {
                const key = e.changedTouches[i].target.closest(".keyboard_key");
                if (!key || touches.has(key)) continue;
                touches.add(key);
                highlight(key, true);
                key.onmousedown(e);
            }
        }, { signal: listeners.signal });
        let dropKeyTouchHandler = e => {
            e.preventDefault();
            for (let i = 0; i < e.changedTouches.length; i++) {
                const key = e.changedTouches[i].target.closest(".keyboard_key");
                if (!touches.delete(key)) continue;
                key.onmouseup(e);
            }
        };
        this.container.addEventListener("touchend", dropKeyTouchHandler, { signal: listeners.signal });
        this.container.addEventListener("touchcancel", dropKeyTouchHandler, { signal: listeners.signal });

        // Bind actual keyboard actions to on-screen animations (for use without a touchscreen)
        let findKey = e => {
            // Fix incorrect querySelector error
            const physkey = e.key.replace(/["\\]/g, "\\$&");

            // Find basic keys (typically letters, upper and lower-case)
            let key = document.querySelector('div.keyboard_key[data-cmd="'+physkey+'"]');
            if (key === null) key = document.querySelector('div.keyboard_key[data-shift_cmd="'+physkey+'"]');

            // Find special keys (shift, control, arrows, etc.)
            if (key === null && e.code === "ShiftLeft") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- SHIFT: LEFT"]');
            if (key === null && e.code === "ShiftRight") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- SHIFT: RIGHT"]');
            if (key === null && e.code === "ControlLeft") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- CTRL: LEFT"]');
            if (key === null && e.code === "ControlRight") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- CTRL: RIGHT"]');
            if (key === null && e.code === "AltLeft") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- FN: ON"]');
            if (key === null && e.code === "AltRight") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- ALT: RIGHT"]');
            if (key === null && e.code === "CapsLock") key = document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- CAPSLCK: ON"]');
            if (key === null && e.code === "Escape") key = document.querySelector('div.keyboard_key[data-cmd=""]');
            if (key === null && e.code === "Backspace") key = document.querySelector('div.keyboard_key[data-cmd=""]');
            if (key === null && e.code === "ArrowUp") key = document.querySelector('div.keyboard_key[data-cmd="OA"]');
            if (key === null && e.code === "ArrowLeft") key = document.querySelector('div.keyboard_key[data-cmd="OD"]');
            if (key === null && e.code === "ArrowDown") key = document.querySelector('div.keyboard_key[data-cmd="OB"]');
            if (key === null && e.code === "ArrowRight") key = document.querySelector('div.keyboard_key[data-cmd="OC"]');
            if (key === null && e.code === "Enter") key = document.querySelectorAll('div.keyboard_key.keyboard_enter');

            // Find "rare" keys (ctrl and alt symbols)
            if (key === null) key = document.querySelector('div.keyboard_key[data-ctrl_cmd="'+physkey+'"]');
            if (key === null) key = document.querySelector('div.keyboard_key[data-alt_cmd="'+physkey+'"]');

            return key;
        };

        this.keydownHandler = e => {
            // See #330
            if (e.getModifierState("AltGraph") && e.code === "AltRight") {
                document.querySelector('div.keyboard_key[data-cmd="ESCAPED|-- CTRL: LEFT"]')?.setAttribute("class", "keyboard_key");
            }

            // See #440
            if (e.code === "ControlLeft" || e.code === "ControlRight") this.container.dataset.isCtrlOn = true;
            if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.container.dataset.isShiftOn = true;
            if (e.code === "AltLeft" || e.code === "AltRight") this.container.dataset.isAltOn = true;
            if (e.code === "CapsLock") this.container.dataset.isCapsLckOn = e.getModifierState("CapsLock");

            if (window.passwordMode === "true") return;
            const key = findKey(e);
            if (key === null) return;
            if (key.forEach) key.forEach(el => highlight(el, true));
            else highlight(key, true);

            // See #516
            if (e.repeat === false || (e.repeat === true && !e.code.startsWith('Shift') && !e.code.startsWith('Alt') && !e.code.startsWith('Control') && !e.code.startsWith('Caps'))) {
                window.audioManager.stdin.play();
            }
        };

        document.addEventListener("keydown", this.keydownHandler, { signal: listeners.signal });

        document.addEventListener("keyup", e => {
            // See #330
            if (e.key === "Control" && e.getModifierState("AltGraph")) return;

            // See #440
            if (e.code === "ControlLeft" || e.code === "ControlRight") this.container.dataset.isCtrlOn = false;
            if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.container.dataset.isShiftOn = false;
            if (e.code === "AltLeft" || e.code === "AltRight") this.container.dataset.isAltOn = false;

            if (window.passwordMode === "true") return;
            const key = findKey(e);
            if (key === null) return;
            if (key.forEach) key.forEach(el => highlight(el, false));
            else highlight(key, false);

            if (e.key === "Enter") window.audioManager.granted.play();
        }, { signal: listeners.signal });

        window.addEventListener("blur", releaseKeys, { signal: listeners.signal });
        document.addEventListener("focusout", releaseKeys, { signal: listeners.signal });

        // Layouts and theme CSS can change the natural width independently
        // of the viewport. Fit only overflowing rows and leave hidden layouts
        // (including the key-flash theme) alone.
        window.addEventListener("resize", () => this.fit(), {signal:listeners.signal});
        document.fonts.ready?.then(() => { if (!listeners.signal.aborted) this.fit(); });
        this.fit();
    }
    fit() {
        const keyboard = this.container;
        if (!keyboard.offsetWidth || keyboard.classList.contains("animation_state_1")) return;
        keyboard.style.removeProperty("translate");
        keyboard.style.removeProperty("scale");
        const rects = Array.from(keyboard.querySelectorAll(".keyboard_key"), k => k.getBoundingClientRect())
            .filter(rect => rect.width && rect.height);
        if (!rects.length) return;
        const left = Math.min(...rects.map(r => r.left));
        const right = Math.max(...rects.map(r => r.right));
        const panel = keyboard.getBoundingClientRect();
        const files = document.getElementById("filesystem").getBoundingClientRect();
        const start = files.width && files.left < panel.left ? Math.max(0, files.right) : 0;
        const end = files.width && files.left > panel.left ? Math.min(innerWidth, files.left) : innerWidth;
        if ((left >= start && right <= end) || end <= start) return;
        const scale = Math.min(1, (end - start) / (right - left));
        const center = panel.left + panel.width / 2;
        const offset = (start + end) / 2 - center - ((left + right) / 2 - center) * scale;
        keyboard.style.scale = `${scale} 1`;
        keyboard.style.translate = `${offset}px 0`;
    }
    pressKey(key) {
        let cmd = key.dataset.cmd || "";
        if (!this.linkedToTerm && cmd === "\x1b") {
            Modal.active?.close();
            return false;
        }

        // Keyboard shortcuts
        let shortcutsCat = "";
        if (this.container.dataset.isCtrlOn === "true") shortcutsCat += "Ctrl";
        if (this.container.dataset.isAltOn === "true") shortcutsCat += "Alt";
        if (this.container.dataset.isShiftOn === "true") shortcutsCat += "Shift";

        let shortcutsTriggered = false;

        if (this.linkedToTerm && shortcutsCat.length > 1) {
            this._shortcuts[shortcutsCat].forEach(cut => {
                if (!cut.enabled || shortcutsTriggered) return;
        
                const aliases = {plus: "+", space: " ", tab: "\t", backspace: "\b",
                    delete: "\x1b[3~", esc: "\x1b", escape: "\x1b", return: "\r", enter: "\r"};
                const name = cut.trigger.toLowerCase();
                const trig = Object.hasOwn(aliases, name) ? aliases[name] : name;

                if (cmd !== trig) return;

                if (cut.type === "app") {
                    window.useAppShortcut(cut.action);
                    shortcutsTriggered = true;
                } else if (cut.type === "shell") {
                    if (!this.linkedToTerm) return;
                    const fn = cut.linebreak ? "writelr" : "write";
                    window.term?.[fn](cut.action);
                    shortcutsTriggered = true;
                } else {
                    console.warn(`${cut.trigger} has unknown type`);
                }
            });
        }

        if (shortcutsTriggered) return false;
        if (this.linkedToTerm && !window.term) return false;

        // Modifiers
        const shifted = this.container.dataset.isShiftOn === "true";
        const caps = this.container.dataset.isCapsLckOn === "true" && /^\p{Letter}$/u.test(cmd);
        if (shifted !== caps && key.dataset.shift_cmd) cmd = key.dataset.shift_cmd;
        if (key.dataset.cmd === "ESCAPED|-- CAPSLCK: ON" && this.container.dataset.isCapsLckOn === "true") cmd = key.dataset.shift_cmd;
        if (!shifted && this.container.dataset.isCapsLckOn === "true" && key.dataset.capslck_cmd) cmd = key.dataset.capslck_cmd;
        if (this.container.dataset.isCtrlOn === "true") {
            // Control letters describe bytes, independent of the layout's key positions.
            if (key.dataset.ctrl_cmd && key.dataset.ctrl_cmd !== "\r") cmd = key.dataset.ctrl_cmd;
            else if (/^[a-z]$/i.test(key.dataset.cmd)) cmd = String.fromCharCode(key.dataset.cmd.toUpperCase().charCodeAt(0) & 31);
            else if (key.dataset.cmd === "8" || key.dataset.shift_cmd === "8") cmd = "\x7f";
            else if (key.dataset.cmd === " " || key.dataset.cmd === "2" || key.dataset.shift_cmd === "2") cmd = "\x00";
        }
        if (this.container.dataset.isAltOn === "true" && key.dataset.alt_cmd) cmd = key.dataset.alt_cmd;
        if (this.container.dataset.isAltOn === "true" && this.container.dataset.isShiftOn === "true" && key.dataset.altshift_cmd) cmd = key.dataset.altshift_cmd;
        if (this.container.dataset.isFnOn === "true" && key.dataset.fn_cmd) cmd = key.dataset.fn_cmd;
        // A change of case must leave the pending accent for the next character.
        if (cmd === "ESCAPED|-- CAPSLCK: ON" || cmd === "ESCAPED|-- CAPSLCK: OFF") {
            this.container.dataset.isCapsLckOn = cmd.endsWith(": ON");
            return true;
        }
        if (this.container.dataset.isNextCircum === "true") {
            cmd = this.addCircum(cmd);
            this.container.dataset.isNextCircum = "false";
        }
        if (this.container.dataset.isNextTrema === "true") {
            cmd = this.addTrema(cmd);
            this.container.dataset.isNextTrema = "false";
        }
        if (this.container.dataset.isNextAcute === "true") {
            cmd = this.addAcute(cmd);
            this.container.dataset.isNextAcute = "false";
        }
        if (this.container.dataset.isNextGrave === "true") {
            cmd = this.addGrave(cmd);
            this.container.dataset.isNextGrave = "false";
        }
        if (this.container.dataset.isNextCaron === "true") {
            cmd = this.addCaron(cmd);
            this.container.dataset.isNextCaron = "false";
        }
        if (this.container.dataset.isNextBar === "true") {
            cmd = this.addBar(cmd);
            this.container.dataset.isNextBar = "false";
        }
        if (this.container.dataset.isNextBreve === "true") {
            cmd = this.addBreve(cmd);
            this.container.dataset.isNextBreve = "false";
        }
        if (this.container.dataset.isNextTilde === "true") {
            cmd = this.addTilde(cmd);
            this.container.dataset.isNextTilde = "false";
        }
        if (this.container.dataset.isNextMacron === "true") {
            cmd = this.addMacron(cmd);
            this.container.dataset.isNextMacron = "false";
        }
        if (this.container.dataset.isNextCedilla === "true") {
            cmd = this.addCedilla(cmd);
            this.container.dataset.isNextCedilla = "false";
        }
        if (this.container.dataset.isNextOverring === "true") {
            cmd = this.addOverring(cmd);
            this.container.dataset.isNextOverring = "false";
        }
        if (this.container.dataset.isNextGreek === "true") {
            cmd = this.toGreek(cmd);
            this.container.dataset.isNextGreek = "false";
        }
        if (this.container.dataset.isNextIotasub === "true") {
            cmd = this.addIotasub(cmd);
            this.container.dataset.isNextIotasub = "false";
        }

        // Escaped commands
        if (cmd.startsWith("ESCAPED|-- ")) {
            cmd = cmd.substr(11);
            switch(cmd) {
                case "FN: ON":
                    this.container.dataset.isFnOn = "true";
                    return true;
                case "FN: OFF":
                    this.container.dataset.isFnOn = "false";
                    return true;
                case "CIRCUM":
                    this.container.dataset.isNextCircum = "true";
                    return true;
                case "TREMA":
                    this.container.dataset.isNextTrema = "true";
                    return true;
                case "ACUTE":
                    this.container.dataset.isNextAcute = "true";
                    return true;
                case "GRAVE":
                    this.container.dataset.isNextGrave = "true";
                    return true;
                case "CARON":
                    this.container.dataset.isNextCaron = "true";
                    return true;
                case "BAR":
                    this.container.dataset.isNextBar = "true";
                    return true;
                case "BREVE":
                    this.container.dataset.isNextBreve = "true";
                    return true;
                case "TILDE":
                    this.container.dataset.isNextTilde = "true";
                    return true;
                case "MACRON":
                    this.container.dataset.isNextMacron = "true";
                    return true;
                case "CEDILLA":
                    this.container.dataset.isNextCedilla = "true";
                    return true;
                case "OVERRING":
                    this.container.dataset.isNextOverring = "true";
                    return true;
                case "GREEK":
                    this.container.dataset.isNextGreek = "true";
                    return true;
                case "IOTASUB":
                    this.container.dataset.isNextIotasub = "true";
                    return true;
            }
        }


        if (!this.linkedToTerm && this.container.dataset.isCtrlOn === "true") return false;
        if (cmd === "\r" || (cmd === "\n" && this.container.dataset.isCtrlOn !== "true")) {
            if (window.keyboard.linkedToTerm) {
                window.term.writelr("");
            } else if (document.activeElement.tagName === "TEXTAREA") {
                document.activeElement.setRangeText("\n", document.activeElement.selectionStart, document.activeElement.selectionEnd, "end");
                document.activeElement.dispatchEvent(new Event("input"));
            } else {
                document.activeElement.dispatchEvent(new CustomEvent("change", {detail: "enter" }));
            }
            return true;
        }


        if (this.linkedToTerm) {
            const ctrl = this.container.dataset.isCtrlOn === "true";
            const alt = this.container.dataset.isAltOn === "true";
            if (cmd === key.dataset.cmd && key.dataset.special === "backspace") {
                cmd = (alt ? "\x1b" : "") + (ctrl ? "\b" : "\x7f");
            } else if (cmd === key.dataset.cmd && key.dataset.special === "arrow") {
                const modifiers = Number(shifted) + 2 * Number(alt) + 4 * Number(ctrl);
                if (modifiers) cmd = `\x1b[1;${modifiers + 1}${cmd.at(-1)}`;
                else if (!window.term.term.modes?.applicationCursorKeysMode) cmd = "\x1b[" + cmd.at(-1);
            }
            window.term.write(cmd);
        } else {
            this.editField(document.activeElement, cmd);
        }
    }
    editField(field, cmd) {
        if (!["INPUT", "TEXTAREA"].includes(field.tagName) || field.readOnly || field.disabled) return;
        const {value, selectionStart: start, selectionEnd: end} = field;
        if (start === null) {
            if (cmd === "\b") field.value = value.slice(0, -1);
            else if (!/[\x00-\x1f\x7f]/.test(cmd)) field.value += cmd;
            else return;
        } else if (["\b", "\x1bOD", "\x1bOC", "\x1b[3~"].includes(cmd)) {
            // Selection offsets are UTF-16 indices; move by whole graphemes.
            const segments = new Intl.Segmenter().segment(value);
            const left = segments.containing(start - 1)?.index ?? 0;
            const next = segments.containing(end);
            const right = next ? next.index + next.segment.length : value.length;
            if (cmd === "\x1bOD" || cmd === "\x1bOC") {
                const pos = cmd === "\x1bOD" ? (start === end ? left : start) : (start === end ? right : end);
                field.setSelectionRange(pos, pos);
                return;
            }
            field.setRangeText("", start === end && cmd === "\b" ? left : start,
                start === end && cmd !== "\b" ? right : end, "end");
        } else {
            if (cmd !== "\t" && /[\x00-\x1f\x7f]/.test(cmd)) return;
            field.setRangeText(cmd, start, end, "end");
        }
        field.dispatchEvent(new Event("input", {bubbles:true}));
    }
    togglePasswordMode() {
        const mode = window.passwordMode === "true" ? "false" : "true";
        this.container.dataset.passwordMode = window.passwordMode = mode;
        if (mode === "true") this.container.querySelectorAll(".keyboard_key").forEach(key => {
            clearTimeout(key.blinkTimeout);
            key.classList.remove("active", "blink");
        });
        return mode;
    }
    addCircum(char) { return compositions.addCircum.get(char) ?? char; }
    addTrema(char) { return compositions.addTrema.get(char) ?? char; }
    addAcute(char) { return compositions.addAcute.get(char) ?? char; }
    addGrave(char) { return compositions.addGrave.get(char) ?? char; }
    addCaron(char) { return compositions.addCaron.get(char) ?? char; }
    addBar(char) { return compositions.addBar.get(char) ?? char; }
    addBreve(char) { return compositions.addBreve.get(char) ?? char; }
    addTilde(char) { return compositions.addTilde.get(char) ?? char; }
    addMacron(char) { return compositions.addMacron.get(char) ?? char; }
    addCedilla(char) { return compositions.addCedilla.get(char) ?? char; }
    addOverring(char) { return compositions.addOverring.get(char) ?? char; }
    toGreek(char) { return compositions.toGreek.get(char) ?? char; }
    addIotasub(char) { return compositions.addIotasub.get(char) ?? char; }
}

// Preserve the keyboard layouts’ exact mappings, including combining characters.
const compositions = {
    // Also maps superscript digits.
    addCircum: new Map([
        ["a", "â"], ["A", "Â"], ["z", "ẑ"], ["Z", "Ẑ"], ["e", "ê"], ["E", "Ê"],
        ["y", "ŷ"], ["Y", "Ŷ"], ["u", "û"], ["U", "Û"], ["i", "î"], ["I", "Î"],
        ["o", "ô"], ["O", "Ô"], ["s", "ŝ"], ["S", "Ŝ"], ["g", "ĝ"], ["G", "Ĝ"],
        ["h", "ĥ"], ["H", "Ĥ"], ["j", "ĵ"], ["J", "Ĵ"], ["w", "ŵ"], ["W", "Ŵ"],
        ["c", "ĉ"], ["C", "Ĉ"], ["1", "¹"], ["2", "²"], ["3", "³"], ["4", "⁴"],
        ["5", "⁵"], ["6", "⁶"], ["7", "⁷"], ["8", "⁸"], ["9", "⁹"], ["0", "⁰"],
    ]),
    // The legacy layout has no uppercase T with diaeresis.
    addTrema: new Map([
        ["a", "ä"], ["A", "Ä"], ["e", "ë"], ["E", "Ë"], ["t", "ẗ"], ["y", "ÿ"],
        ["Y", "Ÿ"], ["u", "ü"], ["U", "Ü"], ["i", "ï"], ["I", "Ï"], ["o", "ö"],
        ["O", "Ö"], ["h", "ḧ"], ["H", "Ḧ"], ["w", "ẅ"], ["W", "Ẅ"], ["x", "ẍ"],
        ["X", "Ẍ"],
    ]),
    addAcute: new Map([
        ["a", "á"], ["A", "Á"], ["c", "ć"], ["C", "Ć"], ["e", "é"], ["E", "É"],
        ["g", "ǵ"], ["G", "Ǵ"], ["i", "í"], ["I", "Í"], ["j", "ȷ́"], ["J", "J́"],
        ["k", "ḱ"], ["K", "Ḱ"], ["l", "ĺ"], ["L", "Ĺ"], ["m", "ḿ"], ["M", "Ḿ"],
        ["n", "ń"], ["N", "Ń"], ["o", "ó"], ["O", "Ó"], ["p", "ṕ"], ["P", "Ṕ"],
        ["r", "ŕ"], ["R", "Ŕ"], ["s", "ś"], ["S", "Ś"], ["u", "ú"], ["U", "Ú"],
        ["v", "v́"], ["V", "V́"], ["w", "ẃ"], ["W", "Ẃ"], ["y", "ý"], ["Y", "Ý"],
        ["z", "ź"], ["Z", "Ź"], ["ê", "ế"], ["Ê", "Ế"], ["ç", "ḉ"], ["Ç", "Ḉ"],
    ]),
    addGrave: new Map([
        ["a", "à"], ["A", "À"], ["e", "è"], ["E", "È"], ["i", "ì"], ["I", "Ì"],
        ["m", "m̀"], ["M", "M̀"], ["n", "ǹ"], ["N", "Ǹ"], ["o", "ò"], ["O", "Ò"],
        ["u", "ù"], ["U", "Ù"], ["v", "v̀"], ["V", "V̀"], ["w", "ẁ"], ["W", "Ẁ"],
        ["y", "ỳ"], ["Y", "Ỳ"], ["ê", "ề"], ["Ê", "Ề"],
    ]),
    // Also maps subscript digits.
    addCaron: new Map([
        ["a", "ǎ"], ["A", "Ǎ"], ["c", "č"], ["C", "Č"], ["d", "ď"], ["D", "Ď"],
        ["e", "ě"], ["E", "Ě"], ["g", "ǧ"], ["G", "Ǧ"], ["h", "ȟ"], ["H", "Ȟ"],
        ["i", "ǐ"], ["I", "Ǐ"], ["j", "ǰ"], ["k", "ǩ"], ["K", "Ǩ"], ["l", "ľ"],
        ["L", "Ľ"], ["n", "ň"], ["N", "Ň"], ["o", "ǒ"], ["O", "Ǒ"], ["r", "ř"],
        ["R", "Ř"], ["s", "š"], ["S", "Š"], ["t", "ť"], ["T", "Ť"], ["u", "ǔ"],
        ["U", "Ǔ"], ["z", "ž"], ["Z", "Ž"], ["1", "₁"], ["2", "₂"], ["3", "₃"],
        ["4", "₄"], ["5", "₅"], ["6", "₆"], ["7", "₇"], ["8", "₈"], ["9", "₉"],
        ["0", "₀"],
    ]),
    addBar: new Map([
        ["a", "ⱥ"], ["A", "Ⱥ"], ["b", "ƀ"], ["B", "Ƀ"], ["c", "ȼ"], ["C", "Ȼ"],
        ["d", "đ"], ["D", "Đ"], ["e", "ɇ"], ["E", "Ɇ"], ["g", "ǥ"], ["G", "Ǥ"],
        ["h", "ħ"], ["H", "Ħ"], ["i", "ɨ"], ["I", "Ɨ"], ["j", "ɉ"], ["J", "Ɉ"],
        ["l", "ł"], ["L", "Ł"], ["o", "ø"], ["O", "Ø"], ["p", "ᵽ"], ["P", "Ᵽ"],
        ["r", "ɍ"], ["R", "Ɍ"], ["t", "ŧ"], ["T", "Ŧ"], ["u", "ʉ"], ["U", "Ʉ"],
        ["y", "ɏ"], ["Y", "Ɏ"], ["z", "ƶ"], ["Z", "Ƶ"],
    ]),
    addBreve: new Map([
        ["a", "ă"], ["A", "Ă"], ["e", "ĕ"], ["E", "Ĕ"], ["g", "ğ"], ["G", "Ğ"],
        ["i", "ĭ"], ["I", "Ĭ"], ["o", "ŏ"], ["O", "Ŏ"], ["u", "ŭ"], ["U", "Ŭ"],
        ["à", "ằ"], ["À", "Ằ"],
    ]),
    addTilde: new Map([
        ["a", "ã"], ["A", "Ã"], ["e", "ẽ"], ["E", "Ẽ"], ["i", "ĩ"], ["I", "Ĩ"],
        ["n", "ñ"], ["N", "Ñ"], ["o", "õ"], ["O", "Õ"], ["u", "ũ"], ["U", "Ũ"],
        ["v", "ṽ"], ["V", "Ṽ"], ["y", "ỹ"], ["Y", "Ỹ"], ["ê", "ễ"], ["Ê", "Ễ"],
    ]),
    addMacron: new Map([
        ["a", "ā"], ["A", "Ā"], ["e", "ē"], ["E", "Ē"], ["g", "ḡ"], ["G", "Ḡ"],
        ["i", "ī"], ["I", "Ī"], ["o", "ō"], ["O", "Ō"], ["u", "ū"], ["U", "Ū"],
        ["y", "ȳ"], ["Y", "Ȳ"], ["é", "ḗ"], ["É", "Ḗ"], ["è", "ḕ"], ["È", "Ḕ"],
    ]),
    addCedilla: new Map([
        ["c", "ç"], ["C", "Ç"], ["d", "ḑ"], ["D", "Ḑ"], ["e", "ȩ"], ["E", "Ȩ"],
        ["g", "ģ"], ["G", "Ģ"], ["h", "ḩ"], ["H", "Ḩ"], ["k", "ķ"], ["K", "Ķ"],
        ["l", "ļ"], ["L", "Ļ"], ["n", "ņ"], ["N", "Ņ"], ["r", "ŗ"], ["R", "Ŗ"],
        ["s", "ş"], ["S", "Ş"], ["t", "ţ"], ["T", "Ţ"],
    ]),
    // Keep the legacy lowercase-only mappings for w and y.
    addOverring: new Map([
        ["a", "å"], ["A", "Å"], ["u", "ů"], ["U", "Ů"], ["w", "ẘ"], ["y", "ẙ"],
    ]),
    toGreek: new Map([
        ["b", "β"], ["p", "π"], ["P", "Π"], ["d", "δ"], ["D", "Δ"], ["l", "λ"],
        ["L", "Λ"], ["j", "θ"], ["J", "Θ"], ["z", "ζ"], ["w", "ω"], ["W", "Ω"],
        ["A", "α"], ["u", "υ"], ["U", "Υ"], ["i", "ι"], ["e", "ε"], ["t", "τ"],
        ["s", "σ"], ["S", "Σ"], ["r", "ρ"], ["R", "Ρ"], ["n", "ν"], ["m", "μ"],
        ["y", "ψ"], ["Y", "Ψ"], ["x", "ξ"], ["X", "Ξ"], ["k", "κ"], ["q", "χ"],
        ["Q", "Χ"], ["g", "γ"], ["G", "Γ"], ["h", "η"], ["f", "φ"], ["F", "Φ"],
    ]),
    addIotasub: new Map([
        ["o", "ǫ"], ["O", "Ǫ"], ["a", "ą"], ["A", "Ą"], ["u", "ų"], ["U", "Ų"],
        ["i", "į"], ["I", "Į"], ["e", "ę"], ["E", "Ę"],
    ]),
};

module.exports = {
    Keyboard
};
