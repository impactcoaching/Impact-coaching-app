// Draws the app icons (home screen, favicon, Apple touch icon). Run: node scripts/make-icons.cjs (needs Playwright)
const { chromium } = require("playwright");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const root = path.resolve(__dirname, "..");
const font = `file://${root}/src/lib/pdf/fonts/barlow-condensed-latin-900-italic.woff`;

// scale: how much of the square the word fills (maskable icons need it inside the middle 80%)
const html = (scale) => `<!doctype html><html><head><style>
@font-face{font-family:BC;font-weight:900;font-style:italic;src:url(${font})}
html,body{margin:0}
.sq{width:512px;height:512px;background:#060607;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center}
.sq:before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(255,46,136,.32),rgba(255,46,136,.08) 45%,transparent 70%)}
.w{position:relative;font-family:BC;font-weight:900;font-style:italic;font-size:${Math.round(168 * scale)}px;line-height:1;color:#fff;letter-spacing:.01em;margin-left:-${Math.round(8 * scale)}px}
.w b{color:#FF2E88;text-shadow:0 0 30px rgba(255,46,136,.7)}
</style></head><body><div class="sq"><div class="w">IMPACT<b>.</b></div></div></body></html>`;

const out = [
  ["public/icons/icon-512.png", 512, 0.9],
  ["public/icons/icon-192.png", 192, 0.9],
  ["public/icons/maskable-512.png", 512, 0.78],
  ["src/app/icon.png", 64, 1],
  ["src/app/apple-icon.png", 180, 0.9],
];

(async () => {
const browser = await chromium.launch();
for (const [file, size, scale] of out) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: size / 512 });
  const tmp = path.join(os.tmpdir(), "impact-icon.html");
  fs.writeFileSync(tmp, html(scale));
  await page.goto("file://" + tmp);
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".sq").screenshot({ path: path.join(root, file) });
  await page.close();
}
await browser.close();
})();
