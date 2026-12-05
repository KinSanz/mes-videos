// Rendu test du style « Conseil de vie » (≈ 5 s, 2 plans).
// Plan 0 — « Voici Marc. » : plan large, jardin, Marc debout à côté de sa tondeuse. Travelling avant lent.
// Plan 1 — « Marc attend que la pelouse se tonde toute seule. » : plan rapproché, Marc mains aux hanches
//          fixe la tondeuse immobile (le gag : il attend, rien ne se passe).
export const stage = { light: "exterieur" };

export default async function ({ THREE, stage, characters, props, sets, camera }) {
  const decor = sets.buildSet("jardin");
  stage.scene.add(decor.group);

  const marc = await characters.loadCharacter("marc", { tenue: "gris" });
  marc.root.position.set(0, 0, 0.2);
  marc.root.rotation.y = 0.35;
  stage.scene.add(marc.root);

  const tondeuse = props.tondeuse();
  // la tondeuse est juste devant Marc (plan 1 : il est tourné vers elle, guidon à portée de main)
  tondeuse.position.set(0.62, 0, 0.98);
  tondeuse.rotation.y = 0.75;          // guidon (vers -Z local) tourné vers Marc
  stage.scene.add(tondeuse);
  stage.aimSun(0, 0);

  const plans = [
    { valeur: "large", distance: 5.6, cible: [0.3, 0.9, 0.5], azimut: 10, hauteur: 1.45, mouvement: "avant", amplitude: 0.6, mise_au_point: [0.2, 1.1, 0.5] },
    // de profil : Marc à gauche, la tondeuse à droite, rien ne bouge
    { valeur: "moyen", distance: 3.1, cible: [0.4, 0.85, 0.6], azimut: -22, hauteur: 1.2, mouvement: "lateral", amplitude: 0.2, mise_au_point: [0.1, 1.3, 0.3] },
  ];

  return (t, shot, u) => {
    const fixe = shot === 1;
    marc.root.rotation.y = 0.75;      // tourné vers la tondeuse
    marc.pose({
      clips: [["Idle_Loop", t, 1]],
      gestes: fixe ? { mainsAuxHanches: 1, regarderBas: 0.9 } : { regarderBas: 0.3 },
      expression: fixe ? "concentre" : "neutre",
      cligne: characters.blinkAt(t, 1),
    });
    camera.placeCamera(stage, plans[shot], u);
  };
}
