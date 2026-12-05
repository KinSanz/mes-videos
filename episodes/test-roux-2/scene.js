// « test-roux », scène 2 (≈ 10 s) — « Mais plutôt, envoie une pizza quatre fromages au président, par Chronopost. »
// Plan A (moyen)  : bureau de poste, Marc au comptoir tend une boîte à pizza au guichetier (étiquette « Chronopost » en texte simple).
// Plan B (court)  : la boîte glisse sur le tapis roulant et reçoit un coup de tampon.
// Plan C (large)  : bureau présidentiel ; le président ouvre le carton, la vapeur s'échappe, il regarde la pizza sans
//                   expression. Dernier plan fixe, puis coupure sèche (fin du fichier).
export const stage = { light: "interieur" };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const ramp = (t, a, b) => ease((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;

export default async function ({ THREE, stage, timeline, characters, props, sets, camera }) {
  const V = (...a) => new THREE.Vector3(...a);
  // ——— décors : la poste à l'origine, le bureau présidentiel à 40 m (on n'affiche que celui du plan) ———
  const poste = sets.buildSet("bureauDePoste");
  const elysee = sets.buildSet("bureauPresidentiel");
  elysee.group.position.x = 40;
  stage.scene.add(poste.group, elysee.group);

  const marc = await characters.loadCharacter("marc", { tenue: "gris" });
  const guichetier = await characters.loadCharacter("guichetier", { tenue: "ciel" });
  const president = await characters.loadCharacter("president", { tenue: "costume" });
  stage.scene.add(marc.root, guichetier.root, president.root);
  marc.root.position.set(0, 0, 0.18); marc.root.rotation.y = Math.PI;        // face au guichet (-Z)
  guichetier.root.position.set(0.02, 0, -1.08);                               // derrière le comptoir, face à +Z
  president.root.position.set(40, 0, -2.3);                                   // derrière le bureau, face à +Z

  // une boîte par lieu (même modèle) : au guichet / sur le tapis / sur le bureau du président
  const boite = props.boitePizza({ etiquette: "Chronopost" });
  stage.scene.add(boite);
  const L = 0.34;
  const fumee = props.vapeur({ nombre: 28, largeur: 0.2, hauteur: 0.6 });
  stage.scene.add(fumee);

  // ——— minutage d'après la voix ———
  const W = timeline.words;
  const T = timeline.duration;
  const cutB = W[9].start - 0.12;              // « par Chronopost » : le tapis roulant
  const cutC = W[10].end + 0.55;               // après « Chronopost » : le bureau présidentiel (≈ 4 s muettes)

  // ——— plan A : trajectoire de la boîte (repère monde, origine = dessous de la boîte) ———
  const comptoir = 1.05;
  const boiteA = (t) => {
    const p0 = V(0, 1.1, -0.1), p1 = V(0, comptoir, -0.5), p2 = V(0, comptoir, -0.5), p3 = V(0, 1.12, -0.86);
    if (t < 0.75) return p0;
    if (t < 1.9) { const k = ease((t - 0.75) / 1.15); const p = p0.clone().lerp(p1, k); p.y += Math.sin(k * Math.PI) * 0.04; return p; }
    if (t < 2.75) return p2;
    return p2.clone().lerp(p3, ease((t - 2.75) / 0.85));
  };

  // ——— plan B : tapis roulant ———
  const tapis = poste.tapis, tamp = poste.tampon;
  const xTampon = 0.9, zTapis = -2.4, yTapis = tapis.userData.hauteur;
  const xArret = xTampon + 0.085;              // la zone du tampon (sur le couvercle) passe sous le tampon
  const tArrive = cutB + 0.9, tFrappe = tArrive + 0.12, tRepart = tFrappe + 0.45;
  const boiteBx = (t) => {
    if (t < tArrive) return xArret - 1.25 * (1 - ease((t - cutB + 0.3) / (tArrive - cutB + 0.3)));
    if (t < tRepart) return xArret;
    return xArret + 0.55 * (t - tRepart);
  };

  // ——— plan C : bureau présidentiel ———
  const bureauC = V(40, 0.78, -1.82);          // centre du dessous de la boîte, sur le cuir du bureau
  const tMain = cutC + 0.35, tOuvre = cutC + 0.85, tOuvert = cutC + 1.7, tLache = cutC + 2.0;

  const plans = {
    A: { valeur: "moyen", distance: 3.0, cible: [0.0, 1.1, -0.45], azimut: 78, hauteur: 1.38, mouvement: "lateral", amplitude: 0.22, mise_au_point: [0, 1.4, -0.1] },
    B: { valeur: "rapproche", distance: 1.25, cible: [0.98, 0.98, -2.36], azimut: 18, hauteur: 1.22, focale: 50, mouvement: "lateral", amplitude: 0.12, ouverture: 0.012 },
    C: { valeur: "large", distance: 3.3, cible: [40, 1.12, -2.0], azimut: 0, hauteur: 1.5, focale: 28, mouvement: "fixe", mise_au_point: [40, 1.3, -2.1] },
  };

  return (t) => {
    const shot = t < cutB ? "A" : t < cutC ? "B" : "C";
    poste.group.visible = shot !== "C";
    elysee.group.visible = shot === "C";
    marc.root.visible = guichetier.root.visible = shot === "A";
    president.root.visible = shot === "C";
    fumee.visible = shot === "C";

    if (shot === "A") {
      boite.position.copy(boiteA(t)); boite.rotation.set(0, 0, 0);        // étiquette côté Marc (+Z)
      boite.userData.ouvrir(0); boite.userData.tamponner(0);
      const c = boite.position, h = 0.025;
      // Marc : mains sur les côtés de la boîte, puis il la lâche
      const lacheM = 1 - ramp(t, 2.05, 2.6);
      marc.pose({
        clips: [["Idle_Loop", t, 1]],
        gestes: { pencher: 0.25 * ramp(t, 0.8, 1.6) * (0.4 + 0.6 * lacheM), regarderBas: 0.55 },
        ik: {
          l: { cible: [c.x - 0.205, c.y + h, c.z + 0.05], coude: [0.8, -1, -0.4], poids: lacheM, poignet: [0, 0, -0.5] },
          r: { cible: [c.x + 0.205, c.y + h, c.z + 0.05], coude: [-0.8, -1, -0.4], poids: lacheM, poignet: [0, 0, 0.5] },
        },
        cligne: characters.blinkAt(t, 1),
      });
      // le guichetier prend la boîte
      const prend = ramp(t, 2.2, 2.75);
      guichetier.pose({
        clips: [["Idle_Loop", t + 2, 1]],
        gestes: { regarderBas: 0.5, pencher: 0.2 * prend },
        ik: {
          l: { cible: [c.x + 0.205, c.y + h, c.z - 0.05], coude: [0.8, -1, -0.4], poids: prend, poignet: [0, 0, -0.5] },
          r: { cible: [c.x - 0.205, c.y + h, c.z - 0.05], coude: [-0.8, -1, -0.4], poids: prend, poignet: [0, 0, 0.5] },
        },
        cligne: characters.blinkAt(t, 3),
      });
      camera.placeCamera(stage, plans.A, t / cutB);
    } else if (shot === "B") {
      const x = boiteBx(t);
      boite.position.set(x, yTapis, zTapis + 0.075); boite.rotation.set(0, 0, 0);
      boite.userData.ouvrir(0);
      tapis.userData.avancer(x);
      const frappe = t < tFrappe ? ramp(t, tFrappe - 0.16, tFrappe) : 1 - ramp(t, tFrappe + 0.12, tFrappe + 0.38);
      tamp.userData.frapper(frappe);
      boite.userData.tamponner(t >= tFrappe ? 1 : 0);
      camera.placeCamera(stage, plans.B, (t - cutB) / (cutC - cutB));
    } else {
      boite.position.copy(bureauC); boite.rotation.set(0, -Math.PI / 2, 0);  // charnière sur le côté : la caméra voit la pizza
      boite.userData.tamponner(1);
      const a = ramp(t, tOuvre, tOuvert);
      boite.userData.ouvrir(a);
      // poignet droit sur le bord avant du couvercle (qui suit l'ouverture)
      boite.updateMatrixWorld(true);
      const bord = boite.userData.couvercle.localToWorld(V(-0.03, 0.03, L + 0.03));
      const main = ramp(t, tMain, tOuvre) * (1 - ramp(t, tLache, tLache + 0.55));
      president.pose({
        clips: [["Idle_Loop", t * 0.7, 1]],
        gestes: { pencher: 0.32 * ramp(t, cutC, tOuvre) - 0.1 * ramp(t, tLache, tLache + 0.8), regarderBas: 0.85 },
        ik: {
          r: { cible: [bord.x, bord.y + 0.03, bord.z - 0.04], coude: [-0.7, -1, -0.5], poids: main, poignet: [0.4, 0, 0] },
          l: { cible: [40.5, 0.83, -2.0], coude: [0.8, -1, -0.5], poids: 0.85 },
        },
        expression: "neutre",
        cligne: t > T - 1.6 && t < T - 1.45 ? Math.sin(((t - (T - 1.6)) / 0.15) * Math.PI) : 0,   // un seul clignement, impassible
      });
      // vapeur : s'échappe à l'ouverture du carton
      fumee.position.set(bureauC.x, bureauC.y + 0.03, bureauC.z);
      fumee.userData.update(t, ramp(t, tOuvre + 0.25, tOuvert + 0.3) * (1 - 0.35 * ramp(t, T - 2, T)));
      camera.placeCamera(stage, plans.C, (t - cutC) / (T - cutC));
    }
  };
}
