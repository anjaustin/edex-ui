const { Terminal: XTerm } = require("@xterm/xterm");
const { FitAddon } = require("@xterm/addon-fit");
const { SerializeAddon } = require("@xterm/addon-serialize");
const { WebglAddon } = require("@xterm/addon-webgl");
const color = require("color").default;
const terminalState = require("../terminal-state");

function palette(theme) {
    const terminal = theme.terminal;
    const target = color.rgb(theme.r, theme.g, theme.b);
    const filters = (terminal.colorFilter || []).map(step => {
        const match = /^(negate|grayscale|lighten|darken|saturate|desaturate|whiten|blacken|fade|opaquer|rotate|mix)\(([^)]*)\)$/.exec(step);
        if (!match || !Number.isFinite(Number(match[2]))) return null;
        const [, method, value] = match;
        return c => method === "mix" ? c.mix(target, Number(value)) : c[method](Number(value));
    }).filter(Boolean);
    const colors = {
        black: "#2e3436", red: "#cc0000", green: "#4e9a06", yellow: "#c4a000",
        blue: "#3465a4", magenta: "#75507b", cyan: "#06989a", white: "#d3d7cf",
        brightBlack: "#555753", brightRed: "#ef2929", brightGreen: "#8ae234", brightYellow: "#fce94f",
        brightBlue: "#729fcf", brightMagenta: "#ad7fa8", brightCyan: "#34e2e2", brightWhite: "#eeeeec"
    };
    for (const [key, hex] of Object.entries(colors)) {
        const explicit = theme.colors[key] || (key.startsWith("bright") && theme.colors[key.replace("bright", "light")]);
        colors[key] = explicit || (filters.length ?
            filters.reduce((c, apply) => apply(c), color(hex)) : color(hex).grayscale().mix(target, 0.3)).hex();
    }
    return { ...colors, foreground: terminal.foreground, background: terminal.background, cursor: terminal.cursor,
        cursorAccent: terminal.cursorAccent, selectionBackground: terminal.selection };
}

class Terminal {
    constructor({ id, slot }) {
        this.id = id;
        this.slot = slot;
        this.oncwdchange = () => {};
        const style = window.theme.terminal;
        const snapshot = window.profile.restore?.buffers?.[id];
        const ligatures = style.fontFamily === "Fira Code";
        const term = this.term = new XTerm({
            cols: snapshot?.cols ?? 80, rows: snapshot?.rows ?? 24,
            allowProposedApi: ligatures, // Required by xterm 6's character joiner.
            cursorBlink: style.cursorBlink ?? true, cursorStyle: style.cursorStyle || "block",
            allowTransparency: style.allowTransparency || false, fontFamily: style.fontFamily || "Fira Mono",
            fontSize: style.fontSize || window.settings.termFontSize || 15, fontWeight: style.fontWeight || "normal",
            fontWeightBold: style.fontWeightBold || "bold", letterSpacing: style.letterSpacing || 0,
            lineHeight: style.lineHeight || 1, scrollback: 1500, theme: palette(window.theme)
        });
        this.fitAddon = new FitAddon();
        term.loadAddon(this.fitAddon);
        this.serializer = new SerializeAddon();
        term.loadAddon(this.serializer);
        if (snapshot) this.restored = new Promise(resolve => term.write(snapshot.text, resolve)).then(() => {
            terminalState.apply(term, snapshot.state);
            term.refresh(0, term.rows - 1);
        });
        else if (slot === 0) term.writeln(`\x1b[1mWelcome to eDEX-UI v${window.profile.version} - Electron v${window.profile.electron}\x1b[0m`);
        term.open(document.getElementById(`terminal${slot}`));
        if (ligatures) {
            term.registerCharacterJoiner(text => Array.from(text.matchAll(/(?:===?|!==?|=>|->|<=|>=|::|&&|\|\|)/g),
                match => [match.index, match.index + match[0].length]));
        }
        try {
            const webgl = new WebglAddon();
            webgl.onContextLoss(() => webgl.dispose());
            term.loadAddon(webgl);
        } catch (error) {
            console.warn("Using the default terminal renderer:", error.message);
        }
        term.textarea?.setAttribute("inputmode", "none");
        term.onData(data => this.write(data));
        term.onBinary(data => window.edex.input(id, data, true));
        term.onResize(({cols, rows}) => window.edex.resize(id, cols, rows));
        this.clipboard = {
            copy: () => {
                if (!term.hasSelection()) return;
                window.edex.copy(term.getSelection());
                term.clearSelection();
            },
            paste: async () => term.paste(await window.edex.paste())
        };
    }
    async snapshot() {
        // Wait for xterm to finish parsing the last chunk from the PTY.
        await new Promise(resolve => this.term.write("", resolve));
        return {cols: this.term.cols, rows: this.term.rows, text: this.serializer.serialize(),
            state: terminalState.capture(this.term)};
    }
    receive(type, value, receipt) {
        if (type === "data") {
            this.term.write(value, receipt ? () => window.edex.parsed(this.id, receipt) : undefined);
            if (window.passwordMode !== "true" && (!this.lastSound || performance.now() - this.lastSound > 30)) {
                window.audioManager.stdout.play();
                this.lastSound = performance.now();
            }
            if (window.settings.experimentalGlobeFeatures && window.mods.globe) {
                const ips = value.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];
                for (const ip of new Set(ips.slice(0, 32))) window.mods.globe.addTemporaryConnectedMarker(ip);
            }
        } else if (type === "cwd" || type === "fallback") {
            this.cwd = value;
            this.detached = type === "fallback";
            this.resendCWD();
        } else if (type === "process") this.onprocesschange?.(value);
        else if (type === "exit") this.onclose?.();
    }
    fit() {
        // The focus theme offsets the screen inside the terminal. Reserve
        // the inset in the addon's available height, including fractional px.
        const element = this.term.element;
        const screen = element?.querySelector(".xterm-screen");
        if (screen) {
            const top = parseFloat(getComputedStyle(screen).top);
            if (top > 0 || this.inset) {
                this.inset = top > 0;
                element.style.paddingBottom = this.inset ? `${Math.ceil(top)}px` : "";
            }
        }
        this.fitAddon.fit();
    }
    resendCWD() { if (this.cwd) this.oncwdchange(this.cwd, this.detached); }
    write(data) { window.edex.input(this.id, data); }
    writelr(data) { this.write(data + "\r"); }
}
module.exports = { Terminal };
