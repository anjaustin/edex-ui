const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const dist = path.join(__dirname, "src", "dist");

// Only the browser entry point is bundled. Node and Electron APIs are not
// externalized: a renderer import of either must fail the build.
fs.rmSync(dist, {recursive: true, force: true});
fs.mkdirSync(dist);
esbuild.buildSync({
    entryPoints: ["src/browser.js"], bundle: true, platform: "browser",
    outfile: path.join(dist, "renderer.js"), minify: true, legalComments: "linked",
    external: ["edex://ui/dist/pdf.mjs"],
    loader: { ".txt": "text" }, target: "es2023", logLevel: "info"
});
for (const [from, to] of [
    ["augmented-ui/augmented.css", "augmented.css"],
    ["@xterm/xterm/css/xterm.css", "xterm.css"],
    ["pdfjs-dist/build/pdf.min.mjs", "pdf.mjs"],
    ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.mjs"],
    ...["cmaps", "standard_fonts", "wasm"].map(dir => [`pdfjs-dist/${dir}`, dir])
]) fs.cpSync(path.join(__dirname, "node_modules", from), path.join(dist, to), {recursive: true});
