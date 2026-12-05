// Planche de contrôle : un geste par image (frame n → geste n). Sert à vérifier la bibliothèque, pas une vidéo.
export const stage = { light: "interieur", dof: false };
export default async function ({ THREE, stage, characters, camera }) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#cfc8bd" }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; stage.scene.add(floor);
  const who = new URLSearchParams(location.search).get("who") || "marc";
  const c = await characters.loadCharacter(who, { tenue: "gris" });
  stage.scene.add(c.root); stage.aimSun(0, 0);
  const names = ["(repos)", ...Object.keys(characters.GESTES)];
  const label = document.createElement("div");
  Object.assign(label.style, { position: "absolute", top: "60px", left: 0, right: 0, textAlign: "center", font: "700 70px Inter", color: "#222", zIndex: 20 });
  document.body.appendChild(label);
  window.GESTES = names;
  return (t) => {
    const i = Math.round(t * 30) % names.length, g = names[i];
    label.textContent = g;
    c.root.rotation.y = 0.45;
    c.pose({ clips: [["Idle_Loop", 1.0, 1]], gestes: i ? { [g]: 1 } : {} });
    const side = new URLSearchParams(location.search).get("az");
    camera.placeCamera(stage, { valeur: "moyen", distance: 3.4, cible: [0, 0.95, 0], azimut: Number(side || 0), hauteur: 1.2 }, 0.5);
  };
}
