// Rend chaque image de scene.html avec Playwright (Chromium headless, WebGL)
// Usage : node render.mjs <build_dir> <node_modules_dir> [premiere_image] [derniere_image]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const [build, nodeModules, from = "0", to] = process.argv.slice(2);
const timeline = JSON.parse(fs.readFileSync(path.join(build, "timeline.json"), "utf8"));
const total = Math.round(timeline.duration * timeline.fps);
const last = to ? Number(to) : total - 1;
const framesDir = path.join(build, "frames");
fs.mkdirSync(framesDir, { recursive: true });

const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let file;
  if (url === "/" || url === "/scene.html") file = path.join(here, "scene.html");
  else if (url.startsWith("/three/")) file = path.join(nodeModules, url);
  else if (url.startsWith("/build/")) file = path.join(build, url.slice(7));
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
page.on("console", (m) => console.log("[page]", m.text()));
page.on("pageerror", (e) => { console.error("[page error]", e); process.exit(1); });
await page.goto(`http://localhost:${port}/scene.html`);
await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
await page.evaluate(() => document.fonts.ready);

const t0 = Date.now();
for (let f = Number(from); f <= last; f++) {
  await page.evaluate((t) => window.setTime(t), f / timeline.fps);
  await page.screenshot({ path: path.join(framesDir, `f${String(f).padStart(4, "0")}.png`) });
  if (f % 30 === 0) console.log(`image ${f}/${last} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
await browser.close();
server.close();
