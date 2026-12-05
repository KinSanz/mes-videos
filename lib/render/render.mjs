#!/usr/bin/env node
// Rend un épisode image par image avec Playwright (Chromium headless, WebGL SwiftShader).
//   node lib/render/render.mjs episodes/<nom>                 → toutes les images
//   node lib/render/render.mjs episodes/<nom> --frames 15,75  → seulement ces images (contrôle)
//   node lib/render/render.mjs episodes/<nom> --until 5       → s'arrête à 5 s
//   node lib/render/render.mjs episodes/<nom> --query who=leo → paramètres passés à la page (planches)
// Les images vont dans episodes/<nom>/build/frames/fNNNN.png
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { ({ chromium } = require(path.join(execSync("npm root -g").toString().trim(), "playwright"))); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const ep = args[0]?.replace(/\/$/, "");
if (!ep) { console.error("usage: node lib/render/render.mjs episodes/<nom> [--frames a,b,c] [--until secondes]"); process.exit(1); }
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };

const timeline = JSON.parse(fs.readFileSync(path.join(ROOT, ep, "build/timeline.json"), "utf8"));
const fps = timeline.fps;
const total = Math.round((Number(opt("--until")) || timeline.duration) * fps);
const frames = opt("--frames") ? opt("--frames").split(",").map(Number) : [...Array(total).keys()];
const outDir = path.join(ROOT, ep, "build/frames");
fs.mkdirSync(outDir, { recursive: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg" };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
let failed = false;
page.on("pageerror", (e) => { console.error("[erreur page]", e.message); failed = true; });
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}]`, m.text().slice(0, 300)); });
await page.goto(`http://localhost:${server.address().port}/lib/render/player.html?ep=${encodeURIComponent(ep)}${opt("--query") ? "&" + opt("--query") : ""}`);
await page.waitForFunction(() => window.READY === true || false, null, { timeout: 180000 }).catch((e) => { failed = true; console.error(e.message); });
if (failed) { await browser.close(); server.close(); process.exit(1); }

const t0 = Date.now();
for (const [n, f] of frames.entries()) {
  await page.evaluate(([t, f]) => window.setTime(t, f), [f / fps, f]);
  await page.screenshot({ path: path.join(outDir, `f${String(f).padStart(4, "0")}.png`) });
  if (n % 30 === 0) console.log(`image ${f} (${n + 1}/${frames.length}) — ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await browser.close();
server.close();
console.log(`${frames.length} images → ${path.relative(ROOT, outDir)}`);
