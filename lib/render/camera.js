// Grammaire caméra de la série : plans fixes ou travellings lents, alternance large / rapproché.
// Un plan = { valeur, cible, azimut, hauteur, mouvement, amplitude } → place la caméra et règle le flou.
import * as THREE from "three";

/** Valeurs de plan : distance caméra → sujet (m) et focale (mm, équivalent 24x36 sur la largeur 9/16). */
export const VALEURS = {
  large: { distance: 6.5, focale: 28, ouverture: 0.003 },         // décor + personnage en pied
  moyen: { distance: 3.6, focale: 35, ouverture: 0.009 },          // personnage à mi-cuisses
  rapproche: { distance: 2.0, focale: 50, ouverture: 0.013 },      // buste / objet
  gros: { distance: 1.0, focale: 70, ouverture: 0.018 },           // visage ou détail
};

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {object} plan
 * @param {'large'|'moyen'|'rapproche'|'gros'} plan.valeur
 * @param {number[]} plan.cible     point regardé [x,y,z]
 * @param {number} plan.azimut      angle horizontal en degrés (0 = face, +90 = depuis la droite du décor)
 * @param {number} plan.hauteur     hauteur caméra (m) ; par défaut à hauteur de la cible + 0,1
 * @param {'fixe'|'avant'|'arriere'|'lateral'} plan.mouvement
 * @param {number} plan.amplitude   déplacement total du travelling (m), lent : 0,2 à 0,6
 * @param {number} u                avancement dans le plan, 0..1
 * @returns {number} distance de mise au point
 */
export function placeCamera(stage, plan, u) {
  const v = VALEURS[plan.valeur || "moyen"];
  const cam = stage.camera;
  cam.filmGauge = 36;
  cam.setFocalLength(plan.focale || v.focale);
  const cible = new THREE.Vector3(...plan.cible);
  const az = THREE.MathUtils.degToRad(plan.azimut || 0);
  const dist = plan.distance || v.distance;
  const dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  const pos = cible.clone().addScaledVector(dir, dist);
  pos.y = plan.hauteur ?? cible.y + 0.1;
  const k = ease(u) - 0.5, amp = plan.amplitude ?? 0.3;
  switch (plan.mouvement || "fixe") {
    case "avant": pos.addScaledVector(dir, -amp * k * 2 * 0.5); break;
    case "arriere": pos.addScaledVector(dir, amp * k * 2 * 0.5); break;
    case "lateral": { const side = new THREE.Vector3(dir.z, 0, -dir.x); pos.addScaledVector(side, amp * k); cible.addScaledVector(side, amp * k * 0.6); break; }
    default: break;
  }
  // micro-flottement « caméra à l'épaule très stable », imperceptible mais vivant
  const t = u * 7.3;
  pos.x += Math.sin(t * 1.3) * 0.004; pos.y += Math.sin(t * 0.9 + 1) * 0.003;
  cam.position.copy(pos);
  cam.lookAt(cible);
  cam.updateProjectionMatrix();
  const focus = pos.distanceTo(new THREE.Vector3(...(plan.mise_au_point || plan.cible)));
  stage.setFocus(focus, plan.ouverture ?? v.ouverture);
  return focus;
}
