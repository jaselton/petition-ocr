import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { createWorker, PSM } from "tesseract.js";
import {
  irving,
  manualRows,
  newPage,
  MAX_PAGES,
  MAX_BYTES,
  template,
} from "./records.js";

function bytes(key) {
  const elem = document.getElementById("asset-" + key);
  if (!elem) throw Error("No embedded resource for " + key);
  return Uint8Array.from(atob(elem.textContent), (c) => c.charCodeAt(0));
}
const urls = new Map();
function url(key, type = "text/javascript") {
  if (!urls.has(key))
    urls.set(key, URL.createObjectURL(new Blob([bytes(key)], { type })));
  return urls.get(key);
}
class EmbeddedPDFResources {
  async fetch({ filename }) {
    return bytes(filename);
  }
}
function canvas(width, height) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}
export async function imageOf(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
const jpeg = (c) => c.toDataURL("image/jpeg", 0.92);

export async function readFiles(files, current, progress) {
  const newPages = [];
  let digest;
  let size = current.reduce((sum, p) => sum + p.image.length, 0);
  const layout = current.at(-1)?.layout || template();
  function append(c, file, n) {
    const page = newPage(jpeg(c), file.name, n, layout);
    size += page.image.length;
    if (size > MAX_BYTES || newPages.length + current.length >= MAX_PAGES)
      throw Error(
        "Use smaller batches of up to 100 pages and 96 MB of encoded previews. No new files were added.",
      );
    page.digest = digest;
    page.batch = current.at(-1)?.batch || "";
    newPages.push(page);
  }
  for (const file of files) {
    if (file.size > 200_000_000)
      throw Error("Split files larger than 200 MB into smaller batches first.");
    progress("Opening " + file.name);
    const data = await file.arrayBuffer();
    digest = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
      (x) => x.toString(16).padStart(2, "0"),
    ).join("");
    if (/\.pdf$/i.test(file.name)) {
      GlobalWorkerOptions.workerSrc = url("pdfWorker");
      const task = getDocument({
        data: new Uint8Array(data),
        BinaryDataFactory: EmbeddedPDFResources,
        useWorkerFetch: false,
        disableWorkerRendering: true,
        stopAtErrors: true,
        enableXfa: false,
      });
      try {
        const pdf = await task.promise;
        if (pdf.numPages + current.length + newPages.length > MAX_PAGES)
          throw Error(
            "Split this PDF into smaller batches. A project holds up to 100 pages.",
          );
        for (let n = 1; n <= pdf.numPages; n++) {
          progress("Rendering page " + n + " of " + pdf.numPages);
          const page = await pdf.getPage(n),
            vp = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: 2800 / Math.max(vp.width, vp.height),
          });
          const c = canvas(viewport.width, viewport.height);
          await page.render({ canvas: c, viewport }).promise;
          append(c, file, n);
          page.cleanup();
        }
      } catch (e) {
        if (e.name === "PasswordException")
          throw Error("Open an unlocked local copy of this PDF.");
        throw e;
      } finally {
        await task.destroy();
      }
    } else if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
      const img = await createImageBitmap(file);
      const scale = Math.min(1, 2800 / Math.max(img.width, img.height));
      const c = canvas(img.width * scale, img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      img.close();
      append(c, file, 1);
    } else throw Error("Choose a PDF, JPG, PNG or WebP file.");
  }
  return newPages;
}

export async function rotate(src) {
  const img = await imageOf(src),
    c = canvas(img.height, img.width),
    ctx = c.getContext("2d");
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, 0, 0);
  return jpeg(c);
}
export function demo() {
  const c = canvas(1800, 2160),
    ctx = c.getContext("2d");
  function print(text, x, y, size = 37, weight = 400, color = "#222b29") {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + "px Arial, sans-serif";
    ctx.fillText(text, x, y);
  }
  print("SAMPLE ONLY     /     FICTIONAL DATA", 105, 134, 34, 700, "#147262");
  print("A longer library day", 99, 269, 89, 700);
  print("Community petition for extended evening hours", 105, 349, 44);
  print("Training sheet     /     Do not circulate", 105, 428, 34);
  print("DEMO-07", 1460, 134, 40, 700);
  const xs = [100, 520, 1140, 1450, 1700],
    top = 620,
    height = 136;
  ctx.fillStyle = "#e7eceb";
  ctx.fillRect(100, 530, 1600, 90);
  const cols = ["Printed name", "Address", "Date signed", "Signature"];
  cols.forEach((s, i) => print(s, xs[i] + 21, 589, 35, 700));
  ctx.strokeStyle = "#555e5a";
  ctx.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    const y = top + i * height;
    ctx.beginPath();
    ctx.moveTo(100, y);
    ctx.lineTo(1700, y);
    ctx.stroke();
  }
  for (const x of xs) {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + 8 * height);
    ctx.stroke();
  }
  const data = [
    ["Mira Finch", "17 Sample Lane", "03/08/2026", "X"],
    ["Emil Grove", "82 Example Road", "03/08/2026", "X"],
    ["Jo Lake", "41 Fiction Street", "", "X"],
    ["Mira Finch", "17 Sample Lane", "03/09/2026", "X"],
    ["Nia Bloom", "8 Story Court", "03/09/2026", ""],
    ["Rae North", "29 Sample Lane", "03/10/2026", "X"],
  ];
  data.forEach((r, i) =>
    r.forEach((s, j) =>
      print(s, xs[j] + 22, top + i * height + 82, j === 3 ? 54 : 39),
    ),
  );
  print(
    "Practice marks only. Compare each row to the original.",
    105,
    1832,
    36,
  );
  print("SAMPLE     /     07", 105, 2015, 34, 700, "#147262");
  const layout = {
    left: 100 / c.width,
    right: 1700 / c.width,
    top: top / c.height,
    bottom: (top + 8 * height) / c.height,
    count: 8,
    columns: cols.map((label, i) => ({
      label,
      end: (xs[i + 1] - 100) / 1600,
      skip: i === 3,
    })),
  };
  return {
    ...newPage(jpeg(c), "Sample sheet.jpg", 1, layout),
    paper: "DEMO-07",
    batch: "Practice",
    attestation: "Not applicable",
    declared: "5",
  };
}

// Estimate a ruled table from long, dark horizontal and vertical lines.
// The proposed boundaries are always editable before any recognition runs.
function peaks(values, min) {
  const result = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i] < min) continue;
    let j = i;
    while (j + 1 < values.length && values[j + 1] >= min) j++;
    result.push((i + j) / 2);
    i = j;
  }
  return result;
}
async function gridPixels(src) {
  const img = await imageOf(src),
    w = img.width,
    h = img.height,
    c = canvas(w, h),
    ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data,
    ys = new Uint32Array(h);
  for (let i = 0; i < w * h; i++)
    if (pixels[4 * i + 1] < 158) ys[Math.floor(i / w)]++;
  return { w, h, pixels, ys };
}

// Choose the earlier geometry only when most of its eleven horizontal rules
// are visible and the current template fits fewer of them.
export async function irvingForScan(src) {
  const { w, h, ys } = await gridPixels(src);
  const radius = Math.max(2, Math.ceil(h * 0.0035));
  function matches(grid) {
    let hits = 0;
    for (let row = 0; row <= grid.count; row++) {
      const center = Math.round(
        h * (grid.top + ((grid.bottom - grid.top) * row) / grid.count),
      );
      if (
        ys
          .subarray(center - radius, center + radius + 1)
          .some((width) => width > w * 0.26)
      )
        hits++;
    }
    return hits;
  }
  const current = irving(),
    earlier = irving(true),
    oldScore = matches(earlier);
  return oldScore >= 7 && oldScore > matches(current) ? earlier : current;
}

export async function detect(src, old) {
  const { w, h, pixels, ys } = await gridPixels(src);
  const lines = peaks(ys, w * 0.48);
  let best = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const gap = lines[i + 1] - lines[i];
    if (gap < h * 0.012) continue;
    let end = i + 1;
    while (
      end + 1 < lines.length &&
      Math.abs(lines[end + 1] - lines[end] - gap) < gap * 0.15
    )
      end++;
    if (end - i + 1 > best.length) best = lines.slice(i, end + 1);
  }
  if (best.length < 3 || best.length > 61)
    throw Error(
      "No evenly ruled grid found. Drag the corners around the writing area and set the row count.",
    );
  const top = best[0],
    bottom = best.at(-1),
    xs = new Uint32Array(w);
  for (let y = Math.floor(top); y < bottom; y++)
    for (let x = 0; x < w; x++) if (pixels[4 * (y * w + x) + 1] < 158) xs[x]++;
  const edges = peaks(xs, (bottom - top) * 0.65);
  const next = {
    ...old,
    count: best.length - 1,
    top: top / h,
    bottom: bottom / h,
  };
  if (edges.length >= 2 && edges.length <= 13) {
    const left = edges[0],
      right = edges.at(-1);
    next.left = left / w;
    next.right = right / w;
    next.columns = edges.slice(1).map((x, i) => ({
      ...old.columns[i],
      label: old.columns[i]?.label || "Field " + (i + 1),
      end: (x - left) / (right - left),
    }));
  }
  return next;
}
export function crop(img, l, j, k = null, trim = false) {
  const w = img.width,
    h = img.height,
    rowH = (h * (l.bottom - l.top)) / l.count;
  const start = k === null ? 0 : l.columns[k - 1]?.end || 0,
    end = k === null ? 1 : l.columns[k].end;
  const x = w * (l.left + start * (l.right - l.left)),
    y = h * l.top + j * rowH,
    width = w * (l.right - l.left) * (end - start);
  const dx = trim ? Math.min(7, width * 0.04) : 0,
    dy = trim ? Math.min(7, rowH * 0.09) : 0;
  const c = canvas(width - 2 * dx, rowH - 2 * dy);
  c.getContext("2d").drawImage(
    img,
    x + dx,
    y + dy,
    c.width,
    c.height,
    0,
    0,
    c.width,
    c.height,
  );
  return c;
}
// Supply the selected model inside the worker. No network or browser storage.
function ocrUrl(language) {
  const key = "combined-" + language;
  if (!urls.has(key)) {
    const encoded = document.getElementById("asset-" + language).textContent;
    const localModel =
      "self.fetch=async()=>new Response(Uint8Array.from(atob('" +
      encoded +
      "'),c=>c.charCodeAt(0)));";
    urls.set(
      key,
      URL.createObjectURL(
        new Blob(
          [localModel, ";\n", bytes("core"), ";\n", bytes("ocrWorker")],
          { type: "text/javascript" },
        ),
      ),
    );
  }
  return urls.get(key);
}
export async function makeWorker(language) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          Error(
            "OCR did not start. Try a current Chrome or Edge browser, or enter lines manually.",
          ),
        ),
      30000,
    );
    createWorker(language, 1, {
      workerPath: ocrUrl(language),
      workerBlobURL: false,
      langPath: "./offline",
      cacheMethod: "none",
      errorHandler: reject,
    })
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}
export async function scan(page, worker, onLine, cancel) {
  const img = await imageOf(page.image),
    rows = manualRows(page.layout);
  for (const [j, row] of rows.entries()) {
    onLine(j + 1);
    for (const [k, col] of page.layout.columns.entries()) {
      if (cancel.current) return null;
      if (col.skip) continue;
      const field = crop(img, page.layout, j, k, true);
      const pixels = field
        .getContext("2d")
        .getImageData(0, 0, field.width, field.height).data;
      if (!pixels.some((v, i) => i % 4 !== 3 && v < 230)) continue;
      const { data } = await worker.recognize(field, {
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        user_defined_dpi: "300",
      });
      const value = data.text.trim().replace(/\s+/g, " ");
      row.raw[k] = row.values[k] = value;
      row.scores[k] = value ? Math.round(data.confidence) : null;
    }
  }
  return cancel.current ? null : rows;
}
