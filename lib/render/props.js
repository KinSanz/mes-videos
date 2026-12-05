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

// ————————————————————————————————————————————————————————————————————————————————
// Accessoires ajoutés pour « test-roux » : fauteuil roulant, boîte à pizza, vapeur, poste, bureau présidentiel.

/** Texte simple sur une étiquette (aucun logo : du texte noir sur fond uni). */
export function etiquetteTexture(texte, { l = 512, h = 160, fond = "#f3f1ec", encre = "#1d1d1d", police = "700 84px Inter, Arial, sans-serif", cadre = false } = {}) {
  const c = document.createElement("canvas"); c.width = l; c.height = h;
  const g = c.getContext("2d");
  if (fond) { g.fillStyle = fond; g.fillRect(0, 0, l, h); }
  g.fillStyle = encre; g.strokeStyle = encre; g.font = police; g.textAlign = "center"; g.textBaseline = "middle";
  if (cadre) { g.lineWidth = 10; g.strokeRect(14, 14, l - 28, h - 28); }
  g.fillText(texte, l / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/**
 * Fauteuil roulant manuel (assise à 0,50 m, roues arrière Ø 60 cm, main courante, roulettes avant).
 * Face avant vers +Z. `g.userData.rouler(d)` fait tourner les roues pour une distance parcourue d (m).
 * `g.userData.assise` = hauteur du dessus du coussin ; `largeurAssise` = largeur intérieure.
 */
export function fauteuilRoulant({ couleur = "#3c4650" } = {}) {
  const g = new THREE.Group(); g.name = "fauteuilRoulant";
  const cadre = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.35, metalness: 0.35 }), noir = mat("#1e1f21", 0.7), alu = new THREE.MeshStandardMaterial({ color: "#c9cdd1", roughness: 0.3, metalness: 0.45 });
  const toile = new THREE.MeshStandardMaterial({ map: TX.fabric("#2a2c2f", [2, 2], 0.08), roughness: 0.95 });
  const R = 0.3, xR = 0.285, zR = -0.1, seatY = 0.5, W = 0.42;
  // roue arrière : pneu, jante, rayons, moyeu, main courante
  const roue = (side) => {
    const w = new THREE.Group();
    const pneu = new THREE.Mesh(new THREE.TorusGeometry(R - 0.016, 0.016, 12, 64), noir); pneu.rotation.y = Math.PI / 2; w.add(pneu);
    const jante = new THREE.Mesh(new THREE.TorusGeometry(R - 0.036, 0.008, 8, 64), alu); jante.rotation.y = Math.PI / 2; w.add(jante);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const s = cyl(0.0018, 0.0018, R - 0.05, alu, 4);
      s.position.set(((i % 2) - 0.5) * 0.02, Math.cos(a) * (R - 0.05) / 2, Math.sin(a) * (R - 0.05) / 2);
      s.rotation.x = a; w.add(s);
    }
    w.add(at(cyl(0.035, 0.035, 0.06, alu, 16), 0, 0, 0, 0, 0, Math.PI / 2));
    const mc = new THREE.Mesh(new THREE.TorusGeometry(R - 0.03, 0.009, 8, 64), alu); mc.rotation.y = Math.PI / 2; mc.position.x = side * 0.035; w.add(mc);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const p = cyl(0.004, 0.004, 0.035, alu, 6); p.rotation.z = Math.PI / 2; p.position.set(side * 0.018, Math.cos(a) * (R - 0.03), Math.sin(a) * (R - 0.03)); w.add(p); }
    w.position.set(side * xR, R, zR);
    w.rotation.z = side * 0.05;           // léger carrossage
    return w;
  };
  const roues = [roue(-1), roue(1)]; roues.forEach((w) => g.add(w));
  // roulettes avant
  const rr = 0.065, roulettes = [];
  for (const s of [-1, 1]) {
    const fourche = new THREE.Group(); fourche.position.set(s * 0.2, 0, 0.27);
    const r = new THREE.Group(); r.position.y = rr;
    r.add(at(cyl(rr, rr, 0.028, noir, 20), 0, 0, 0, 0, 0, Math.PI / 2));
    r.add(at(cyl(0.025, 0.025, 0.032, alu, 12), 0, 0, 0, 0, 0, Math.PI / 2));
    fourche.add(r); roulettes.push(r);
    fourche.add(at(rbox(0.006, 0.1, 0.02, cadre, 0.002), 0.02, 0.1, -0.02)); fourche.add(at(rbox(0.006, 0.1, 0.02, cadre, 0.002), -0.02, 0.1, -0.02));
    fourche.add(at(cyl(0.012, 0.012, 0.06, cadre, 10), 0, 0.17, -0.02));
    g.add(fourche);
  }
  // cadre latéral (tube) : arrière haut (poignée) → assise → avant → repose-pied
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.03);
    g.add(tube([[x, 0.92, -0.27], [x, 0.7, -0.24], [x, seatY - 0.02, -0.22], [x, seatY - 0.02, 0.2], [x, seatY - 0.06, 0.27], [x, 0.2, 0.33], [x * 0.85, 0.1, 0.38]], 0.012, cadre));
    g.add(tube([[x, 0.2, -0.2], [x, 0.22, 0.25]], 0.011, cadre));
    g.add(tube([[x, seatY - 0.02, -0.12], [x, 0.22, -0.12]], 0.011, cadre));
    g.add(at(cyl(0.017, 0.017, 0.11, noir, 12), x, 0.95, -0.3, -0.5, 0, 0));       // poignée
    g.add(at(rbox(0.04, 0.02, 0.26, noir, 0.008), x, seatY + 0.2, -0.05));          // accoudoir
    g.add(tube([[x, seatY + 0.19, -0.16], [x, seatY - 0.02, -0.17]], 0.009, cadre));
    g.add(tube([[x, seatY + 0.19, 0.06], [x, seatY - 0.02, 0.07]], 0.009, cadre));
  }
  g.add(at(rbox(0.3, 0.012, 0.15, mat("#2a2b2d", 0.6), 0.004), 0, 0.105, 0.42));      // repose-pieds
  g.add(at(rbox(W + 0.04, 0.008, 0.36, toile, 0.004), 0, seatY - 0.02, 0.0));        // toile d'assise
  g.add(at(rbox(W, 0.05, 0.4, toile, 0.02), 0, seatY, 0.0));                         // coussin
  g.add(at(rbox(W + 0.04, 0.36, 0.012, toile, 0.006), 0, seatY + 0.24, -0.23, -0.1, 0, 0)); // dossier
  g.add(tube([[-W / 2 - 0.03, 0.24, -0.06], [W / 2 + 0.03, 0.24, 0.06]], 0.009, cadre));    // croisillon
  g.add(tube([[-W / 2 - 0.03, 0.24, 0.06], [W / 2 + 0.03, 0.24, -0.06]], 0.009, cadre));
  g.userData = {
    assise: seatY + 0.025, largeurAssise: W, profondeurAssise: 0.4,
    rouler(d) { for (const w of roues) w.rotation.x = d / R; for (const r of roulettes) r.rotation.x = d / rr; },
    mainCourante: { x: xR + 0.035, y: R, z: zR, r: R - 0.03 },
    /** Point monde où placer le poignet pour saisir la main courante ; cote "l" = gauche de l'occupant (+X), angle 0 = sommet, > 0 vers l'avant. */
    prise(cote, angle = 0.3) {
      const s = cote === "l" ? 1 : -1, r = R - 0.03 + 0.055;
      return g.localToWorld(new THREE.Vector3(s * (xR + 0.06), R + Math.cos(angle) * r, zR + Math.sin(angle) * r)).toArray();
    },
  };
  return shadowed(g);
}

/** Pizza « quatre fromages » (disque ~ Ø 30 cm) : pâte dorée, fromages fondus en plaques, veines bleues. */
export function pizza({ rayon = 0.145 } = {}) {
  const tex = TX.canvasTexture(512, (g, n) => {
    const r = TX.rng(42), c = n / 2;
    g.fillStyle = "#c98f4c"; g.fillRect(0, 0, n, n);
    g.fillStyle = "#e9c97a"; g.beginPath(); g.arc(c, c, n * 0.44, 0, Math.PI * 2); g.fill();
    const cols = ["#f2e2a8", "#f5eccb", "#e8c766", "#efe0b6"];
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * n * 0.4, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, rad = 10 + r() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = cols[i % 4]; gr.addColorStop(0, col); gr.addColorStop(0.7, col + "cc"); gr.addColorStop(1, col + "00");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 55; i++) {   // brunissement
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * n * 0.42, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
      g.fillStyle = `rgba(170,110,40,${0.15 + r() * 0.25})`; g.beginPath(); g.ellipse(x, y, 4 + r() * 9, 3 + r() * 6, r() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 18; i++) {   // gorgonzola
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * n * 0.36, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
      g.fillStyle = "rgba(240,236,220,0.9)"; g.beginPath(); g.arc(x, y, 12 + r() * 8, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(95,110,105,0.75)"; g.lineWidth = 2;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + (r() - 0.5) * 20, y + (r() - 0.5) * 20); g.lineTo(x + (r() - 0.5) * 22, y + (r() - 0.5) * 22); g.stroke(); }
    }
  }, { repeat: [1, 1] });
  const g = new THREE.Group(); g.name = "pizza";
  const croute = new THREE.Mesh(new THREE.TorusGeometry(rayon - 0.012, 0.013, 10, 48), mat("#c48a48", 0.75));
  croute.rotation.x = Math.PI / 2; croute.scale.z = 0.7; croute.position.y = 0.01; g.add(croute);
  const top = new THREE.Mesh(new THREE.CircleGeometry(rayon - 0.008, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.012; g.add(top);
  g.add(at(cyl(rayon - 0.01, rayon - 0.006, 0.01, mat("#d9b073", 0.8), 48), 0, 0.005, 0));
  return shadowed(g);
}

/**
 * Boîte à pizza en carton (34 × 34 × 4,5 cm), couvercle articulé à l'arrière, étiquette d'envoi en texte simple.
 * `g.userData.ouvrir(a)` : 0 = fermée, 1 = ouverte (≈ 105°). La pizza est dedans (`userData.pizza`).
 */
export function boitePizza({ etiquette = "Chronopost", tampon = false } = {}) {
  const g = new THREE.Group(); g.name = "boitePizza";
  const L = 0.34, H = 0.045, e = 0.004;
  const carton = new THREE.MeshStandardMaterial({ map: TX.fabric("#c4a175", [1, 1], 0.07), roughness: 0.92 });
  const interieur = mat("#d8c3a0", 0.95);
  // fond + parois
  g.add(at(rbox(L, e, L, carton, 0.002), 0, e / 2, 0));
  for (const [x, z, w, d] of [[0, L / 2 - e / 2, L, e], [0, -L / 2 + e / 2, L, e], [L / 2 - e / 2, 0, e, L], [-L / 2 + e / 2, 0, e, L]]) g.add(at(rbox(w, H, d, carton, 0.001), x, H / 2, z));
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(L - 2 * e, L - 2 * e), interieur), 0, e + 0.0005, 0, -Math.PI / 2));
  const pz = pizza(); pz.position.y = e; g.add(pz);
  // couvercle : pivot sur l'arête arrière
  const lid = new THREE.Group(); lid.position.set(0, H, -L / 2);
  lid.add(at(rbox(L + 0.004, e, L + 0.004, carton, 0.002), 0, e / 2, L / 2));
  lid.add(at(rbox(L + 0.004, 0.028, e, carton, 0.001), 0, -0.012, L + 0.001));      // rabat avant
  // étiquette d'envoi : simple texte, aucun logo
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.09), new THREE.MeshStandardMaterial({ map: etiquetteTexture(etiquette, { l: 512, h: 272, police: "700 78px Inter, Arial, sans-serif" }), roughness: 0.8 }));
  lab.rotation.x = -Math.PI / 2; lab.position.set(0.04, e + 0.0012, L / 2 + 0.05); lid.add(lab);
  const marque = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.055), new THREE.MeshStandardMaterial({ map: etiquetteTexture("EXPÉDIÉ", { l: 400, h: 200, fond: null, encre: "#8a2a2e", police: "800 92px Inter, Arial, sans-serif", cadre: true }), transparent: true, roughness: 0.9, depthWrite: false }));
  marque.rotation.set(-Math.PI / 2, 0, 0.18); marque.position.set(-0.085, e + 0.0016, L / 2 - 0.075); marque.visible = tampon; lid.add(marque);
  g.add(lid);
  g.userData = {
    pizza: pz, couvercle: lid, marque, hauteur: H + e,
    ouvrir(a) { lid.rotation.x = -THREE.MathUtils.clamp(a, 0, 1) * 1.85; },
    tamponner(v) { marque.visible = v > 0; marque.material.opacity = THREE.MathUtils.clamp(v, 0, 1) * 0.85; },
  };
  return shadowed(g);
}

/**
 * Vapeur : quelques volutes douces et translucides qui montent. Déterministe : `g.userData.update(t, intensite)`.
 */
export function vapeur({ nombre = 26, largeur = 0.22, hauteur = 0.55, seed = 5 } = {}) {
  const tex = TX.canvasTexture(128, (g, n) => {
    const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, "rgba(255,255,255,0.55)"); gr.addColorStop(0.45, "rgba(255,255,255,0.22)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
  }, { color: true });
  const g = new THREE.Group(); g.name = "vapeur";
  const r = TX.rng(seed);
  const parts = [];
  for (let i = 0; i < nombre; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, color: "#f4f2ee", transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending });   // additif : la vapeur éclaircit, ne salit pas
    const s = new THREE.Sprite(m);
    parts.push({ s, x: (r() - 0.5) * largeur, z: (r() - 0.5) * largeur, ph: r(), per: 1.6 + r() * 0.9, sw: r() * 6.28, sz: 0.08 + r() * 0.07 });
    g.add(s);
  }
  g.userData.update = (t, intensite = 1) => {
    for (const p of parts) {
      const a = ((t / p.per + p.ph) % 1 + 1) % 1;                 // âge 0..1
      p.s.position.set(p.x * (1 - a * 0.4) + Math.sin(p.sw + a * 4) * 0.03, a * hauteur, p.z + Math.cos(p.sw + a * 3) * 0.02);
      const k = p.sz * (0.6 + a * 1.6); p.s.scale.set(k, k, k);
      p.s.material.opacity = intensite * Math.sin(Math.PI * a) ** 1.5 * 0.4;
    }
  };
  return g;
}

/**
 * Tapis roulant de tri (bande caoutchouc, rouleaux, châssis). Axe de défilement : +X.
 * `g.userData.avancer(d)` fait défiler la bande de d mètres. Dessus de la bande à `userData.hauteur`.
 */
export function tapisRoulant({ l = 3, w = 0.6, h = 0.85 } = {}) {
  const g = new THREE.Group(); g.name = "tapisRoulant";
  const t = TX.canvasTexture(256, (c, n) => {
    const r = TX.rng(9); c.fillStyle = "#3b3e42"; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.05 + r() * 0.05})`; c.fillRect(r() * n, r() * n, 2, 2); }
    c.fillStyle = "rgba(0,0,0,0.3)"; c.fillRect(0, 0, 2, n);   // jointure de bande
  }, { repeat: [l / 1.0, 1] });
  const bande = new THREE.Mesh(new THREE.PlaneGeometry(l, w), new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }));
  bande.rotation.x = -Math.PI / 2; bande.position.y = h; g.add(bande);
  const acier = metal("#9aa0a6", 0.4), gris = mat("#5d6670", 0.6);
  for (const s of [-1, 1]) {
    g.add(at(rbox(l + 0.06, 0.12, 0.04, gris, 0.01), 0, h - 0.03, s * (w / 2 + 0.03)));          // longerons
    g.add(at(rbox(l + 0.06, 0.03, 0.05, acier, 0.008), 0, h + 0.035, s * (w / 2 + 0.035)));      // rebords
  }
  for (const x of [-l / 2, l / 2]) g.add(at(cyl(0.045, 0.045, w, acier, 20), x, h - 0.045, 0, Math.PI / 2));
  for (let x = -l / 2 + 0.25; x < l / 2; x += 0.75) for (const s of [-1, 1]) g.add(at(rbox(0.05, h - 0.09, 0.05, gris, 0.006), x, (h - 0.09) / 2, s * (w / 2 - 0.02)));
  g.add(at(rbox(l, 0.03, w, mat("#4b5158", 0.8), 0.005), 0, h - 0.07, 0));
  g.userData = { hauteur: h + 0.001, avancer(d) { t.offset.x = -d / 1.0; } };
  return shadowed(g);
}

/** Tampon encreur à manche, suspendu sur un bras (vertical). `userData.frapper(v)` : 0 = haut, 1 = posé. */
export function tampon({ course = 0.18 } = {}) {
  const g = new THREE.Group(); g.name = "tampon";
  const bois = new THREE.MeshStandardMaterial({ map: TX.wood("#8a5f3e", [1, 1]), roughness: 0.55 });
  const t = new THREE.Group();
  t.add(at(rbox(0.12, 0.03, 0.07, bois, 0.006), 0, 0.03, 0));
  t.add(at(rbox(0.11, 0.012, 0.06, mat("#7a2a2e", 0.9), 0.003), 0, 0.009, 0));
  t.add(at(cyl(0.014, 0.018, 0.09, bois, 16), 0, 0.09, 0));
  t.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14), bois), 0, 0.15, 0));
  g.add(t);
  g.userData = { frapper(v) { t.position.y = (1 - THREE.MathUtils.clamp(v, 0, 1)) * course; } };
  return shadowed(g);
}

/** Drapeau tricolore (bleu-blanc-rouge) sur hampe, tissu tombant avec des plis. */
export function drapeau({ hauteur = 2.3 } = {}) {
  const g = new THREE.Group(); g.name = "drapeau";
  const or = metal("#b89a5a", 0.35);
  g.add(at(cyl(0.016, 0.016, hauteur, mat("#3b2c22", 0.5), 12), 0, hauteur / 2, 0));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), or), 0, hauteur + 0.03, 0));
  g.add(at(cyl(0.16, 0.2, 0.05, mat("#3b2c22", 0.5), 24), 0, 0.025, 0));
  const tex = TX.canvasTexture(256, (c, n) => {
    c.fillStyle = "#23397a"; c.fillRect(0, 0, n / 3, n); c.fillStyle = "#ecebe6"; c.fillRect(n / 3, 0, n / 3, n); c.fillStyle = "#b52a30"; c.fillRect((2 * n) / 3, 0, n / 3 + 1, n);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  // tissu suspendu, rassemblé le long de la hampe : bandes verticales, plis sinusoïdaux
  const W = 0.62, H = 1.0, geo = new THREE.PlaneGeometry(W, H, 40, 20);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + W / 2, y = p.getY(i);
    const u = x / W, droop = (y + H / 2) / H;
    const xs = x * 0.72;                                       // tissu tombant, légèrement rassemblé
    p.setXYZ(i, xs, y - u * u * 0.06, Math.sin(u * 11 + droop) * 0.03 * (0.5 + u));
  }
  geo.computeVertexNormals();
  const tissu = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }));
  tissu.position.set(0.02, hauteur - 0.12 - H / 2, 0); tissu.rotation.y = -0.5; g.add(tissu);
  return shadowed(g);
}

/** Grand bureau en bois massif (plateau à cuir, pieds galbés simplifiés). Face « fauteuil » vers -Z. */
export function bureau({ l = 2.0, p = 0.95, h = 0.76 } = {}) {
  const g = new THREE.Group(); g.name = "bureau";
  const bois = new THREE.MeshStandardMaterial({ map: TX.wood("#6e4a30", [1, 1]), roughness: 0.4 });
  const cuir = mat("#2f4a3c", 0.7), or = metal("#b89a5a", 0.35);
  g.add(at(rbox(l, 0.05, p, bois, 0.012), 0, h - 0.025, 0));
  g.add(at(rbox(l - 0.4, 0.004, p - 0.3, cuir, 0.002), 0, h + 0.002, 0));
  g.add(at(rbox(l - 0.08, 0.16, p - 0.08, bois, 0.01), 0, h - 0.13, 0));
  for (const s of [-1, 1]) {
    g.add(at(rbox(0.46, h - 0.21, p - 0.1, bois, 0.012), s * (l / 2 - 0.27), (h - 0.21) / 2 + 0.02, 0));
    for (let k = 0; k < 3; k++) g.add(at(rbox(0.04, 0.015, 0.015, or, 0.004), s * (l / 2 - 0.27), 0.16 + k * 0.17, -(p - 0.1) / 2 - 0.008));
  }
  g.add(at(rbox(l - 1.0, h - 0.3, 0.03, bois, 0.008), 0, (h - 0.3) / 2 + 0.05, p / 2 - 0.08));   // panneau de façade (côté visiteurs, +Z)
  return shadowed(g);
}

/** Fauteuil de bureau à haut dossier en cuir. Face vers +Z. */
export function fauteuilBureau() {
  const g = new THREE.Group(); g.name = "fauteuilBureau";
  const cuir = mat("#3a2a22", 0.55), noir = metal("#2a2a2a", 0.4);
  g.add(at(rbox(0.56, 0.1, 0.52, cuir, 0.04), 0, 0.5, 0));
  g.add(at(rbox(0.56, 0.75, 0.1, cuir, 0.05), 0, 0.92, -0.25, -0.08));
  for (const s of [-1, 1]) g.add(at(rbox(0.08, 0.06, 0.42, cuir, 0.025), s * 0.3, 0.68, -0.02));
  g.add(at(cyl(0.03, 0.03, 0.4, noir, 12), 0, 0.25, 0));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(at(rbox(0.3, 0.03, 0.04, noir, 0.01), Math.cos(a) * 0.14, 0.05, Math.sin(a) * 0.14, 0, -a)); }
  return shadowed(g);
}
