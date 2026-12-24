// Find text that is in a PDF but cannot be seen on its pages.
//
// The test does not look for black rectangles. It walks the drawing commands to
// learn where every letter is, then looks at the finished picture. If the file
// says there is a letter and the picture shows one flat colour there, the letter
// is hidden, whatever hides it: a box, an image, white ink, a layer, a scan.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import readerSource from "reader-source";
import { imagePdf } from "./pdfwrite.js";

const { OPS, Util } = pdfjs;
const MAX_VERSIONS = 8;

const PATIENCE = 30000; // for one step, such as one page

/** The reader works beside the page, so a broken file cannot freeze it. */
function startReader() {
  const link = URL.createObjectURL(new Blob([readerSource], { type: "text/javascript" }));
  const thread = new Worker(link);
  const worker = pdfjs.PDFWorker.create ? pdfjs.PDFWorker.create({ port: thread }) : new pdfjs.PDFWorker({ port: thread });
  return { worker, stop() { worker.destroy(); thread.terminate(); URL.revokeObjectURL(link); } };
}

/** Wait for a step, but not for ever. */
function soon(promise, patience) {
  let clock;
  const late = new Promise((_, fail) => {
    clock = setTimeout(() => fail(Object.assign(
      new Error("this file takes too long to read, it may be damaged"), { late: true })), patience);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(clock));
}

const open = (bytes, worker) => pdfjs.getDocument({
  worker, data: bytes.slice(), isEvalSupported: false, useSystemFonts: true,
  disableFontFace: false, verbosity: 0, stopAtErrors: false,
}).promise;

/** Every letter on the page: what it is, and its box in page pixels. */
function letters(list, page, view) {
  const out = [], stack = [];
  const fresh = () => ({ ctm: [1, 0, 0, 1, 0, 0], font: null, size: 0, dir: 1, char: 0, word: 0,
    stretch: 1, leading: 0, rise: 0, mode: 0 });
  let s = fresh(), tm = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lineX = 0, lineY = 0;
  const push = () => stack.push({ ...s });
  const pop = () => { s = stack.pop() ?? s; };
  const apply = (m) => { if (m) s.ctm = Util.transform(s.ctm, m); };
  const move = (dx, dy) => { x = lineX += dx; y = lineY += dy; };
  const setFont = (id, size) => {
    try { s.font = page.commonObjs.get(id); } catch { s.font = null; }
    s.dir = size < 0 ? -1 : 1;
    s.size = Math.abs(size);
  };

  function show(glyphs) {
    if (!s.font) return;
    const unit = s.font.fontMatrix?.[0] || 0.001, vertical = s.font.vertical;
    const m = Util.transform(view, Util.transform(s.ctm, Util.transform(tm,
      [s.stretch * s.dir, 0, 0, 1, x, y + s.rise])));
    let at = 0;
    for (const g of glyphs) {
      if (typeof g === "number") { at += (vertical ? 1 : -1) * g * s.size / 1000; continue; }
      if (!g) continue;
      const gap = (g.isSpace ? s.word : 0) + s.char;
      if (vertical) { at += (g.vmetric?.[0] ?? -g.width) * unit * s.size - gap; continue; }
      const wide = g.width * unit * s.size;
      const point = (px, py) => Util.applyTransform([px, py], m);
      out.push({
        text: (g.unicode || "").replace(/\p{C}/gu, ""), mode: s.mode,
        em: Math.hypot(m[2], m[3]) * s.size,
        // The band where every letter has ink, tall or short.
        core: [point(at + wide * 0.08, s.size * 0.05), point(at + wide * 0.92, s.size * 0.05),
          point(at + wide * 0.92, s.size * 0.46), point(at + wide * 0.08, s.size * 0.46)],
        tall: [point(at + wide * 0.08, -s.size * 0.12), point(at + wide * 0.92, -s.size * 0.12),
          point(at + wide * 0.92, s.size * 0.7), point(at + wide * 0.08, s.size * 0.7)],
        box: [point(at, -s.size * 0.24), point(at + wide, -s.size * 0.24),
          point(at + wide, s.size * 0.8), point(at, s.size * 0.8)],
      });
      at += wide + gap * s.dir;
    }
    if (vertical) y -= at; else x += at * s.stretch * s.dir;
  }

  for (let i = 0; i < list.fnArray.length; i++) {
    const a = list.argsArray[i];
    switch (list.fnArray[i]) {
      case OPS.save: case OPS.beginGroup: push(); break;
      case OPS.restore: case OPS.endGroup: case OPS.paintFormXObjectEnd: pop(); break;
      case OPS.transform: apply(a); break;
      case OPS.paintFormXObjectBegin: push(); apply(a[0]); break;
      case OPS.beginAnnotation: push(); s = fresh(); apply(a[2]); apply(a[3]); break;
      case OPS.endAnnotation: pop(); break;
      case OPS.beginText: tm = [1, 0, 0, 1, 0, 0]; x = y = lineX = lineY = 0; break;
      case OPS.setCharSpacing: s.char = a[0]; break;
      case OPS.setWordSpacing: s.word = a[0]; break;
      case OPS.setHScale: s.stretch = a[0] / 100; break;
      case OPS.setLeading: s.leading = -a[0]; break;
      case OPS.setFont: setFont(a[0], a[1]); break;
      case OPS.setGState: for (const [k, v] of a[0]) if (k === "Font") setFont(v[0], v[1]); break;
      case OPS.setTextRenderingMode: s.mode = a[0]; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.moveText: move(a[0], a[1]); break;
      case OPS.setLeadingMoveText: s.leading = a[1]; move(a[0], a[1]); break;
      case OPS.setTextMatrix: tm = [...(a.length === 1 ? a[0] : a)]; x = y = lineX = lineY = 0; break;
      case OPS.nextLine: move(0, s.leading); break;
      case OPS.showText: show(a[0]); break;
    }
  }
  return out;
}

const bounds = (points) => {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** What the picture shows where a letter should be: flat colour or not. */
function look(pixels, w, h, core) {
  const [l, t, r, b] = bounds(core);
  if (r <= 0 || b <= 0 || l >= w || t >= h) return { off: true };
  const x0 = Math.max(0, Math.round(l)), x1 = Math.min(w, Math.round(r));
  const y0 = Math.max(0, Math.round(t)), y1 = Math.min(h, Math.round(b));
  if (x1 - x0 < 2 || y1 - y0 < 3) return null; // too small to judge
  const low = [255, 255, 255], high = [0, 0, 0], sum = [0, 0, 0];
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const at = (py * w + px) * 4;
      for (let c = 0; c < 3; c++) {
        const v = pixels[at + c];
        if (v < low[c]) low[c] = v;
        if (v > high[c]) high[c] = v;
        sum[c] += v;
      }
    }
  }
  const mean = sum.map((v) => v / ((x1 - x0) * (y1 - y0)));
  const spread = Math.max(...high.map((v, c) => v - low[c]));
  // A box burned into a scan is never one exact colour, so dark gets more room.
  const flat = spread <= 12 || (spread <= 48 && Math.max(...mean) < 60);
  return { flat, color: mean };
}

const REASONS = {
  off: "outside the edge of the page",
  dark: "under a dark box",
  pale: "in invisible or white ink",
  cover: "under something the same colour",
};

function group(all, pixels, w, h) {
  const marks = all.map((g) => {
    // Dots and dashes have ink in odd places, so look at all of the space they have.
    const letter = /[\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{N}]/u.test(g.text);
    const seen = look(pixels, w, h, letter ? g.core : g.box);
    return seen && { letter, hidden: Boolean(seen.off || seen.flat), ...seen };
  });
  const found = [];
  let run = null;
  const close = () => {
    if (run) {
      run.text = (run.text + run.tail).trimEnd();
      const real = run.text.replace(/[^\p{L}\p{N}]/gu, "").length;
      // The stem of a bold "i" is flat too, but it stops at the line it stands on.
      // A few letters alone only count when the flat colour goes on past both ends.
      const around = real > 3 || run.reason === "off"
        || run.tall.every((core) => look(pixels, w, h, core)?.flat);
      // The hidden text behind a scan is a computer's guess and sits a little off,
      // so scraps of it land on blank paper.
      const guess = run.mode === 3 && real < (run.reason === "dark" ? 3 : 5);
      if (real && around && !guess) found.push(run);
    }
    run = null;
  };
  all.forEach((g, i) => {
    const mark = marks[i], box = bounds(g.box);
    if (run) {
      const gap = Math.max(box[0] - run.last[2], run.last[0] - box[2]);
      const apart = Math.abs((box[1] + box[3]) - (run.last[1] + run.last[3])) / 2;
      if (gap > g.em * 1.5 || apart > g.em * 0.5) close();
      else if (gap > g.em * 0.2 && !/\s$/.test(run.text + run.tail)) run.tail += " ";
    }
    if (mark && !mark.hidden) { close(); return; }
    if (!mark?.letter) { if (run) { run.tail += g.text; run.last = box; } return; }
    const reason = mark.off ? "off" : Math.max(...mark.color) < 100 ? "dark"
      : Math.min(...mark.color) > 235 ? "pale" : "cover";
    if (run && run.reason !== reason) close();
    if (!run) run = { text: "", tail: "", box: [...box], tall: [], mode: g.mode, reason, color: mark.color ?? [0, 0, 0] };
    run.text += run.tail + g.text;
    run.tail = "";
    run.last = box;
    run.tall.push(g.tall);
    run.box = [Math.min(run.box[0], box[0]), Math.min(run.box[1], box[1]),
      Math.max(run.box[2], box[2]), Math.max(run.box[3], box[3])];
  });
  close();
  return found.map(({ text, box, reason, color }) => ({
    text, reason: REASONS[reason], kind: reason, color: `rgb(${color.map(Math.round).join(" ")})`,
    box: [box[0] / w, box[1] / h, (box[2] - box[0]) / w, (box[3] - box[1]) / h],
  }));
}

async function render(page) {
  const base = page.getViewport({ scale: 1 });
  // Phones refuse very large canvases: keep each page under 4 million pixels.
  const scale = Math.min(3, 1500 / Math.min(base.width, base.height), Math.sqrt(4e6 / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  await page.render({ canvasContext: context, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE }).promise;
  return { canvas, context, viewport, width: base.width, height: base.height };
}

async function linesOf(doc) {
  const lines = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let line = "";
    for (const item of content.items) {
      line += item.str ?? "";
      if (item.hasEOL) { lines.push(line); line = ""; }
    }
    lines.push(line);
  }
  return lines.map((t) => t.trim()).filter(Boolean);
}

/** Older versions left inside the file, and the lines that only they have. */
async function versions(bytes, doc, worker) {
  const ends = [];
  for (let i = bytes.indexOf(37); i >= 0 && i < bytes.length; i = bytes.indexOf(37, i + 1)) {
    if (bytes[i + 1] === 37 && bytes[i + 2] === 69 && bytes[i + 3] === 79 && bytes[i + 4] === 70) ends.push(i + 5);
  }
  if (ends.length < 2) return [];
  // Compare without spaces, so text that only moved to another line is not news.
  const plain = (text) => text.replace(/\s+/g, "");
  const now = plain((await linesOf(doc)).join(""));
  const out = [];
  for (const end of ends.slice(0, -1).slice(-MAX_VERSIONS)) {
    let old;
    try {
      old = await open(bytes.subarray(0, end), worker);
      const lost = (await linesOf(old)).filter((line) => !now.includes(plain(line)));
      if (lost.length && !out.some((v) => v.lines.join() === lost.join())) out.push({ lines: [...new Set(lost)] });
    } catch { /* that part is not a whole document, so there is nothing to show */ } finally {
      await old?.destroy();
    }
  }
  return out;
}

async function readPage(doc, n, patience) {
  const page = await soon(doc.getPage(n), patience);
  const { canvas, context, viewport, width, height } = await soon(render(page), patience);
  const list = await soon(page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.ENABLE }), patience);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const all = letters(list, page, viewport.transform);
  const hidden = group(all, data, canvas.width, canvas.height);
  page.cleanup();
  return { canvas, width, height, hidden, letters: all.length, failed: false };
}

/** Check a PDF. onPage is called as each page is ready. */
export async function inspect(bytes, onPage = () => {}, patience = PATIENCE) {
  const reader = startReader();
  try {
    const doc = await soon(open(bytes, reader.worker), patience);
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      let result = { number: n, count: doc.numPages, hidden: [], letters: 0, failed: true };
      try {
        result = { ...result, ...await readPage(doc, n, patience) };
      } catch (error) {
        if (error?.late) throw error;
      }
      pages.push(result);
      await onPage(result);
      await new Promise((done) => setTimeout(done));
    }
    const notes = [], extras = async () => {
    for (let n = 1; n <= doc.numPages; n++) {
      for (const a of await (await doc.getPage(n)).getAnnotations()) {
        const text = a.contentsObj?.str?.trim();
        if (text && !["Widget", "Link", "FreeText"].includes(a.subtype) && !notes.includes(text)) notes.push(text);
      }
    }
    };
    await soon(extras(), patience);
    const { info } = await doc.getMetadata().catch(() => ({ info: {} }));
    const files = Object.values((await doc.getAttachments().catch(() => null)) ?? {}).map((f) => f.filename);
    return { pages, versions: await soon(versions(bytes, doc, reader.worker), patience * 2), notes, files, author: info?.Author?.trim() || "" };
  } finally {
    reader.stop();
  }
}

export const countHidden = (r) => r.pages.reduce((n, p) => n + p.hidden.length, 0) + r.versions.length;

/** Turn every page into a picture, so there is nothing left underneath. */
export async function safeCopy(pages) {
  if (pages.some((p) => p.failed)) throw new Error("a page could not be drawn");
  const images = [];
  for (const { canvas, width, height } of pages) {
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    images.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height, width, height });
  }
  return imagePdf(images);
}
