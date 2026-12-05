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
function recolorGarment(mesh, hem, tenue, manche, skinMat) {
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
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const uni = { detailMap: { value: tex }, colHaut: { value: new THREE.Color(tenue.haut) }, colBas: { value: new THREE.Color(tenue.bas) }, hem: { value: hem } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float restY; varying float vRestY; varying vec2 vUvG;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRestY = restY; vUvG = uv;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D detailMap; uniform vec3 colHaut, colBas; uniform float hem; varying float vRestY; varying vec2 vUvG;")
      .replace("#include <map_fragment>", `
        vec2 dt = texture2D(detailMap, vUvG).rg / 0.784;
        float isTop = smoothstep(hem - 0.004, hem + 0.004, vRestY);
        diffuseColor.rgb *= mix(colBas * dt.g, colHaut * dt.r, isTop);`);
  };
  m.customProgramCacheKey = () => "cdv-garment";
  mesh.material = m;
  if (manche) shortenSleeves(mesh, manche, skinMat);
}

/**
 * Manches longues → t-shirt : au-delà de |x| = `cut` (bras en T au repos), la manche est resserrée
 * autour de l'axe du bras et prend la matière « peau » (le corps MakeHuman n'existe pas sous la manche).
 */
function shortenSleeves(mesh, cut, skinMat) {
  const geo = mesh.geometry, pos = geo.attributes.position;
  // 1. resserrer les sommets de l'avant-bras autour de l'axe du bras (tranches de 2 cm le long de x)
  const slices = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    if (Math.abs(x) <= cut - 0.02 || y < 1.15) continue;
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
  // 2. deux groupes de triangles : tissu / peau
  const idx = geo.index.array, shirt = [], skin = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const x = (Math.abs(pos.getX(a)) + Math.abs(pos.getX(b)) + Math.abs(pos.getX(c))) / 3;
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    (x > cut && y > 1.15 ? skin : shirt).push(a, b, c);
  }
  geo.setIndex([...shirt, ...skin]);
  geo.clearGroups();
  geo.addGroup(0, shirt.length, 0);
  geo.addGroup(shirt.length, skin.length, 1);
  geo.computeVertexNormals();
  mesh.material = [mesh.material, skinMat];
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

const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _c = new THREE.Quaternion(), _e = new THREE.Euler();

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
    else if (n === "hair") { o.material.color.set(def.hair).multiplyScalar(1.6); o.material.roughness = 0.85; }
    else if (n.startsWith("garment_shoes")) {   // baskets unies ; le col est resserré pour ne pas traverser le jean
      o.material = new THREE.MeshStandardMaterial({ color: t.chaussures, roughness: 0.75 });
      tuckShoes(o.geometry);
    }
    else if (n.startsWith("garment_")) recolorGarment(o, def.hem, t, def.manche, skinMat);
    if (o.morphTargetDictionary) morphMeshes.push(o);
  });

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

  return {
    name, root, model, bones, clips: Object.keys(clips), def,
    /**
     * Pose le personnage pour l'instant présent.
     * @param {object} o
     * @param {Array<[string, number, number]>} o.clips  [nomDuClip, tempsDansLeClip, poids]
     * @param {Object<string, number>} o.gestes  { pencher: 0.6, brasDroitTendu: 1 } (0..1, additifs)
     * @param {Object<string, number>|string} o.expression  nom d'EXPRESSIONS ou poids de morphs
     * @param {number} o.cligne  0..1 (fermeture des paupières)
     * @param {number} o.mains   0 = mains du clip (poings), 1 = mains ouvertes
     * @param {'auto'|'debout'|'clip'} o.jambes  « debout » = jambes droites au repos (le clip Idle de la UAL
     *        a une posture de garde, pieds décalés). « auto » : debout au prorata du poids d'Idle_Loop,
     *        ce qui garde les fondus Idle ↔ Walk continus.
     */
    pose({ clips: list = [["Idle_Loop", 0, 1]], gestes = {}, expression = "neutre", cligne = 0, mains = 0.65, jambes = "auto" } = {}) {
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
      const ex = typeof expression === "string" ? { ...EXPRESSIONS[expression] } : { ...expression };
      if (cligne) { ex.LeftUpperLidClosed = Math.max(ex.LeftUpperLidClosed || 0, cligne); ex.RightUpperLidClosed = Math.max(ex.RightUpperLidClosed || 0, cligne); }
      setExpression(ex);
    },
    /** Position monde d'un os (ex. 'hand_r' pour y accrocher un objet). */
    bonePosition(name, target = new THREE.Vector3()) { return bones[name].getWorldPosition(target); },
  };
}

/** Clignement naturel et déterministe : renvoie 0..1 selon le temps. */
export function blinkAt(t, seed = 0) {
  const period = 3.3 + (seed % 3) * 0.6;
  const local = (t + seed * 1.7) % period;
  return local < 0.12 ? Math.sin((local / 0.12) * Math.PI) : 0;
}
