// Accessoires crédibles mais simples. Échelle réelle (mètres). Chaque fonction renvoie un THREE.Group
// posé au sol (y = 0), face avant vers +Z.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as TX from "./textures.js";

export const mat = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
export const metal = (color = "#b8bcc0", roughness = 0.35) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.8 });

export function shadowed(o) {
  o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}
export function rbox(w, h, d, material, r = 0.02, seg = 3) {
  const m = new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), material);
  return m;
}
function at(o, x, y, z, rx = 0, ry = 0, rz = 0) { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; }
function cyl(rt, rb, h, material, seg = 24) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material); }
function tube(points, r, material) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.1);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r, 10, false), material);
}

/** Tondeuse à gazon thermique. `couleur` = carter. */
export function tondeuse({ couleur = "#b8402f" } = {}) {
  const g = new THREE.Group(); g.name = "tondeuse";
  const body = mat(couleur, 0.5), black = mat("#222", 0.7), grey = metal("#8d9196", 0.45);
  g.add(at(rbox(0.5, 0.16, 0.56, body, 0.06), 0, 0.2, 0));
  g.add(at(rbox(0.46, 0.04, 0.5, mat("#2b2b2b", 0.6), 0.02), 0, 0.1, 0));
  g.add(at(cyl(0.11, 0.13, 0.16, grey), 0, 0.33, 0.06));                // moteur
  g.add(at(cyl(0.08, 0.08, 0.03, black), 0, 0.42, 0.06));
  g.add(at(rbox(0.06, 0.05, 0.08, mat("#d8b13a", 0.5), 0.01), 0.1, 0.36, 0.14)); // bouchon d'essence
  for (const [x, z] of [[-0.25, 0.2], [0.25, 0.2], [-0.25, -0.2], [0.25, -0.2]]) {
    const w = at(cyl(0.09, 0.09, 0.05, black), x, 0.09, z, 0, 0, Math.PI / 2); g.add(w);
    g.add(at(cyl(0.04, 0.04, 0.055, grey), x, 0.09, z, 0, 0, Math.PI / 2));
  }
  // guidon (vers l'arrière, -Z)
  const h = tube([[-0.2, 0.26, -0.24], [-0.22, 0.6, -0.55], [-0.22, 0.92, -0.78], [0.22, 0.92, -0.78], [0.22, 0.6, -0.55], [0.2, 0.26, -0.24]], 0.014, black);
  g.add(h);
  // bac de ramassage
  g.add(at(rbox(0.38, 0.26, 0.3, mat("#3a3d3a", 0.95), 0.05), 0, 0.3, -0.42, -0.25, 0, 0));
  return shadowed(g);
}

/** Lave-linge hublot (60 x 85 x 60). */
export function machineALaver({ couleur = "#eeeeec" } = {}) {
  const g = new THREE.Group(); g.name = "machineALaver";
  const white = mat(couleur, 0.35);
  g.add(at(rbox(0.6, 0.85, 0.6, white, 0.03), 0, 0.425, 0));
  g.add(at(rbox(0.56, 0.12, 0.01, mat("#dcdcda", 0.4), 0.004), 0, 0.77, 0.301));
  g.add(at(rbox(0.16, 0.06, 0.012, mat("#2b2f33", 0.3), 0.005), -0.15, 0.77, 0.303));   // écran
  g.add(at(cyl(0.035, 0.035, 0.03, metal("#c9ccd0")), 0.18, 0.77, 0.31, Math.PI / 2, 0, 0));  // bouton
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 16, 48), mat("#d4d6d8", 0.3));
  g.add(at(ring, 0, 0.42, 0.305));
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.15, 48), new THREE.MeshPhysicalMaterial({ color: "#3e464d", roughness: 0.08, metalness: 0, transmission: 0, clearcoat: 1 }));
  g.add(at(glass, 0, 0.42, 0.315));
  return shadowed(g);
}

/** Colis en carton avec scotch. */
export function colis({ l = 0.42, h = 0.3, p = 0.32 } = {}) {
  const g = new THREE.Group(); g.name = "colis";
  const carton = new THREE.MeshStandardMaterial({ map: TX.fabric("#b88e5e", [1, 1], 0.08), roughness: 0.95 });
  g.add(at(rbox(l, h, p, carton, 0.008), 0, h / 2, 0));
  const tape = mat("#c9a774", 0.4);
  g.add(at(rbox(0.06, 0.002, p + 0.004, tape, 0), 0, h + 0.001, 0));
  g.add(at(rbox(0.06, h * 0.35, 0.002, tape, 0), 0, h - h * 0.175, p / 2 + 0.001));
  g.add(at(rbox(0.12, 0.08, 0.002, mat("#f4f2ee", 0.9), 0), -l * 0.22, h * 0.55, p / 2 + 0.002));   // étiquette
  return shadowed(g);
}

/** Panier à linge avec quelques vêtements. */
export function panierLinge() {
  const g = new THREE.Group(); g.name = "panierLinge";
  g.add(at(cyl(0.24, 0.2, 0.36, mat("#d9d2c4", 0.9), 32), 0, 0.18, 0));
  const colors = ["#5d6e86", "#c9c4ba", "#8a5a4e", "#e4e2dc"];
  colors.forEach((c, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), mat(c, 0.95)); s.scale.set(1.3, 0.5, 1); g.add(at(s, (i % 2 - 0.5) * 0.15, 0.36 + (i > 1 ? 0.04 : 0), (i < 2 ? -0.05 : 0.07))); });
  return shadowed(g);
}

export function table({ l = 1.2, p = 0.8, couleur = "#a98463" } = {}) {
  const g = new THREE.Group(); g.name = "table";
  const wood = new THREE.MeshStandardMaterial({ map: TX.wood(couleur, [1, 1]), roughness: 0.6 });
  g.add(at(rbox(l, 0.04, p, wood, 0.01), 0, 0.75, 0));
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(rbox(0.05, 0.73, 0.05, wood, 0.005), x * (l / 2 - 0.07), 0.365, z * (p / 2 - 0.07)));
  return shadowed(g);
}

export function chaise({ couleur = "#8f6b4d" } = {}) {
  const g = new THREE.Group(); g.name = "chaise";
  const wood = mat(couleur, 0.6);
  g.add(at(rbox(0.44, 0.04, 0.42, wood, 0.01), 0, 0.46, 0));
  g.add(at(rbox(0.44, 0.42, 0.03, wood, 0.01), 0, 0.7, -0.2));
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(rbox(0.035, 0.45, 0.035, wood, 0.005), x * 0.19, 0.225, z * 0.18));
  return shadowed(g);
}

/** Lit double avec couette et oreillers. */
export function lit({ couleur = "#d8d4cc" } = {}) {
  const g = new THREE.Group(); g.name = "lit";
  g.add(at(rbox(1.6, 0.3, 2.0, mat("#8a6d55", 0.7), 0.02), 0, 0.2, 0));
  g.add(at(rbox(1.54, 0.2, 1.95, mat("#f2efe9", 0.95), 0.06), 0, 0.45, 0));
  g.add(at(rbox(1.62, 0.12, 1.45, new THREE.MeshStandardMaterial({ map: TX.fabric(couleur, [2, 2]), roughness: 0.95 }), 0.06), 0, 0.58, 0.28));
  for (const x of [-0.4, 0.4]) g.add(at(rbox(0.6, 0.14, 0.38, mat("#f4f2ee", 0.95), 0.07, 4), x, 0.62, -0.72));
  g.add(at(rbox(1.6, 0.9, 0.06, mat("#8a6d55", 0.7), 0.02), 0, 0.45, -1.0));
  return shadowed(g);
}

export function tableDeNuit() {
  const g = new THREE.Group(); g.name = "tableDeNuit";
  g.add(at(rbox(0.45, 0.5, 0.4, mat("#9a7a5e", 0.65), 0.015), 0, 0.25, 0));
  g.add(at(cyl(0.06, 0.08, 0.25, mat("#e6e1d6", 0.6)), 0, 0.62, 0));
  g.add(at(cyl(0.1, 0.15, 0.18, mat("#f3ead8", 0.9, { emissive: "#ffe9c4", emissiveIntensity: 0.25 })), 0, 0.83, 0));
  return shadowed(g);
}

/** Poubelle à roulettes. */
export function poubelle({ couleur = "#3f5a46" } = {}) {
  const g = new THREE.Group(); g.name = "poubelle";
  const m = mat(couleur, 0.6);
  g.add(at(rbox(0.58, 0.95, 0.7, m, 0.04), 0, 0.5, 0));
  g.add(at(rbox(0.62, 0.05, 0.76, m, 0.02), 0, 1.0, 0));
  for (const x of [-0.25, 0.25]) g.add(at(cyl(0.1, 0.1, 0.06, mat("#1f1f1f", 0.7)), x, 0.1, -0.36, 0, 0, Math.PI / 2));
  return shadowed(g);
}

export function boiteAuxLettres() {
  const g = new THREE.Group(); g.name = "boiteAuxLettres";
  g.add(at(rbox(0.08, 1.05, 0.08, mat("#7a6150", 0.8), 0.01), 0, 0.52, 0));
  g.add(at(rbox(0.3, 0.25, 0.45, mat("#5f6c74", 0.5), 0.06), 0, 1.15, 0.05));
  return shadowed(g);
}

/** Plante en pot (feuillage texturé). */
export function plante({ taille = 0.6 } = {}) {
  const g = new THREE.Group(); g.name = "plante";
  g.add(at(cyl(0.14, 0.11, 0.24, mat("#b4704f", 0.85)), 0, 0.12, 0));
  const leaves = new THREE.MeshStandardMaterial({ map: TX.foliage(105), roughness: 0.85 });
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 * taille / 0.6, 1), leaves);
    s.scale.set(1, 1.3, 1);
    g.add(at(s, Math.cos(i * 1.1) * 0.08, 0.3 + (i % 3) * 0.1 * taille / 0.6, Math.sin(i * 1.1) * 0.08));
  }
  return shadowed(g);
}

/** Arbre : tronc + branches + houppier fait de nombreuses petites masses de feuillage texturées. */
export function arbre({ hauteur = 4.5, seed = 1, detail = 16 } = {}) {
  const g = new THREE.Group(); g.name = "arbre";
  const r = TX.rng(seed);
  const bark = mat("#5b4636", 0.95);
  g.add(at(cyl(0.09, 0.15, hauteur * 0.62, bark, 10), 0, hauteur * 0.31, 0));
  for (let i = 0; i < 4; i++) {   // branches maîtresses
    const a = i * 1.7 + r(), b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, hauteur * 0.35, 6), bark);
    b.position.set(Math.cos(a) * 0.35, hauteur * 0.62, Math.sin(a) * 0.35);
    b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
    g.add(b);
  }
  // masses de feuillage : sphères lisses + texture de feuilles détourée → contour feuillu irrégulier
  const leaves = new THREE.MeshStandardMaterial({ map: TX.foliageCutout(92 + seed * 3), roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide });
  const inner = new THREE.MeshStandardMaterial({ map: TX.foliage(92 + seed * 3), roughness: 0.95, color: "#8c8c8c" });
  const cy = hauteur * 0.78, rx = hauteur * 0.3, ry = hauteur * 0.24;
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), inner);   // cœur sombre plein (pas de trous à travers l'arbre)
  core.scale.set(rx * 0.75, ry * 0.75, rx * 0.75); core.position.y = cy; g.add(core);
  const n = Math.round(detail * 1.4);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.45 + r() * 0.3, 16, 12), leaves);
    m.rotation.set(r() * 6, r() * 6, r() * 6); m.scale.set(1, 0.75 + r() * 0.3, 1);
    const u = r() * Math.PI * 2, v = Math.acos(2 * r() - 1), k = 0.7 + 0.3 * Math.sqrt(r());
    g.add(at(m, Math.sin(v) * Math.cos(u) * rx * k, cy + Math.cos(v) * ry * k, Math.sin(v) * Math.sin(u) * rx * k));
  }
  return shadowed(g);
}

/** Haie taillée. */
export function haie({ l = 4, h = 1.1, p = 0.6 } = {}) {
  const g = new THREE.Group(); g.name = "haie";
  const leaves = new THREE.MeshStandardMaterial({ map: TX.foliage(98), roughness: 0.95 });
  leaves.map = leaves.map.clone(); leaves.map.repeat.set(l * 1.5, h * 1.5); leaves.map.needsUpdate = true;
  g.add(at(rbox(l, h, p, leaves, 0.18, 4), 0, h / 2, 0));
  // couche extérieure détourée : bord irrégulier de feuilles
  const out = new THREE.MeshStandardMaterial({ map: TX.foliageCutout(98).clone(), roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide });
  out.map.repeat.set(l * 1.5, h * 1.5); out.map.needsUpdate = true;
  g.add(at(rbox(l + 0.08, h + 0.06, p + 0.08, out, 0.2, 4), 0, h / 2 + 0.02, 0));
  return shadowed(g);
}

/** Clôture en bois (lattes). */
export function cloture({ l = 4, h = 1.0, couleur = "#c8b9a2" } = {}) {
  const g = new THREE.Group(); g.name = "cloture";
  const m = mat(couleur, 0.85);
  const n = Math.round(l / 0.14);
  for (let i = 0; i < n; i++) g.add(at(rbox(0.1, h, 0.02, m, 0.005), -l / 2 + 0.07 + i * 0.14, h / 2, 0));
  for (const y of [0.25, h - 0.2]) g.add(at(rbox(l, 0.07, 0.025, m, 0.005), 0, y, -0.02));
  return shadowed(g);
}

/** Brins d'herbe instanciés (plans rapprochés au ras du sol) : fins, courbés, teintes de la pelouse. */
export function touffesHerbe({ largeur = 4, profondeur = 4, nombre = 9000, seed = 3 } = {}) {
  const r = TX.rng(seed);
  const geo = new THREE.PlaneGeometry(0.008, 0.07, 1, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.035; p.setY(i, y); p.setZ(i, y * y * 3); p.setX(i, p.getX(i) * (1 - y / 0.075)); }
  geo.computeVertexNormals();
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide }), nombre);
  const o = new THREE.Object3D(); const c = new THREE.Color();
  for (let i = 0; i < nombre; i++) {
    o.position.set((r() - 0.5) * largeur, 0, (r() - 0.5) * profondeur);
    o.rotation.set(0, r() * 6.28, (r() - 0.5) * 0.3);
    o.scale.set(1 + r(), 0.5 + r() * 0.8, 1);
    o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, c.setHSL(0.21 + r() * 0.05, 0.38 + r() * 0.12, 0.2 + r() * 0.12));
  }
  m.receiveShadow = true;
  return m;
}

/** Réfrigérateur réaliste (sans visage !). */
export function refrigerateur({ couleur = "#e9eaea" } = {}) {
  const g = new THREE.Group(); g.name = "refrigerateur";
  const w = mat(couleur, 0.3);
  g.add(at(rbox(0.7, 1.85, 0.68, w, 0.03), 0, 0.925, 0));
  g.add(at(rbox(0.68, 0.008, 0.01, mat("#b9bcbf", 0.4), 0), 0, 1.22, 0.342));
  for (const [y, h] of [[1.5, 0.4], [0.95, 0.35]]) g.add(at(rbox(0.025, h, 0.04, metal(), 0.01), -0.3, y, 0.37));
  return shadowed(g);
}
