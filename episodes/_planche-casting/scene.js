// Planche de contrôle : toute la distribution (CAST) côte à côte, de face (image 0) et de trois quarts (image 1).
export const stage = { light: "interieur", dof: false };
const DISTRIB = [["marc", "gris"], ["julie", "moutarde"], ["leo", "vert"], ["guichetier", "ciel"], ["president", "costume"]];
export default async function ({ THREE, stage, characters, camera }) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: "#cfc8bd" }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; stage.scene.add(floor);
  const cs = [];
  for (const [i, [who, tenue]] of DISTRIB.entries()) {
    const c = await characters.loadCharacter(who, { tenue });
    c.root.position.x = (i - (DISTRIB.length - 1) / 2) * 0.62;
    stage.scene.add(c.root); cs.push(c);
    const l = document.createElement("div"); l.className = "lbl"; l.textContent = who;
    Object.assign(l.style, { position: "absolute", top: "1500px", left: `${540 + (i - 2) * 172 - 100}px`, width: "200px", textAlign: "center", font: "700 34px Inter", color: "#222", zIndex: 20 });
    document.body.appendChild(l);
  }
  stage.aimSun(0, 0);
  return (t, shot, u, tl) => {
    const f = Math.round(t * 30);
    for (const c of cs) { c.root.rotation.y = f % 2 ? 0.6 : 0; c.pose({ clips: [["Idle_Loop", 1.0, 1]] }); }
    const zoom = f >= 2;
    camera.placeCamera(stage, zoom ? { valeur: "rapproche", distance: 2.4, cible: [0.62 * (f - 4), 1.3, 0], azimut: 0, hauteur: 1.5, focale: 50 }
      : { valeur: "large", distance: 6.2, cible: [0, 0.95, 0], azimut: 0, hauteur: 1.0, focale: 35 }, 0.5);
    for (const l of document.querySelectorAll(".lbl")) l.style.display = zoom ? "none" : "";
  };
}
