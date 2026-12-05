// Textures procédurales légères (canvas) : herbe, feuillage, bardage, bois, carrelage, bitume...
// Déterministes (générateur pseudo-aléatoire à graine) pour que chaque rendu soit identique.
import * as THREE from "three";

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function canvasTexture(size, draw, { repeat = [1, 1], color = true, mip = true } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }   // détourage net (pas de moyenne d'alpha)
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const cache = new Map();
const memo = (key, fn) => (cache.has(key) ? cache.get(key) : (cache.set(key, fn()), cache.get(key)));

/** Pelouse : base verte + milliers de petits traits de brins. */
export const grass = (repeat = [8, 8]) => memo("grass" + repeat, () => canvasTexture(512, (g, n) => {
  const r = rng(7);
  g.fillStyle = "#5f7a3c"; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 40; i++) {   // variations douces (zones plus sèches / plus vertes)
    const x = r() * n, y = r() * n, rad = 30 + r() * 80;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `hsla(${70 + r() * 25},35%,${30 + r() * 12}%,0.35)`); gr.addColorStop(1, "hsla(80,35%,35%,0)");
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 14000; i++) {
    const x = r() * n, y = r() * n, l = 3 + r() * 7, h = 70 + r() * 30, li = 25 + r() * 25;
    g.strokeStyle = `hsl(${h},${35 + r() * 15}%,${li}%)`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - l); g.stroke();
  }
}, { repeat }));

/** Feuillage (haies, arbres, plantes) : feuilles individuelles, ombre interne et reflets clairs. */
export const foliage = (hue = 95) => memo("fol" + hue, () => canvasTexture(512, (g, n) => {
  const r = rng(11 + hue);
  g.fillStyle = `hsl(${hue},28%,17%)`; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) {
    const x = r() * n, y = r() * n, s = 2.5 + r() * 5, l = 16 + r() * 34;
    g.fillStyle = `hsl(${hue + (r() - 0.5) * 24},${26 + r() * 22}%,${l}%)`;
    g.beginPath(); g.ellipse(x, y, s, s * 0.5, r() * Math.PI, 0, Math.PI * 2); g.fill();
  }
}, { repeat: [3, 3] }));

/** Feuillage détouré (fond transparent) : pour des silhouettes d'arbres feuillues, sans boules lisses. */
export const foliageCutout = (hue = 95) => memo("folc" + hue, () => canvasTexture(512, (g, n) => {
  const r = rng(29 + hue);
  g.clearRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) {   // ≈ 50 % de couverture : les trous dessinent la silhouette
    const x = r() * n, y = r() * n, s = 5 + r() * 8, l = 16 + r() * 34;
    g.fillStyle = `hsl(${hue + (r() - 0.5) * 24},${26 + r() * 22}%,${l}%)`;
    g.beginPath(); g.ellipse(x, y, s, s * 0.45, r() * Math.PI, 0, Math.PI * 2); g.fill();
  }
}, { repeat: [2, 2], mip: false }));

/** Bardage horizontal (maisons de banlieue). */
export const siding = (color = "#d9d4c7", repeat = [3, 3]) => memo("siding" + color + repeat, () => canvasTexture(256, (g, n) => {
  const r = rng(3);
  g.fillStyle = color; g.fillRect(0, 0, n, n);
  const board = n / 8;
  for (let i = 0; i < 8; i++) {
    const y = i * board;
    const grd = g.createLinearGradient(0, y, 0, y + board);
    grd.addColorStop(0, "rgba(255,255,255,0.10)");
    grd.addColorStop(0.85, "rgba(0,0,0,0.03)");
    grd.addColorStop(1, "rgba(0,0,0,0.22)");
    g.fillStyle = grd; g.fillRect(0, y, n, board);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.025})`; g.fillRect(r() * n, y + r() * board, 20 + r() * 40, 1); }
  }
}, { repeat }));

/** Parquet / plancher. */
export const wood = (color = "#a98463", repeat = [4, 4]) => memo("wood" + color + repeat, () => canvasTexture(512, (g, n) => {
  const r = rng(5);
  g.fillStyle = color; g.fillRect(0, 0, n, n);
  const w = n / 6;
  for (let i = 0; i < 6; i++) {
    const off = r() * n;
    g.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${0.03 + r() * 0.05})`;
    g.fillRect(i * w, 0, w, n);
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(60,35,20,${r() * 0.06})`; g.fillRect(i * w + r() * w, r() * n, 1, 20 + r() * 80); }
    g.fillStyle = "rgba(40,25,15,0.35)"; g.fillRect(i * w, 0, 1.5, n); g.fillRect(i * w, off, w, 1.5);
  }
}, { repeat }));

/** Carrelage (cuisine, buanderie). */
export const tiles = (color = "#e9e6e0", grout = "#bdb8ae", count = 4, repeat = [6, 6]) => memo("tiles" + color + count + repeat, () => canvasTexture(256, (g, n) => {
  const r = rng(9);
  g.fillStyle = grout; g.fillRect(0, 0, n, n);
  const s = n / count;
  for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
    g.fillStyle = color; g.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
    g.fillStyle = `rgba(0,0,0,${r() * 0.04})`; g.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
  }
}, { repeat }));

/** Bitume / trottoir. */
export const asphalt = (base = "#6b6b69", repeat = [6, 6]) => memo("asph" + base + repeat, () => canvasTexture(256, (g, n) => {
  const r = rng(13);
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) { const v = r() * 60 - 30; g.fillStyle = `rgba(${128 + v},${128 + v},${128 + v},0.18)`; g.fillRect(r() * n, r() * n, 1.5, 1.5); }
}, { repeat }));

/** Tissu uni (draps, rideaux, carton...) : très léger grain. */
export const fabric = (color = "#d8d4cc", repeat = [2, 2], strength = 0.05) => memo("fab" + color + repeat + strength, () => canvasTexture(256, (g, n) => {
  const r = rng(17);
  g.fillStyle = color; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(0,0,0,${r() * strength})`; g.fillRect(r() * n, r() * n, 2, 1); }
}, { repeat }));
