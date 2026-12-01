// Copies the barcode reader (ZXing, WebAssembly) into public/ so the app serves it itself.
// Runs after npm install, so it always matches the installed version.
import { cpSync, existsSync, mkdirSync } from "node:fs";

const from = "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm";
if (existsSync(from)) {
  mkdirSync("public/zxing", { recursive: true });
  cpSync(from, "public/zxing/zxing_reader.wasm");
}

// The PDF reader's worker (pdf.js), used to turn plan PDFs into PNG images on the phone.
const pdfWorker = "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs";
if (existsSync(pdfWorker)) {
  mkdirSync("public/pdfjs", { recursive: true });
  cpSync(pdfWorker, "public/pdfjs/pdf.worker.min.mjs");
}
