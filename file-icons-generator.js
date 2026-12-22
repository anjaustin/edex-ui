// `npm run update-file-icons` checks out the recorded submodule revisions.
// Normal application builds use the checked-in results.
const fs = require("node:fs");
const path = require("node:path");
const CSON = require("cson-parser");
const {JSDOM} = require("jsdom");
const octicons = require("@primer/octicons/build/data.json");
const sources = path.join(__dirname, "file-icons");
const read = file => fs.readFileSync(path.join(sources, file), "utf8");
const fileIconsObject = Object.create(null);
const {DOMParser} = new JSDOM().window;
const parser = new DOMParser();
const elements = new Set(["path", "polygon", "rect", "g", "circle", "ellipse"]);
const attributes = new Set(["class", "clip-rule", "cx", "cy", "d", "fill", "fill-rule", "height",
    "points", "r", "rx", "ry", "stroke-width", "style", "width", "x", "y"]);

function extract(file) {
    const text = read(file);
    const doc = parser.parseFromString(text, "image/svg+xml");
    const svg = doc.documentElement;
    if (svg.localName !== "svg") throw Error(`Invalid SVG: ${file}`);
    const viewBox = svg.getAttribute("viewBox");
    const dimensions = viewBox ? viewBox.split(/\s+/).slice(2) :
        ["width", "height"].map(field => svg.getAttribute(field)?.replace(/px$/, ""));
    const [width, height] = dimensions.map(Number);
    if (![width,height].every(n => Number.isFinite(n) && n > 0)) throw Error(`Invalid icon dimensions: ${file}`);
    // Imported .st0 styles would otherwise affect other inline icons.
    const rules = new Map();
    let body = text.slice(text.indexOf(">") + 1).replace("</svg>", "");
    body = body.replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (_, css) => {
        const rest = css.replace(/\.(st\d+)\{([^}]+)\}/g, (_, name, value) => {
            rules.set(name, value);
            return "";
        });
        if (rest.trim()) throw Error(`Unexpected icon stylesheet: ${file}`);
        return "";
    }).replace(/class="(st\d+)"/g, (attr, name) => rules.has(name) ? `style="${rules.get(name)}"` : attr);
    return {width, height, svg:body};
}

for (const folder of ["font-awesome/svgs/brands", "source/svg", "devopicons/svg", "mfixx/svg", "bytesize-icons/dist/icons"]) {
    for (const file of fs.readdirSync(path.join(sources, folder)).sort()) {
        if (!file.endsWith(".svg")) continue;
        const name = file.slice(0, -4).toLowerCase().replace(/-1$/, "");
        fileIconsObject[name] = extract(`${folder}/${file}`);
    }
}
// Override with eDEX-specific icons
fileIconsObject.showDisks = {
    width: 24,
    height: 24,
    svg: '<path d="M 15.9994,19.9981L 19.9994,19.9981L 19.9994,15.9981L 15.9994,15.9981M 15.9994,13.9981L 19.9994,13.9981L 19.9994,9.99807L 15.9994,9.99807M 9.99938,7.99807L 13.9994,7.99807L 13.9994,3.99807L 9.99938,3.99807M 15.9994,7.99807L 19.9994,7.99807L 19.9994,3.99807L 15.9994,3.99807M 9.99938,13.9981L 13.9994,13.9981L 13.9994,9.99807L 9.99938,9.99807M 3.99938,13.9981L 7.99938,13.9981L 7.99938,9.99807L 3.99938,9.99807M 3.99938,19.9981L 7.99938,19.9981L 7.99938,15.9981L 3.99938,15.9981M 9.99938,19.9981L 13.9994,19.9981L 13.9994,15.9981L 9.99938,15.9981M 3.99938,7.99807L 7.99938,7.99807L 7.99938,3.99807L 3.99938,3.99807L 3.99938,7.99807 Z"/>'
};
fileIconsObject.up = {
    width: 24,
    height: 24,
    svg: '<path d="M 22,4L 14,4L 12,2L 6,2C 4.9,2 4.01,2.9 4.01,4L 4,16C 4,17.1 4.9,18 6,18L 22,18C 23.1,18 24,17.1 24,16L 24,6C 24,4.9 23.1,4 22,4 Z M 2,6L -2.98023e-008,6L -2.98023e-008,11L 0.0100021,11L -2.98023e-008,20C -2.98023e-008,21.1 0.900001,22 2,22L 20,22L 20,20L 2,20L 2,6 Z"/>'
};
fileIconsObject.dir = {
    width: 24,
    height: 24,
    svg: '<path d="M 9.99936,3.99807L 3.99936,3.99807C 2.89436,3.99807 2.00936,4.89406 2.00936,5.99807L 1.99936,17.9981C 1.99936,19.1021 2.89436,19.9981 3.99936,19.9981L 19.9994,19.9981C 21.1029,19.9981 21.9994,19.1021 21.9994,17.9981L 21.9994,7.99807C 21.9994,6.89406 21.1029,5.99807 19.9994,5.99807L 11.9994,5.99807L 9.99936,3.99807 Z"/>'
};
fileIconsObject.symlink = {
    width: 24,
    height: 24,
    svg: '<path d="M 15.9995,5.99817L 12.9995,5.99817L 12.9995,7.89813L 15.9995,7.89813C 18.2635,7.89813 20.0995,9.73413 20.0995,11.9982C 20.0995,14.2621 18.2635,16.0981 15.9995,16.0981L 12.9995,16.0981L 12.9995,17.9982L 15.9995,17.9982C 19.3145,17.9982 21.9995,15.3121 21.9995,11.9982C 21.9995,8.68414 19.3145,5.99817 15.9995,5.99817 Z M 3.89948,11.9982C 3.89948,9.73413 5.7355,7.89813 7.99948,7.89813L 10.9995,7.89813L 10.9995,5.99817L 7.99948,5.99817C 4.68649,5.99817 1.99948,8.68414 1.99948,11.9982C 1.99948,15.3121 4.68649,17.9982 7.99948,17.9982L 10.9995,17.9982L 10.9995,16.0981L 7.99948,16.0981C 5.7355,16.0981 3.89948,14.2621 3.89948,11.9982 Z M 7.99948,12.9982L 15.9995,12.9982L 15.9995,10.9982L 7.99948,10.9982L 7.99948,12.9982 Z"/>'
};
fileIconsObject.file = {
    width: 24,
    height: 24,
    svg: '<path d="M 12.9994,8.99807L 12.9994,3.49807L 18.4994,8.99807M 5.99939,1.99807C 4.89438,1.99807 4.0094,2.89406 4.0094,3.99807L 3.99939,19.9981C 3.99939,21.1021 4.88538,21.9981 5.98938,21.9981L 17.9994,21.9981C 19.1034,21.9981 19.9994,21.1021 19.9994,19.9981L 19.9994,7.99807L 13.9994,1.99807L 5.99939,1.99807 Z"/>'
};
fileIconsObject.other = {
    width: 24,
    height: 24,
    svg: '<path d="M 11,18L 13,18L 13,16L 11,16L 11,18 Z M 12,6C 9.79,6 8,7.79 8,10L 10,10C 10,8.9 10.9,8 12,8C 13.1,8 14,8.9 14,10C 14,12 11,11.75 11,15L 13,15C 13,12.75 16,12.5 16,10C 16,7.79 14.21,6 12,6 Z M 5,3L 19,3C 20.1046,3 21,3.89543 21,5L 21,19C 21,20.1046 20.1046,21 19,21L 5,21C 3.89543,21 3,20.1046 3,19L 3,5C 3,3.89543 3.89543,3 5,3 Z"/>'
};
fileIconsObject.disk = {
    width: 24,
    height: 24,
    svg: '<path d="M 6,2L 18,2C 19.1046,2 20,2.89543 20,4L 20,20C 20,21.1046 19.1046,22 18,22L 6,22C 4.89543,22 4,21.1046 4,20L 4,4C 4,2.89543 4.89543,2 6,2 Z M 12,4.00001C 8.68629,4.00001 5.99999,6.6863 5.99999,10C 5.99999,13.3137 8.68629,16 12.1022,15.9992L 11.2221,13.7674C 10.946,13.2891 11.1099,12.6775 11.5882,12.4013L 12.4542,11.9013C 12.9325,11.6252 13.5441,11.7891 13.8202,12.2674L 15.7446,14.6884C 17.1194,13.5889 18,11.8973 18,10C 18,6.6863 15.3137,4.00001 12,4.00001 Z M 12,9.00001C 12.5523,9.00001 13,9.44773 13,10C 13,10.5523 12.5523,11 12,11C 11.4477,11 11,10.5523 11,10C 11,9.44773 11.4477,9.00001 12,9.00001 Z M 7,18C 6.44771,18 6,18.4477 6,19C 6,19.5523 6.44771,20 7,20C 7.55228,20 8,19.5523 8,19C 8,18.4477 7.55228,18 7,18 Z M 12.0882,13.2674L 14.5757,19.5759L 17.1738,18.0759L 12.9542,12.7674L 12.0882,13.2674 Z"/>'
};
fileIconsObject.rom = {
    width: 24,
    height: 24,
    svg: '<path d="M 11.9975,13.9987C 10.8938,13.9987 10,13.1 10,11.9975C 10,10.8938 10.8938,10 11.9975,10C 13.105,10 13.9987,10.8938 13.9987,11.9975C 13.9987,13.1 13.105,13.9987 11.9975,13.9987 Z M 11.9975,3.99875C 7.5825,3.99875 3.99875,7.5775 3.99875,11.9975C 3.99875,16.4162 7.5825,20 11.9975,20C 16.4163,20 20,16.4162 20,11.9975C 20,7.5775 16.4163,3.99875 11.9975,3.99875 Z"/>'
};
fileIconsObject.usb = {
    width: 24,
    height: 24,
    svg: '<path d="M 14.9994,6.99807L 14.9994,10.9981L 15.9994,10.9981L 15.9994,12.9981L 12.9994,12.9981L 12.9994,4.99807L 14.9994,4.99807L 11.9994,0.998068L 8.9994,4.99807L 10.9994,4.99807L 10.9994,12.9981L 7.9994,12.9981L 7.9994,10.9281C 8.7034,10.5611 9.1994,9.84707 9.1994,8.99807C 9.1994,7.78307 8.2144,6.79807 6.9994,6.79807C 5.7844,6.79807 4.7994,7.78307 4.7994,8.99807C 4.7994,9.84707 5.2954,10.5611 5.9994,10.9281L 5.9994,12.9981C 5.9994,14.1031 6.8934,14.9981 7.9994,14.9981L 10.9994,14.9981L 10.9994,18.0491C 10.2894,18.4141 9.7994,19.1451 9.7994,19.9981C 9.7994,21.2131 10.7844,22.1981 11.9994,22.1981C 13.2144,22.1981 14.1994,21.2131 14.1994,19.9981C 14.1994,19.1451 13.7084,18.4141 12.9994,18.0491L 12.9994,14.9981L 15.9994,14.9981C 17.1044,14.9981 17.9994,14.1031 17.9994,12.9981L 17.9994,10.9981L 18.9994,10.9981L 18.9994,6.99807L 14.9994,6.99807 Z"/>'
};
fileIconsObject.audio = fileIconsObject.volume;

// Atom's CSS class names often differ from the SVG filenames. Follow its
// font and codepoint mappings for the missing names (e.g. cpp → c++).
const fonts = {};
for (const [font, repo] of Object.entries({fi:"source", mf:"mfixx", devicons:"devopicons"})) {
    const rows = read(`${repo}/charmap.md`).matchAll(/href="[^"\n]*\/svg\/([^"/]+)\.svg\?[^\n]*?<code>\\([a-f0-9]+)<\/code>/gi);
    fonts[font] = new Map(Array.from(rows, ([, file, code]) =>
        [parseInt(code, 16), decodeURIComponent(file).toLowerCase().replace(/-1$/, "")]));
}
const awesome = JSON.parse(read("font-awesome/metadata/icons.json"));
fonts.fa = new Map(Object.entries(awesome).map(([name, info]) => [parseInt(info.unicode, 16), name]));
const definitions = new Map();
for (const [, name, font, hex, literal] of read("atom/styles/icons.less").matchAll(
    /\.([\w-]+)-icon:before\s*\{\s*\.(\w+);\s*content:\s*"(?:\\([a-f0-9]+)|(.))"/gi)) {
    const code = hex ? parseInt(hex, 16) : literal.codePointAt(0);
    definitions.set(name, {font, glyph: fonts[font]?.get(code)});
}
const octiconNames = {binary: "file-binary", zip: "file-zip", secret: "gist-secret", "icon-file-text": "file"};
function resolveIcon(name) {
    if (fileIconsObject[name]) return name;
    const {font, glyph} = definitions.get(name) || {};
    if (font === "octicons" || name.startsWith("icon-")) {
        const icon = octicons[octiconNames[name] || name.replace(/^icon-/, "")];
        if (icon) fileIconsObject[name] = {width: icon.width, height: icon.height, svg: icon.path};
    } else if (font === "fa" && awesome[glyph]?.styles.includes("solid")) {
        fileIconsObject[name] = extract(`font-awesome/svgs/solid/${glyph}.svg`);
    } else if (fileIconsObject[glyph]) return glyph;
    if (!fileIconsObject[name]) throw Error(`Unresolved icon: ${name}`);
    return name;
}

const ruleset = [];
// Icons selected directly by the file browser and the media controls.
const used = new Set(["showDisks", "up", "dir", "symlink", "file", "other", "disk", "rom", "usb",
    "audio", "play", "pause", "volume", "mute", "fullscreen", "fullscreen-exit"]);
for (const name of used) if (!fileIconsObject[name]) throw Error(`Missing UI icon: ${name}`);
const atom = CSON.parse(read("atom/config.cson"));
for (const config of [...Object.values(atom.directoryIcons), ...Object.values(atom.fileIcons)]) {
    const name = resolveIcon(config.icon.replace(/^_/, ""));
    const rules = Array.isArray(config.match) ? config.match.map(row => row[0]) : [config.match, config.alias].filter(Boolean);
    for (const rule of rules) {
        const regex = typeof rule === "string" ? new RegExp(rule.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") : rule;
        if (!(regex instanceof RegExp)) throw Error(`Invalid matcher for ${name}`);
        // Only index simple ASCII suffixes. Keep the original order, including
        // duplicate extensions and earlier special cases such as .editorconfig.
        const suffix = regex.flags === "i" && /^\\\.([\w-]+)\$$/.exec(regex.source);
        const match = suffix ? JSON.stringify(suffix[1].toLowerCase()) :
            new RegExp(regex.source, regex.flags.replace("g", "")).toString();
        ruleset.push(`    [${match}, ${JSON.stringify(name)}]`);
        used.add(name);
    }
}
const script = `// Generated by file-icons-generator.js from file-icons/atom.
const rules = [
${ruleset.join(",\n")}
];
const extensions = new Map();
const patterns = [];
for (const [rule, icon] of rules) {
    if (typeof rule !== "string") patterns.push([rule, icon]);
    else if (!extensions.has(rule)) extensions.set(rule, {icon, before: patterns.length});
}

module.exports = function matchIcon(filename) {
    const dot = filename.lastIndexOf(".");
    const suffix = dot === -1 ? "" : filename.slice(dot + 1);
    const match = /^[\\w-]+$/.test(suffix) && extensions.get(suffix.toLowerCase());
    const end = match ? match.before : patterns.length;
    for (let i = 0; i < end; i++) {
        if (patterns[i][0].test(filename)) return patterns[i][1];
    }
    return match?.icon;
};
`;

for (const [name, {svg}] of Object.entries(fileIconsObject)) {
    if (!used.has(name)) {
        delete fileIconsObject[name];
        continue;
    }
    const doc = parser.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`, "image/svg+xml");
    const root = doc.documentElement;
    if (root.localName !== "svg" || !root.childElementCount) throw Error(`Invalid icon: ${name}`);
    for (const element of root.querySelectorAll("*")) {
        if (!elements.has(element.tagName)) throw Error(`Unexpected element in ${name}: ${element.tagName}`);
        for (const {name: attr, value} of element.attributes) {
            if (!attributes.has(attr) || /[()\\@<>]/.test(value)) throw Error(`Unexpected ${attr} in ${name}`);
        }
    }
}
const notices = [
    ["file-icons/atom", read("atom/LICENSE.md")],
    ["file-icons/source", read("source/LICENSE.md")],
    ["file-icons/DevOpicons – optimised Devicons by Theodore Vorillas and contributors", "https://github.com/file-icons/DevOpicons"],
    ["file-icons/MFixx – optimised MFizz icons", "https://github.com/file-icons/MFixx"],
    ["Font Awesome Free – SVGs adapted for inline display", read("font-awesome/LICENSE.txt")],
    ["Bytesize Icons", read("bytesize-icons/LICENSE.md")],
    ["GitHub Octicons", fs.readFileSync(require.resolve("@primer/octicons/LICENSE"), "utf8")]
];
const assets = path.join(__dirname, "src", "assets");
fs.writeFileSync(path.join(assets, "icons/file-icons.json"), JSON.stringify(fileIconsObject, null, 4) + "\n");
fs.writeFileSync(path.join(assets, "icons/NOTICES.txt"), notices.map(([title, text]) =>
    `${title}\n\n${text.trim().replace(/[ \t]+\r?$/gm, "")}\n`).join("\n"));
fs.writeFileSync(path.join(assets, "misc/file-icons-match.js"), script);
console.log(`Generated ${Object.keys(fileIconsObject).length} icons and ${ruleset.length} rules.`);
