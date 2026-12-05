// Planche de contrôle : Léo assis dans le fauteuil roulant (image 0 = profil, 1 = trois quarts avant, 2 = face, 3 = dessus).
// Vérifie aussi numériquement qu'aucun sommet des jambes ne traverse l'assise (message CHECK dans la console).
export const stage = { light: "interieur", dof: false };
export default async function ({ THREE, stage, characters, props, camera }) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#cfc8bd" }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; stage.scene.add(floor);
  const q = new URLSearchParams(location.search);
  const fauteuil = props.fauteuilRoulant(); stage.scene.add(fauteuil);
  const leo = await characters.loadCharacter("leo", { tenue: "vert" });
  stage.scene.add(leo.root); stage.aimSun(0.5, 1);
  const pose = (t) => {
    characters.asseoir(leo, fauteuil);
    leo.pose({ clips: [["Idle_Loop", 1.0, 1]], gestes: { assis: 1 }, cligne: 0,
      ik: { l: { cible: fauteuil.userData.prise("l", 0.35), coude: [0.3, 0, -1] }, r: { cible: fauteuil.userData.prise("r", 0.35), coude: [-0.3, 0, -1] } } });
  };
  pose(0);
  console.warn("CHECK " + JSON.stringify(characters.verifierAssise(leo, fauteuil)));
  const inv = fauteuil.matrixWorld.clone().invert();
  const bp = (n) => leo.bonePosition(n).applyMatrix4(inv).toArray().map((v) => v.toFixed(3)).join(",");
  console.warn("BONES " + ["pelvis", "thigh_l", "calf_l", "foot_l", "ball_l", "upperarm_l", "lowerarm_l", "hand_l", "middle_01_l"].map((n) => n + "=" + bp(n)).join(" ") + " rim=" + JSON.stringify(fauteuil.userData.mainCourante));
  const vues = [[90, 1.0, 2.2], [35, 1.1, 2.4], [0, 1.0, 2.4], [20, 2.6, 1.4]];
  return (t) => {
    const f = Math.round(t * 30) % vues.length;
    pose(t);
    const [az, h, d] = vues[f];
    camera.placeCamera(stage, { valeur: "moyen", distance: d, cible: [0, 0.65, 0], azimut: az, hauteur: h, focale: 40 }, 0.5);
  };
}
