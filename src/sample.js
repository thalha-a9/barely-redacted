// The document on the front page. It is a real PDF with three real mistakes in
// it: boxes drawn over text, white text, and an older version left in the file.
import { stream, writePdf } from "./pdfwrite.js";

const SIZE = 12, WIDE = SIZE * 0.6, LEFT = 28, TOP = 425, LINE = 25;

// [[text]] is covered with a black box. {{text}} is typed in white.
const memo = (last) => [
  "Office of Snack Security",
  "Incident report 114",
  "",
  "On Tuesday at [[11:42]], [[Kevin]] was seen",
  "leaving the kitchen with a fork.",
  "",
  "The birthday cake belonged to [[the CEO]].",
  "Two slices are missing. One was found in",
  "[[the server room, rack 4]].",
  "",
  "Our witness is [[the office dog, Biscuit]].",
  "",
  "Action: [[blame the printer]].",
  "",
  last,
  "{{I had the other slice. Tell no one.}}",
];

const escape = (s) => s.replace(/[\\()]/g, "\\$&");

function draw(lines) {
  const text = [], boxes = [];
  lines.forEach((line, i) => {
    const y = TOP - i * LINE;
    let x = LEFT;
    for (const part of line.split(/(\[\[.*?\]\]|\{\{.*?\}\})/)) {
      if (!part) continue;
      const bare = part.replace(/^(\[\[|\{\{)|(\]\]|\}\})$/g, "");
      const white = part.startsWith("{{");
      text.push(`BT /${i < 1 ? "B" : "F"} ${SIZE} Tf ${white ? 1 : 0} g ${x} ${y} Td (${escape(bare)}) Tj ET`);
      if (part.startsWith("[[")) boxes.push(`0 g ${x - 2} ${y - 5} ${bare.length * WIDE + 4} 17 re f`);
      x += bare.length * WIDE;
    }
  });
  return [...text, ...boxes].join("\n");
}

export function samplePdf() {
  const first = writePdf({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    3: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 465] /Contents 4 0 R " +
       "/Resources << /Font << /F 5 0 R /B 6 0 R >> >> >>",
    4: stream(draw(memo("Author of this report: Kevin"))),
    5: "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    6: "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>",
  });
  // Saving over a PDF often adds the change to the end and keeps the old page.
  return writePdf({ 4: stream(draw(memo("Author of this report: unknown"))) },
    { before: first.bytes, prev: first.start }).bytes;
}
