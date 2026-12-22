import { buildLayout } from "./payslip-layout.js";

const PDFJS_URL = new URL("./vendor/pdfjs/pdf.min.mjs", import.meta.url).href;
const PDFJS_WORKER = new URL("./vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

let pdfjsPromise;
async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(PDFJS_URL).then(mod => {
      mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      return mod;
    });
  }
  return pdfjsPromise;
}

// A page whose picture covers most of the paper was scanned. The text on it, if
// any, comes from a text recognition program and can have a wrong digit.
async function isScanned(page, OPS, width, height) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const images = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  const stack = [];
  let [a, b, c, d] = [1, 0, 0, 1];
  let covered = 0;
  let hiddenText = false;
  fnArray.forEach((fn, i) => {
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) stack.push([a, b, c, d]);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) [a, b, c, d] = stack.pop() ?? [a, b, c, d];
    if (fn === OPS.transform) {
      const [e, f, g, h] = argsArray[i];
      [a, b, c, d] = [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h];
    } else if (fn === OPS.setTextRenderingMode) hiddenText ||= argsArray[i][0] === 3;
    else if (images.has(fn)) covered += Math.abs(a * d - b * c);
  });
  return hiddenText || covered > width * height * 0.5;
}

// Turns the page so that most of its text runs from left to right. The page can
// be stored sideways, or marked to be shown sideways. Other text, such as a
// notice along the edge of the paper, is not a part of any row and is left out.
function uprightItems(items) {
  const turnOf = ({ transform: [a, b] }) => Math.abs(b) <= Math.abs(a) * 0.05 ? a > 0 ? 0 : 2 : Math.abs(a) <= Math.abs(b) * 0.05 ? b > 0 ? 1 : 3 : null;
  const letters = [0, 0, 0, 0];
  for (const item of items) if (turnOf(item) != null) letters[turnOf(item)] += item.str.trim().length;
  const turn = letters.indexOf(Math.max(...letters));
  const point = (x, y) => [[x, y], [y, -x], [-x, -y], [-y, x]][turn];
  return items.filter(item => turnOf(item) === turn).map(item => {
    const [a, b, c, d, x, y] = item.transform;
    return { ...item, transform: [...point(a, b), ...point(c, d), ...point(x, y)] };
  });
}

export async function readDocument(pdf, OPS) {
  const pages = [];
  let scanned = false;
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const [left, bottom, right, top] = page.view;
    pages.push(uprightItems((await page.getTextContent()).items.filter(item => item.transform)));
    scanned ||= await isScanned(page, OPS, right - left, top - bottom);
  }
  return { ...buildLayout(pages), scanned };
}

// Returns the text for the line-based parser and the same rows with positions.
// `hasText` is false for a scanned page: there is nothing to read then.
export async function extractPdf(file) {
  const pdfjs = await getPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const layout = await readDocument(pdf, pdfjs.OPS);
    return { text: layout.text, layout, hasText: /[\p{L}\d]/u.test(layout.text) };
  } catch (error) {
    if (error?.name === "PasswordException") {
      throw new Error("PDF on suojattu salasanalla. Tallenna siitä suojaamaton kopio ja valitse se.");
    }
    if (["InvalidPDFException", "FormatError", "MissingPDFException", "UnknownErrorException"].includes(error?.name)) {
      throw new Error("Tiedosto ei ole ehjä PDF. Lataa palkkalaskelma uudelleen ja valitse se.");
    }
    throw error;
  }
}
