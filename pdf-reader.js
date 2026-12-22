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

// Returns the text for the line-based parser and the same rows with positions.
// `hasText` is false for a scanned page: there is nothing to read then.
export async function extractPdf(file) {
  const pdfjs = await getPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: bytes }).promise;
  } catch (error) {
    if (error?.name === "PasswordException") {
      throw new Error("PDF on suojattu salasanalla. Tallenna siitä suojaamaton kopio ja valitse se.");
    }
    if (error?.name === "InvalidPDFException") {
      throw new Error("Tiedosto ei ole ehjä PDF. Lataa palkkalaskelma uudelleen ja valitse se.");
    }
    throw error;
  }
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    pages.push((await page.getTextContent()).items);
  }
  const layout = buildLayout(pages);
  return { text: layout.text, layout, hasText: /[\p{L}\d]/u.test(layout.text) };
}
