// A very small PDF writer: enough for the sample file and for safe copies.

const latin = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** objects: {number: body}, where a body is text or a list of text and bytes. */
export function writePdf(objects, { before, prev } = {}) {
  const parts = before ? [before, latin("\n")] : [latin("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  let at = parts.reduce((n, p) => n + p.length, 0);
  const add = (p) => { const b = typeof p === "string" ? latin(p) : p; parts.push(b); at += b.length; };
  const where = {};
  for (const [n, body] of Object.entries(objects)) {
    where[n] = at;
    add(`${n} 0 obj\n`);
    for (const piece of [body].flat()) add(piece);
    add("\nendobj\n");
  }
  const start = at;
  const row = (n) => `${String(where[n]).padStart(10, "0")} 00000 n \n`;
  const numbers = Object.keys(where).map(Number);
  if (prev === undefined) add("xref\n0 1\n0000000000 65535 f \n");
  else add("xref\n");
  for (const n of numbers) add(`${n} 1\n${row(n)}`);
  const size = Math.max(...numbers, 20) + 1;
  add(`trailer\n<< /Size ${size} /Root 1 0 R${prev === undefined ? "" : ` /Prev ${prev}`} >>\n`);
  add(`startxref\n${start}\n%%EOF\n`);
  return { bytes: join(parts), start };
}

export const stream = (text, extra = "") =>
  [`<< /Length ${text.length}${extra} >>\nstream\n`, text, "\nendstream"];

/** One JPEG per page and nothing else: no text, no layers, no history. */
export function imagePdf(pages) {
  const objects = { 1: "<< /Type /Catalog /Pages 2 0 R >>" };
  const kids = [];
  pages.forEach(({ jpeg, w, h, width, height }, i) => {
    const n = 3 + i * 3;
    kids.push(`${n} 0 R`);
    const draw = `q ${width} 0 0 ${height} 0 0 cm /I Do Q`;
    objects[n] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] ` +
      `/Resources << /XObject << /I ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`;
    objects[n + 1] = [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB ` +
      `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream"];
    objects[n + 2] = stream(draw);
  });
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(" ")}] >>`;
  return writePdf(objects).bytes;
}
