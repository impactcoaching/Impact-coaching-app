// Copies the barcode reader (ZXing, WebAssembly) into public/ so the app serves it itself.
// Runs after npm install, so it always matches the installed version.
import { cpSync, existsSync, mkdirSync } from "node:fs";

const from = "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm";
if (existsSync(from)) {
  mkdirSync("public/zxing", { recursive: true });
  cpSync(from, "public/zxing/zxing_reader.wasm");
}
