// Personnages récurrents de « Conseil de vie ».
// Modèles : MakeHuman (CC0) exportés par dramatis, squelette 65 os de la Universal Animation
// Library de Quaternius (CC0). Animations : Quaternius UAL (Idle, Walk, Jog, Sprint, Crouch, Dance)
// + gestes procéduraux additifs (se pencher, tendre le bras, hausser les épaules...).
// Les mêmes corps reviennent dans chaque vidéo : seules les tenues (couleurs) changent.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const BASE = "/lib/assets/";

/** La distribution. `hem` = hauteur (repère du modèle) qui sépare le haut du bas du vêtement. */
export const CAST = {
  marc: { file: "characters/homme.glb", label: "Marc, l'homme de la série (≈ 1,75 m)", scale: 1.0, hem: 0.84, manche: 0.34, skin: "#d4a88c", hair: "#3b2a20" },
  julie: { file: "characters/femme.glb", label: "Julie, la voisine / compagne (≈ 1,64 m)", scale: 1.18, hem: 0.76, manche: null, skin: "#a87a5e", hair: "#2a1c15" },
  // Léo : cheveux roux courts, peau claire, t-shirt uni. Se déplace en fauteuil roulant (props.fauteuilRoulant + geste « assis »).
  leo: { file: "characters/leo.glb", label: "Léo, cheveux roux courts, en fauteuil roulant (≈ 1,63 m)", scale: 1.0, hem: 0.775, manche: 0.315, skin: "#e2b9a0", hair: "#b5582a", hairNorm: true },
  // Le président : personnage FICTIF et générique (homme corpulent, cheveux gris courts), toujours en tenue « costume ».
  // Le modèle d'origine mesure 2,46 m : on le ramène à ≈ 1,76 m.
  president: { file: "characters/president.glb", label: "Le président (fictif, générique, ≈ 1,76 m)", scale: 0.715, hem: 1.2, manche: null, skin: "#d6a98e", hair: "#9a9893", hairNorm: true, cheveux: "court" },
  // Le guichetier (figurant) : même corps de base que Léo, mais crâne rasé, peau mate, chemise d'uniforme.
  guichetier: { file: "characters/leo.glb", label: "Le guichetier (figurant, ≈ 1,63 m)", scale: 1.0, hem: 0.775, manche: 0.315, skin: "#9a6a4d", hair: "#1e1612", cheveux: "aucun" },
};

/** Tenues : uniquement des vêtements unis (t-shirt + jean). */
export const TENUES = {
  gris: { haut: "#8d9094", bas: "#34496b", chaussures: "#e6e3dc" },
  blanc: { haut: "#e4e2dc", bas: "#3a4a62", chaussures: "#e6e3dc" },
  marine: { haut: "#2f3b52", bas: "#5b6b80", chaussures: "#d9d5cc" },
  vert: { haut: "#6f7d5f", bas: "#34496b", chaussures: "#e6e3dc" },
  bordeaux: { haut: "#7a3a3e", bas: "#2f3a4d", chaussures: "#e6e3dc" },
  moutarde: { haut: "#c29a45", bas: "#34496b", chaussures: "#e6e3dc" },
  noir: { haut: "#2b2b2d", bas: "#4a5a72", chaussures: "#e6e3dc" },
  beige: { haut: "#cdbfa6", bas: "#56606e", chaussures: "#f0ede6" },
  ciel: { haut: "#a9b9c9", bas: "#2f3a4d", chaussures: "#2a2827" },          // chemisette d'uniforme (guichet)
  // costume sombre : veste et pantalon, chemise blanche, cravate ; écharpe tricolore en option (président)
  costume: { haut: "#20314f", bas: "#20314f", chaussures: "#1d1b1a", costume: { chemise: "#e9e8e3", cravate: "#6e2430", echarpe: true } },
};

let animClips = null;
const loader = new GLTFLoader();

async function loadClips() {
  if (animClips) return animClips;
  const g = await loader.loadAsync(BASE + "anims/ual-starter.glb");
  animClips = {};
  for (const c of g.animations) {
    // pas de déplacement de la racine : on déplace le personnage nous-mêmes (trajectoires maîtrisées)
    c.tracks = c.tracks.filter((t) => !t.name.startsWith("root."));
    animClips[c.name] = c;
  }
  return animClips;
}

/**
 * Recolore un vêtement « t-shirt + jean » en gardant les plis, sans logo ni motif.
 * La séparation haut / bas se fait au pixel près dans le shader, d'après la hauteur du sommet
 * au repos (attribut `restY`) : ourlet net et droit, sans dentelure.
 */
function recolorGarment(mesh, hem, tenue, manche, skinMat, J) {
  const src = mesh.material.map.image;
  const W = src.width, H = src.height;
  // détail (plis) : R = haut (très adouci, efface logo et coutures), G = bas (grain du denim conservé)
  const lum = (r) => {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.filter = `grayscale(1) blur(${r}px)`; g.drawImage(src, 0, 0);
    return g.getImageData(0, 0, W, H).data;
  };
  const top = lum(12), bottom = lum(4);
  const mean = (a) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += a[i]; return s / (a.length / 4); };
  const mT = mean(top), mB = mean(bottom);
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const og = out.getContext("2d"); const img = og.createImageData(W, H); const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 200 * THREE.MathUtils.clamp(0.9 + 0.1 * (top[i] / mT), 0.85, 1.05);
    d[i + 1] = 200 * THREE.MathUtils.clamp(0.75 + 0.25 * (bottom[i] / mB), 0.65, 1.04);   // plafonné : pas de taches « délavées »
    d[i + 2] = 0; d[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.NoColorSpace; tex.flipY = mesh.material.map.flipY; tex.anisotropy = 8;

  const geo = mesh.geometry;
  geo.setAttribute("restY", new THREE.BufferAttribute(Float32Array.from({ length: geo.attributes.position.count }, (_, i) => geo.attributes.position.getY(i)), 1));
  geo.setAttribute("restX", new THREE.BufferAttribute(Float32Array.from({ length: geo.attributes.position.count }, (_, i) => geo.attributes.position.getX(i)), 1));
  const yArm = J.upperarm_l.y * 0.83;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const cos = tenue.costume || null;
  const unit = (J.neck_01.y - J.pelvis.y) / 0.56;      // 1 = gabarit de Marc
  const uni = {
    detailMap: { value: tex }, colHaut: { value: new THREE.Color(tenue.haut) }, colBas: { value: new THREE.Color(tenue.bas) }, hem: { value: hem },
    neck: { value: J.neck_01.clone() }, pelvisY: { value: J.pelvis.y }, unit: { value: unit },
    chemise: { value: new THREE.Color(cos ? cos.chemise : "#ffffff") }, cravate: { value: new THREE.Color(cos ? cos.cravate : "#000000") },
    echarpe: { value: cos && cos.echarpe ? 1 : 0 },
    manche: { value: manche && !cos ? manche : 0 }, yArm: { value: yArm }, skinCol: { value: skinMat.color },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float restY, restX; varying float vRestY, vRestX; varying vec2 vUvG;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRestY = restY; vRestX = restX; vUvG = uv;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D detailMap; uniform vec3 colHaut, colBas; uniform float hem, manche, yArm; uniform vec3 skinCol; varying float vRestY, vRestX; varying vec2 vUvG;")
      .replace("#include <map_fragment>", `
        vec2 dt = texture2D(detailMap, vUvG).rg / 0.784;
        float isTop = smoothstep(hem - 0.004, hem + 0.004, vRestY);
        vec3 cg = mix(colBas * dt.g, colHaut * dt.r, isTop);
        #ifdef CDV_COSTUME
          // chemise en V, cravate, écharpe tricolore : peintes dans le repère de repos, elles suivent le squelette
          vec3 P = vRestP; float u = unit;
          float yV = neck.y - 0.2 * u;
          float aa = 0.003 * u;
          if (P.z > neck.z + 0.02 * u && P.y > yV) {
            float v = smoothstep(aa, -aa, abs(P.x) - (P.y - yV) * 0.45);
            float tw = 0.014 * u + (neck.y - P.y) * 0.07;
            float tie = smoothstep(aa, -aa, abs(P.x) - tw) * step(P.y, neck.y - 0.012 * u);
            cg = mix(cg, mix(chemise * mix(1.0, dt.r, 0.6), cravate * dt.r, tie), v);
          }
          if (echarpe > 0.5) {
            vec2 A = vec2(-0.15 * u, neck.y - 0.05 * u), B = vec2(0.17 * u, pelvisY + 0.03 * u);
            vec2 d = normalize(B - A); vec2 n = vec2(-d.y, d.x);
            float dist = dot(P.xy - A, n), along = dot(P.xy - A, d), w = 0.05 * u;
            float inBand = smoothstep(aa, -aa, abs(dist) - w) * step(-0.08 * u, along) * step(along, length(B - A) + 0.04 * u) * step(abs(P.x), 0.26 * u);
            vec3 tri = dist < -w / 3.0 ? vec3(0.16, 0.24, 0.55) : (dist < w / 3.0 ? vec3(0.9, 0.89, 0.86) : vec3(0.68, 0.17, 0.2));
            cg = mix(cg, tri * clamp(mix(1.0, dt.r, 0.25), 0.92, 1.05), inBand);
          }
        #endif
        // manches courtes : au-delà de |x| = manche (bras en T au repos), la peau ; bord net au pixel près
        if (manche > 0.0) cg = mix(cg, skinCol, smoothstep(manche - 0.002, manche + 0.002, abs(vRestX)) * step(yArm, vRestY));
        diffuseColor.rgb *= cg;`);
    if (cos) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 restP; varying vec3 vRestP;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvRestP = restP;");
      sh.fragmentShader = "#define CDV_COSTUME\nvarying vec3 vRestP; uniform vec3 neck, chemise, cravate; uniform float pelvisY, unit, echarpe;\n" + sh.fragmentShader;
    }
  };
  if (cos) geo.setAttribute("restP", geo.attributes.position.clone());
  m.customProgramCacheKey = () => "cdv-garment" + (cos ? "-costume" : "");
  mesh.material = m;
  if (manche && !cos) shortenSleeves(mesh, manche, yArm);
}

/**
 * Manches longues → t-shirt : au-delà de |x| = `cut` (bras en T au repos), la manche est resserrée
 * autour de l'axe du bras ; le shader du vêtement y affiche la peau (le corps MakeHuman n'existe pas
 * sous la manche), avec un bord de manche net.
 */
function shortenSleeves(mesh, cut, yArm = 1.15) {
  const geo = mesh.geometry, pos = geo.attributes.position;
  // 1. resserrer les sommets de l'avant-bras autour de l'axe du bras (tranches de 2 cm le long de x)
  const slices = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (Math.abs(x) <= cut - 0.02 || y < yArm) continue;
    const k = Math.sign(x) * Math.round(Math.abs(x) / 0.02);
    const sl = slices.get(k) || { y: 0, z: 0, n: 0, ids: [] };
    sl.y += y; sl.z += pos.getZ(i); sl.n++; sl.ids.push(i); slices.set(k, sl);
  }
  for (const sl of slices.values()) {
    const cy = sl.y / sl.n, cz = sl.z / sl.n;
    for (const i of sl.ids) {
      const ax = Math.abs(pos.getX(i));
      const f = THREE.MathUtils.clamp((ax - (cut - 0.02)) / 0.06, 0, 1);   // transition douce au bord de la manche
      const s = 1 - 0.2 * f;
      pos.setY(i, cy + (pos.getY(i) - cy) * s); pos.setZ(i, cz + (pos.getZ(i) - cz) * s);
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/** Resserre le haut des chaussures (au-dessus de la cheville) vers l'axe de la jambe. */
function tuckShoes(geo) {
  const p = geo.attributes.position;
  let ymin = Infinity, ymax = -Infinity;
  for (let i = 0; i < p.count; i++) { ymin = Math.min(ymin, p.getY(i)); ymax = Math.max(ymax, p.getY(i)); }
  const cut = ymin + (ymax - ymin) * 0.55;
  for (const side of [-1, 1]) {
    let cx = 0, cz = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (Math.sign(p.getX(i)) === side && p.getY(i) > cut) { cx += p.getX(i); cz += p.getZ(i); n++; }
    if (!n) continue;
    cx /= n; cz /= n;
    for (let i = 0; i < p.count; i++) {
      if (Math.sign(p.getX(i)) !== side || p.getY(i) <= cut) continue;
      const k = 1 - 0.3 * THREE.MathUtils.clamp((p.getY(i) - cut) / ((ymax - cut) || 1), 0, 1);
      p.setX(i, cx + (p.getX(i) - cx) * k); p.setZ(i, cz + (p.getZ(i) - cz) * k);
    }
  }
  p.needsUpdate = true; geo.computeVertexNormals();
}

/** Gestes additifs, exprimés dans le repère du personnage (x = sa gauche, y = haut, z = devant), en radians. */
export const GESTES = {
  pencher: { spine_01: [0.22, 0, 0], spine_02: [0.22, 0, 0], spine_03: [0.18, 0, 0], neck_01: [-0.1, 0, 0] },
  penchertres: { spine_01: [0.45, 0, 0], spine_02: [0.4, 0, 0], spine_03: [0.3, 0, 0], neck_01: [-0.25, 0, 0] },
  regarderBas: { neck_01: [0.2, 0, 0], Head: [0.25, 0, 0] },
  regarderHaut: { neck_01: [-0.15, 0, 0], Head: [-0.25, 0, 0] },
  teteGauche: { neck_01: [0, 0.35, 0], Head: [0, 0.35, 0] },
  teteDroite: { neck_01: [0, -0.35, 0], Head: [0, -0.35, 0] },
  teteInclinee: { Head: [0, 0, 0.18] },
  brasDroitTendu: { upperarm_r: [-1.3, 0, 0], lowerarm_r: [-0.15, 0, 0] },
  brasGaucheTendu: { upperarm_l: [-1.3, 0, 0], lowerarm_l: [-0.15, 0, 0] },
  deuxBrasTendus: { upperarm_r: [-1.2, 0, 0], lowerarm_r: [-0.2, 0, 0], upperarm_l: [-1.2, 0, 0], lowerarm_l: [-0.2, 0, 0] },
  brasDroitLeve: { upperarm_r: [-2.6, 0, 0], lowerarm_r: [-0.2, 0, 0] },
  hausserEpaules: { clavicle_l: [0, 0, 0.25], clavicle_r: [0, 0, -0.25], upperarm_l: [-0.15, 0, 0.08], upperarm_r: [-0.15, 0, -0.08], lowerarm_l: [-1.25, -0.5, 0], lowerarm_r: [-1.25, 0.5, 0], Head: [0, 0, 0.1] },
  mainsAuxHanches: { upperarm_l: [0.1, 0, 0.7], upperarm_r: [0.1, 0, -0.7], lowerarm_l: [0, 0, -1.45], lowerarm_r: [0, 0, 1.45] },
  dosRond: { spine_03: [0.18, 0, 0], neck_01: [0.12, 0, 0], clavicle_l: [0.12, 0, 0], clavicle_r: [0.12, 0, 0] },
  // position assise (chaise, fauteuil roulant) : cuisses à l'horizontale, tibias presque verticaux.
  // À combiner avec jambes « debout » (Idle_Loop) et en abaissant le personnage (voir asseoir()).
  assis: { thigh_l: [-1.52, 0, 0.06], thigh_r: [-1.52, 0, -0.06], calf_l: [1.32, 0, -0.04], calf_r: [1.32, 0, 0.04], foot_l: [0.25, 0, 0], foot_r: [0.25, 0, 0], spine_01: [0.1, 0, 0] },
  // mains posées sur les mains courantes d'un fauteuil roulant (bras le long du corps, coudes fléchis)
  mainsCourantes: { upperarm_l: [0.15, 0, 0.32], upperarm_r: [0.15, 0, -0.32], lowerarm_l: [-0.6, 0, 0.2], lowerarm_r: [-0.6, 0, -0.2] },
  // « non » : les deux mains levées devant la poitrine, paumes vers l'avant
  mainsLevees: { upperarm_l: [-0.55, 0, 0.35], upperarm_r: [-0.55, 0, -0.35], lowerarm_l: [-1.75, 0.0, 0.25], lowerarm_r: [-1.75, 0.0, -0.25], hand_l: [0.0, -0.6, 0.9], hand_r: [0.0, 0.6, -0.9] },
  // recul du buste (surprise, refus)
  reculer: { spine_01: [-0.08, 0, 0], spine_02: [-0.06, 0, 0], neck_01: [0.05, 0, 0] },
  pousser: { spine_01: [0.12, 0, 0], spine_02: [0.1, 0, 0], upperarm_r: [-1.05, 0, 0.05], lowerarm_r: [-0.55, 0, 0], upperarm_l: [-1.05, 0, -0.05], lowerarm_l: [-0.55, 0, 0] },
};

/** Expressions faciales légères (pince-sans-rire : on reste neutre, on nuance à peine). */
export const EXPRESSIONS = {
  neutre: {},
  sceptique: { LeftBrowDown: 0.5, RightOuterBrowUp: 0.4, MouthLeftPullDown: 0.2 },
  surpris: { LeftInnerBrowUp: 0.6, RightInnerBrowUp: 0.6, LeftOuterBrowUp: 0.5, RightOuterBrowUp: 0.5, JawDrop: 0.15 },
  las: { LeftUpperLidClosed: 0.35, RightUpperLidClosed: 0.35, MouthLeftPullDown: 0.25, MouthRightPullDown: 0.25 },
  satisfait: { MouthLeftPullUp: 0.35, MouthRightPullUp: 0.35, LeftCheekUp: 0.2, RightCheekUp: 0.2 },
  concentre: { LeftBrowDown: 0.45, RightBrowDown: 0.45, LipsKiss: 0.1 },
};

/** Positions des articulations dans la pose de liaison (même repère que les sommets des maillages). */
function bindJoints(model) {
  let sk = null; model.traverse((o) => { if (o.isSkinnedMesh && !sk) sk = o; });
  const J = {};
  sk.skeleton.bones.forEach((b, i) => { J[b.name] = new THREE.Vector3().setFromMatrixPosition(sk.skeleton.boneInverses[i].clone().invert()); });
  return J;
}

/** Costume : sur le corps, les bras (sous les manches courtes du vêtement d'origine) prennent la couleur de la veste. */
function sleevesOnBody(body, skinMat, veste) {
  const geo = body.geometry, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const arm = new Set(body.skeleton.bones.map((b, i) => (/^(upperarm|lowerarm)_/.test(b.name) ? i : -1)).filter((i) => i >= 0));
  const w = new Float32Array(si.count);
  for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (arm.has(si.getComponent(i, k))) w[i] += sw.getComponent(i, k);
  geo.setAttribute("armW", new THREE.BufferAttribute(w, 1));
  const m = skinMat.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.veste = { value: new THREE.Color(veste) };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float armW; varying float vArm;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvArm = armW;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 veste; varying float vArm;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, veste * 0.95, smoothstep(0.45, 0.6, vArm));");
  };
  m.customProgramCacheKey = () => "cdv-sleeves";
  body.material = m;
}

/**
 * Teinte réelle des cheveux : la texture d'origine est très sombre, une simple multiplication ne donne
 * jamais un roux ni un gris clair. On garde la transparence et le relief des mèches (luminance
 * normalisée) et on impose la couleur.
 */
function teinteCheveux(mesh, couleur) {
  const m = mesh.material;
  m.color.set(couleur); m.roughness = 0.8;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `
      vec4 tx = texture2D(map, vMapUv);
      float lum = dot(tx.rgb, vec3(0.299, 0.587, 0.114));
      diffuseColor.rgb *= clamp(0.55 + lum * 2.2, 0.55, 1.15);
      diffuseColor.a *= tx.a;`);
  };
  m.customProgramCacheKey = () => "cdv-hair";
}

/** Cheveux « courts » : chaque mèche est ramenée à `ep` (repère du modèle) au plus du crâne. */
function cheveuxCourts(hair, body, ep) {
  const hp = hair.geometry.attributes.position, bp = body.geometry.attributes.position;
  let ymin = Infinity; for (let i = 0; i < hp.count; i++) ymin = Math.min(ymin, hp.getY(i));
  const head = []; for (let i = 0; i < bp.count; i++) if (bp.getY(i) > ymin - 0.05) head.push(bp.getX(i), bp.getY(i), bp.getZ(i));
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    let best = Infinity, bi = 0;
    for (let k = 0; k < head.length; k += 3) { const d = (head[k] - x) ** 2 + (head[k + 1] - y) ** 2 + (head[k + 2] - z) ** 2; if (d < best) { best = d; bi = k; } }
    const d = Math.sqrt(best); if (d <= ep) continue;
    const f = ep / d;
    hp.setXYZ(i, head[bi] + (x - head[bi]) * f, head[bi + 1] + (y - head[bi + 1]) * f, head[bi + 2] + (z - head[bi + 2]) * f);
  }
  hp.needsUpdate = true; hair.geometry.computeVertexNormals();
}

const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _c = new THREE.Quaternion(), _e = new THREE.Euler();

/** Personnages chargés dans la page (pour les contrôles d'identité). */
export const CHARGES = [];

/** Empreinte d'identité : modèle, échelle, peau, cheveux, tenue et géométrie (nombre et somme des sommets). */
function signature(name, def, t, model) {
  const geo = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position; let sum = 0;
    for (let i = 0; i < p.count; i += 7) sum += p.getX(i) * 3 + p.getY(i) * 5 + p.getZ(i) * 7;
    geo.push(`${o.name}:${p.count}:${sum.toFixed(3)}:${o.visible ? 1 : 0}`);
  });
  const txt = JSON.stringify({ name, file: def.file, scale: def.scale, skin: def.skin, hair: def.hair, tenue: t, geo });
  let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return { hash: h.toString(16).padStart(8, "0"), detail: txt };
}

export async function loadCharacter(name, { tenue = "gris" } = {}) {
  const def = CAST[name];
  if (!def) throw new Error(`Personnage inconnu : ${name}`);
  const t = typeof tenue === "string" ? TENUES[tenue] : tenue;
  const [gltf, clips] = await Promise.all([loader.loadAsync(BASE + def.file), loadClips()]);
  const model = gltf.scene;
  model.scale.setScalar(def.scale);
  const root = new THREE.Group();   // on place/oriente ce groupe ; le modèle regarde vers +Z
  root.name = name;
  root.add(model);

  const J = bindJoints(model);
  const morphMeshes = [];
  const skinMat = new THREE.MeshStandardMaterial({ color: def.skin, roughness: 0.66, metalness: 0 });   // peau lisse et mate
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.frustumCulled = false;
    const n = o.name;
    if (n === "teeth" || n === "tongue") o.visible = false;
    else if (n === "body") o.material = skinMat;
    else if (n === "eyes") { o.material.color.set("#bdb6ad"); o.material.roughness = 0.35; o.castShadow = false; }        // yeux adoucis
    else if (n === "eyelashes") o.visible = false;
    else if (n === "brows") { o.material.color.set(def.hair); o.castShadow = false; }
    else if (n === "hair") {
      if (def.cheveux === "aucun") o.visible = false;
      else if (def.hairNorm) teinteCheveux(o, def.hair);
      else { o.material.color.set(def.hair).multiplyScalar(def.hairBoost || 1.6); o.material.roughness = 0.85; }
    }
    else if (n.startsWith("garment_shoes")) {   // baskets unies ; le col est resserré pour ne pas traverser le jean
      o.material = new THREE.MeshStandardMaterial({ color: t.chaussures, roughness: 0.75 });
      tuckShoes(o.geometry);
    }
    else if (n.startsWith("garment_")) recolorGarment(o, def.hem, t, def.manche, skinMat, J);
    if (o.morphTargetDictionary) morphMeshes.push(o);
  });
  const meshes = {}; model.traverse((o) => { if (o.isMesh) meshes[o.name] = o; });
  if (t.costume) sleevesOnBody(meshes.body, skinMat, t.haut);
  if (def.cheveux === "court" && meshes.hair) cheveuxCourts(meshes.hair, meshes.body, 0.012 * (J.neck_01.y - J.pelvis.y) / 0.56);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [k, c] of Object.entries(clips)) { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); actions[k] = a; }

  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  // pose de repos du modèle (jambes droites, pieds légèrement écartés) : sert de posture « debout »
  const rest = new Map(Object.values(bones).map((b) => [b, { q: b.quaternion.clone(), p: b.position.clone() }]));
  const LEGS = Object.values(bones).filter((b) => /^(pelvis|thigh|calf|foot|ball)/.test(b.name));
  // doigts : les clips UAL serrent les poings ; on les ramène en partie vers la main ouverte du repos
  const fingers = Object.values(bones).filter((b) => /^(index|middle|ring|pinky|thumb)_0[123]_/.test(b.name)).map((b) => [b, b.quaternion.clone()]);
  const depth = (b) => { let d = 0; while (b.parent) { d++; b = b.parent; } return d; };

  function setExpression(weights) {
    for (const m of morphMeshes) {
      m.morphTargetInfluences.fill(0);
      for (const [k, v] of Object.entries(weights)) { const i = m.morphTargetDictionary[k]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
    }
  }

  const sig = signature(name, def, t, model);
  CHARGES.push({ name, tenue: typeof tenue === "string" ? tenue : "(perso)", signature: sig.hash });
  return {
    signature: sig,
    name, root, model, bones, meshes, clips: Object.keys(clips), def, restPelvisY: J.pelvis.y * def.scale,
    /**
     * Pose le personnage pour l'instant présent.
     * @param {object} o
     * @param {Array<[string, number, number]>} o.clips  [nomDuClip, tempsDansLeClip, poids]
     * @param {Object<string, number>} o.gestes  { pencher: 0.6, brasDroitTendu: 1 } (0..1, additifs)
     * @param {Object<string, number>|string} o.expression  nom d'EXPRESSIONS ou poids de morphs
     * @param {number} o.cligne  0..1 (fermeture des paupières)
     * @param {number} o.mains   0 = mains du clip (poings), 1 = mains ouvertes
     * @param {object} o.ik  { l|r: { cible:[x,y,z], local?:bool (repère du personnage), coude:[x,y,z] (direction du coude,
     *        repère du personnage), poids:0..1, poignet:[rx,ry,rz], chaine:'bras'|'jambe' } } : IK à deux os
     * @param {'auto'|'debout'|'clip'} o.jambes  « debout » = jambes droites au repos (le clip Idle de la UAL
     *        a une posture de garde, pieds décalés). « auto » : debout au prorata du poids d'Idle_Loop,
     *        ce qui garde les fondus Idle ↔ Walk continus.
     */
    pose({ clips: list = [["Idle_Loop", 0, 1]], gestes = {}, expression = "neutre", cligne = 0, mains = 0.65, jambes = "auto", ik = null } = {}) {
      const debout = jambes === "debout" ? 1 : jambes === "clip" ? 0
        : list.filter(([c]) => c === "Idle_Loop").reduce((s, [, , w]) => s + w, 0) / Math.max(1e-6, list.reduce((s, [, , w]) => s + w, 0));
      for (const a of Object.values(actions)) a.setEffectiveWeight(0);
      for (const [clip, time, w] of list) {
        const a = actions[clip]; if (!a) throw new Error(`Clip inconnu : ${clip}`);
        a.time = time % a.getClip().duration; a.setEffectiveWeight(w);
      }
      // three.js ne réécrit un os que si la valeur du clip a changé : comme on ajoute ensuite des gestes
      // directement sur les os, on invalide ce cache pour repartir à chaque image de la pose du clip.
      for (const pm of mixer._bindings) pm.buffer.fill(NaN, pm.valueSize, 3 * pm.valueSize);
      mixer.update(0);
      for (const [b, r] of fingers) b.quaternion.slerp(r, mains);   // mains : 0 = clip, 1 = main ouverte
      if (debout > 0) for (const b of LEGS) { const r = rest.get(b); b.quaternion.slerp(r.q, debout); b.position.lerp(r.p, debout); }
      root.updateMatrixWorld(true);
      // gestes additifs dans le repère du personnage
      const offsets = {};
      // le haut du corps du clip Idle est penché pour sa posture de garde : on le redresse en « debout »
      if (debout > 0) Object.assign(offsets, { spine_01: [-0.16 * debout, 0, 0], spine_02: [-0.05 * debout, 0, 0], Head: [-0.08 * debout, 0, 0] });
      for (const [g, w] of Object.entries(gestes)) {
        const def = GESTES[g]; if (!def) throw new Error(`Geste inconnu : ${g}`);
        if (!w) continue;
        for (const [b, r] of Object.entries(def)) { const o = (offsets[b] ||= [0, 0, 0]); o[0] += r[0] * w; o[1] += r[1] * w; o[2] += r[2] * w; }
      }
      const list2 = Object.keys(offsets).map((b) => bones[b]).filter(Boolean).sort((a, b) => depth(a) - depth(b));
      root.getWorldQuaternion(_c);
      for (const b of list2) {
        const r = offsets[b.name];
        _q.setFromEuler(_e.set(r[0], r[1], r[2], "YXZ"));
        _q.premultiply(_c).multiply(_p.copy(_c).invert());        // rotation en repère monde
        b.parent.getWorldQuaternion(_p);
        const pInv = _p.clone().invert();
        b.quaternion.premultiply(_p).premultiply(_q).premultiply(pInv);
        b.updateMatrixWorld(true);
      }
      // IK à deux os : poser une main (ou un pied) sur un point précis du monde
      if (ik) for (const [cote, o] of Object.entries(ik)) {
        if (!o || !o.cible || o.poids === 0) continue;
        const chain = o.chaine === "jambe" ? ["thigh_", "calf_", "foot_"] : ["upperarm_", "lowerarm_", "hand_"];
        const cible = o.local ? root.localToWorld(new THREE.Vector3(...o.cible)) : new THREE.Vector3(...o.cible);
        ik2(bones[chain[0] + cote], bones[chain[1] + cote], bones[chain[2] + cote], cible, new THREE.Vector3(...(o.coude || [0, -1, -1])), o.poids ?? 1, root);
        if (o.poignet) {   // orientation finale de la main / du pied, repère du personnage
          const w = o.poids ?? 1;
          _q.setFromEuler(_e.set(o.poignet[0] * w, o.poignet[1] * w, o.poignet[2] * w, "YXZ"));
          root.getWorldQuaternion(_c);
          rotateWorld(bones[chain[2] + cote], _q.premultiply(_c).multiply(_p.copy(_c).invert()).clone());
        }
      }
      const ex = typeof expression === "string" ? { ...EXPRESSIONS[expression] } : { ...expression };
      if (cligne) { ex.LeftUpperLidClosed = Math.max(ex.LeftUpperLidClosed || 0, cligne); ex.RightUpperLidClosed = Math.max(ex.RightUpperLidClosed || 0, cligne); }
      setExpression(ex);
    },
    /** Position monde d'un os (ex. 'hand_r' pour y accrocher un objet). */
    bonePosition(name, target = new THREE.Vector3()) { return bones[name].getWorldPosition(target); },
  };
}

const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _T = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Vector3();
/** Rotation monde `qw` appliquée à un os (pivot sur l'os). */
function rotateWorld(bone, qw) {
  bone.parent.getWorldQuaternion(_p);
  const pInv = _p.clone().invert();
  bone.quaternion.premultiply(_p).premultiply(qw).premultiply(pInv);
  bone.updateMatrixWorld(true);
}
/**
 * IK analytique à deux os (bras ou jambe). `cible` : point monde visé par le 3e os (poignet / cheville),
 * `pole` : direction (repère du personnage) vers laquelle plier le coude, `w` : 0..1 (fondu depuis la pose).
 */
function ik2(b1, b2, b3, cible, pole, w, root) {
  b1.getWorldPosition(_A); b2.getWorldPosition(_B); b3.getWorldPosition(_C);
  _T.copy(_C).lerp(cible, w);
  const a = _A.distanceTo(_B), b = _B.distanceTo(_C);
  const d = THREE.MathUtils.clamp(_A.distanceTo(_T), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _n.subVectors(_T, _A).normalize();
  _m.copy(pole).applyQuaternion(root.getWorldQuaternion(_c)).addScaledVector(_n, -pole.clone().applyQuaternion(_c).dot(_n)).normalize();
  const Bn = _A.clone().addScaledVector(_n, a * cosA).addScaledVector(_m, a * sinA);
  rotateWorld(b1, new THREE.Quaternion().setFromUnitVectors(_B.clone().sub(_A).normalize(), Bn.clone().sub(_A).normalize()));
  b2.getWorldPosition(_B); b3.getWorldPosition(_C);
  rotateWorld(b2, new THREE.Quaternion().setFromUnitVectors(_C.clone().sub(_B).normalize(), _T.clone().sub(_B).normalize()));
}

/**
 * Assied un personnage sur un siège (`siege.userData.assise` = hauteur du dessus du coussin).
 * Le personnage prend la position et l'orientation du siège ; l'articulation des hanches est placée
 * à `hanche` au-dessus du coussin (épaisseur des fessiers) et `recul` en arrière du centre de l'assise.
 * À utiliser avec le geste « assis ».
 */
export function asseoir(perso, siege, { hanche = 0.1, recul = 0.07 } = {}) {
  siege.updateMatrixWorld(true);
  const pelvisY = perso.restPelvisY;
  perso.root.position.copy(siege.localToWorld(new THREE.Vector3(0, siege.userData.assise + hanche - pelvisY, -recul)));
  perso.root.quaternion.copy(siege.getWorldQuaternion(new THREE.Quaternion()));
}

/**
 * Contrôle : compte les sommets (corps + vêtements) qui passent sous le dessus de l'assise à l'intérieur
 * de son emprise, ou qui entrent dans les roues. Renvoie { sousAssise, dansRoues, minY }.
 */
export function verifierAssise(perso, siege) {
  perso.root.updateMatrixWorld(true); siege.updateMatrixWorld(true);
  const inv = siege.matrixWorld.clone().invert(), v = new THREE.Vector3();
  const { assise, largeurAssise: W, profondeurAssise: D, mainCourante: mc } = siege.userData;
  let sous = 0, roues = 0, minY = Infinity, n = 0;
  perso.model.traverse((o) => {
    if (!o.isSkinnedMesh || !o.visible || !/^(body|garment_)/.test(o.name)) return;
    const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    const main = o.skeleton.bones.map((b) => /^(hand|thumb|index|middle|ring|pinky)/.test(b.name));
    for (let i = 0; i < pos.count; i++) {
      let k0 = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, k0)) k0 = k;
      if (main[si.getComponent(i, k0)]) continue;      // les mains tiennent la main courante : normal qu'elles la touchent
      o.getVertexPosition(i, v); o.localToWorld(v); v.applyMatrix4(inv); n++;
      if (Math.abs(v.x) < W / 2 && Math.abs(v.z) < D / 2) { minY = Math.min(minY, v.y); if (v.y < assise - 0.004) sous++; }
      if (mc && Math.abs(Math.abs(v.x) - (mc.x - 0.035)) < 0.02 && Math.hypot(v.y - mc.y, v.z - mc.z) < mc.r + 0.03) roues++;
    }
  });
  return { sommets: n, sousAssise: sous, dansRoues: roues, minYAssise: +minY.toFixed(3), dessusAssise: assise };
}

/** Clignement naturel et déterministe : renvoie 0..1 selon le temps. */
export function blinkAt(t, seed = 0) {
  const period = 3.3 + (seed % 3) * 0.6;
  const local = (t + seed * 1.7) % period;
  return local < 0.12 ? Math.sin((local / 0.12) * Math.PI) : 0;
}
