const { Terminal: XTerm } = require("@xterm/xterm");
const { FitAddon } = require("@xterm/addon-fit");
const { WebglAddon } = require("@xterm/addon-webgl");
const color = require("color").default;

function joinLigatures(text) {
    return Array.from(text.matchAll(/(?:===?|!==?|=>|->|<=|>=|::|&&|\|\|)/g),
        match => [match.index, match.index + match[0].length]);
}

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
    appearance() {
        const style = window.theme.terminal;
        return {
            cursorBlink: style.cursorBlink ?? true, cursorStyle: style.cursorStyle || "block",
            allowTransparency: style.allowTransparency || false, fontFamily: style.fontFamily || "Fira Mono",
            fontSize: style.fontSize || window.settings.termFontSize || 15, fontWeight: style.fontWeight || "normal",
            fontWeightBold: style.fontWeightBold || "bold", letterSpacing: style.letterSpacing || 0,
            lineHeight: style.lineHeight || 1, theme: palette(window.theme)
        };
    }
    applyTheme() {
        this.term.options = this.appearance();
        this.syncLigatures();
        this.fit();
    }
    syncLigatures() {
        // Even a joiner that returns no ranges makes xterm scan each rendered row.
        if (this.term.options.fontFamily === "Fira Code") {
            this.ligatureJoiner ??= this.term.registerCharacterJoiner(joinLigatures);
        } else if (this.ligatureJoiner !== undefined) {
            this.term.deregisterCharacterJoiner(this.ligatureJoiner);
            this.ligatureJoiner = undefined;
        }
    }
    constructor(host) {
        this.oncwdchange = () => {};
        const term = this.term = new XTerm({allowProposedApi:true, scrollback:1500, ...this.appearance()});
        this.fitAddon = new FitAddon();
        term.loadAddon(this.fitAddon);
        term.writeln(`\x1b[1mWelcome to eDEX-UI v${window.profile.version} - Electron v${window.profile.electron}\x1b[0m`);
        term.open(host);
        this.syncLigatures();
        try {
            const webgl = new WebglAddon();
            webgl.onContextLoss(() => webgl.dispose());
            term.loadAddon(webgl);
        } catch (error) {
            console.warn("Using the default terminal renderer:", error.message);
        }
        term.textarea?.setAttribute("inputmode", "none");
        term.onData(data => this.write(data));
        term.onBinary(data => window.edex.input(data, true));
        term.onResize(({cols, rows}) => window.edex.resize(cols, rows));
        this.clipboard = {
            copy: () => {
                if (!term.hasSelection()) return;
                window.edex.copy(term.getSelection());
                term.clearSelection();
            },
            paste: async () => term.paste(await window.edex.paste())
        };
    }
    receive(type, value, receipt) {
        if (type === "data") {
            this.term.write(value, receipt ? () => window.edex.parsed(receipt) : undefined);
            if (window.passwordMode !== "true" && (!this.lastSound || performance.now() - this.lastSound > 30)) {
                window.audioManager.stdout.play();
                this.lastSound = performance.now();
            }
            if (window.settings.experimentalGlobeFeatures && window.profile.geoAvailable && window.mods.globe) {
                let count = 0;
                for (const [ip] of value.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) {
                    window.mods.globe.addTemporaryConnectedMarker(ip);
                    if (++count === 32) break;
                }
            }
        } else if (type === "cwd" || type === "fallback") {
            this.cwd = value;
            this.detached = type === "fallback";
            this.oncwdchange(this.cwd, this.detached);
        } else if (type === "process") this.onprocesschange?.(value);
        else if (type === "exit") this.onclose?.(value);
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
    write(data) { window.edex.input(data); }
    writelr(data) { this.write(data + "\r"); }
}
module.exports = { Terminal };
