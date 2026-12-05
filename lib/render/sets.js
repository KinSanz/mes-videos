// Décors du quotidien, très simples : rue de banlieue, jardin, buanderie, cuisine, chambre.
// Chaque décor renvoie { group, light, spots } : `light` = ambiance (voir stage.LIGHTS),
// `spots` = positions utiles (où placer les personnages / accessoires).
import * as THREE from "three";
import * as TX from "./textures.js";
import * as P from "./props.js";

const { mat, rbox, shadowed } = P;
const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

function plane(w, d, material, y = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
  return m;
}
function wall(w, h, material) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.receiveShadow = true;
  return m;
}
function texMat(tex, repeat, roughness = 0.9, color) {
  const t = tex.clone(); t.repeat.set(...repeat); t.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: t, roughness, ...(color ? { color } : {}) });
}

/** Fenêtre simple (cadre + vitre claire). */
function fenetre(w = 1.0, h = 1.2, { lumiere = false } = {}) {
  const g = new THREE.Group();
  const frame = mat("#f2f0ea", 0.6);
  g.add(rbox(w + 0.1, h + 0.1, 0.06, frame, 0.01));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(lumiere ? "#eef4f8" : "#9fb0bc", 0.15, lumiere ? { emissive: "#f4f8fb", emissiveIntensity: 0.9 } : {}));
  glass.position.z = 0.035; g.add(glass);
  const mul = rbox(0.04, h, 0.04, frame, 0); mul.position.z = 0.04; g.add(mul);
  const tr = rbox(w, 0.04, 0.04, frame, 0); tr.position.set(0, h * 0.15, 0.04); g.add(tr);
  return shadowed(g);
}

/** Maison de banlieue à bardage (façade + toit à deux pans avec débord), face vers +Z. */
export function maison({ couleur = "#d9d4c7", l = 8, h = 3.0, p = 6, seed = 1, toit = "#5d5a57" } = {}) {
  const g = new THREE.Group(); g.name = "maison";
  const body = rbox(l, h, p, texMat(TX.siding(couleur), [l / 2.4, h / 2.4], 0.9), 0.02);
  body.position.y = h / 2; g.add(body);
  g.add(at(rbox(l + 0.04, 0.35, p + 0.04, mat("#9d978d", 0.95), 0.01), 0, 0.175, 0));        // soubassement
  // pignons + pans de toit (débord de 40 cm)
  const rise = 1.5, o = 0.4;
  const shape = new THREE.Shape([new THREE.Vector2(-p / 2, 0), new THREE.Vector2(p / 2, 0), new THREE.Vector2(0, rise)]);
  const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: l, bevelEnabled: false }), texMat(TX.siding(couleur), [p / 2.4, rise / 2.4], 0.9));
  gable.rotation.y = Math.PI / 2; gable.position.set(-l / 2, h, 0); g.add(gable);
  const slope = Math.hypot(p / 2 + o, rise + o * rise / (p / 2));
  const ang = Math.atan2(rise, p / 2);
  for (const side of [-1, 1]) {
    const pan = rbox(l + 2 * o, 0.1, slope, mat(toit, 0.85), 0.01);
    pan.rotation.x = side * ang;
    pan.position.set(0, h + rise / 2 - 0.02, side * (p / 4 + o / 2) * 0.98);
    g.add(pan);
  }
  const r = TX.rng(seed);
  g.add(at(fenetre(1.1, 1.2), -l * 0.28, 1.6, p / 2 + 0.02));
  g.add(at(fenetre(1.1, 1.2), l * 0.3, 1.6, p / 2 + 0.02));
  const door = rbox(0.95, 2.1, 0.08, mat(["#5b6a72", "#7a5a48", "#56604f"][Math.floor(r() * 3)], 0.6), 0.01);
  g.add(at(door, l * 0.02, 1.2, p / 2 + 0.02));
  g.add(at(rbox(1.4, 0.15, 1.0, mat("#b9b5ad", 0.9), 0.01), l * 0.02, 0.075, p / 2 + 0.5));
  return shadowed(g);
}

/** Voisinage : maisons et arbres tout autour, pour qu'aucun angle de caméra ne montre un horizon vide. */
function voisinage(g, { rayon = 20, seed = 7, exclure = [] } = {}) {
  const r = TX.rng(seed);
  const colors = ["#dcd6c8", "#c9d3d6", "#e3dcc9", "#cfd5c7", "#d8cfc4"];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    if (exclure.some(([a0, a1]) => a > a0 && a < a1)) continue;
    const m = maison({ couleur: colors[i % colors.length], seed: i + seed, l: 7 + r() * 3 });
    const x = Math.sin(a) * rayon, z = Math.cos(a) * rayon;
    g.add(at(m, x, 0, z, a + Math.PI));
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + r() * 0.3, d = rayon * (0.65 + r() * 0.25);
    g.add(at(P.arbre({ hauteur: 4 + r() * 2.5, seed: i + 10, detail: 14 }), Math.sin(a) * d, 0, Math.cos(a) * d));
  }
}

const SETS = {
  /** Jardin derrière / devant une maison : pelouse, haie, clôture, arbre. */
  jardin() {
    const g = new THREE.Group();
    g.add(plane(40, 40, texMat(TX.grass(), [24, 24], 1.0)));
    g.add(at(maison({ couleur: "#dcd6c8" }), 0, 0, -7.5));
    g.add(at(rbox(1.2, 0.02, 6, mat("#b8b2a6", 0.95), 0.005), 4.5, 0.01, -2));   // allée dallée
    g.add(at(P.haie({ l: 7, h: 1.2 }), -7, 0, -3, Math.PI / 2));
    g.add(at(P.cloture({ l: 7 }), 7.5, 0, -3, Math.PI / 2));
    g.add(at(P.arbre({ hauteur: 5, seed: 2 }), -4.5, 0, -5.5));
    g.add(at(P.arbre({ hauteur: 4, seed: 5 }), 6, 0, -9));
    g.add(at(P.touffesHerbe({ largeur: 6, profondeur: 5 }), 0, 0, 0.5));
    voisinage(g, { rayon: 19, exclure: [[2.6, 3.7]] });   // pas de maison voisine derrière la maison principale
    g.add(at(P.cloture({ l: 12 }), 0, 0, 7.5));
    g.add(at(P.cloture({ l: 10 }), -7.5, 0, 2.5, Math.PI / 2));
    return { group: g, light: "exterieur", spots: { centre: [0, 0, 0], porte: [0.2, 0, -4], allee: [4.5, 0, 0] } };
  },

  /** Rue de banlieue : maisons à bardage alignées, trottoir, route. */
  rue() {
    const g = new THREE.Group();
    g.add(plane(60, 60, texMat(TX.grass(), [30, 30], 1.0)));
    g.add(at(plane(60, 6, texMat(TX.asphalt(), [20, 2], 0.95)), 0, 0.005, 4));
    g.add(at(plane(60, 1.6, texMat(TX.asphalt("#a9a6a0"), [30, 1], 0.95)), 0, 0.02, 0.3));
    g.add(at(rbox(60, 0.12, 0.15, mat("#bdb9b0", 0.9), 0.01), 0, 0.06, 1.15));
    const colors = ["#dcd6c8", "#c9d3d6", "#e3dcc9", "#cfd5c7"];
    [-11, 0, 11].forEach((x, i) => {
      g.add(at(maison({ couleur: colors[i], seed: i + 1 }), x, 0, -8));
      g.add(at(rbox(1.2, 0.02, 4.5, mat("#b8b2a6", 0.95), 0.005), x + 0.2, 0.01, -2.8));
      g.add(at(P.boiteAuxLettres(), x + 1.3, 0, -0.6));
    });
    g.add(at(P.arbre({ hauteur: 5, seed: 3 }), -5.5, 0, -3.5));
    g.add(at(P.arbre({ hauteur: 4.5, seed: 4 }), 6, 0, -4));
    g.add(at(P.poubelle(), 2.2, 0, -0.4));
    return { group: g, light: "exterieur", spots: { trottoir: [0, 0, 0.3], pelouse: [0, 0, -2], route: [0, 0, 4] } };
  },

  /** Pièce intérieure générique (sol, 2 murs, plafond implicite). */
  _piece({ sol, murs = "#e9e4da", w = 7, d = 6, h = 2.6 }) {
    const g = new THREE.Group();
    g.add(plane(w, d, sol));
    const back = wall(w, h, mat(murs, 0.95)); back.position.set(0, h / 2, -d / 2); g.add(back);
    const left = wall(d, h, mat(murs, 0.95)); left.rotation.y = Math.PI / 2; left.position.set(-w / 2, h / 2, 0); g.add(left);
    const right = wall(d, h, mat(murs, 0.95)); right.rotation.y = -Math.PI / 2; right.position.set(w / 2, h / 2, 0); g.add(right);
    const ceil = plane(w, d, mat("#f4f1ec", 0.95, { emissive: "#efe9e0", emissiveIntensity: 0.45 }), h); ceil.rotation.x = Math.PI / 2; g.add(ceil);   // lumière rebondie simulée
    g.add(at(rbox(w, 0.08, 0.015, mat("#f2efe8", 0.6), 0), 0, 0.04, -d / 2 + 0.01));   // plinthe
    return g;
  },

  cuisine() {
    const g = SETS._piece({ sol: texMat(TX.tiles("#e3ddd2", "#b7b0a4", 2), [6, 5], 0.6), murs: "#ebe5d9" });
    const caisson = mat("#c9cfc8", 0.55), plan = mat("#e8e4dc", 0.35);
    g.add(at(rbox(3.2, 0.88, 0.62, caisson, 0.01), -1.2, 0.44, -2.69));
    g.add(at(rbox(3.3, 0.04, 0.66, plan, 0.01), -1.2, 0.9, -2.67));
    g.add(at(rbox(2.4, 0.7, 0.35, caisson, 0.01), -1.6, 1.85, -2.82));
    for (let i = 0; i < 4; i++) g.add(at(rbox(0.012, 0.86, 0.01, mat("#aab0aa", 0.5), 0), -2.6 + i * 0.8, 0.44, -2.375));
    g.add(at(rbox(0.6, 0.02, 0.4, P.metal("#c4c7ca", 0.3), 0.01), -0.6, 0.925, -2.65));   // évier
    g.add(at(fenetre(1.0, 0.9, { lumiere: true }), -0.6, 1.6, -2.97));
    g.add(at(P.refrigerateur(), 1.2, 0, -2.6));
    g.add(at(P.table({ l: 1.2, p: 0.8 }), 0.4, 0, 0.2));
    g.add(at(P.chaise(), -0.1, 0, 0.75, Math.PI));
    g.add(at(P.plante({ taille: 0.4 }), -2.4, 0.92, -2.7));
    return { group: g, light: "interieur", spots: { centre: [0, 0, 0], plan: [-1.2, 0, -1.9], frigo: [1.2, 0, -1.8], table: [0.4, 0, 0.2] } };
  },

  buanderie() {
    const g = SETS._piece({ sol: texMat(TX.tiles("#d9d6cf", "#a9a49a", 3), [5, 5], 0.55), murs: "#e2e0da", w: 5, d: 4.5 });
    g.add(at(P.machineALaver(), -0.4, 0, -1.9));
    g.add(at(P.machineALaver({ couleur: "#e4e4e1" }), 0.25, 0, -1.9));
    g.add(at(rbox(1.6, 0.03, 0.35, mat("#c8b9a2", 0.7), 0.005), -0.1, 1.55, -2.07));          // étagère
    g.add(at(P.colis({ l: 0.3, h: 0.2, p: 0.25 }), -0.6, 1.565, -2.07));
    g.add(at(P.panierLinge(), 1.2, 0, -1.6));
    g.add(at(fenetre(0.6, 0.6, { lumiere: true }), 1.3, 1.7, -2.22));
    return { group: g, light: "interieur", spots: { machine: [-0.4, 0, -1.1], centre: [0, 0, 0] } };
  },

  chambre() {
    const g = SETS._piece({ sol: texMat(TX.wood("#a88866"), [3, 3], 0.65), murs: "#e6ded2" });
    g.add(at(P.lit({ couleur: "#cfd5d8" }), 0, 0, -1.9));
    g.add(at(P.tableDeNuit(), -1.15, 0, -2.6));
    g.add(at(P.tableDeNuit(), 1.15, 0, -2.6));
    g.add(at(fenetre(1.2, 1.3, { lumiere: true }), 2.6, 1.5, -2.97));
    const rideau = new THREE.MeshStandardMaterial({ map: TX.fabric("#d8cbb6", [1, 3]), roughness: 0.95 });
    g.add(at(rbox(0.5, 2.2, 0.05, rideau, 0.02), 1.75, 1.2, -2.93));
    g.add(at(rbox(2.2, 0.01, 1.5, mat("#9b8d7c", 0.98), 0.002), 0, 0.005, 0.3));            // tapis
    return { group: g, light: "soir", spots: { lit: [0, 0, -1.9], pied: [0, 0, -0.4] } };
  },
};

export function buildSet(name) {
  const f = SETS[name];
  if (!f || name.startsWith("_")) throw new Error(`Décor inconnu : ${name} (disponibles : ${Object.keys(SETS).filter((k) => !k.startsWith("_")).join(", ")})`);
  return f();
}
export const SET_NAMES = Object.keys(SETS).filter((k) => !k.startsWith("_"));
