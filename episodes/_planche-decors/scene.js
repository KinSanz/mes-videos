// Planche de contrôle des décors : image n → décor n (avec Marc ou Julie). Pas une vidéo.
export const stage = { light: new URLSearchParams(location.search).get("light") || "interieur" };
export default async function ({ stage, characters, sets, props, camera }) {
  const names = sets.SET_NAMES;
  const built = names.map((n, i) => { const d = sets.buildSet(n); d.group.position.x = i * 200; d.group.visible = false; stage.scene.add(d.group); return d; });
  const marc = await characters.loadCharacter("marc", { tenue: "marine" });
  const julie = await characters.loadCharacter("julie", { tenue: "moutarde" });
  stage.scene.add(marc.root, julie.root);
  const extra = [props.colis(), props.machineALaver()];
  const views = {
    jardin: { cible: [0, 1, 0], azimut: 20 }, rue: { cible: [0, 1, 0.3], azimut: 10 },
    cuisine: { cible: [0.3, 1.1, -0.8], azimut: 15 }, buanderie: { cible: [0, 1.0, -0.9], azimut: 10 }, chambre: { cible: [0, 1.0, -0.7], azimut: 25 },
  };
  return (t) => {
    const i = Math.round(t * 30) % names.length, n = names[i], ox = i * 200;
    built.forEach((d, k) => (d.group.visible = k === i));
    marc.root.position.set(ox - 0.45, 0, 0); marc.root.rotation.y = 0.5;
    julie.root.position.set(ox + 0.5, 0, 0.1); julie.root.rotation.y = -0.5;
    marc.pose({ clips: [["Idle_Loop", t + 0.3, 1]], gestes: { hausserEpaules: 0.6 } });
    julie.pose({ clips: [["Idle_Loop", t, 1]], gestes: { mainsAuxHanches: 1 } });
    stage.aimSun(ox, 0);
    const v = views[n];
    camera.placeCamera(stage, { valeur: "moyen", distance: 4.2, cible: [ox + v.cible[0], v.cible[1], v.cible[2]], azimut: v.azimut, hauteur: 1.5 }, 0.5);
  };
}
