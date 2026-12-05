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

// Décors ajoutés pour « test-roux ».
Object.assign(SETS, {
  /** Bureau de poste : comptoir à guichet vitré, tapis roulant et étagères à colis derrière. Client côté +Z. */
  bureauDePoste() {
    const W = 9, D = 8, H = 3.0;
    const g = SETS._piece({ sol: texMat(TX.tiles("#cfccc5", "#a9a59c", 2), [9, 8], 0.5), murs: "#e3e1db", w: W, d: D, h: H });
    const facade = mat("#cfd3d6", 0.5), plateau = new THREE.MeshStandardMaterial({ map: TX.wood("#b8936b", [2, 1]), roughness: 0.45 });
    // comptoir (z = -0.45), hauteur 1,05 m
    g.add(at(rbox(5.0, 1.0, 0.6, facade, 0.01), 0, 0.5, -0.45));
    g.add(at(rbox(5.1, 0.05, 0.7, plateau, 0.01), 0, 1.025, -0.45));
    g.add(at(rbox(5.0, 0.08, 0.02, mat("#7b8590", 0.5), 0), 0, 0.06, -0.14));
    // vitre de guichet avec ouverture au centre
    const verre = new THREE.MeshStandardMaterial({ color: "#dfe9ee", roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false });
    const alu = P.metal("#b5b9bd", 0.35);
    for (const [x, w] of [[-1.55, 1.9], [1.55, 1.9]]) {
      g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(w, 0.75), verre), x, 1.43, -0.55));
      g.add(at(rbox(w, 0.03, 0.03, alu, 0.005), x, 1.82, -0.55));
    }
    g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), verre), 0, 1.6, -0.55));
    for (const x of [-2.5, -0.6, 0.6, 2.5]) g.add(at(rbox(0.035, 0.8, 0.035, alu, 0.005), x, 1.45, -0.55));
    g.add(at(rbox(5.0, 0.03, 0.03, alu, 0.005), 0, 1.83, -0.55));
    // panneau texte simple au-dessus du guichet (pas de logo)
    const pan = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.26), new THREE.MeshStandardMaterial({ map: P.etiquetteTexture("Colis", { l: 512, h: 120, fond: "#2f3a48", encre: "#f2f0ea", police: "600 64px Inter, Arial, sans-serif" }), roughness: 0.6 }));
    g.add(at(pan, 0, 2.25, -0.56));
    g.add(at(rbox(0.04, 0.42, 0.04, alu, 0), -0.4, 2.6, -0.56)); g.add(at(rbox(0.04, 0.42, 0.04, alu, 0), 0.4, 2.6, -0.56));
    // côté employé : tapis roulant et étagères
    const tapis = P.tapisRoulant({ l: 5.5, w: 0.6, h: 0.85 }); g.add(at(tapis, 0.4, 0, -2.4));
    const potence = new THREE.Group();
    potence.add(at(rbox(0.06, 1.5, 0.06, P.mat("#5d6670", 0.6), 0.01), 0, 0.75, -0.42));
    potence.add(at(rbox(0.06, 0.06, 0.5, P.mat("#5d6670", 0.6), 0.01), 0, 1.47, -0.2));
    const tamp = P.tampon({ course: 0.2 }); tamp.position.set(0, 0.85 + 0.05, 0); potence.add(tamp);   // posé = sur le dessus d'une boîte à pizza
    potence.add(at(rbox(0.05, 0.42, 0.05, P.metal("#9aa0a6", 0.4), 0.01), 0, 1.24, 0));
    g.add(at(potence, 0.9, 0, -2.4));
    const etag = mat("#a9b0b6", 0.5);
    for (const x of [-2.6, 0.2, 3.0]) {
      g.add(at(rbox(2.2, 0.03, 0.45, etag, 0.005), x, 1.1, -3.7)); g.add(at(rbox(2.2, 0.03, 0.45, etag, 0.005), x, 1.75, -3.7)); g.add(at(rbox(2.2, 0.03, 0.45, etag, 0.005), x, 0.45, -3.7));
      for (const y of [0.465, 1.115, 1.765]) for (let k = 0; k < 3; k++) g.add(at(P.colis({ l: 0.32 + ((k + y * 10) % 3) * 0.07, h: 0.2 + (k % 2) * 0.1, p: 0.3 }), x - 0.7 + k * 0.65, y, -3.7, ((k * 7) % 5) * 0.05));
    }
    g.add(at(fenetre(1.6, 1.4, { lumiere: true }), 3.2, 1.6, -3.97));
    // côté client : affiches unies, plante
    g.add(at(P.plante({ taille: 0.9 }), -3.8, 0, -0.3));
    return { group: g, light: "interieur", spots: { client: [0, 0, 0.15], guichet: [0, 0, -1.05], tapis: [0.4, 0.85, -2.4], tampon: [0.9, 0.86, -2.4] }, tapis, tampon: tamp };
  },

  /** Bureau présidentiel : parquet, boiseries, grande fenêtre à rideaux, drapeaux, grand bureau. Président derrière le bureau, face à +Z. */
  bureauPresidentiel() {
    const W = 9, D = 8, H = 3.6;
    const g = SETS._piece({ sol: texMat(TX.wood("#8a6446"), [4, 4], 0.45), murs: "#e8e0cf", w: W, d: D, h: H });
    const moulure = mat("#efe8d8", 0.7);
    // boiseries : panneaux moulurés sur le mur du fond et les côtés
    const cadre = (w, h) => { const c = new THREE.Group(); for (const [x, y, ww, hh] of [[0, h / 2, w, 0.035], [0, -h / 2, w, 0.035], [w / 2, 0, 0.035, h], [-w / 2, 0, 0.035, h]]) c.add(at(rbox(ww, hh, 0.02, moulure, 0.006), x, y, 0)); return c; };
    for (const x of [-3.3, -2.0, 2.0, 3.3]) { g.add(at(cadre(1.0, 1.5), x, 1.9, -D / 2 + 0.02)); g.add(at(cadre(1.0, 0.55), x, 0.5, -D / 2 + 0.02)); }
    g.add(at(rbox(W, 0.12, 0.03, moulure, 0.01), 0, 0.06, -D / 2 + 0.02));
    g.add(at(rbox(W, 0.1, 0.06, moulure, 0.01), 0, H - 0.05, -D / 2 + 0.03));
    // grande fenêtre au centre du mur du fond + rideaux
    g.add(at(fenetre(1.6, 2.2, { lumiere: true }), 0, 1.75, -D / 2 + 0.03));
    const rideau = new THREE.MeshStandardMaterial({ map: TX.fabric("#e8dcc0", [1, 4]), roughness: 0.95 });
    for (const s of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.75, 3.1, 30, 1); const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 26) * 0.04);
      geo.computeVertexNormals();
      const r = new THREE.Mesh(geo, rideau); r.castShadow = r.receiveShadow = true;
      g.add(at(r, s * 1.25, 1.75, -D / 2 + 0.12));
    }
    g.add(at(rbox(3.4, 0.05, 0.05, P.metal("#b89a5a", 0.35), 0.01), 0, 3.32, -D / 2 + 0.14));
    // drapeaux de part et d'autre de la fenêtre
    g.add(at(P.drapeau(), -1.45, 0, -D / 2 + 0.55, 0.25));
    g.add(at(P.drapeau(), 1.2, 0, -D / 2 + 0.55, 0.25));
    // tapis, bureau, fauteuil
    g.add(at(rbox(4.2, 0.012, 3.2, new THREE.MeshStandardMaterial({ map: TX.fabric("#5a3431", [3, 3], 0.06), roughness: 0.98 }), 0.004), 0, 0.006, -1.6));
    const bur = P.bureau({ l: 2.0, p: 0.95 }); g.add(at(bur, 0, 0, -1.6));
    g.add(at(P.fauteuilBureau(), 0, 0, -2.9));
    // objets sur le bureau : sous-main, lampe, téléphone
    g.add(at(rbox(0.12, 0.05, 0.2, mat("#1f1f21", 0.5), 0.01), 0.75, 0.785, -1.75, -0.3));
    const lampe = new THREE.Group();
    lampe.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 24), P.metal("#b89a5a", 0.35)), 0, 0.015, 0));
    lampe.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 12), P.metal("#b89a5a", 0.35)), 0, 0.2, 0));
    lampe.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 24, 1, true), mat("#2f4a3c", 0.6, { side: THREE.DoubleSide, emissive: "#2f4a3c", emissiveIntensity: 0.1 })), 0, 0.4, 0));
    g.add(at(shadowed(lampe), -0.75, 0.78, -1.85));
    // bibliothèques sur les côtés
    const bois = new THREE.MeshStandardMaterial({ map: TX.wood("#5e3e28", [1, 1]), roughness: 0.5 });
    for (const s of [-1, 1]) {
      const b = new THREE.Group();
      b.add(at(rbox(0.05, 2.4, 1.6, bois, 0.005), s * 0.17, 1.2, 0));
      for (const z of [-0.8, 0.8]) b.add(at(rbox(0.38, 2.4, 0.04, bois, 0.005), 0, 1.2, z));
      for (let k = 0; k < 5; k++) b.add(at(rbox(0.36, 0.03, 1.56, bois, 0.004), 0, 0.36 + k * 0.5, 0));
      const cols = ["#6b2f2a", "#2f3f5a", "#5a4a2a", "#3e4a3a", "#7a6a50"];
      for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) b.add(at(rbox(0.22, 0.26 + ((j * 7 + k) % 4) * 0.02, 0.06 + ((j + k) % 3) * 0.015, mat(cols[(j + k) % 5], 0.8), 0.004), s * 0.03, 0.51 + k * 0.5 + ((j * 7 + k) % 4) * 0.01, -0.65 + j * 0.15));
      g.add(at(b, s * (W / 2 - 0.25), 0, -2.0));
    }
    return { group: g, light: "interieur", spots: { president: [0, 0, -2.15], bureau: [0, 0.76, -1.6] } };
  },
});

export function buildSet(name) {
  const f = SETS[name];
  if (!f || name.startsWith("_")) throw new Error(`Décor inconnu : ${name} (disponibles : ${Object.keys(SETS).filter((k) => !k.startsWith("_")).join(", ")})`);
  return f();
}
export const SET_NAMES = Object.keys(SETS).filter((k) => !k.startsWith("_"));
