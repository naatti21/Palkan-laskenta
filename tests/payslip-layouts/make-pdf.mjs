// Builds synthetic PDFs with real x/y positions, so that column layouts can be
// tested through pdf.js. Synthetic values only: never add a real payslip here.
const WIDTHS = { " ": .278, ",": .278, ".": .278, ":": .278, "-": .333, "–": .556, "/": .278, "%": .889, "(": .333, ")": .333,
  i: .222, j: .222, l: .222, t: .278, f: .278, r: .333, I: .278, m: .833, w: .722, M: .833, W: .944 };
const WIN_ANSI = new Map([["€", 0x80], ["–", 0x96], ["—", 0x97]]);

export function textWidth(text, size = 9) {
  return [...String(text)].reduce((sum, ch) =>
    sum + (WIDTHS[ch] ?? (/\d/.test(ch) ? .556 : ch === ch.toUpperCase() ? .68 : .53)), 0) * size;
}

function pdfString(text) {
  let out = "";
  for (const ch of String(text)) {
    const code = WIN_ANSI.get(ch) ?? ch.codePointAt(0);
    if (code > 255) throw new Error(`Character ${ch} is outside WinAnsi`);
    out += code < 32 || code > 126 || "()\\".includes(ch) ? `\\${code.toString(8).padStart(3, "0")}` : ch;
  }
  return `(${out})`;
}

// A cell is [x, text] or [x, text, options]. options.right aligns the text to
// end at x, options.dy moves the baseline, options.split draws every character
// separately and options.size changes the font size.
function cellOps([x, text, options = {}]) {
  const size = options.size ?? 9;
  const start = options.right ? x - textWidth(text, size) : x;
  const draw = (at, value, y) => `BT /F1 ${size} Tf 1 0 0 1 ${at.toFixed(2)} ${y.toFixed(2)} Tm ${pdfString(value)} Tj ET`;
  return y => {
    const base = y + (options.dy ?? 0);
    if (!options.split) return [draw(start, text, base)];
    let at = start;
    return [...text].map(ch => {
      const op = draw(at, ch, base);
      at += textWidth(ch, size);
      return ch === " " ? "" : op;
    }).filter(Boolean);
  };
}

// pages: array of pages; page: array of [y, ...cells]. `scan` covers every page
// with an image, like a scanner does: "image" has no text at all and "text" adds
// the invisible text of a text recognition program.
export function makeLayoutPdf(pages, { scan = null } = {}) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  if (scan) objects.push("<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\xf0\nendstream");
  const kids = [];
  for (const rows of pages) {
    const text = rows.flatMap(([y, ...cells]) => cells.flatMap(cell => cellOps(cell)(y))).join("\n");
    const content = scan ? `q 595 0 0 842 0 0 cm /Im1 Do Q\n3 Tr\n${text}` : text;
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> ${scan ? "/XObject << /Im1 4 0 R >>" : ""} >> /Contents ${objects.length} 0 R >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}
