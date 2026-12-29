// Build a self-contained document. All binary assets come from the lockfile.
import { build } from "esbuild";
import {
  readFileSync as read,
  writeFileSync,
  mkdirSync,
  readdirSync,
} from "node:fs";

const dep = (file) => read("node_modules/" + file);
const assets = {
  pdfWorker: "pdfjs-dist/build/pdf.worker.min.mjs",
  ocrWorker: "tesseract.js/dist/worker.min.js",
  core: "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  eng: "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  spa: "@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
};
const licenses = [
  "react",
  "react-dom",
  "scheduler",
  "@phosphor-icons/react",
  "@fontsource-variable/geist",
  "tesseract.js",
  "tesseract.js-core",
  "pdfjs-dist",
  "regenerator-runtime",
  "zlibjs",
  "bmp-js",
  "wasm-feature-detect",
].map((pkg) => pkg + "/LICENSE" + (pkg === "tesseract.js" ? ".md" : ""));
licenses.push(
  "is-url/LICENSE-MIT",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
);
for (const dir of ["standard_fonts", "wasm"]) {
  const base = "pdfjs-dist/" + dir + "/";
  for (const name of readdirSync("node_modules/" + base).sort()) {
    if (name.startsWith("LICENSE")) licenses.push(base + name);
    else if (/\.(ttf|pfb|wasm)$/.test(name)) assets[name] = base + name;
  }
}
const bundled = Object.entries(assets)
  .map(
    ([key, path]) =>
      '<script type="application/octet-stream" id="asset-' +
      key +
      '">' +
      dep(path).toString("base64") +
      "</script>",
  )
  .join("\n");
const notices = [
  "Petition OCR",
  read("LICENSE", "utf8").trimEnd(),
  "Petition OCR • Third-party notices",
  "Tesseract language data, English and Spanish (Apache-2.0). Packaged by @tesseract.js-data (MIT).",
  "The application bundles PDF.js, Tesseract.js, their workers and supporting libraries. Apache-2.0 also applies to idb-keyval.",
  ...licenses.map((file) => file + "\n" + dep(file).toString()),
].join("\n\n");
const { outputFiles } = await build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  minify: true,
  write: false,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
});
const css = read("src/style.css", "utf8");
const font = dep(
  "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
).toString("base64");
const html = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data: blob:\">",
  "<title>Petition OCR</title>",
  "<style>@font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64," +
    font +
    ")}" +
    css +
    "</style></head>",
  '<body><div id="root">Opening Petition OCR… Use a current desktop version of Chrome or Edge with JavaScript enabled.</div>',
  bundled,
  '<script type="text/plain" id="notices">' +
    notices.replace(/<\/script/gi, "<\\/script") +
    "</script>",
  '<script type="module">' +
    outputFiles[0].text.replace(/<\/script/gi, "<\\/script") +
    "</script></body></html>",
].join("\n");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/Petition-OCR.html", html);
console.log(
  "Wrote dist/Petition-OCR.html (" +
    (Buffer.byteLength(html) / 1e6).toFixed(1) +
    " MB)",
);
