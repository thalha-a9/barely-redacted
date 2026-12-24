// Each test builds a PDF with one way of hiding text, or one that hides nothing.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { degrees, PDFDocument, PDFName, PDFOperator, PDFString, rgb, StandardFonts } from "pdf-lib";
import { start } from "./browser.mjs";

const SECRET = "Agent Marigold";
const black = rgb(0, 0, 0), white = rgb(1, 1, 1);

async function pdf(draw, options = {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage(options.size ?? [500, 300]);
  const font = await doc.embedFont(options.font ?? StandardFonts.TimesRoman);
  const text = (t, x, y, more = {}) => page.drawText(t, { x, y, size: 14, font, color: black, ...more });
  const box = (x, y, width, height, color = black, more = {}) => page.drawRectangle({ x, y, width, height, color, ...more });
  text("This line can be read by anyone.", 40, 250);
  await draw({ doc, page, font, text, box });
  return doc.save({ useObjectStreams: false });
}
const under = (t, size = 14) => t.length * size * 0.6;

/** A one-pixel dark image, stretched over the text. */
function dot() {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.from("00000001000000010802000000", "hex")),
    chunk("IDAT", deflateSync(Buffer.from([0, 30, 30, 40]))), chunk("IEND", Buffer.alloc(0))]);
}

const hides = {
  "black box": ({ text, box }) => { text(SECRET, 40, 200); box(36, 194, under(SECRET), 20); },
  "box over part of a word": ({ text, box }) => {
    text("Hello", 40, 200); text(SECRET, 80, 200); text("goodbye", 172, 200); box(79, 194, 92, 20); },
  "white box": ({ text, box }) => { text(SECRET, 40, 200); box(36, 194, under(SECRET), 20, white); },
  "coloured box": ({ text, box }) => { text(SECRET, 40, 200); box(36, 194, under(SECRET), 20, rgb(0.2, 0.5, 0.9)); },
  "white text": ({ text }) => text(SECRET, 40, 200, { color: white }),
  "nearly white text": ({ text }) => text(SECRET, 40, 200, { color: rgb(0.98, 0.98, 0.98) }),
  "black text on black": ({ text, box }) => { box(36, 194, under(SECRET), 20); text(SECRET, 40, 200); },
  "fully transparent text": ({ text }) => text(SECRET, 40, 200, { opacity: 0 }),
  "image on top": async ({ doc, page, text }) => {
    text(SECRET, 40, 200);
    page.drawImage(await doc.embedPng(dot()), { x: 36, y: 194, width: under(SECRET), height: 20 });
  },
  "text off the page": ({ text }) => text(SECRET, 40, -60),
  "cropped page": ({ page, text }) => { text(SECRET, 40, 30); page.setCropBox(0, 100, 500, 200); },
  "turned page": ({ page, text, box }) => { text(SECRET, 40, 200); box(36, 194, under(SECRET), 20); page.setRotation(degrees(90)); },
  "slanted text": ({ text, box }) => {
    text(SECRET, 60, 100, { rotate: degrees(30) });
    box(62, 90, under(SECRET) + 10, 24, black, { rotate: degrees(30) });
  },
  "page inside a page": async ({ doc, page }) => {
    const inner = await PDFDocument.load(await pdf(hides["black box"]));
    const [form] = await doc.embedPdf(inner);
    page.drawPage(form, { x: 100, y: 20, xScale: 0.7, yScale: 0.7 });
  },
  "black square comment": ({ doc, page, text }) => {
    text(SECRET, 40, 200);
    const look = doc.context.register(doc.context.stream(`0 g 0 0 ${under(SECRET)} 20 re f`,
      { Type: "XObject", Subtype: "Form", BBox: [0, 0, under(SECRET), 20] }));
    page.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Square", Rect: [36, 194, 36 + under(SECRET), 214], F: 4, AP: { N: look } }))]));
  },
  "layer switched off": ({ doc, page, text }) => {
    const layer = doc.context.register(doc.context.obj({ Type: "OCG", Name: PDFString.of("Names") }));
    doc.catalog.set(PDFName.of("OCProperties"), doc.context.obj({ OCGs: [layer], D: { OFF: [layer], Order: [layer] } }));
    page.node.normalizedEntries().Resources.set(PDFName.of("Properties"), doc.context.obj({ Names: layer }));
    page.pushOperators(PDFOperator.of("BDC", [PDFName.of("OC"), PDFName.of("Names")]));
    text(SECRET, 40, 200);
    page.pushOperators(PDFOperator.of("EMC"));
  },
};

const honest = {
  "plain text": ({ text }) => text("Nothing to see here, 1234567890 il.,-", 40, 200),
  "white text on a black heading": ({ text, box }) => { box(36, 194, 300, 24); text("Quarterly totals 2026", 40, 200, { color: white }); },
  "real redaction, text removed": ({ box }) => box(36, 194, 100, 20),
  "text on a yellow highlight": ({ text, box }) => { box(36, 194, 200, 20, rgb(1, 1, 0)); text("Read this part", 40, 200); },
  "see-through highlight over text": ({ text, box }) => { text("Read this part", 40, 200); box(36, 194, 200, 20, rgb(1, 1, 0), { opacity: 0.4 }); },
  "pale grey text": ({ text }) => text("Draft copy, not final", 40, 200, { color: rgb(0.85, 0.85, 0.85) }),
  "very bold letters": ({ text }) => text("Illicit illness fill till ill", 40, 200),
  "small print": ({ text }) => text("Terms and conditions apply, see the reverse for details.", 40, 200, { size: 5 }),
  "box beside text": ({ text, box }) => { text("Name:", 40, 200); box(82, 194, 100, 20); },
  "line through text": ({ text, box }) => { text("Struck out words", 40, 200); box(38, 203, 110, 1); },
};

const t = await start(4);
const out = [];
const test = (name, work) => out.push(work().then(() => [name], (error) => [name, error]));
const squash = (a) => a.join("").replace(/\s/g, "");

for (const [name, draw] of Object.entries(hides)) {
  test(`finds: ${name}`, async () => {
    const r = await t.inspect(await pdf(draw), { safe: true });
    assert.equal(r.error, undefined);
    assert.equal(squash(r.texts), squash([SECRET]));
    assert.equal(r.copy.total, 0, "the safe copy still hides something");
    assert.equal(r.copy.pages[0].letters, 0, "the safe copy still has text");
  });
}
for (const [name, draw] of Object.entries(honest)) {
  for (const font of [StandardFonts.TimesRoman, StandardFonts.HelveticaBold, StandardFonts.Courier]) {
    test(`stays quiet: ${name}, ${font}`, async () => {
      const r = await t.inspect(await pdf(draw, { font }));
      assert.equal(r.error, undefined);
      assert.deepEqual(r.texts, []);
    });
  }
}
test("reads several pages", async () => {
  const doc = await PDFDocument.load(await pdf(hides["black box"]));
  const other = await PDFDocument.load(await pdf(honest["plain text"]));
  (await doc.copyPages(other, [0])).forEach((p) => doc.addPage(p));
  const r = await t.inspect(await doc.save(), { safe: true });
  assert.deepEqual(r.pages.map((p) => p.hidden.length), [1, 0]);
  assert.equal(r.copy.pages.length, 2);
});
test("says when a file is not a PDF", async () => {
  assert.match((await t.inspect(Buffer.from("hello"))).error, /InvalidPDF/);
});
test("stops waiting for a file that never ends", async () => {
  assert.match((await t.inspect(await pdf(honest["plain text"]), { patience: 0 })).error, /too long/);
});

// The finished page, as a person uses it.
test("the page works, offline, and sends nothing", async () => {
  const folder = mkdtempSync(join(tmpdir(), "barely-"));
  const file = join(folder, "letter.pdf");
  writeFileSync(file, await pdf(hides["black box"]));
  const context = await t.browser.newContext({ acceptDownloads: true, viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  const sent = [], errors = [];
  page.on("request", (r) => { if (!/^(file|blob|data):/.test(r.url())) sent.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`file://${resolve("dist/index.html")}`);
  await page.getByText("8 things not hidden after all").waitFor();
  assert.ok(await page.getByText("Author of this report: Kevin").isVisible(), "older version is listed");
  await page.setInputFiles("#file", file);
  await page.getByText("1 thing not hidden after all").waitFor();
  assert.ok(await page.locator("#list li", { hasText: SECRET }).isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360), "too wide for a phone");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#safe")]);
  assert.equal(download.suggestedFilename(), "letter-safe.pdf");
  const again = await t.inspect(readFileSync(await download.path()));
  assert.equal(again.total, 0);
  const blocked = await page.evaluate(() => fetch("https://example.com/").then(() => false, () => true));
  assert.ok(blocked, "the page could reach the network");
  assert.deepEqual([sent, errors], [[], []]);
  await context.close();
});

const results = await Promise.all(out);
const bad = results.filter(([, error]) => error);
for (const [name, error] of bad) console.log(`FAIL ${name}\n     ${error.message.split("\n").slice(0, 6).join("\n     ")}`);
console.log(`${results.length - bad.length} of ${results.length} tests passed`);
await t.close();
process.exit(bad.length ? 1 : 0);
