// « test-roux », scène 1 (≈ 9 s) — « Si tu croises un roux en fauteuil roulant, ne mets pas de coup de pied dans le fauteuil. »
// Plan A (large)     : rue de banlieue, Léo avance doucement en fauteuil sur le trottoir ; Marc apparaît derrière lui.
// Plan B (moyen)     : Marc arrive en marchant à côté de Léo, s'arrête, regarde le fauteuil.
// Plan C (rapproché) : Marc recule d'un pas, lève les mains (« non ») et secoue la tête. Aucun coup de pied.
// Les plans sont calés sur les mots de la voix off (timeline.words), pas sur un découpage fixe.
export const stage = { light: "exterieur" };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const ramp = (t, a, b) => ease((t - a) / (b - a));

export default async function ({ THREE, stage, timeline, characters, props, sets, camera }) {
  const decor = sets.buildSet("rue");
  stage.scene.add(decor.group);
  decor.group.traverse((o) => { if (o.name === "poubelle") o.visible = false; });   // dégage l'avant-plan du plan large
  stage.aimSun(0, 0);

  const fauteuil = props.fauteuilRoulant();
  stage.scene.add(fauteuil);
  const leo = await characters.loadCharacter("leo", { tenue: "vert" });
  const marc = await characters.loadCharacter("marc", { tenue: "gris" });
  stage.scene.add(leo.root, marc.root);

  // ——— minutage, d'après la voix off ———
  const W = Object.fromEntries(timeline.words.map((w, i) => [i, w]));
  const tNe = W[8].start;                       // « ne (mets pas...) »
  const T = timeline.duration;
  const cutB = W[3].start - 0.1;                // « un roux » : plan moyen
  const cutC = tNe - 0.05;                      // « ne mets pas » : plan rapproché

  // ——— trajectoires (le trottoir va de z = -0,5 à 1,1 ; la bordure est à z = 1,15) ———
  const zL = 0.66, zM = -0.08;                  // Léo côté bordure, Marc côté maisons
  const tStopL = cutB + 0.5;                    // Léo s'arrête en douceur (il attend, calme)
  const xL0 = -2.6;
  const xL = (t) => xL0 * Math.pow(1 - clamp(t / tStopL), 1.45);          // vitesse initiale ≈ 0,7 m/s
  const tStopM = cutB + 0.9, xMstop = 0.75, vM = 1.25;                     // Marc arrive à 1,25 m/s
  const xM = (t) => {                           // décélération sur les 0,6 dernières secondes
    const d = 0.6;
    if (t >= tStopM) return xMstop;
    if (t > tStopM - d) { const s = (tStopM - t) / d; return xMstop - vM * d * 0.5 * s * s; }
    return xMstop - vM * d * 0.5 - vM * (tStopM - d - t);
  };
  // recul d'un pas, vers les maisons (-z), à partir de « ne »
  const tRecul = tNe + 0.12, dRecul = 0.34, durRecul = 0.62;

  const plans = {
    A: { valeur: "large", distance: 5.4, cible: [-1.3, 0.8, 0.15], azimut: 80, hauteur: 1.15, mouvement: "avant", amplitude: 0.45, mise_au_point: [-1.2, 0.8, 0.66] },
    B: { valeur: "moyen", distance: 3.5, cible: [0.25, 0.95, 0.3], azimut: 32, hauteur: 1.3, mouvement: "lateral", amplitude: 0.25, mise_au_point: [0.4, 1.2, 0.1] },
    C: { valeur: "rapproche", distance: 2.8, cible: [0.28, 1.1, -0.15], azimut: -10, hauteur: 1.6, focale: 40, mouvement: "avant", amplitude: 0.2, mise_au_point: [0.75, 1.45, -0.42] },
  };

  return (t) => {
    // ——— Léo ———
    const x = xL(t);
    fauteuil.position.set(x, 0, zL);
    fauteuil.rotation.y = Math.PI / 2;           // vers +X
    fauteuil.userData.rouler(x - xL0);
    characters.asseoir(leo, fauteuil);
    // poussées sur les mains courantes tant qu'il roule, puis mains posées
    const per = 1.15, roule = 1 - ramp(t, tStopL - 1.4, tStopL - 0.6);
    const p = ((t + 0.3) / per) % 1;
    const ang = p < 0.6 ? -0.35 + 1.05 * ease(p / 0.6) : 0.7 - 1.05 * ease((p - 0.6) / 0.4);
    const leve = p < 0.6 ? 0 : Math.sin(((p - 0.6) / 0.4) * Math.PI);
    const a = ang * roule + 0.3 * (1 - roule);
    const prise = (c) => {
      const v = new THREE.Vector3(...fauteuil.userData.prise(c, a));
      v.y += 0.05 * leve * roule;
      const out = new THREE.Vector3(c === "l" ? 1 : -1, 0, 0).applyQuaternion(fauteuil.quaternion);
      return v.addScaledVector(out, 0.035 * leve * roule).toArray();
    };
    const regardMarc = ramp(t, tNe + 1.0, tNe + 1.5);
    leo.pose({
      clips: [["Idle_Loop", t * 0.6, 1]],
      gestes: { assis: 1, pencher: 0.12 * roule, teteGauche: 0.45 * regardMarc, regarderBas: 0.15 },
      ik: { l: { cible: prise("l"), coude: [0.3, 0, -1] }, r: { cible: prise("r"), coude: [-0.3, 0, -1] } },
      cligne: characters.blinkAt(t, 2),
    });

    // ——— Marc ———
    const marche = 1 - ramp(t, tStopM - 0.35, tStopM + 0.1);
    let mx = xM(t), mz = zM, rot = Math.PI / 2;
    // en s'arrêtant, il pivote vers le fauteuil (et vers la rue)
    const pivot = ramp(t, tStopM - 0.3, tStopM + 0.6);
    rot = Math.PI / 2 - 1.95 * pivot;
    let clips = [["Walk_Loop", (mx + 20) / 1.25, marche], ["Idle_Loop", t, 1 - marche]];
    // recul d'un pas (marche arrière très courte)
    const r = ramp(t, tRecul, tRecul + durRecul);
    if (t > tRecul - 0.05) {
      const enPas = Math.sin(clamp((t - tRecul) / durRecul) * Math.PI);
      clips = [["Walk_Loop", 0.55 - clamp((t - tRecul) / durRecul) * 0.5, enPas * 0.35], ["Idle_Loop", t, 1 - enPas * 0.35]];   // pas discret : le pied glisse, jamais levé vers le fauteuil
      mz = zM - dRecul * r;
      mx = xMstop + 0.05 * r;
    }
    marc.root.position.set(mx, 0, mz);
    marc.root.rotation.y = rot;
    const regard = ramp(t, tStopM - 0.1, tStopM + 0.5);
    const mainsN = ramp(t, tRecul + 0.25, tRecul + 0.7);
    const shake = t > tRecul + 0.75 ? Math.sin((t - tRecul - 0.75) * Math.PI * 2 * 2.1) * 0.55 * (1 - ramp(t, T - 0.9, T - 0.4)) : 0;
    const yaw = 0.3 * regard - shake;       // > 0 = vers sa droite (le fauteuil)
    marc.pose({
      clips,
      gestes: {
        regarderBas: 0.9 * regard * (1 - 0.1 * mainsN), teteDroite: Math.max(0, yaw), teteGauche: Math.max(0, -yaw),
        reculer: 0.8 * mainsN,
      },
      // « non » : mains levées devant la poitrine, paumes vers le fauteuil
      ik: {
        l: { cible: [0.2, 1.22, 0.3], local: true, coude: [0.6, -1, -0.2], poids: mainsN, poignet: [-1.1, 0, 0] },
        r: { cible: [-0.2, 1.22, 0.3], local: true, coude: [-0.6, -1, -0.2], poids: mainsN, poignet: [-1.1, 0, 0] },
      },
      expression: t > tRecul ? "sceptique" : "neutre",
      cligne: characters.blinkAt(t, 1),
    });

    // ——— caméra ———
    if (t < cutB) camera.placeCamera(stage, plans.A, t / cutB);
    else if (t < cutC) camera.placeCamera(stage, plans.B, (t - cutB) / (cutC - cutB));
    else camera.placeCamera(stage, plans.C, (t - cutC) / (T - cutC));
  };
}
