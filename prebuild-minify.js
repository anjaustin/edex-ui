const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const dist = path.join(__dirname, "src", "dist");

// Only the browser entry point is bundled. Node and Electron APIs are not
// externalized: a renderer import of either must fail the build.
fs.rmSync(dist, {recursive: true, force: true});
fs.mkdirSync(dist);
const {metafile} = esbuild.buildSync({
    entryPoints: ["src/browser.js"], bundle: true, platform: "browser",
    outfile: path.join(dist, "renderer.js"), minify: true, legalComments: "linked",
    external: ["edex://ui/dist/pdf.mjs"],
    loader: { ".txt": "text" }, target: "es2023", logLevel: "info", metafile: true
});
// Literal application exclusions are reviewed one at a time. Do not remove
// new inputs automatically: a future module may also run in the worker.
const renderer = Object.values(metafile.outputs).find(output => output.entryPoint === "src/browser.js");
for (const rule of require("./package.json").build.files) {
    if (rule.startsWith("!src/") && !rule.includes("*") && !renderer.inputs[rule.slice(1)]?.bytesInOutput) {
        throw Error(`Excluded source is absent from the renderer: ${rule.slice(1)}`);
    }
}
const packages = new Set();
function includePackage(file) {
    let dir = path.dirname(file);
    while (dir !== "." && !fs.existsSync(path.join(dir,"package.json"))) dir = path.dirname(dir);
    if (dir === ".") throw Error(`Cannot identify package for ${file}`);
    packages.add(dir);
}
for (const output of Object.values(metafile.outputs)) {
    for (const [file, input] of Object.entries(output.inputs)) {
        if (input.bytesInOutput && file.startsWith("node_modules/")) includePackage(file);
    }
}
for (const [from, to] of [
    ["augmented-ui/augmented.css", "augmented.css"],
    ["@xterm/xterm/css/xterm.css", "xterm.css"],
    ["pdfjs-dist/build/pdf.min.mjs", "pdf.mjs"],
    ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.mjs"],
    ...["cmaps", "standard_fonts", "wasm"].map(dir => [`pdfjs-dist/${dir}`, dir])
]) {
    const source = path.join("node_modules",from);
    includePackage(source);
    fs.cpSync(source, path.join(dist, to), {recursive: true});
}

// Comments retained by the minifier are only part of the required notices.
// Generate these from actual contributors, including transitive imports.
const notices = [];
for (const dir of [...packages].sort()) {
    const {name,version,license} = JSON.parse(fs.readFileSync(path.join(dir,"package.json")));
    let file = fs.readdirSync(dir).find(f => /^licen[cs]e(\.(txt|md))?$/i.test(f));
    if (!file && name === "@xterm/addon-serialize" && version === "0.14.0" && license === "MIT") {
        // Published without LICENSE. SerializeAddon.ts credits the same
        // 2019 xterm.js authors as the sibling fit addon's MIT notice.
        const source = fs.readFileSync(path.join(dir,"src/SerializeAddon.ts"),"utf8");
        if (source.includes("Copyright (c) 2019 The xterm.js authors.") && source.includes("@license MIT")) {
            file = "../addon-fit/LICENSE";
        }
    }
    if (!file) throw Error(`Missing license for ${name}@${version}`);
    const text = fs.readFileSync(path.join(dir,file),"utf8").trim();
    if (!text) throw Error(`Empty license for ${name}@${version}`);
    notices.push(`${name}@${version} (${license})\n\n${text}`);
}
fs.writeFileSync(path.join(dist,"NOTICES.txt"), notices.join("\n\n--------------------\n\n") + "\n");
